# Prime Tube Admin — পূর্ণ কনফিগারেশন গাইড

এই গাইড ধরে ধরে করলে **Firebase → GitHub → Netlify → প্রথম অ্যাডমিন → Prime Tube অ্যাপ সংযোগ** পর্যন্ত সব হবে।
প্রতিটি ধাপের শেষে **✅ যাচাই** আছে: সেটা না মেলা পর্যন্ত পরের ধাপে যাবেন না।

> 🔒 **নিয়ম:** পাসওয়ার্ড, প্রাইভেট কী, Service Account JSON, keystore কখনো কোডে, GitHub-এ, চ্যাটে বা স্ক্রিনশটে দেবেন না। এগুলো শুধু Netlify Environment variables-এ যাবে।

---

## 📋 ধাপগুলো এক নজরে

| # | ধাপ | কোথায় | সময় |
|---|---|---|---|
| 1 | Firebase প্রোজেক্ট ও Google লগইন চালু | Firebase Console | ১০ মি |
| 2 | Firestore তৈরি + Rules/Index ডিপ্লয় | Firebase Console + আপনার কম্পিউটার | ১৫ মি |
| 3 | Web app কনফিগ ও Service Account নেওয়া | Firebase Console | ৫ মি |
| 4 | কোড GitHub-এ তোলা | GitHub | ৫ মি |
| 5 | Netlify সাইট + Environment variables | Netlify | ১৫ মি |
| 6 | Authorized domain যোগ | Firebase Console | ২ মি |
| 7 | প্রথম অ্যাডমিন (UID) সেট | Firebase + Netlify | ৫ মি |
| 8 | লাইভ যাচাই | ব্রাউজার/ফোন | ৫ মি |
| 9 | Prime Tube অ্যাপ জোড়া (ঐচ্ছিক, পরে) | Firebase + অ্যাপ বিল্ড | ৩০ মি |

---

## ধাপ ১ — Firebase প্রোজেক্ট ও Google লগইন

1. <https://console.firebase.google.com> → আপনার প্রোজেক্ট **`prime-tube-bd`** খুলুন।
   > কোড এই প্রোজেক্ট ID-তে **নির্দিষ্ট করা**। অন্য নামের প্রোজেক্ট ব্যবহার করলে সার্ভার ও ফ্রন্টএন্ড দুটোই অস্বীকার করবে।
2. বাঁ মেনু **Build → Authentication → Get started**।
3. **Sign-in method** ট্যাবে **Google** → **Enable** → Support email দিন → **Save**।

✅ **যাচাই:** Sign-in method তালিকায় Google-এর পাশে "Enabled" দেখাচ্ছে।

---

## ধাপ ২ — Firestore তৈরি ও নিরাপত্তা-নিয়ম ডিপ্লয়

### ২.১ Firestore তৈরি
**Build → Firestore Database → Create database** → **Production mode** → লোকেশন বেছে নিন (পরে বদলানো যায় না; আপনার ইউজারের কাছের অঞ্চল নিন) → **Enable**।

### ২.২ Rules ও Index ডিপ্লয় (আপনার কম্পিউটারে, একবার)
```bash
npm install -g firebase-tools
firebase login
firebase use prime-tube-bd
firebase deploy --only firestore:rules,firestore:indexes
```
- `firestore.rules`: ব্রাউজার থেকে সরাসরি ডেটাবেস পড়া/লেখা **সম্পূর্ণ বন্ধ** (সব অ্যাক্সেস সার্ভার-ফাংশনের মাধ্যমে)।
- `firestore.indexes.json`: কুয়েরির জন্য দরকারি Index। এটি না দিলে কিছু পেজে "The query requires an index" এরর আসবে।
- Index তৈরি হতে কয়েক মিনিট লাগতে পারে (Console → Firestore → Indexes-এ "Building" → "Enabled")।

### ২.৩ TTL পলিসি (রেট-লিমিটের পুরোনো ডেটা নিজে মোছার জন্য)
**Firestore → TTL (বা Data → ⋮ → TTL policies) → Create policy:**
- Collection group: `rateLimits`
- Timestamp field: `expireAt`

