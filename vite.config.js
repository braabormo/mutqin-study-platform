import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    port: 8080,
    strictPort: false
  },
  preview: {
    port: 8080
  },
  build: {
    outDir: "docs",
    emptyOutDir: true,
    assetsDir: "assets",
    sourcemap: false
  }
});
