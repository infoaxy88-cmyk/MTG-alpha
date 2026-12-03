import { PhaseWasmBridge, PhaseWasmBridgeError } from "./PhaseWasmBridge.js";

/** Loads the generated wasm-bindgen package copied into public/phase.
 * Relative paths are resolved against document.baseURI, so deployments below
 * a path prefix (for example GitHub Pages /repository/) work without root URLs.
 * Both assets must remain same-origin; remote executable code is rejected.
 */
export class PhaseRuntimeLoader {
  constructor({ baseUrl = "phase/engine_wasm.js", wasmUrl = "phase/engine_wasm_bg.wasm", baseUri } = {}) {
    this.baseUrl = baseUrl;
    this.wasmUrl = wasmUrl;
    this.baseUri = baseUri ?? globalThis.document?.baseURI ?? "http://localhost/";
    this.module = null;
    this.bridge = null;
  }

  resolveAssetUrls() {
    let base;
    try { base = new URL(this.baseUri); }
    catch { throw new PhaseWasmBridgeError("Base URL della pagina non valida.", "INVALID_BASE_URL"); }
    const resolve = (path, label) => {
      let url;
      try { url = new URL(path, base); }
      catch { throw new PhaseWasmBridgeError(`Percorso ${label} non valido.`, "INVALID_RUNTIME_URL"); }
      if (!(["http:", "https:"].includes(url.protocol)) || url.origin !== base.origin) {
        throw new PhaseWasmBridgeError("Per sicurezza il runtime Phase deve essere servito dallo stesso sito; URL esterni non sono consentiti.", "REMOTE_RUNTIME_NOT_ALLOWED");
      }
      return url;
    };
    return { moduleUrl: resolve(this.baseUrl, "modulo JavaScript"), wasmUrl: resolve(this.wasmUrl, "file WASM") };
  }

  async load() {
    const { moduleUrl, wasmUrl } = this.resolveAssetUrls();
    let module;
    try {
      module = await import(/* @vite-ignore */ moduleUrl.href);
    } catch (error) {
      throw new PhaseWasmBridgeError(`Impossibile importare il modulo Phase (${this.baseUrl}): ${error?.message ?? String(error)}`, "PHASE_MODULE_IMPORT_FAILED");
    }
    if (typeof module.default !== "function") {
      throw new PhaseWasmBridgeError("Il modulo generato non espone l'inizializzatore wasm-bindgen predefinito.", "PHASE_INIT_EXPORT_MISSING");
    }
    try {
      await module.default(wasmUrl);
    } catch (error) {
      throw new PhaseWasmBridgeError(`Inizializzazione WASM fallita (${this.wasmUrl}): ${error?.message ?? String(error)}`, "PHASE_WASM_INIT_FAILED");
    }
    this.bridge = new PhaseWasmBridge(module);
    this.module = module;
    return {
      moduleUrl: moduleUrl.href,
      wasmUrl: wasmUrl.href,
      exports: Object.keys(module).filter(key => typeof module[key] === "function").sort()
    };
  }

  reset() {
    this.bridge?.reset();
    this.bridge = null;
    this.module = null;
  }
}
