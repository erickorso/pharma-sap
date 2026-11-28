import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      "/auth": { target: "http://localhost", changeOrigin: true },
      "/orders": { target: "http://localhost", changeOrigin: true },
      "/health": { target: "http://localhost", changeOrigin: true },
    },
  },
  test: {
    environment: "node",
  },
  build: {
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react-dom") || id.includes("node_modules/react/")) return "react";
          if (id.includes("@tanstack/react-query")) return "query";
        },
      },
    },
  },
});
