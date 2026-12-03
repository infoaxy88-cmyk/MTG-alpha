import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  base: "./",
  build: {
    rollupOptions: {
      input: {
        game: resolve(root, "index.html"),
        phaseLab: resolve(root, "lab.html")
      }
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"]
  }
});
