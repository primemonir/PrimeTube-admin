# Prime Tube Admin — Control Center

**Prime Tube** অ্যান্ড্রয়েড অ্যাপের জন্য আলাদা একটি অ্যাডমিন ওয়েবসাইট। এখান থেকে ইউজার, ডিভাইস, রিমোট কনফিগ, নোটিফিকেশন, OTA রিলিজ, সাপোর্ট, নিরাপত্তা ও অ্যানালিটিক্স পরিচালনা করা যায়।

- **Frontend:** React + Vite (৩১টি পেজ, ডার্ক/লাইট থিম, মোবাইল-ফ্রেন্ডলি ☰ মেনু)
- **Backend:** Netlify Functions (Firebase Admin SDK)
- **Database / Auth:** Firebase (`prime-tube-bd`) — Firestore + Google Sign-In
- **Android অ্যাপ:** এই রেপোতে নেই। অ্যাপের সোর্স আপনার আলাদা রেপোতে আছে। **৬ নম্বর অংশে** দুটি কীভাবে জুড়বেন তা ধাপে ধাপে দেওয়া আছে।

> 📘 **সেটআপ শুরু করতে সরাসরি [`SETUP-GUIDE-BN.md`](SETUP-GUIDE-BN.md) খুলুন** — Firebase, GitHub, Netlify, প্রথম অ্যাডমিন ও অ্যাপ সংযোগ ধাপে ধাপে, সমস্যা-সমাধানসহ।

> **সৎ অবস্থা:** সোর্স-কোড, ইউনিট টেস্ট এবং ব্রাউজার স্মোক টেস্ট পাস করেছে। কিন্তু `vite build`, Firebase Emulator, আসল ডিভাইসে OTA/FCM পরীক্ষা এবং GitHub Actions রান এখনো হয়নি। বিস্তারিত: [`docs/KNOWN-LIMITATIONS.md`](docs/KNOWN-LIMITATIONS.md), [`docs/TEST-RESULTS.md`](docs/TEST-RESULTS.md)।

---

## ১. সিস্টেম কীভাবে জোড়া লাগে

```
┌───────────────────────┐   HTTPS + Firebase ID token + App Check   ┌──────────────────────────────┐
│ Prime Tube (Android)  │ ───────────────────────────────────────▶ │ Netlify Functions (android-*) │
│ github flavor         │ ◀─────────────────────────────────────── │ config • ota • ack • ingest   │
└───────────────────────┘                                           └───────────────┬──────────────┘
                                                                                     │ Firebase Admin SDK
┌───────────────────────┐   Google Sign-In → ID token → RBAC        ┌───────────────▼──────────────┐
│ Admin Website (React) │ ───────────────────────────────────────▶ │ Netlify Functions (admin-*)   │──▶ Firestore
└───────────────────────┘                                           └──────────────────────────────┘
```

- অ্যাপ ও অ্যাডমিন **কখনো সরাসরি Firestore-এ লেখে না**। সব লেখা সার্ভার-ফাংশনের মাধ্যমে হয় (ব্রাউজারের জন্য Firestore rules default-deny)।
- **FOSS flavor-এ Firebase নেই**, তাই সেখানে অ্যাডমিন সংযোগ বন্ধ। শুধু `github` flavor অ্যাডমিনের সাথে কথা বলে।

---

## ২. প্রয়োজনীয় জিনিস

| জিনিস | কেন |
|---|---|
| Node.js **20+** (প্রস্তাবিত 22) | বিল্ড ও টেস্ট |
| Firebase প্রোজেক্ট **`prime-tube-bd`** | Auth + Firestore (প্রোজেক্ট ID কোডে নির্দিষ্ট করা) |
| Netlify অ্যাকাউন্ট | হোস্টিং + Functions |
| Firebase CLI (`npm i -g firebase-tools`) | Rules/Index ডিপ্লয় |
| অ্যাপের **আসল release keystore-এর SHA-1/SHA-256** | Google Sign-In ও Play Integrity |

---

## ৩. লোকাল সেটআপ

```bash
npm install                 # প্রথমবার; package-lock.json তৈরি হবে → সেটি commit করুন
cp .env.example .env        # তারপর ভ্যারিয়েবল পূরণ করুন
npm run dev                 # শুধু ফ্রন্টএন্ড (Functions ছাড়া)
```

ফ্রন্টএন্ড ও Functions একসাথে চালাতে:

```bash
npx netlify-cli dev         # http://localhost:8888, /api/* → /.netlify/functions/*
```

