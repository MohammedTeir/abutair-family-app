# Store readiness checklist

Status on 2026-12-05, end of Phase 4. ✅ done and checked here · 🟡 done in code, needs a device or account to confirm · ⬜ not done (needs the owner).

**Before Phase 5:** re-read the current App Store Review Guidelines and Google Play policies (rule 3). Nothing below has been checked against this month's versions yet.

## Accounts and identity
- ⬜ Apple Developer account (organization or individual) and Google Play Console account: owner
- ⬜ Confirm bundle ID `ps.abutair.family` (app.json)
- ✅ Family logo applied at all sizes from a 1254 px source (D19); notification icon drawn from it (D20)
- ⬜ Apple: request **Unlisted App distribution** (a private family app may be rejected as "not for the general public" otherwise)

## Policy items in the app
- ✅ In-app account deletion: Account → حذف الحساب, explains what is deleted and what the family registry keeps (API test covers it)
- ✅ No third-party social login, so Sign in with Apple is not required (phone number + rep approval; new device by one registry question, DESIGN D41–D43)
- ✅ No digital goods sold, so no IAP. Sponsorship amounts are records only; no money moves through the app
- ✅ Permissions asked only when needed: notifications after the first announcement is opened; microphone only when the person taps record for a voice message (D60); no location, contacts or camera (blocked in app.json on Android); photos only through the system picker
- ✅ Chat safety (Guideline 1.2): users report and block from a message; the high committee gets a push, reviews reports in Admin → بلاغات المحادثات, and can remove the message or block the sender (4 API tests)
- 🟡 Privacy labels: data collected = phone number, name, family relations, messages, **photos** (D46: account and memorial photos of men, announcement and chat images, aid document photos; user-chosen through the system picker, metadata removed, aid documents encrypted, deleted with the account) and health info only inside aid documents the head chooses to attach; **D49: financial info (an orphan's bank or e-wallet account), address (an orphan's detailed address) and photos of minors (orphans, optional), all entered by the orphans committee, encrypted, visible to the committees only**; no tracking, no ads, no analytics SDK. Fill in App Store Privacy and Play Data Safety from this list
- ⬜ **Privacy policy URL** (required by both stores; placeholder shown in the app today)
- ⬜ **Support URL / contact**

## Release pipeline (D44)
- ⬜ Owner ran `scripts/setup-release-secrets.sh` and backed up `~/abutair-release-keys` (USB + second place)
- ⬜ Repository variables `API_URL`, `D1_DATABASE_ID`, `KV_NAMESPACE_ID`; secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`
- ⬜ Optional: `GOOGLE_SERVICES_JSON_BASE64` for Android push (test on a device)
- ⬜ First run of the Release workflow watched end to end (never run yet)
- ⬜ In-app update (D45) tried on a real phone: install v1.0.0, publish v1.0.1, the prompt appears, download, Android's "allow installs from this app" prompt, install, the APK is gone afterwards
- ⬜ A Google Play build (Phase 5) is made **without** `EXPO_PUBLIC_SELF_UPDATE_URL` (no self-update, no `REQUEST_INSTALL_PACKAGES`)
- ✅ Workflows pinned to commit hashes; no secrets in the repo; the API deploy never replaces an existing `ID_ENC_KEY`

## Backend (Cloudflare)
- ⬜ Cloudflare account, Workers Paid plan (Durable Objects), D1 database, KV namespace: owner
- ⬜ Secrets set with `wrangler secret put` (`JWT_SECRET`, `ID_ENC_KEY`). Never through chat
- ⬜ Brief the branch reps: call each new number before approving; use «السماح بجهاز جديد» only after a call to the registered number (DESIGN D42)
- ✅ HTTPS only in production; secure headers; rate limits on sign-up, question login (24-hour lock) and join
- ⬜ Back up the encryption key `ID_ENC_KEY` somewhere safe offline: losing it makes stored ID numbers unreadable

## Quality
- ✅ API: 29 tests (auth, every role, census rules, encryption, chat, moderation, deletion, CSV injection); shared rules: 24 tests
- ✅ App: typecheck, lint, 14 unit tests (token storage, refresh, offline queue, inline errors, badges, RTL/stability rules)
- ✅ All 47 screen states rendered RTL in a browser (phone, tablet, light, dark) and checked by script: RTL document, no left-aligned Arabic, no overflow, 0 console errors (`design/screens/`)
- ✅ No secret values in the built JavaScript; `.dev.vars` git-ignored
- 🟡 Maestro flows written and syntax-checked (`apps/mobile/.maestro`); **not run**: needs an emulator or phone
- ⬜ Run on a real Android phone (preview APK) and an iPhone (TestFlight): RTL headers, push, Keychain, share sheet, TalkBack/VoiceOver
- ⬜ Sentry DSN (optional) for crash reports

## Data
- ⬜ PostgreSQL import script: owner shares the **schema only** plus a few fake rows; the real import is run by the owner
- ⬜ Remove nothing from production by hand; the seed file is local only
- ⬜ Photos (D46): on a real phone, pick a photo from the system picker (no permission prompt on Android 13+; the photos prompt text on older Android and iOS), check the uploaded file has no GPS (download it from the bucket and run `exiftool`), check a woman's linked account has no photo button, report an announcement image and remove it; on an Android 12 (or older) phone, check whether picking a photo shows a storage permission prompt (expected: no)