> কালেকশনটি প্রথম অনুরোধের পর নিজে তৈরি হয়। না দেখা গেলে পরে যোগ করুন; না করলেও সাইট চলবে, শুধু পুরোনো ডকুমেন্ট জমতে থাকবে।

✅ **যাচাই:** Console → Firestore → **Rules** ট্যাবে আমাদের নিয়ম দেখাচ্ছে (`allow … if false` ধাঁচের) এবং **Indexes** ট্যাবে Index-গুলো "Enabled"।

---

## ধাপ ৩ — কনফিগ মান সংগ্রহ

### ৩.১ Web app কনফিগ (ব্রাউজারের জন্য — গোপন নয়)
1. ⚙️ **Project settings → General → Your apps → Add app → Web (`</>`)** (আগে থেকে থাকলে সেটি খুলুন)।
2. App nickname দিন, **Firebase Hosting সেটআপ করবেন না** → Register।
3. **SDK setup and configuration → Config** থেকে ৫টি মান নোট করুন:

| Firebase-এর নাম | Netlify ভ্যারিয়েবল |
|---|---|
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` (`prime-tube-bd.firebaseapp.com`) |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` (**অবশ্যই** `prime-tube-bd`) |
| `appId` | `VITE_FIREBASE_APP_ID` |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |

### ৩.২ Service Account (সার্ভারের জন্য — **অতি গোপন** 🔒)
1. ⚙️ **Project settings → Service accounts → Generate new private key → Generate key** → একটি `.json` ফাইল নামবে।
2. ফাইলটি টেক্সট এডিটরে খুলে **পুরো লেখাটি** কপি করবেন (সুন্দর করে সাজানো থাকলেও চলবে; কোড JSON হিসেবে পড়ে)।
   - Base64 করবেন না; হুবহু JSON-ই দিতে হবে।
   - সাইজ সর্বোচ্চ ৩২ KB, আর `project_id` অবশ্যই `prime-tube-bd`।
3. Netlify-তে বসানোর পর **ডাউনলোড করা ফাইলটি মুছে ফেলুন** এবং কোথাও সেভ রাখবেন না।

✅ **যাচাই:** ৫টি Web মান ও Service Account JSON হাতে আছে।

---

## ধাপ ৪ — কোড GitHub-এ তোলা

> Admin ও Android দুটি **আলাদা রেপো**। এই ধাপ শুধু Admin-এর জন্য।

```bash
cd prime-tube-admin
git init
git add .
git commit -m "Prime Tube Admin"
git branch -M main
git remote add origin https://github.com/<আপনার-ইউজার>/<admin-repo>.git
git push -u origin main
```
- `.env`, `node_modules`, `dist` আগে থেকেই `.gitignore`-এ আছে; নিশ্চিত হতে `git status` দেখুন।
- রেপো **Private** রাখুন।

---

## ধাপ ৫ — Netlify-তে সাইট ও Environment variables

### ৫.১ সাইট তৈরি
**Netlify → Add new project → Import an existing project → GitHub** → Admin রেপো বেছে নিন।
`netlify.toml` থেকে এগুলো নিজে ঠিক হবে (বদলাবেন না):

| সেটিং | মান |
|---|---|
| Build command | `npm run build` |
| Publish directory | `dist` |
| Functions directory | `netlify/functions` |
| Node version | `22` |

প্রথম ডিপ্লয়ের আগে **Deploy** চাপবেন না। আগে ৫.২ করুন (নয়তো "ভ্যারিয়েবল ছাড়া বিল্ড" হবে)।

### ৫.২ Environment variables
**Project configuration → Environment variables → Add a variable → Add a single variable.**
প্রতিটির Scope: **All scopes** / Contexts: **সব**।

