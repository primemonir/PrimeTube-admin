
## 5. Batch 2 — Android API authentication boundary hardening (১৯ নভেম্বর ২০২৬)

### Implemented
- `android-ingest`, `android-config`, `android-push-token`, `android-remote-ack`, `android-notification-ack` এবং `android-ota-check` এখন একই `extractBearerToken()` helper ব্যবহার করে।
- Shared parser JWT-এর তিনটি segment, allowed Base64URL character set এবং 8 KiB maximum token size যাচাই করে; malformed/oversized bearer token Firebase Admin SDK-তে পাঠানো হয় না।
- Remote ACK ও Notification ACK endpoint-এ JSON Content-Type এবং 8 KiB UTF-8 body cap যোগ হয়েছে। Push token endpoint-এর existing 8 KiB cap বজায় আছে।
- Android ingestion body limit এখন UTF-8 byte count দিয়ে যাচাই হয়, যাতে multibyte payload character-count bypass করতে না পারে।
- Source contract regression test যোগ হয়েছে যাতে ভবিষ্যতে Android endpoint-এ unbounded `Bearer` regex ফিরে এলে test fail করে।

### Batch 2 verification
- Admin automated tests: **198 passed, 0 failed, 1 skipped** (Firebase Emulator-dependent).
- Admin source lint: **77 JavaScript modules passed**.
- `npm run build`: **BLOCKED** — dependencies নেই; `vite: not found`.
- `npm install --package-lock-only --offline`: **BLOCKED** — npm cache-এ `@vitejs/plugin-react` metadata নেই (`ENOTCACHED`); কোনো incomplete lockfile commit করা হয়নি।
- Android Gradle tests: **NOT VERIFIED** — Gradle 9.6.1 distribution fetch-এ `services.gradle.org` DNS `UnknownHostException`; wrapper binary execution permission-ও archive extraction-এ নেই, `bash ./gradlew` দিয়ে চালিয়েও network blocker পাওয়া গেছে।

### Remaining / not claimed
- Vite build, static release gate against real `dist/`, npm audit, Firebase Emulator, Android compile/lint/APK, live CI, Firebase/Netlify, signing rotation, physical device and production smoke tests remain open.
- This batch changes source only. No production environment, remote configuration, secrets, hosting or release state was changed.