| কমান্ড | কাজ |
|---|---|
| `npm test` | সব ইউনিট/কন্ট্রাক্ট/নিরাপত্তা টেস্ট |
| `npm run lint` | JS সিনট্যাক্স + **"module not found" ইমপোর্ট চেক** |
| `npm run build` | প্রোডাকশন বিল্ড (`dist/`) |
| `npm run verify:phase5` | টেস্ট + লিন্ট + বিল্ড + স্ট্যাটিক রিলিজ গেট |
| `npm run build:e2e && npm run test:e2e` | **আসল UI ব্রাউজারে চালিয়ে সব ৩১ পেজ, মেনু ও বোতাম পরীক্ষা** (আগে `npx playwright install chromium`) |
| `npm run audit:mobile` | ৩২০/৩৬০/৩৯০/৪১২px ও ল্যান্ডস্কেপে সব পেজ: ওভারফ্লো, কাটা লেখা, iOS জুম-ট্রিগার ইনপুট, ডকের পেছনে চাপা কনটেন্ট — `build:e2e`-এর পর |
| `E2E_UNCONFIGURED=1 npm run build:e2e && npm run test:e2e:unconfigured` | Firebase ভ্যারিয়েবল ছাড়া বিল্ডে কালো পর্দার বদলে সেটআপ-স্ক্রিন আসে কি না যাচাই |
| `npm run audit:contrast` | দুই থিমে সব পেজের লেখার কন্ট্রাস্ট মাপে (WCAG AA ৪.৫:১) — `build:e2e`-এর পর |
| `npm run test:emulator` | Firebase Emulator-এ Rules টেস্ট (`firebase emulators:exec` দিয়ে) |

---

## ৪. Firebase সেটআপ (একবার)

