/**
 * Pure Firebase Web config reader (no Firebase imports) so a missing or wrong setting
 * produces an actionable message instead of crashing the app at start-up.
 * Pass explicit keys: Vite replaces `import.meta.env.VITE_*` statically at build time.
 */
export const PINNED_FIREBASE_PROJECT_ID = 'prime-tube-bd';

const REQUIRED = [
  ['VITE_FIREBASE_API_KEY', 'apiKey'],
  ['VITE_FIREBASE_AUTH_DOMAIN', 'authDomain'],
  ['VITE_FIREBASE_APP_ID', 'appId'],
];

export function readFirebaseConfig(env = {}) {
  const clean = value => (typeof value === 'string' ? value.trim() : '');
  const config = {
    apiKey: clean(env.VITE_FIREBASE_API_KEY),
    authDomain: clean(env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: clean(env.VITE_FIREBASE_PROJECT_ID) || PINNED_FIREBASE_PROJECT_ID,
    appId: clean(env.VITE_FIREBASE_APP_ID),
    messagingSenderId: clean(env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  };
  const problems = REQUIRED.filter(([, key]) => !config[key]).map(([name]) => `${name} is missing`);
  if (config.projectId !== PINNED_FIREBASE_PROJECT_ID) problems.push(`VITE_FIREBASE_PROJECT_ID must be ${PINNED_FIREBASE_PROJECT_ID}`);
  return { config, problems, configured: problems.length === 0 };
}
