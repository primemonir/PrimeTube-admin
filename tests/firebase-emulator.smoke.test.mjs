import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.GCLOUD_PROJECT || 'prime-tube-bd';

test('Firebase Auth and Firestore Emulator enforce the default-deny client boundary', { skip: !authHost || !firestoreHost }, async () => {
  const email = `phase3-emulator-${randomUUID()}@example.invalid`;
  const password = `P!${randomUUID()}a9`;
  const signup = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(signup.status, 200, 'Auth Emulator must create a test identity');
  const identity = await signup.json();
  assert.ok(identity.idToken);
  try {
    const docId = randomUUID().replaceAll('-', '');
    const write = await fetch(`http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/phase3EmulatorSmoke/${docId}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${identity.idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: { probe: { stringValue: 'must_be_denied' } } }),
    });
    assert.ok([401, 403].includes(write.status), `Default-deny Firestore rules should reject client writes, got ${write.status}`);
  } finally {
    await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:delete?key=emulator-key`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: identity.idToken }),
    }).catch(() => {});
  }
});
