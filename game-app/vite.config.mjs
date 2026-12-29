import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  publicDir: "public",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: "../web/play",
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0,
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      input: {
        index: new URL("./index.html", import.meta.url).pathname,
        classic: new URL("./classic.html", import.meta.url).pathname,
      },
    },
  },
});