1. **Authentication → Sign-in method → Google** চালু করুন। *Authorized domains*-এ আপনার Netlify ডোমেইন যোগ করুন।
2. **Firestore Database** তৈরি করুন (production mode)।
3. Rules ও Index ডিপ্লয়:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes --project prime-tube-bd
   ```
4. **TTL policy:** Firestore → *TTL* → collection `rateLimits`, field `expireAt` (রেট-লিমিট ডকুমেন্ট নিজে মুছে যাবে)।
5. **Service account:** Project settings → Service accounts → *Generate new private key*। ফাইলের পুরো JSON Netlify-তে `FIREBASE_SERVICE_ACCOUNT_JSON` হিসেবে বসান। **এটি কোথাও commit করবেন না, চ্যাটেও পেস্ট করবেন না।**
6. **Web app** রেজিস্টার করুন (Project settings → Your apps → Web) এবং `VITE_FIREBASE_*` মানগুলো নিন।

---

## ৫. Netlify-তে ডিপ্লয়

1. Netlify → *Add new site → Import from Git* → **এই (Admin) রেপো**। `netlify.toml` থেকে build command (`npm run build`), publish folder (`dist`) ও functions ফোল্ডার নিজে ঠিক হবে।
2. *Site configuration → Environment variables*-এ নিচেরগুলো দিন (পূর্ণ তালিকা: [`docs/ENVIRONMENT-AND-SETUP.md`](docs/ENVIRONMENT-AND-SETUP.md)):

| ভ্যারিয়েবল | মান / নোট |
|---|---|
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase **Web** app কনফিগ (ব্রাউজারে দৃশ্যমান, গোপন নয়) |
| `FIREBASE_PROJECT_ID` | `prime-tube-bd` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | 🔒 Service account JSON (গোপন) |
| `ADMIN_UID_ALLOWLIST` | প্রথম অ্যাডমিনের Firebase UID (কমা দিয়ে একাধিক) — নিচে দেখুন |
| `ANDROID_FIREBASE_APP_ID` | Firebase **Android** app ID (`1:…:android:…`) — Web ID নয় |
| `ANDROID_APP_CHECK_REQUIRED` | `true` (অ্যাপ সংযোগের আগে) |
| `ANDROID_INGESTION_ENABLED` | শুরুতে `false`; অ্যাপ জোড়ার ধাপে `true` |
| `FCM_DISPATCH_ENABLED` | `false` থাকুক; পুশ যাচাইয়ের পর `true` |
| `AI_*` | ঐচ্ছিক; AI ব্যবহার না করলে বাদ দিন (ডিফল্ট বন্ধ) |

3. **প্রথম অ্যাডমিন:** ওয়েবসাইটে একবার Google দিয়ে সাইন-ইন করুন (প্রথমে অ্যাক্সেস ডিনাই আসবে)। Firebase Console → Authentication → Users থেকে আপনার **UID** কপি করে `ADMIN_UID_ALLOWLIST`-এ বসান এবং আবার ডিপ্লয় করুন। এই UID স্বয়ংক্রিয়ভাবে `super_admin`। পরে **Administrators** পেজ থেকে অন্যদের রোল দিন।
4. রোল: `super_admin` › `admin` › `operator` › `support` › `viewer`। প্রতিটি পেজ/অ্যাকশনের পারমিশন সার্ভারে যাচাই হয়; UI-তে লুকানোই নিরাপত্তা নয়।

---

## ৬. Prime Tube অ্যাপের সাথে সংযোগ (ধাপে ধাপে)

> অ্যাপের সোর্স আলাদা Android রেপোতে। এখানে শুধু **কনফিগারেশন** জুড়তে হবে; কোড বদলাতে হবে একটি জায়গায় (ধাপ ৬.৫)।

### ধাপ ৬.১ — Firebase-এ Android অ্যাপ নিবন্ধন
1. Firebase Console → Project settings → **Add app → Android**।
2. **Package name:** `app.primetube` (অপরিবর্তনীয়)।
3. **SHA-1 ও SHA-256:** আপনার **আসল release keystore** থেকে যোগ করুন:
   ```bash
   keytool -list -v -keystore <আপনার-release.keystore> -alias <alias>
   ```
   > ⚠️ নতুন keystore বানাবেন না; তাহলে অ্যাপ আপডেট ও OTA সাইনার-যাচাই ভেঙে যাবে।
> ℹ️ অ্যাডমিন সংযোগ **শুধু `github` flavor-এর `release` বিল্ডে** সক্রিয় হয় (অ্যাপের কোডে `isConfigured` তা-ই বাধ্যতামূলক করে)। Debug ও nightly বিল্ড অ্যাডমিনের সাথে কানেক্ট **হবে না**, তাই debug keystore-এর SHA যোগ করার দরকার নেই।
4. তৈরি হওয়া অ্যাপের **App ID** (`1:…:android:…`) নোট করুন; এটাই `ANDROID_FIREBASE_APP_ID`। (অ্যাপ `google-services.json` ব্যবহার করে না; মানগুলো Gradle প্রপার্টি থেকে আসে।)

### ধাপ ৬.২ — Google Sign-In
Firebase Console → Authentication → Google → **Web client ID** কপি করুন; এটাই অ্যাপের `primeTubeGoogleWebClientId`।

### ধাপ ৬.৩ — Play Integrity / App Check
Firebase Console → **App Check** → আপনার Android অ্যাপ → **Play Integrity** রেজিস্টার করুন (Play Console-এ অ্যাপ লিংক করা থাকতে হবে)। অ্যাপ ইতিমধ্যে Play Integrity provider ইনস্টল করে। Netlify-তে `ANDROID_APP_CHECK_REQUIRED=true`।

### ধাপ ৬.৪ — অ্যাপ বিল্ডে মান বসানো
Android রেপোর `local.properties` (**commit করবেন না**) অথবা GitHub Secrets/Environment-এ:

```properties
primeTubeAdminBridgeEnabled=true
primeTubeAdminApiBaseUrl=https://<আপনার-netlify-site>.netlify.app
primeTubeFirebaseApiKey=<Firebase Android API key>
primeTubeFirebaseAppId=1:<number>:android:<hash>
primeTubeFirebaseProjectId=prime-tube-bd
primeTubeFirebaseSenderId=<Sender ID>
primeTubeGoogleWebClientId=<Web client ID>
```

Environment variable নামও কাজ করে: `PRIME_TUBE_ADMIN_BRIDGE_ENABLED`, `PRIME_TUBE_ADMIN_API_BASE_URL`, `PRIME_TUBE_FIREBASE_API_KEY` ইত্যাদি। ডিফল্টে bridge **বন্ধ** (`false`), তাই `primeTubeAdminBridgeEnabled=true` দিতেই হবে।

### ধাপ ৬.৫ — ⚠️ ডোমেইন allowlist (গুরুত্বপূর্ণ)
নিরাপত্তার জন্য অ্যাপ **শুধু একটি নির্দিষ্ট হোস্টে** কথা বলে। Android কোডে এখন আছে:

`app/src/github/java/io/github/aedev/flow/adminbridge/AdminBridgePolicy.kt` → `ALLOWED_HOST = "primetubedash.netlify.app"`

আপনার Netlify সাইটের ডোমেইন **এটির সাথে হুবহু না মিললে** অ্যাপ কানেক্ট করবে না। তখন:
1. `ALLOWED_HOST`-এ আপনার আসল হোস্ট (যেমন `my-prime-admin.netlify.app` বা কাস্টম ডোমেইন) বসান;
2. `app/src/main/res/xml/network_security_config.xml`-এ ডোমেইনটি HTTPS-only তালিকায় আছে কি না দেখুন (`netlify.app` সাবডোমেইনসহ আগে থেকেই আছে; কাস্টম ডোমেইন হলে যোগ করুন);
3. `AdminBridgePolicy`-এর ইউনিট টেস্টে হোস্ট আপডেট করুন।

### ধাপ ৬.৬ — সংযোগ চালু করা (এই ক্রমে)
1. Netlify-তে `ANDROID_INGESTION_ENABLED=true` → **Redeploy**।
2. `githubRelease` বিল্ড (release keystore দিয়ে সাইন করা) একটি আসল ফোনে ইনস্টল করুন। Debug বিল্ডে সংযোগ চালু হবে না।
3. অ্যাপে **Google দিয়ে সাইন-ইন** করুন এবং **ডায়াগনস্টিক/পুশ কনসেন্ট** দিন (কনসেন্ট ছাড়া কিছু পাঠানো হয় না)।
4. অ্যাডমিনে যাচাই করুন:

| কী ঘটার কথা | কোথায় দেখবেন |
|---|---|
| ডিভাইস নিবন্ধন + হার্টবিট | **Devices** পেজে ডিভাইস `online` |
| রিমোট কনফিগ পৌঁছানো ও **applied/rejected ACK** | **Configuration History / Remote Commands** |
| FCM টোকেন নিবন্ধন (`FCM_DISPATCH_ENABLED=true` হলে পুশ পাঠানো যাবে) | **Announcements** |
| OTA আপডেট চেক | **Release Manager**-এ রিলিজ রেজিস্টার করুন |
| ক্র্যাশ/টেলিমেট্রি | **Crash Reports, Analytics, Dashboard** |

### Android ↔ Admin API চুক্তি

| Endpoint (`/.netlify/functions/…`) | Method | কাজ |
|---|---|---|
| `android-config` | GET | রিমোট কনফিগ আনা |
| `android-remote-ack` | POST | কনফিগ applied/rejected ACK |
| `android-ingest` | POST | হার্টবিট/ডায়াগনস্টিক ইভেন্ট (দৈনিক সীমা ২০০০ প্রতি ইউজার) |
| `android-push-token` | POST | FCM টোকেন নিবন্ধন/বাতিল (কনসেন্টসহ) |
| `android-notification-ack` | POST | নোটিফিকেশন রিসিপ্ট |
| `android-ota-check` | GET | OTA মেটাডেটা (URL, SHA-256, সার্টিফিকেট ফিঙ্গারপ্রিন্ট) |

সব `android-*` কলে `Authorization: Bearer <Firebase ID token>` ও `X-Firebase-AppCheck` হেডার লাগে। প্রতি ইউজারে মিনিটে ২০–৬০ অনুরোধের সীমা আছে (`429` + `Retry-After`)। সম্পূর্ণ তালিকা: [`docs/API-INVENTORY.md`](docs/API-INVENTORY.md)।

### OTA (অ্যাপ আপডেট) সংক্ষেপে
রিলিজ APK GitHub Releases-এ আপলোড → Release Manager-এ ভার্সন, `sha256`, সাইনিং সার্টিফিকেট SHA-256 ও ডাউনলোড URL (`https://github.com/…`) রেজিস্টার → অ্যাপ ডাউনলোড করে SHA-256 ও **ইনস্টল করা অ্যাপের সাইনারের সাথে হুবহু মিল** যাচাই করে, তারপর Android-এর নিজস্ব ইনস্টল কনফার্মেশন দেখায়। পুরো প্রবাহ: [`docs/OTA-FCM-LIFECYCLE.md`](docs/OTA-FCM-LIFECYCLE.md)।

