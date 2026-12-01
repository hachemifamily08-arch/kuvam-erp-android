import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Firebase pèse lourd : un seul fichier d'environ 330 Ko compressé, mis en cache par le navigateur.
  build: {
    chunkSizeWarningLimit: 1500,
    // Trois pages d'entrée (même code) : ERP complet, application Patron, application Atelier.
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        patron: resolve(import.meta.dirname, "patron.html"),
        ouvrier: resolve(import.meta.dirname, "ouvrier.html"),
      },
    },
  },
  test: { include: ["tests/**/*.test.ts"] },
});