#### ক) বাধ্যতামূলক
| নাম | মান | গোপন? |
|---|---|---|
| `VITE_FIREBASE_API_KEY` | ধাপ ৩.১ | না (পাবলিক) |
| `VITE_FIREBASE_AUTH_DOMAIN` | `prime-tube-bd.firebaseapp.com` | না |
| `VITE_FIREBASE_PROJECT_ID` | `prime-tube-bd` | না |
| `VITE_FIREBASE_APP_ID` | ধাপ ৩.১ | না |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | ধাপ ৩.১ | না |
| `FIREBASE_PROJECT_ID` | `prime-tube-bd` | না |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | ধাপ ৩.২-এর পুরো JSON | **হ্যাঁ — "Contains secret values" চিহ্ন দিন** 🔒 |
| `ADMIN_UID_ALLOWLIST` | (ঐচ্ছিক, প্রস্তাবিত) ধাপ ৭-এ পাওয়া আপনার UID | না |
| `ADMIN_EMAIL_ALLOWLIST` | (ঐচ্ছিক) বাড়তি সুপার-অ্যাডমিনের Google ইমেইল, কমা দিয়ে। `primemonir45@gmail.com` **কোডে আগে থেকেই আছে** | না |

> ⚠️ `VITE_` দিয়ে শুরু হওয়া মান **বিল্ডের সময়** কোডে ঢোকে। মান বদলালে বা পরে যোগ করলে অবশ্যই **নতুন ডিপ্লয়** (Clear cache) লাগবে।
> ⚠️ সার্ভার-গোপন মান (`FIREBASE_SERVICE_ACCOUNT_JSON`, `AI_*_KEY`) কখনো `VITE_` নামে রাখবেন না; তাহলে সবাই ব্রাউজারে দেখতে পাবে।

#### খ) Prime Tube অ্যাপ জোড়ার সময় (ধাপ ৯)
| নাম | শুরুতে | পরে |
|---|---|---|
| `ANDROID_INGESTION_ENABLED` | `false` | অ্যাপ জোড়ার ধাপে `true` |
| `ANDROID_APP_CHECK_REQUIRED` | `true` | `true` (বদলাবেন না) |
| `ANDROID_FIREBASE_APP_ID` | খালি | Firebase **Android** app ID (`1:…:android:…`) |
| `FCM_DISPATCH_ENABLED` | `false` | পুশ যাচাইয়ের পর `true` |

