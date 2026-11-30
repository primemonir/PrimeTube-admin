// Builds the real UI with Firebase stubbed (see vite.config.js).
//   npm run build:e2e                -> dist-e2e/               (Firebase configured)
//   E2E_UNCONFIGURED=1 npm run ...   -> dist-e2e-unconfigured/ (no VITE_FIREBASE_* values)
process.env.E2E = '1';
const unconfigured = process.env.E2E_UNCONFIGURED === '1';
if (!unconfigured) {
  Object.assign(process.env, {
    VITE_FIREBASE_API_KEY: 'e2e', VITE_FIREBASE_AUTH_DOMAIN: 'prime-tube-bd.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'prime-tube-bd', VITE_FIREBASE_APP_ID: '1:1:web:e2e', VITE_FIREBASE_MESSAGING_SENDER_ID: '1',
  });
} else {
  for (const key of Object.keys(process.env)) if (key.startsWith('VITE_FIREBASE_')) delete process.env[key];
}
const { build } = await import('vite');
await build({ build: { outDir: unconfigured ? 'dist-e2e-unconfigured' : 'dist-e2e', emptyOutDir: true } });
