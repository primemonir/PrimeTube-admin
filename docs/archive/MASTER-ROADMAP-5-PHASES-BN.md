# PRIME TUBE — Master Roadmap (৫টি প্রধান Phase)

এই নথিই বর্তমান পাঁচ-Phase master sequence। Repository-তে থাকা পুরোনো সাত-ধাপের roadmap ও `Phase 5/6/7` নামের কিছু নথি historical implementation workstream হিসেবে থাকবে; সেগুলো বর্তমান master Phase numbering-কে override করে না।

## Phase 1 — Architecture, Full Audit & Security Foundation

- Android ও Admin architecture audit, modular foundation, security model, Firebase/Netlify structure এবং default-deny data access.
- Existing Android identity, FOSS boundary এবং signing identity সংরক্ষণ.

## Phase 2 — Premium Admin Experience

- Responsive desktop/tablet/mobile Admin Control Center, premium visual system, dark/light theme, navigation, reusable workflows, accessibility ও UX polish.

## Phase 3 — AI, Personal Assistant, Bots & Automation

- Knowledge retrieval, AI assistant, governed recommendations, approval workflows, automation drafts, quotas, audit এবং side-effect safety.

## Phase 4 — Android, Remote Operations & Intelligence

- Android/Admin integration, consent, device identity, Remote Config, command acknowledgement, FCM lifecycle, OTA validation ও diagnostics.
- Phase 4 source foundation তৈরি হয়েছে; external Firebase/Netlify, signing secret rotation, CI এবং physical-device gates final verification-এর সময় পুনরায় পরীক্ষা হবে.

## Phase 5 — Final Hardening & Production Readiness

- Phase 1–4-এর complete regression audit.
- Security, privacy, dependency supply-chain, performance, reliability, backup/restore, monitoring, CI/CD, browser/device compatibility ও release engineering.
- Production deployment, live smoke test, staged rollout এবং rollback rehearsal.

## Non-negotiable release policy

- Source code উপস্থিত থাকা মানেই integration complete নয়.
- CI YAML parse হওয়া মানেই GitHub Actions pass নয়.
- Kotlin syntax parse হওয়া মানেই Android compile নয়.
- FCM provider acceptance মানেই device delivery নয়; authenticated device receipt লাগবে.
- OTA metadata বা hash field থাকা মানেই signed APK verify হয়েছে নয়.
- Firebase/Netlify config, secrets, Play Integrity, real device, backup/restore ও deployment evidence ছাড়া Production Ready ঘোষণা করা যাবে না.
- Android `applicationId` `app.primetube`, `namespace` `io.github.aedev.flow`, FOSS Firebase-free boundary এবং original signing certificate অপরিবর্তিত রাখতে হবে.
