import { describe, it, expect, vi } from "vitest";
import { PhaseRuntimeLoader } from "../src/integration/PhaseRuntimeLoader.js";

describe("PhaseRuntimeLoader v0.31 — path-prefix deployment", () => {
  it("resolves relative assets below a GitHub Pages repository path", () => {
    const loader = new PhaseRuntimeLoader({
      baseUri: "https://example.github.io/magic-alpha/",
      baseUrl: "phase/engine_wasm.js",
      wasmUrl: "phase/engine_wasm_bg.wasm"
    });
    expect(loader.resolveAssetUrls()).toMatchObject({
      moduleUrl: new URL("https://example.github.io/magic-alpha/phase/engine_wasm.js"),
      wasmUrl: new URL("https://example.github.io/magic-alpha/phase/engine_wasm_bg.wasm")
    });
  });

  it("allows same-origin absolute paths", () => {
    const loader = new PhaseRuntimeLoader({ baseUri: "https://example.test/app/", baseUrl: "/phase/mod.js", wasmUrl: "/phase/mod.wasm" });
    expect(loader.resolveAssetUrls().moduleUrl.href).toBe("https://example.test/phase/mod.js");
  });

  it("rejects remote module and wasm URLs", () => {
    const moduleLoader = new PhaseRuntimeLoader({ baseUri: "https://example.test/app/", baseUrl: "https://cdn.test/mod.js" });
    expect(() => moduleLoader.resolveAssetUrls()).toThrowError(expect.objectContaining({ code: "REMOTE_RUNTIME_NOT_ALLOWED" }));
    const wasmLoader = new PhaseRuntimeLoader({ baseUri: "https://example.test/app/", wasmUrl: "//cdn.test/mod.wasm" });
    expect(() => wasmLoader.resolveAssetUrls()).toThrowError(expect.objectContaining({ code: "REMOTE_RUNTIME_NOT_ALLOWED" }));
  });

  it("does not claim to have loaded a runtime when assets are absent", () => {
    const loader = new PhaseRuntimeLoader({ baseUri: "https://example.test/app/", baseUrl: "phase/missing.js" });
    expect(loader.bridge).toBeNull();
    expect(loader.module).toBeNull();
  });
});
