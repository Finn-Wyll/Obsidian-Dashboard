import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The engine page bundled into the native iPhone app (ios/). Relative paths,
// because the app serves it from its own inkwell://app/ scheme.
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    target: "safari18",
    outDir: "dist-embed",
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: { input: "embed.html" },
  },
});