#### গ) ঐচ্ছিক — ডিফল্টে **বন্ধ**, দরকার না হলে যোগই করবেন না
| নাম | কাজ |
|---|---|
| `AI_PROVIDER` | `openai`, `anthropic` বা `google` |
| `AI_MODEL`, `AI_API_KEY` 🔒 | মডেল ও প্রোভাইডারের কী |
| `AI_GENERATION_ENABLED`, `AI_DATA_PROCESSING_APPROVED` | দুটোই `true` না হলে AI চলে না (গোপনীয়তা-অনুমোদনের পর) |
| `AI_MAX_DAILY_REQUESTS`, `AI_MAX_GLOBAL_DAILY_REQUESTS` | দৈনিক সীমা (ডিফল্ট ২০ / ১০০) |
| `AI_EMBEDDINGS_ENABLED`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_API_KEY` 🔒 | সেমান্টিক সার্চ |
| `AUTOMATION_SCHEDULER_ENABLED`, `AUTOMATION_WORKER_ENABLED` | অটোমেশন (শুধু dry-run কিউ) |

### ৫.৩ ডিপ্লয়
**Deploys → Trigger deploy → Deploy site** (বা আগে একবার ডিপ্লয় হয়ে থাকলে **Clear cache and deploy site**)।

> **বিল্ড "Secrets scanning found secrets" বলে ফেল করলে:** `netlify.toml`-এ পাবলিক Firebase ভ্যারিয়েবলগুলো আগে থেকেই ছাড় দেওয়া আছে। তবুও Netlify-র "smart detection" Firebase Web API key (`AIza…`) ধরলে: Environment variables-এ `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES` নামে একটি ভ্যারিয়েবল বানিয়ে মানে ওই API key দিন। (Firebase Web key ব্রাউজারে থাকার জন্যই তৈরি।) **কখনোই** `FIREBASE_SERVICE_ACCOUNT_JSON` ছাড় দেবেন না, আর পুরো স্ক্যান বন্ধ (`SECRETS_SCAN_ENABLED=false`) করবেন না।

✅ **যাচাই:** Deploy log-এর সব ধাপ (Initializing → Post-processing) "Complete"। সাইট খুললে লগইন স্ক্রিন (**Prime Tube Admin — Sign in with Google**) আসে। যদি "Firebase setup required" আসে, তাহলে সেখানে লেখা ভ্যারিয়েবলগুলো যোগ করে আবার ডিপ্লয় করুন।

---

## ধাপ ৬ — Authorized domain

Firebase Console → **Authentication → Settings → Authorized domains → Add domain**:
- `আপনার-সাইট.netlify.app` (যেমন `primetubedash.netlify.app`)
- কাস্টম ডোমেইন পরে লাগালে সেটিও।

> না যোগ করলে Google লগইন পপআপে `auth/unauthorized-domain` আসবে।

---

## ধাপ ৭ — প্রথম অ্যাডমিন

### দ্রুত পথ: `primemonir45@gmail.com` (কোডে বিল্ট-ইন সুপার অ্যাডমিন)
1. সাইটে গিয়ে **Sign in with Google** → `primemonir45@gmail.com` দিয়ে ঢুকুন।
2. সরাসরি Dashboard খুলবে; রোল **`super_admin`**। অতিরিক্ত ভ্যারিয়েবল লাগে না।

**কড়া শর্ত (সার্ভার যাচাই করে):** ইমেইল অবশ্যই (১) Google দিয়ে সাইন-ইন করা, (২) Google-যাচাইকৃত (`email_verified`), (৩) হুবহু মিলতে হবে (বড়/ছোট হাতের অক্ষর গণ্য নয়, কিন্তু `prime.monir45@…` বা `…@gmail.com.evil.com` চলবে না)। পাসওয়ার্ড/অন্য প্রোভাইডারে হবে না।

### নিরাপদ পথ: UID (দীর্ঘমেয়াদে প্রস্তাবিত)
ইমেইল বদলে যেতে বা অ্যাকাউন্ট হাতছাড়া হতে পারে; UID স্থির। তাই দ্রুত পথে ঢোকার পর UID-ও বসিয়ে রাখুন:
1. Firebase Console → **Authentication → Users** → আপনার ইমেইলের সারির **User UID** কপি করুন।
2. Netlify → Environment variables → `ADMIN_UID_ALLOWLIST` = ওই UID (একাধিক হলে কমা দিয়ে; অনুমোদিত অক্ষর `A–Z a–z 0–9 : _ -`, সর্বোচ্চ ১২৮)।
3. **Clear cache and deploy site**।

> কোডের বিল্ট-ইন ইমেইল সরাতে চাইলে `netlify/functions/lib/security-policy.js`-এর `BUILT_IN_SUPER_ADMIN_EMAILS` তালিকা বদলান (এটি ঘোষিতভাবে সরল তালিকা)। কাউকে অ্যাডমিন থেকে বন্ধ করতে Administrators পেজে তার অ্যাকাউন্ট **disable** করুন; disable করা রেকর্ড যেকোনো allowlist-এর চেয়ে শক্তিশালী।

✅ **যাচাই:** Dashboard খোলে, সাইডবারের নিচে আপনার ইমেইল ও রোল **`super_admin`** দেখায়।

### অন্য অ্যাডমিন যোগ
সাইটের **Administrators** পেজ থেকে। রোল (বড় থেকে ছোট): `super_admin › admin › operator › support › viewer`। প্রতিটি অ্যাকশনের অনুমতি **সার্ভারে** যাচাই হয়।
> `ADMIN_UID_ALLOWLIST`-এর UID ও বিল্ট-ইন/`ADMIN_EMAIL_ALLOWLIST`-এর ইমেইল সবসময় `super_admin` — এগুলো জরুরি অবস্থার "চাবি"। মাত্র ১–২টি রাখুন।

---

## ধাপ ৮ — লাইভ যাচাই (ফোনেও)

| পরীক্ষা | প্রত্যাশিত ফল |
|---|---|
| সাইট খোলা | লগইন স্ক্রিন, কালো পর্দা নয় |
| Google লগইন | Dashboard খোলে |
| ☰ মেনু (ফোনে) | ৩১টি পেজের তালিকা, বেছে নিলে মেনু বন্ধ |
| Users / Devices | কার্ড বা টেবিল (ডেটা না থাকলে "খালি", কোনো নকল ডেটা নয়) |
| Dashboard-এর ডান-উপরে ব্যাজ | সবুজ বিন্দু + `NNms` |
| থিম বদল (🌙/☀️) | দুটোতেই লেখা পড়া যায়, রিলোডে থেকে যায় |
| ব্রাউজার Console (F12) | লাল CSP/JS এরর নেই |

---

## ধাপ ৯ — Prime Tube অ্যাপের সাথে সংযোগ

> **আগের সব ধাপ কাজ করার পরে** করবেন।

### ৯.১ Firebase-এ Android অ্যাপ
Project settings → Your apps → **Add app → Android**:
- Package name: `app.primetube` (অপরিবর্তনীয়)
- SHA-1 ও SHA-256: আপনার **আসল release keystore** থেকে —
  ```bash
  keytool -list -v -keystore <release.keystore> -alias <alias>
  ```
  > ⚠️ নতুন keystore বানাবেন না; তাহলে আপডেট ও OTA ভেঙে যাবে।
- তৈরি হওয়া **App ID** (`1:…:android:…`) → Netlify-র `ANDROID_FIREBASE_APP_ID`।

### ৯.২ App Check (Play Integrity)
Firebase → **App Check → Apps → আপনার Android অ্যাপ → Play Integrity → Register**। (Google Play Console-এ অ্যাপটি লিংক থাকতে হবে।)

### ৯.৩ Google Sign-In-এর Web client ID
Authentication → Sign-in method → Google → **Web SDK configuration → Web client ID** কপি করুন।

### ৯.৪ অ্যাপের বিল্ড কনফিগ
Android রেপোর `local.properties` (**commit করবেন না**) বা GitHub Secrets-এ:
```properties
primeTubeAdminBridgeEnabled=true
primeTubeAdminApiBaseUrl=https://আপনার-সাইট.netlify.app
primeTubeFirebaseApiKey=<Firebase Android API key>
primeTubeFirebaseAppId=1:<number>:android:<hash>
primeTubeFirebaseProjectId=prime-tube-bd
primeTubeFirebaseSenderId=<Sender ID>
primeTubeGoogleWebClientId=<Web client ID>
```

### ৯.৫ ⚠️ ডোমেইন allowlist (সবচেয়ে বেশি ভুল হয় এখানে)
Android কোডে একটি **নির্দিষ্ট হোস্ট** হার্ডকোড করা:
`app/src/github/java/io/github/aedev/flow/adminbridge/AdminBridgePolicy.kt` → `ALLOWED_HOST = "primetubedash.netlify.app"`

আপনার সাইটের হোস্ট (যেমন `primetubedash.netlify.app`) আলাদা হলে এই এক লাইন সেটিতে বদলান এবং `AdminBridgePolicy`-এর টেস্টও হালনাগাদ করুন। নইলে অ্যাপ কখনোই কানেক্ট করবে না।
কাস্টম ডোমেইন হলে `app/src/main/res/xml/network_security_config.xml`-এও ডোমেইনটি HTTPS-only তালিকায় যোগ করুন।

### ৯.৬ চালু করা
1. Netlify: `ANDROID_INGESTION_ENABLED=true` → **Redeploy**।
2. অ্যাপের **`githubRelease`** বিল্ড (release keystore দিয়ে সাইন করা) আসল ফোনে ইনস্টল করুন। **Debug/nightly/FOSS বিল্ডে সংযোগ চালু হয় না।**
3. অ্যাপে Google দিয়ে সাইন-ইন করে ডায়াগনস্টিক/পুশ কনসেন্ট দিন।
4. অ্যাডমিনে **Devices** পেজে ডিভাইস দেখা যাবে।

### ৯.৭ পুশ নোটিফিকেশন (ঐচ্ছিক)
ডিভাইস ও টোকেন যাচাইয়ের পর `FCM_DISPATCH_ENABLED=true` → Redeploy।

---

## 💻 লোকাল ডেভেলপমেন্ট (ঐচ্ছিক)
```bash
npm install                    # প্রথমবার package-lock.json তৈরি হবে → commit করুন
cp .env.example .env           # ভ্যারিয়েবল পূরণ
npx netlify-cli dev            # ফ্রন্টএন্ড + Functions: http://localhost:8888
npm test && npm run lint       # টেস্ট ও লিন্ট
npm run verify:phase5          # টেস্ট + লিন্ট + বিল্ড + রিলিজ গেট
```
ব্রাউজারে আসল UI পরীক্ষা (Firebase স্টাব করা): `npx playwright install chromium` → `npm run build:e2e` → `npm run test:e2e && npm run audit:contrast && npm run audit:mobile`।

---

## 🛠️ সমস্যা-সমাধান

| লক্ষণ | কারণ | সমাধান |
|---|---|---|
| সাইট পুরো কালো | (পুরোনো সংস্করণ) Firebase ভ্যারিয়েবল নেই | এই সংস্করণে আর হয় না; "Firebase setup required" আসবে |
| "**Firebase setup required**" | `VITE_FIREBASE_*` নেই/ভুল, বা সেট করার পর নতুন ডিপ্লয় হয়নি | স্ক্রিনে লেখা ভ্যারিয়েবল যোগ → **Clear cache and deploy** |
| "could not start" বার্তা | বিল্ড অসম্পূর্ণ/পুরোনো ক্যাশ | হার্ড রিফ্রেশ; সর্বশেষ ডিপ্লয় "Published" কি না দেখুন |
| Google পপআপে `auth/unauthorized-domain` | ডোমেইন Authorized domains-এ নেই | ধাপ ৬ |
| পপআপ ব্লক/CSP এরর (Console) | ব্রাউজার পপআপ ব্লক বা পুরোনো ক্যাশ | পপআপ অনুমতি দিন; Console-এ নাম দেখানো হোস্টটি জানান |
| লগইনের পর **Administrator access denied** | ইমেইল/UID তালিকায় নেই, ইমেইল Google-যাচাইকৃত নয়, অন্য প্রোভাইডারে ঢুকেছেন, বা ডিপ্লয় হয়নি | ধাপ ৭; `primemonir45@gmail.com` দিয়ে **Google বোতামে** ঢুকুন |
| "The server returned an invalid administrator session" | সার্ভার/ফ্রন্টএন্ড ভিন্ন প্রোজেক্ট বা Functions ডিপ্লয় হয়নি | `FIREBASE_PROJECT_ID` ও `VITE_FIREBASE_PROJECT_ID` দুটোই `prime-tube-bd`; Functions লগ দেখুন |
| API 500, `FIREBASE_SERVICE_ACCOUNT_JSON is not configured` | ভ্যারিয়েবল নেই | ধাপ ৩.২ + ৫.২ |
| `…is not valid JSON` | JSON কাটা/অতিরিক্ত অক্ষর/Base64 | ফাইলের পুরো লেখা হুবহু পেস্ট করুন |
| `FIREBASE_PROJECT_ID does not match…` | ভুল প্রোজেক্ট | `prime-tube-bd` দিন |
| বিল্ড ফেল: "Secrets scanning found secrets" | Netlify স্ক্যান বান্ডলে মান পেয়েছে | ধাপ ৫.৩-এর নোট |
| বিল্ড/ডিপ্লয় এরর: environment variables size | Functions-এর env মোট আকার সীমা ছাড়িয়েছে (Netlify-র সীমা আছে) | অপ্রয়োজনীয় (বিশেষত ঐচ্ছিক AI) ভ্যারিয়েবল সরান |
| কোনো পেজে "The query requires an index" | Index ডিপ্লয় হয়নি/তৈরি হচ্ছে | ধাপ ২.২, অপেক্ষা করুন |
| পেজে `403` | রোলে সেই অনুমতি নেই | Administrators পেজে রোল দেখুন |
| `429 Too many requests` | রেট-লিমিট | `Retry-After` সেকেন্ড পরে আবার |
| `503 Android integration is not enabled` | `ANDROID_INGESTION_ENABLED` বা `ANDROID_APP_CHECK_REQUIRED` `true` নয় | ধাপ ৯.৬ |
| `401` App Check/identity | Play Integrity অনিবন্ধিত, SHA ভুল, বা `ANDROID_FIREBASE_APP_ID`-তে **Web** ID | ধাপ ৯.১–৯.২; সাইডলোড করা APK-তে Play Integrity ব্যর্থ হতে পারে → Play internal testing দিয়ে যাচাই করুন |
| অ্যাপ থেকে কোনো রিকোয়েস্টই আসছে না | বিল্ড `githubRelease` নয়, bridge বন্ধ, বা `ALLOWED_HOST` মেলেনি | ধাপ ৯.৪–৯.৫ |

---

## 🔐 নিরাপত্তা চেকলিস্ট (ডিপ্লয়ের আগে/পরে)

- [ ] GitHub রেপো **Private**; কোনো `.env`/JSON/keystore commit হয়নি (`git log --all -- '*.json' '*.keystore'` দেখুন)
- [ ] `FIREBASE_SERVICE_ACCOUNT_JSON` Netlify-তে **secret** চিহ্নিত; ডাউনলোড করা ফাইল মুছে ফেলা
- [ ] Google অ্যাকাউন্টে **২-ধাপ যাচাই (2FA)** চালু (বিশেষত অ্যাডমিনদের)
- [ ] `ADMIN_UID_ALLOWLIST`-এ ১–২টির বেশি UID নয়
- [ ] Firestore rules ডিপ্লয়, ব্রাউজার থেকে সরাসরি অ্যাক্সেস বন্ধ
- [ ] `ANDROID_INGESTION_ENABLED`, `FCM_DISPATCH_ENABLED`, `AI_*` — যা ব্যবহার করছেন না সেগুলো `false`
- [ ] Firestore **PITR/ব্যাকআপ** চালু ([`docs/BACKUP-RESTORE-RUNBOOK.md`](docs/BACKUP-RESTORE-RUNBOOK.md))
- [ ] Release keystore পাসওয়ার্ড বদল (পুরোনোটি আগে কোথাও প্রকাশ হয়ে থাকলে) ও GitHub Secrets সেট
- [ ] সার্ভিস অ্যাকাউন্ট কী সন্দেহজনকভাবে প্রকাশ হলে: Firebase Console → Service accounts-এ **পুরোনো কী মুছে নতুন তৈরি** → Netlify-তে বদলে Redeploy

## 🔁 আপডেট ও রোলব্যাক
- **আপডেট:** কোড `git push` করলে Netlify নিজে ডিপ্লয় করে।
- **রোলব্যাক:** Netlify → **Deploys** → আগের কাজ-করা ডিপ্লয় → **Publish deploy**।
- ভ্যারিয়েবল বদলালে সবসময় নতুন ডিপ্লয় দিন (`VITE_*`-এর জন্য বাধ্যতামূলক)।

---

## 📚 আরও ডকুমেন্ট
| ফাইল | বিষয় |
|---|---|
| [`README.md`](README.md) | প্রকল্পের সারসংক্ষেপ ও কমান্ড |
| [`docs/ENVIRONMENT-AND-SETUP.md`](docs/ENVIRONMENT-AND-SETUP.md) | সব এনভায়রনমেন্ট ভ্যারিয়েবল (কোড থেকে তৈরি) |
| [`docs/API-INVENTORY.md`](docs/API-INVENTORY.md) | ৪৯টি এন্ডপয়েন্ট, অনুমতি, সীমা |
| [`docs/ADMIN-PAGE-INVENTORY.md`](docs/ADMIN-PAGE-INVENTORY.md) | ৩১টি পেজ |
| [`docs/OTA-FCM-LIFECYCLE.md`](docs/OTA-FCM-LIFECYCLE.md) | OTA ও FCM প্রবাহ |
| [`docs/BACKUP-RESTORE-RUNBOOK.md`](docs/BACKUP-RESTORE-RUNBOOK.md) | ব্যাকআপ/রিস্টোর |
| [`docs/KNOWN-LIMITATIONS.md`](docs/KNOWN-LIMITATIONS.md) | যা এখনো যাচাই হয়নি |
| [`docs/TEST-RESULTS.md`](docs/TEST-RESULTS.md) | টেস্টের আসল ফলাফল |
