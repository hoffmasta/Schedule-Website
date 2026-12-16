import { defineConfig } from "vite";

export default defineConfig({
  // Relative base so the build works at https://<user>.github.io/Schedule-Website/
  // (or any other folder) without changes.
  base: "./",
  build: {
    outDir: "dist",
    // Keep fonts as separate files instead of inlining small ones as base64.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: ["index.html", "CSV_Upload_Tutorial.html"]
    }
  }
});
