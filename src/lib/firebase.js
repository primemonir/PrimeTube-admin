import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { readFirebaseConfig } from './firebase-config.js';

const { config, problems, configured } = readFirebaseConfig({
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
  VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
});

let authInstance = null;
let initError = '';
// getAuth() throws (auth/invalid-api-key) when the key is absent; never let that blank the console.
if (configured) {
  try {
    const app = getApps().length ? getApp() : initializeApp(config);
    authInstance = getAuth(app);
  } catch (error) {
    initError = error?.code || error?.message || 'Firebase failed to initialise';
  }
}

export const auth = authInstance;
export const firebaseConfigured = configured && Boolean(authInstance);
export const firebaseProblems = initError ? [`Firebase failed to start: ${initError}`] : problems;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
