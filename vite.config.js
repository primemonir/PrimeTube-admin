import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run build:e2e` sets E2E=1 to swap Firebase for local stubs so the real UI can be
// exercised in a browser without credentials. The production build never sets it.
const e2e = process.env.E2E === "1";
const stub = name => fileURLToPath(new URL(`./e2e/stubs/${name}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: e2e ? { alias: { "firebase/app": stub("firebase-app.js"), "firebase/auth": stub("firebase-auth.js") } } : {},
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
});
