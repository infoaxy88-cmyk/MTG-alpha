import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const read = file => fs.readFileSync(path.join(root, file), "utf8");

describe("app installabile (PWA)", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"));

  it("ha un manifest completo con icone esistenti", () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("./");
    expect(manifest.icons.some(icon => icon.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some(icon => icon.sizes === "512x512")).toBe(true);
    for (const icon of manifest.icons) {
      const file = path.join(root, "public", icon.src);
      expect(fs.existsSync(file)).toBe(true);
      // Firma PNG
      expect([...fs.readFileSync(file).subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    }
  });

  it("la pagina collega manifest e icona con percorsi relativi", () => {
    const html = read("index.html");
    expect(html).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(html).toContain('href="./icon-192.png"');
  });

  it("il service worker gestisce fetch, pulizia della cache e messaggi", () => {
    const sw = read("public/sw.js");
    expect(sw).toContain('addEventListener("fetch"');
    expect(sw).toContain('addEventListener("activate"');
    expect(sw).toContain('"cache-urls"');
    expect(sw).toMatch(/request\.method !== "GET"/);
    expect(sw).toMatch(/origin !== self\.location\.origin/);
  });

  it("il gioco registra il service worker con percorso relativo", () => {
    expect(read("src/play.js")).toContain('register("./sw.js")');
  });
});
