import { describe, it, expect, vi } from "vitest";
import { PhaseRuntimeLoader } from "../src/integration/PhaseRuntimeLoader.js";

vi.mock("../src/integration/PhaseWasmBridge.js", () => ({
  PhaseWasmBridgeError: class PhaseWasmBridgeError extends Error { constructor(message, code) { super(message); this.code = code; } },
  PhaseWasmBridge: class PhaseWasmBridge { constructor(module) { this.module = module; } reset() { this.resetCalled = true; } }
}));

describe("PhaseRuntimeLoader v0.28", () => {
  it("rejects remote runtime URLs", async () => {
    const loader = new PhaseRuntimeLoader({ baseUrl: "https://example.com/engine.js" });
    await expect(loader.load()).rejects.toMatchObject({ code: "REMOTE_RUNTIME_NOT_ALLOWED" });
  });
  it("requires a wasm-bindgen default initializer", async () => {
    const loader = new PhaseRuntimeLoader();
    loader.baseUrl = "/missing.js";
    await expect(loader.load()).rejects.toMatchObject({ code: "PHASE_MODULE_IMPORT_FAILED" });
  });
  it("starts unloaded and can be reset safely", () => {
    const loader = new PhaseRuntimeLoader();
    expect(loader.bridge).toBeNull();
    expect(() => loader.reset()).not.toThrow();
  });
});