### সমস্যা হলে

| লক্ষণ | সম্ভাব্য কারণ |
|---|---|
| অ্যাপ থেকে কোনো রিকোয়েস্টই যাচ্ছে না | বিল্ড `githubRelease` নয়; `primeTubeAdminBridgeEnabled` `false`; Firebase মান অসম্পূর্ণ; অথবা বেস URL-এর হোস্ট `ALLOWED_HOST`-এর সাথে মেলেনি (৬.৫) |
| `503 Android integration is not enabled` | `ANDROID_INGESTION_ENABLED` বা `ANDROID_APP_CHECK_REQUIRED` `true` নয় |
| `401` App Check-সংক্রান্ত | Play Integrity রেজিস্টার হয়নি, বা SHA-256 মেলেনি। অ্যাপে শুধু Play Integrity provider আছে (debug provider নেই); সাইডলোড করা APK-তে Play Integrity ব্যর্থ হতে পারে, তাই প্রথম যাচাই Google Play-র internal testing ট্র্যাক দিয়ে করা নিরাপদ |
| `401 Android app identity mismatch` | `ANDROID_FIREBASE_APP_ID`-তে Web ID দেওয়া হয়েছে; Android App ID হতে হবে |
| Google Sign-In ব্যর্থ (`DEVELOPER_ERROR`) | ধাপ ৬.১-এর SHA-1/256 বা ৬.২-এর Web client ID ভুল |
| 🖤 **সাইট খুললে পুরো কালো পর্দা** | প্রায় নিশ্চিতভাবে Netlify-তে `VITE_FIREBASE_*` ভ্যারিয়েবল নেই বা বিল্ডের **পরে** দেওয়া হয়েছে। (নতুন সংস্করণে কালো পর্দার বদলে "Firebase setup required" স্ক্রিন আসে ও কোন ভ্যারিয়েবল নেই তা লেখা থাকে।) সমাধান: Site configuration → Environment variables-এ ৫টি `VITE_FIREBASE_*` দিন → **Deploys → Trigger deploy → Clear cache and deploy site**। ৮ সেকেন্ডের মধ্যে অ্যাপ শুরু না হলে একটি "could not start" বার্তাও দেখা যায় |
| লগইনের পর "Access denied" | আপনার UID `ADMIN_UID_ALLOWLIST`-এ নেই |
| Google লগইন পপআপ খোলে না / ব্রাউজার Console-এ CSP এরর | `netlify.toml`-এর CSP `script-src`-এ `https://apis.google.com` থাকতে হবে (আছে), এবং Firebase *Authorized domains*-এ আপনার সাইটের ডোমেইন যোগ থাকতে হবে |
| কোনো পেজে "Something went wrong" | ওই পেজটি ক্র্যাশ করেছে কিন্তু বাকি কনসোল চালু আছে; অন্য পেজে গেলে নিজে সেরে ওঠে। সমস্যা বারবার হলে Browser Console-এর এরর জানান |
| কোনো পেজে `403` | রোলের সেই পারমিশন নেই (Administrators পেজে রোল দেখুন) |
| `429 Too many requests` | রেট-লিমিট; `Retry-After` সেকেন্ড পর আবার চেষ্টা করুন |

---

## ৭. অ্যাডমিন পেজ (৩১টি)

Dashboard · Live Operations · Diagnostic Center · Analytics · Remote Commands · Approval Inbox · AI Governance · Personal Assistant · Knowledge Base · Automation Center · Bot Management · App Settings · Navigation Studio · Branding Studio · Feature Flags · Announcements · Maintenance Mode · Configuration History · Users · Administrators · Devices · Crash Reports · Privacy Requests · Retention Preview · Release Manager · Build History · Upstream Tracker · Security Center · Audit Logs · Support Inbox · Help & Runbooks

প্রতিটি পেজের পারমিশন ও ব্যাকএন্ড ফাংশন: [`docs/ADMIN-PAGE-INVENTORY.md`](docs/ADMIN-PAGE-INVENTORY.md)।
মেনু: ডেস্কটপে সাইডবার (সার্চসহ) ও `Ctrl/⌘ + K` কমান্ড প্যালেট; মোবাইলে ☰ মেনু ও নিচের ডক।

---

## ৮. নিরাপত্তার সারকথা

- Google Sign-In → Firebase ID token → সার্ভারে যাচাই → UID allowlist/রোল (RBAC)। স্থায়ী পরিচয় **UID**; প্রথম লগইনের সুবিধার জন্য শুধু Google-যাচাইকৃত নির্দিষ্ট ইমেইল (`primemonir45@gmail.com` বিল্ট-ইন + ঐচ্ছিক `ADMIN_EMAIL_ALLOWLIST`) বুটস্ট্র্যাপ সুপার অ্যাডমিন হিসেবে গৃহীত।
- সব লেখার এন্ডপয়েন্টে বাইট-সীমিত JSON, রেট-লিমিট ও অডিট লগ।
- Firestore: ব্রাউজার থেকে সরাসরি অ্যাক্সেস বন্ধ (default-deny)।
- Service Worker অ্যাডমিন API রেসপন্স **ক্যাশ করে না**।
- CSP, HSTS, `X-Frame-Options: DENY`, `noindex` ইত্যাদি `netlify.toml`-এ। CSP-তে শুধু একটি বাইরের স্ক্রিপ্ট হোস্ট অনুমোদিত: `https://apis.google.com` (Firebase Google সাইন-ইন পপআপের জন্য)। `unsafe-inline`/`unsafe-eval` নিষিদ্ধ।
- API রেসপন্স `no-store`; `index.html` ও `sw.js` সবসময় revalidate; `/assets/*` এক বছরের immutable ক্যাশ।
- কোনো পেজ ক্র্যাশ করলে Error Boundary শুধু সেই পেজে মেসেজ দেখায়, পুরো কনসোল সাদা হয় না।
- AI/অটোমেশন ডিফল্টে বন্ধ; ঝুঁকিপূর্ণ কাজে মানব-অনুমোদন লাগে। অটোমেশন ইভেন্ট শুধু রেকর্ড হয়, কিছু চালায় না।
- সিক্রেট কখনো `VITE_*` ভ্যারিয়েবলে বা কোডে রাখবেন না।

---

## ৯. রেপো গঠন

```
src/                 React UI (views/, components/, lib/)
netlify/functions/   admin-* ও android-* API + lib/ (auth, RBAC, rate-limit, validation)
tests/               ইউনিট/কন্ট্রাক্ট/নিরাপত্তা টেস্ট
e2e/                 ব্রাউজার স্মোক টেস্ট (Playwright) + Firebase স্টাব
scripts/             লিন্ট, ইমপোর্ট চেক, স্ট্যাটিক রিলিজ গেট
docs/                API/পেজ ইনভেন্টরি, সেটআপ, রানবুক, লিমিটেশন (docs/archive = পুরোনো ফেজ রিপোর্ট)
android-client/      পুরোনো রেফারেন্স নমুনা ও নোট (আসল ইমপ্লিমেন্টেশন Android রেপোতে)
firestore.rules, firestore.indexes.json, firebase.json, netlify.toml
```

## ১০. CI

`.github/workflows/quality-gates.yml`: lockfile চেক → `npm ci` → টেস্ট/লিন্ট → `npm audit` → বিল্ড + রিলিজ গেট → Emulator স্মোক → ব্রাউজার স্মোক।
Android সোর্স আলাদা রেপোতে থাকায় ক্রস-রেপো টেস্ট চালাতে GitHub-এ variable `ANDROID_REPOSITORY` (`owner/name`) ও secret `ANDROID_REPO_READ_TOKEN` দিন। না দিলে সেই টেস্টগুলো **SKIPPED** দেখাবে (পাস নয়)। বিস্তারিত: [`docs/CI-CD-GUIDE.md`](docs/CI-CD-GUIDE.md)।

## ১১. ডিপ্লয়ের আগের চেকলিস্ট

- [ ] `npm install` → `package-lock.json` commit
- [ ] `npm run verify:phase5` সফল (১৭/১৭ গেট)
- [ ] `npm audit --audit-level=high` পরিষ্কার
- [ ] Firestore rules/indexes ডিপ্লয় + `rateLimits` TTL
- [ ] Service account ও `ADMIN_UID_ALLOWLIST` সেট, প্রথম লগইন যাচাই
- [ ] Android অ্যাপ নিবন্ধন, SHA-1/256, App Check (Play Integrity)
- [ ] `ALLOWED_HOST` ও বেস URL মিলেছে
- [ ] আসল ডিভাইসে: লগইন → Devices-এ দেখা → কনফিগ ACK → পুশ → OTA
- [ ] Firestore backup/PITR চালু ([`docs/BACKUP-RESTORE-RUNBOOK.md`](docs/BACKUP-RESTORE-RUNBOOK.md))
- [ ] Release keystore পাসওয়ার্ড বদল ও GitHub Secrets সেট (Android রেপোতে)

আরও পড়ুন: [`SECURITY.md`](SECURITY.md) · [`docs/security/THREAT-MODEL-PHASE-1.md`](docs/security/THREAT-MODEL-PHASE-1.md) · [`docs/KNOWN-LIMITATIONS.md`](docs/KNOWN-LIMITATIONS.md)
