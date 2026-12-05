# DESIGN.md — تطبيق عائلة أبو طير

> Status: Phase 1 draft, awaiting owner approval. Every product and design decision lives here.

## 1. Product

**What it is.** A private app for the Abu Tair family in Gaza (700+ households): family announcements, chat, and a full family registry (branches → households → people), including marriages (polygamy), widows, orphans, their providers (المعيل) and sponsors (الكافل).

**One surface: the mobile app** (Android + iOS, one Expo codebase). Everything, including all admin work (census, orphans, sponsorships, approvals, audit, export), lives inside the app. **No web admin panel** (owner decision D13). Tablets get a two-pane layout for admin screens.

**Core actions.**
- Members: read the latest family announcements (Home opens on them, zero taps) and open the family chat (one tap).
- Committee: see the census (الحصر) and unsponsored orphans (one tap from Home on a "لوحة الحصر" card).

### Decisions taken in Phase 0 (owner accepted the defaults; owner can override)
| # | Decision | Why |
|---|---|---|
| D1 | Arabic only, RTL, at launch | Audience is Arabic speaking |
| D2 | Join with phone number + approval by a committee member or branch rep (or an invite code). *No SMS since D41: the rep calls the number before approving; a new device answers one registry question (D43)* | Private family data; no open sign-up |
| D3 | Account wall before content | Required: all content is private to the family. Onboarding explains why |
| D4 | Polygamy: one household per husband, one "بيت" per wife with her children inside it. If the husband dies, each widow's بيت becomes its own household headed by her | Matches how families count households and aid |
| D5 | Orphan = father deceased and age < 18. "Lost mother only" and "lost both parents" are flagged separately | Common local definition. The rule is configurable |
| D6 | National ID number: optional, encrypted at field level, visible to admins only, hidden behind a tap | Needed by sponsoring organisations; high risk if leaked |
| D7 | No precise location: no GPS, no street addresses, no house numbers. **Also changed 2026-12-05:** a nearby public landmark may be recorded, see D40. **Changed 2026-12-05 (owner approved with the elagha.net ideas):** a household may record a *coarse area* only (governorate + optional neighbourhood or camp name, max 40 characters) for displacement and aid, see D23. **Changed 2026-12-05 by D49 (owner decision):** the orphan file may hold the detailed current and original address, encrypted and readable by the orphans committee and the high committee only | Safety in a conflict zone; aid still needs to know roughly where people are |
| D8 | Branch reps can see and edit their own branch only. The high committee sees all branches | Least privilege |
| D9 | No payments in the app. Sponsorships and contributions are records only | Payment rails from Gaza are complicated; this avoids IAP issues |
| D10 | Existing PostgreSQL database will be imported later with a script (Postgres → D1 transform), run by the owner against production. Real data never passes through chat or dev machines | Privacy (rules 2 and 5) |
| D11 | Chat: family announcement channel, groups, 1:1, with report + block | Store UGC rules (Apple 1.2, Play UGC policy) |
| D13 | No web admin panel: all admin work is in the app | Owner decision |
| D14 | Backend entirely on Cloudflare: Workers + Hono + Zod, D1 (Drizzle), Durable Objects for realtime chat, R2 for photos, KV for cache, Workers rate limiting | Owner request; it fits: data is small (~5k people), chat fits Durable Objects WebSockets, low cost |
| D15 | Custom hand-drawn icon set (no icon library) | Owner request; distinct identity |
| D16 | ~~No photos in v1~~ **Reversed by D46** (men's photos only; no camera permission, system picker only). **Extended by D49:** orphan photos for the committees only, encrypted, boys only | Photos of minors and widows are the most sensitive data in the app; v1 ships without them. Adding them later needs: R2 private bucket, signed URLs, consent wording, and new privacy labels |
| D17 | Nested stacks (admin, account) use one shared header with an explicit back button | Found in Phase 4 screenshots: the parent stack printed the folder name ("admin") above the Arabic title |
| D19 | The family's own logo is the app icon, splash and welcome mark, used unchanged | Owner request. Source 1254 px (2026-12-05); the white outside the gold ring is cut away to transparency by a circle fit, nothing inside is redrawn or recoloured. Icon and Android adaptive background are white to match the logo's own white disc (`design/tools/logo-assets.py`) |
| D20 | Notification icon: the two figures whose raised arms form a roof, taken from the centre of the logo (option B, chosen 2026-12-05) | Android needs a one-colour shape readable at 24 dp; the full emblem and a handshake were tried and became blobs at that size. Source `design/notification/b-family-roof.svg`, render with `design/tools/notification-icon.mjs` |
| D18 | Export runs on the phone (CSV → share sheet), never by email or a server link | No web admin (D13); the file is deleted from the app cache after sharing; national ID numbers are never exported |
| D12 | Built for weak networks: cached content readable offline, queued writes, a data-saver mode, images loaded on tap in data-saver | Intermittent power and internet |

| D21 | Interactive family tree `/tree/[id]`: ancestors by father (up to 10), mother, spouses with marriage status, children, siblings. Tap a name to re-centre. **Names and vital status only** (no dates, IDs, notes), plus the man's own photo since D46, so every active member may browse it | The tree is the family's shared identity; names are already visible in the directory |
| D22 | «في الذاكرة» `/memorial`: deceased and martyrs, filter and search, newest first. «في مثل هذا اليوم»: death anniversaries by **Gregorian** month and day (dates are stored Gregorian), shown as a home card and on the memorial page. **No daily push**: with many martyrs it would notify every day | Remembrance without notification fatigue. A Hijri anniversary would need Hijri dates in the registry: open item |
| D23 | Displacement and needs per household (`household_status`): governorate, optional short area name, living status (home, with relatives, shelter, tent, abroad), needs (food, water, medicine, treatment, tent, clothes, money), short note. Edited by the head of household, the branch rep (own branch) or the high committee; read by the household, committees and branch rep (own branch). Never shown to other members. Every update and every dashboard view is audited. Dashboard `/admin/needs`, CSV export `kind=needs` | The committee needs to route aid; members should not see who is in a tent |
| D24 | Achievements on `persons`: education level (diploma → PhD) and major, Quran hafiz, tawjihi year and average (stored ×10). Entered by the rep, or requested by the head (change request `achievement`, approved by the rep). «فخر العائلة» `/pride` lists hafiz, degrees and **tawjihi averages of 90 and above only**; lower averages are stored but never listed | Celebrates without shaming anyone's grades |
| D25 | «أرقام العائلة» on the family tab: branches, households, living blood members, in-laws, martyrs, hafiz. Aggregates only, cached 10 minutes. Text under it says the numbers are what the registry holds so far | Honest counts; never invented |
| D26 | «تاريخ العائلة» `/history`: one long text, empty state until written. **Changed 2026-12-05 by the owner: written by all admin roles** (branch rep, orphans committee, high committee). Each save is kept in `app_text_revisions` with its author, a save over a newer version is refused (409) so two admins cannot overwrite each other silently, and every save is audited. The app never seeds or drafts it (rule 1) | History must come from the family, not from us |
| D27 | New announcement kinds: مولود (birth), خطوبة (engagement), تخرّج وتفوّق (graduation, tawjihi). They take congratulations like weddings. Home filter chips added | Matches how the family shares news |
| D28 | Still excluded from the elagha.net ideas: a prisoners registry, public photo galleries (D46 photos are private to members, never a gallery), a public WhatsApp link, ads | Safety (detainee lists are dangerous), D46 private photos only, privacy, no ads |
| D30 | **Health and vulnerability** (`person_health`, owner approved 2026-12-05 «نفذ كل الافكار»): chronic illness, disability, war injury (short labels, max 60 characters, no diagnoses or medicine names), pregnancy (women only, checked on the server). Read by committees and the branch rep (own branch) and by the head of that household; **every admin read is audited**, and the person screen loads it only on an explicit tap so browsing does not create audit noise. Written by the rep (own branch) or high committee; the audit log records that it changed, never the values. Exported only as a count per household (`healthCases`), never as text | Aid needs to know who is vulnerable; health is the most sensitive data after IDs |
| D31 | **Household profile** (`household_profile`): primary and secondary phone, origin area before the war (coarse, ≤40 characters), country if abroad, war damage (none, minor, partial, total). Edited by the head or the rep. **Priority 1–5** (1 = most urgent) and **admin notes** are admin-only and never sent to the household. The app suggests a priority from a **written rule** (`PRIORITY_RULES` in `packages/shared/src/rules.ts`: orphans 3, widow 2, tent or shelter 2, displaced 1, total damage 2, partial 1, health 1 each up to 2, pregnancy 1, two or more children under 6: 1, eight or more members: 1; 7+ → 1, 5–6 → 2, 3–4 → 3, 1–2 → 4, 0 → 5). The rep confirms or changes it; nothing acts on the suggestion alone | The legacy system had a manual priority with no rule; a written rule is explainable and fair. Phones and, since D40, a nearby landmark |
| D32 | **Aid distribution** (`aid_campaigns`, `aid_recipients`): a campaign has a title, kind (food, cash, medical, school, clothes, hygiene, other), date, place name, notes and a branch (or the whole family). Households are added by list or by filter (branch, governorate, living status, need, max priority); the filter can never leave the campaign's branch. Each recipient is pending, received or absent, with who marked it and when. A **branch campaign** belongs to its rep and the high committee; a **family-wide campaign** to the high committee, and each rep sees and marks only their branch's households in it. Closing a campaign freezes it. Report per campaign: counts on screen, CSV for the high committee | Replaces the legacy «كوبونات الدعم» with branch scoping the legacy system lacked |
| D33 | **Children by age band** on the needs dashboard (under 2, 2–5, 6–10, 11–15, from birth dates; follows the active filter) and pregnancies recorded. **Completeness report** `/admin/completeness`: households missing a phone, a living status, birth dates, or holding imported data that needs review | Milk, nappies and school supplies are planned by age; reps need a call list |
| D34 | **Aid requests** (`aid_requests`) from the head of household: financial, medical, damage, with a description (10–1000 characters; since D46 up to 3 encrypted document photos). At most 3 pending per household. The rep of that branch (or high committee) approves, rejects or marks done, with a reply; the head gets an in-app notification. Request texts are shown to the head only, not to other household members | The legacy system had requests; texts can be personal |
| D35 | **In-app notifications** (`notifications`) and **targeted notifications**: to the whole family (high committee), a branch, chosen households, a campaign's households, or a filter. A rep can only reach their own branch. The **lock-screen push is always generic** («إشعار جديد من العائلة»); the text is shown only inside the app after sign-in. Bell with an unread count in the Home header; the inbox keeps the last 50. Deleting an account deletes its notifications | Aid timing must reach the right families without revealing on a lock screen who receives aid |
| D36 | **Printable family file** (PDF): built on the phone with `expo-print` from `/admin/households/:id/file` (audited), shared with the share sheet, then the file is deleted. High committee only, marked «سري», with signature and stamp lines. Every value is HTML-escaped | Donors ask for a signed file; it holds health data, so the narrowest role |
| D37 | **Export with chosen columns** (`/admin/export?kind=households&cols=…`): 16 columns including phones, priority, damage, needs, health count, admin notes. Still CSV with a BOM (Excel opens it with Arabic intact), still high committee only and logged; the screen warns when sensitive columns are chosen. Campaign report `kind=campaign&id=` | The committee asked for Excel; a true .xlsx library is not worth its size when CSV opens in Excel |
| D38 | **Legacy import flags**: `needs_review` on `household_profile` and `person_health`. The import sets it on every boolean that came from the legacy Excel import, because that import read the text «لا» as true (`docs/legacy-system-analysis.md` §10.5). The app shows «تحتاج تأكيدًا» until a rep saves the record | Bad legacy data must not silently drive priorities |
| D39 | New icons: parcel (aid distribution, with a tatreez diamond), health (heart with a care cross), flag (priority), print, checklist (completeness), inbox. 59 icons in total | Same hand-drawn set |
| D40 | **«أقرب معلم» added (owner decision 2026-12-05, reverses part of D7):** `household_profile.landmark`, optional, max 60 characters, a nearby public landmark only (mosque, school, roundabout). The form says no house number and no phone location; GPS is still never collected. Same visibility as the phones: the household, the branch rep (own branch), committees. Never shown to other members. In the family file and as an optional export column. The legacy `landmarkNear` is imported into it | The owner needs it to reach families on the ground; the risk is limited by the role scope and the length cap |
| D41 | **Login without SMS (owner decision 2026-12-05: SMS costs money). Changes D2.** (1) **Sign-up:** phone number only, no code. It creates a *pending* account that can read nothing. The branch rep sees the number on the join request and **calls it** before approving. Phone numbers are unique among active accounts only (partial unique index), so someone who types another person's number cannot block the real owner; approving a request whose number already has an active account is refused. (2) **New device or after logout:** a **one-time login code**: 8 characters with no look-alike letters (`ABCD-2345`), single use, only its hash stored, 5 failures lock the number for 15 minutes, the same error for unknown numbers and wrong codes. It comes from the user's own signed-in phone (Account → «الدخول من جهاز جديد», valid 15 minutes) or from the branch rep (valid 60 minutes, read out in a call to the registered number). A rep issues codes only for members and heads of their own branch; the high committee for anyone. Every issue and use is audited. Blocking a user deletes their codes. (3) **Sessions last 180 days** and slide (rotation and reuse detection unchanged), because logging in again now needs a person. (4) **Registry questions at join**, chosen from data that exists (birth year, mother's first name, spouse's first name, number of living children; at most 3). Optional. Names are compared after normalization (hamza, ة/ه, ى/ي, diacritics, «ال»). The requester is **never told** whether an answer was right; only the score is stored, and only the rep sees it («أجاب صحيحًا 2 من 3»). After 3 scored requests a day for the same person, more requests are accepted without a score, so the real person is never locked out. (5) Twilio is removed; nothing paid is left in login | Free. The rep's call replaces the SMS as the proof of the phone. The questions are a hint, not a login: answers are known within the family, and a login built on them would repeat the legacy passwordless flaw. **Remaining risk:** the phone is proven only by the rep's call, and a stolen unlocked phone with the app open is a signed-in account (as before) |
| D42 | **Login on a new device by registry questions only, no code (owner decision 2026-12-05: "بدنا الدخول سهل يعرض اسئلة فقط"). Replaces part (2) of D41; sign-up and rep approval (D41 part 1) stay.** A number that already has an active account opens one fixed form, the same for everyone: last 4 digits of the national ID, birth date (day/month/year), mother's first name, spouse's first name. The server checks only the facts it has on record. **All must be right**, at least 3 facts must exist, and **the ID digits are required**: mother and spouse names show in the family tree to every member, and relatives know birth dates, so without an ID on record the account uses the fallback. The answer never says which one was wrong, and it is the same for unknown numbers. **3 wrong submissions lock the number for 24 hours.** **Admin roles never log in by questions.** Every question login is audited and posts «دخول من جهاز جديد» to the account's inbox, with a generic push to its other devices. If it was not the owner, the rep (same permission as the grant) taps **«إيقاف الدخول على كل الأجهزة»**: every session is revoked (an open access token still works up to 15 minutes) and question login stops for that number until the rep allows a new device after calling the owner. **Fallback, without any code:** the rep (members and heads of own branch) or the high committee (anyone, including admins) taps «السماح بجهاز جديد» after calling the number. For 30 minutes, the next sign-in with that number gets in once with no questions. This also lifts a lock. It is used by accounts with no national ID or too little data, accounts with no registry person (joined by invite), locked numbers and admins. Anyone who knows a number can lock its question login for 24 hours with 3 wrong tries; the grant is the way out | The owner wants the easiest login. The owner was told the risk (D41 and before): relatives know most answers. The national ID digits are the one fact relatives rarely know; all-or-nothing scoring, the 24-hour lock, the inbox notice and keeping admins off questions limit the damage. **The one default the owner can reverse:** admins use «السماح بجهاز جديد» from the high committee instead of questions |
| D43 | **One random question instead of four, and a date picker (owner decision 2026-12-05: "سؤال واحد فقط من الاربعة عشوائي + اعمل للتاريخ picker"). Replaces the form and the "all of them, ID required, at least 3" rule of D42; everything else in D42 stays (admins never, 3 failures → 24 h, generic error, inbox notice, «السماح بجهاز جديد», «إيقاف الدخول»).** The server draws **one** question from the facts on record (ID last 4, birth date, mother's first name, spouse's first name) with a cryptographic random draw and **stores it on the account** (`users.login_question`). The same question comes back on every visit and after every failure, until a successful login clears it, so reloading cannot swap it for an easier one. Only that question is scored. Numbers that cannot log in by a question (unknown, admin, no registry person, no facts) get a fixed decoy question derived from the number, so the screen reveals nothing. **Birth date** uses `DateField`, a day · month · year picker built from the app's own parts (same on iOS, Android and web, no native module, nothing prefilled, the year list opens near 1990) | The owner wants the simplest login, and was told the risk: **an account whose drawn question is the mother's or the spouse's name can be opened by any member, because the family tree shows both**, and relatives know birth dates. The sticky draw stops re-rolling; the inbox notice and «إيقاف الدخول» are the remedy after the fact |
| D44 | **Release by GitHub Actions (owner request 2026-12-05).** `.github/workflows/ci.yml` on every push and PR; `.github/workflows/release.yml` on a `v*.*.*` tag or manual run: CI → API deploy → signed Android APK + AAB built with Gradle on the runner → GitHub Release. Keys are made **on the owner's computer** by `scripts/setup-release-secrets.sh` and go straight into GitHub secrets, with the only readable copy in the owner's backup folder. Signing is added at prebuild by `plugins/with-release-signing.js` from environment variables. `versionCode` = 1000 + run number (always rising); version name from the tag. Actions are pinned to commit hashes. No Play upload and no iOS yet | Free: public repository minutes and no EAS build plan. The keystore and `ID_ENC_KEY` cannot be replaced, so they are generated where the owner can back them up and never pass through chat, logs or the repo. The assistant could not set the secrets itself (the session's GitHub access excludes Actions secrets) |
| D45 | **In-app update for the GitHub APK (owner request 2026-12-05).** The release build sets `EXPO_PUBLIC_SELF_UPDATE_URL` to `https://github.com/<repo>/releases/latest/download/update.json`; the workflow writes `update.json` (`versionCode`, `versionName`, `apkUrl`, `size`, `md5`, `minVersionCode` from the optional repository variable `MIN_VERSION_CODE`) next to the APK. The app checks at launch and on return to foreground, at most every 6 h, and compares the integer `versionCode` with the installed build (`expo-application`), never version names. It shows the size first and downloads only on tap (data is expensive), into the cache folder with pause, resume and cancel; it checks size and MD5 (corruption only: authenticity comes from Android refusing an APK signed with a different key), then opens Android's installer (`expo-intent-launcher`, `ACTION_VIEW`, content URI). Android itself asks to allow installs from this app the first time, at the moment it is needed. The install closes the app, so the APK is deleted at the next launch (any APK not newer than the installed build, and every partial download); a newer APK is kept if the user cancelled the install, so it is not downloaded twice. Below `minVersionCode` the prompt covers the app and cannot be dismissed. `REQUEST_INSTALL_PACKAGES` is added by `plugins/with-self-update.js` only when the URL is set, so a Google Play build made without it carries neither the permission nor the updater (Play forbids self-updating); for the same reason the release no longer builds an AAB. Depends on the repository staying **public**: a private repo would need a token in the app, which is never allowed. Android only; no-op on iOS and web | Owner request; GitHub hosting is free; no third-party updater; store rules respected from the start |
| D46 | **Photos, men only (owner request 2026-12-05, «بدون نساء»; reverses D16, widens D21/D28/D34).** Seven places: own account photo; the same photo in the tree, chats, directory and pride lists; a memorial photo for a deceased man or martyr; one image per announcement; images in chat; up to 3 document photos on an aid request. **Storage:** private R2 bucket `abutair-media` (no public URL); every read goes through `GET /v1/media/:id` with the session and is checked per kind (account/memorial: any active member; announcement: its audience; chat: members of that conversation; aid document: the head who sent it, the rep of that branch, the committees). Without the bucket (repository variable `MEDIA_ENABLED` not `true`) the routes answer 503 `photos_off` and the app hides every photo control. **Files:** JPEG only, resized and re-encoded on the phone (512/768/1280/1600 px), size capped on the server while reading (0.4–1.6 MB), and the server removes EXIF (GPS, device), XMP and comments before storing. **Men only, enforced on the server:** an account photo needs a linked person who is male, alive, 18+ (or with no birth date); a memorial photo needs a male deceased person or martyr. Announcement and chat images cannot be checked by a machine: the picker shows the rule («لا تُنشر صور النساء ولا الأطفال») once, every member can report an image (reason «صورة امرأة أو طفل»), and moderators remove it, which deletes the file. This is a rule plus moderation, not a guarantee. **Aid documents:** encrypted with `ID_ENC_KEY` (AES-GCM) before R2, `Cache-Control: no-store`, never cached on the phone, every view by someone other than the sender is audited (`aid_doc.view`), not in exports, and deleted by a daily job (cron 01:23 UTC) 90 days after the request is rejected or done, and in any case one year after upload (backstop for requests never closed). The head can add or remove documents while the request is pending; the rep opens them full screen. **Permissions:** only the system photo picker (Android Photo Picker / PHPicker), opened when the user taps «إضافة صورة»; CAMERA is removed from the manifest and the code never asks for gallery access. The expo-image-picker library still declares READ/WRITE_EXTERNAL_STORAGE limited to Android 12 and below; whether it asks for them there must be checked on an Android 12 phone (RELEASE-CHECKLIST). Data saver (D12) loads photos only on tap. Deleting the account deletes the account photo, the user's chat images and the aid documents they sent | Owner asked for photos in the tree, profile and chats; women's and children's photos stay out because they are the most sensitive data in a Gaza family app |
| D47 | **Design review pass (owner request 2026-12-05).** (1) Digits: Latin everywhere in app text, as §4 already said; the few hardcoded Arabic-Indic digits were converted. (2) Every photo opens full screen (one shared viewer, black, «contain», 48 dp close). (3) Moderators see the reported image in «البلاغات» and remove it there; members can report an account or memorial photo from the person page (`reports.media_id`); the high committee can also remove any photo directly. (4) The rep or high committee can record a divorce or a marriage ended by death from the person page (endpoint existed, button was missing). (5) Announcement card: a 4 dp stripe in the kind's colour, the author's initials, and a 76 dp photo preview only when data saver is off. (6) Person page: centred photo or initials header. (7) Stat tiles: a zero is shown in the muted colour; the pride page hides empty categories. (9) A chat photo carries what is typed in the box as its caption (up to 1000 characters); the list shows «صورة: …»; push notifications still say only «صورة جديدة». (8) No blur, gradients or decorative animation: they cost battery and frame rate on the older phones most families use. Contrast re-measured from the tokens: all text ≥ 4.5:1 in both modes (tightest: muted on primary container, dark, 4.67:1), borders ≥ 3:1 | The review found real gaps (a reported image the moderator could not see, a marriage status with no button) and a few places that looked unfinished; the calm palette and the layout were kept because they read well in Arabic and in both modes |
| D48 | **Parent links and missing ancestors (owner request 2026-12-05).** (1) Who links: the branch rep for people of his branch, the high committee for everyone; the parent may be in any branch. A head of household asks through a change request (`link_parent`) that the rep approves. (2) How: the person page's parents rows have Link / Change / Unlink; the picker searches the registry by name, men only for a father and women only for a mother, and each result shows the person's father, grandfather and great-grandfather, branch, and for reps the birth year and vital status. A head's search shows names and branch only. (3) Every link is confirmed with the lineage it creates (for example: Khaled ← son of Mohammed ← son of Ahmed). (4) Server checks, in one place for rep, committee and approved requests: the parent exists, the gender matches the role, nobody is their own parent, no loop (the walk goes up both the father and the mother lines, 40 generations at most, so it also ends on bad data), the parent is at least 12 years older when both birth dates are known, and a parent who died more than a year before the birth is refused. A request is checked when sent and again when approved; a failed check leaves it pending. Each change is audited with the old and new parent. (5) `PATCH /admin/persons/:id` no longer sets parents (it never checked them); it answers 400 `use_parents`. (6) Missing ancestors: a father, grandfather or mother who is not in the registry is added from the picker with only a name and a vital status (no default, so nobody is recorded alive by accident); a mother can be marked from outside the family. Such a person has no household, so `persons.branch_id` (migration 0012) holds the branch of the descendant he was added from; his branch rep and the high committee can edit him later and link him to his own father the same way. A head's named parent is created on approval in the household's branch; a named father shares the child's family flag, a named mother is recorded as from outside the family until a rep changes it. (7) Side effects, accepted: household-less ancestors are not counted in the census or household numbers; a deceased or martyred ancestor appears in «In memory» and in the family totals of the deceased and martyrs, because he is family; linking a dead or martyred father makes a minor child an orphan in the census, which is correct. (8) Exception recorded: the picker shows reps the birth year (year only) of people in other branches, so that same-named men can be told apart; household detail still hides birth dates outside the rep's branch. (9) Fixed on the way: the edit-person screen sent the shared schema's defaults (`fatherId: null`, `motherId: null`, `isFamilyMember: true`, `notes: null`) with every save, wiping parents and notes and turning an in-law into a family member; it now sends only the fields on the form. Not yet verified in production: a signed APK was built (run 1003) and the production API accepted that PATCH; any save from that screen shows in the audit log as `person.update` with `fatherId` among `meta.fields`, and those people need their parents checked. (10) The head's link request is sent at once rather than queued offline, so a refusal (loop, ages) is shown to him; the search needs the network anyway. (11) Search results show up to the great-grandfather, so men with the same name and the same father's name can still be told apart; the person's tree can be opened from his page before choosing | Linking by name search with a lineage preview is how families check identity in practice; storing the branch on household-less ancestors is the smallest change that keeps edit rights clear |
| D49 | **Ready for the legacy import (owner decisions 2026-12-05).** (1) **Holding branch:** imported families with no branch go to one branch marked `branches.is_holding` (named «بلا فرع»); it is listed for the high committee only, never in the join or invite pickers or the family totals. (2) **Moving a household** between branches: high committee only, audited from → to; members' accounts (member/head roles) and the household-less ancestors and late husbands linked to the household follow, both census caches are cleared. (3) **A widow's late husband who is not registered** (imported families headed by a woman): the rep adds him by name and status (deceased or martyr only, no default), without a household, in her branch, with a widowed marriage, and links the household's children who have no father, so she counts as a widow and they as orphans. (4) **Orphan file**, separate from `orphan_care` so the care form can never wipe it: payment method (bank account or e-wallet), bank or wallet name, account number, account holder, guardian's two phones, guardian's national ID when the guardian is not in the registry, current and original detailed address, and a «needs review» flag for imported values. Account number, guardian ID and addresses are encrypted like national IDs and sent only by an audited reveal (`no-store`); a save that leaves them out keeps them. Read and written by the orphans committee and the high committee only: the branch rep, exports and the printed family file never contain them. Kept while the person is an orphan and one year after turning 18 (reachable from the person page that year), then removed by the daily cron; removed at once if the person dies. (5) **Orphan photo:** a new media kind, encrypted at rest, readable by the two committees only, never cached on the phone, every view audited; not the person's public photo. Boys only: the owner's rule of no women's photos (D46) is applied to girls until the owner decides otherwise. Legacy photos are data URLs and are re-uploaded by the committee, not imported. (6) **Pending aid requests are not imported**; aid requests start empty | The owner chose to keep everything the old system held about orphans, photos included; the safeguards (committee-only, encryption, audit, purge after 18) keep that data as narrow as the work allows |
| D29 | New icons (same 24 px grid and 1.75 stroke): tree, memorial (crescent and star, no candle), tent, aid box, engagement ring, graduation cap, pride medal with a tatreez diamond, Quran on a stand, history scroll, stats. Birth reuses «newborn». Preview: `design/icons-new.png` | One consistent hand-drawn set |

## 2. Roles and what each one sees

| Role | Announcements | Chat | Directory | Household data | Orphans and sponsorships | Admin |
|---|---|---|---|---|---|---|
| عضو (member) | read | yes | names + branch only | own household (read) | no | no |
| رب أسرة (head of household) | read | yes | names + branch | own household (edit; sensitive changes need rep approval) | own household orphans (read) | no |
| مندوب فرع (branch rep) | post to own branch | yes | own branch full | own branch (edit) | own branch (read) | approve joins in own branch |
| لجنة الأيتام (orphans committee) | read | yes | names | read | all (edit) | sponsorship reports |
| اللجنة العليا (high committee) | post to all | yes | all | all (edit) | all | everything + audit log + export |

"Sensitive changes" means recording a death, a marriage or divorce, or orphan status. These go to the branch rep as a request. Every read of ID numbers, every edit and every export is written to the audit log.

## 3. Screen map

Tabs at the bottom (4 for members, 5 for admin roles). In RTL the first tab sits on the right.

```
[الرئيسية]  [المحادثات]  [العائلة]  [أسرتي]  [الإدارة]*      * admin roles only
```
The account and settings screen opens from the avatar in the Home header (a stack screen, not a tab).

### First run (auth stack)
1. **مرحبًا**: what the app is, one screen.
2. **خصوصيتك**: what we store, who sees it, what we never collect (no location). Skippable.
3. **رقم الجوال** (no SMS, D41). An existing account on a new device goes to **سؤال واحد من السجل** instead (D43).
4. **الانضمام**: enter an invite code from the branch rep, or pick branch → search your name in the registry → "this is me" → up to 3 optional registry questions (D41).
5. **بانتظار الموافقة**: honest waiting state with the branch rep's name; a push notification arrives when approved.
Notification permission is asked later, after the first announcement is read (rule 4).

### Tabs
- **الرئيسية**: announcements feed (filter chips: الكل · وفيات · أفراح · مواليد · خطوبات · تخرّج وتفوّق · اجتماعات · تنبيهات). Card «في مثل هذا اليوم» when there are death anniversaries today (D22). Admin-only cards on top: لوحة الحصر, طلبات الانضمام (count). FAB "إعلان جديد" for roles that can post.
  - Announcement detail (condolence or congratulation reactions, no comments at launch)
  - New announcement form (type, audience: all or a branch, text, optional photo)
- **المحادثات**: list (the family channel is pinned) → conversation → group info, report, block, mute; new chat → pick a person.
- **العائلة**: search bar, «أرقام العائلة» (D25), links to شجرة العائلة (D21), في الذاكرة (D22), فخر العائلة (D24), تاريخ العائلة (D26), then branches list → branch → households → household → person. Fields shown depend on role (section 2). Every person screen links to their tree.
- **أسرتي**: my household: houses (بيوت) per wife, members, status badges (أرملة, يتيم, شهيد, متوفى), card «السكن والاحتياجات» (D23), card «بيانات التواصل والبيت» (D31, with priority for admins), card «المساعدات» (distribution dates and, for the head, aid requests and their replies, D32/D34). Actions: add newborn, request a change, record a death, add an achievement, link a member to a father or mother (all as requests, D48), update living status and needs, edit contact and damage, ask for aid.
- **الإشعارات** `/notifications` (bell on Home, row in Account): the in-app inbox (D35).
- **الإدارة** (admin roles):
  - **لوحة الحصر**: totals by branch (households, people, widows, orphans, unsponsored orphans, sponsorships ending in 30 days)
  - **الأيتام**: filterable list (branch, sponsored or not, age, lost father, mother or both) → orphan file: provider (المعيل), sponsors, sponsorship history, documents (later)
  - **الكفالات**: sponsors (person or organisation) → sponsorship form (amount, currency, frequency, start, end)
  - **الطلبات**: join requests and change requests to approve or reject
  - **ربط بالوالد** `/admin/parent-link` (from the person page's parents rows): search, lineage preview, or add a missing parent with name and vital status (D48)
  - **سجل التدقيق**: audit log (high committee only)
  - **السكن والاحتياجات**: counts by need, governorate and living status; filter; open the household (D23)
  - **توزيع المساعدات** `/admin/campaigns` → campaign `/admin/campaign/[id]` (counts, add by filter, notify pending, mark received or absent, CSV report, close) (D32)
  - **طلبات المساعدة** `/admin/aid-requests` → reply `/admin/aid-request` (D34)
  - **اكتمال البيانات** `/admin/completeness` (D33)
  - **إشعار موجّه** `/admin/notify` (D35)
  - **الأولوية** `/admin/priority`, **الحالة الصحية** `/admin/health` (modals from the household and person screens; D30, D31)
  - Household screen: «ملف الأسرة للطباعة (PDF)» for the high committee (D36)
  - **تصدير**: CSV export with chosen columns for households, plus orphans and needs, high committee only, logged (D37)

### Account (stack)
Profile · Notifications · Data saver · Text size preview · Privacy policy · Support · **Delete my account** (explains what is deleted and what the registry keeps and why: the person's registry record belongs to the family census, but the login, phone, chats and push tokens are deleted) · Sign out.

## 4. Theme

**Feel.** Calm, dignified, warm. This is a family book, not a social network. Olive (زيتون) for the land and continuity, sand paper for warmth, and a clay accent used sparingly. No gradients, no purple, no glassmorphism, no stock illustrations.

### Colour roles (all ratios measured, WCAG 2.x)
| Role | Light | Dark | Contrast (light / dark) |
|---|---|---|---|
| background | `#FAF7F0` | `#11130E` | — |
| surface | `#FFFFFF` | `#1B1E17` | — |
| text | `#1F2119` | `#ECEBE3` | 15.2 / 15.6 on background |
| text-muted | `#5A5A4E` | `#A8A699` | 6.5 / 7.6 on background |
| primary (olive) | `#3B5A2B` | `#A9C78F` | 7.3 / 10.0 on background |
| on-primary | `#FFFFFF` | `#16260C` | 7.8 / 8.6 on primary |
| primary-container | `#E3ECD8` | `#2C3F20` | on-container text 11.2 / 8.8 |
| accent (clay) | `#9E4422` | `#EE9C77` | 6.4 / 7.8 on surface |
| danger | `#B3261E` | `#F2B8B5` | 6.5 / 9.9 on surface |
| warning | `#7A5200` | `#E6C068` | 6.9 / 9.7 on surface |
| border (UI) | `#8C8A7C` | `#6F6D62` | 3.5 / 3.3 on surface (≥ 3:1 for UI) |

**Status badges** always pair colour with an icon and a word (أرملة, يتيم, شهيد, غير مكفول). Meaning never relies on colour alone.

**Announcement types:** وفاة uses neutral text with a black-ribbon icon (never red or celebratory colours); فرح uses accent; اجتماع uses primary; تنبيه uses warning.

### Typography
- Font: **IBM Plex Sans Arabic** (SIL OFL), bundled with expo-font. Weights 400 / 500 / 700. Latin digits by default; Arabic-Indic digits as a setting.
- All text scales with the system font size (`allowFontScaling` on; layouts tested at the largest accessibility sizes). Line height is 1.5× because Arabic needs room for diacritics.

| Token | Size / line | Weight | Use |
|---|---|---|---|
| display | 28 / 42 | 700 | Dashboard totals |
| title | 22 / 33 | 700 | Screen titles |
| heading | 18 / 27 | 500 | Section and card titles |
| body | 16 / 24 | 400 | Default |
| label | 14 / 21 | 500 | Buttons, chips, tabs |
| caption | 13 / 20 | 400 | Meta and timestamps (never below 13) |

### Icons (custom, D15)
- 43 icons drawn by hand on a 24 px grid: 1.75 stroke, round caps and joins, `currentColor`. Source of truth: `design/tools/icons.mjs` → `assets/icons/*.svg` (rendered in the app with react-native-svg).
- Motifs: **olive** (family = olive tree, branch, martyr = olive branch, data saver = leaf drop), **the Gazan arch** (home = arched doorway, orphan = child under a sheltering arch), **the tatreez diamond** (alert, approve, reject, date marker), and an **eight-point tatreez star** for settings.
- Tab icons have an `.active` variant with a 22 % tint fill; inactive tabs are outline only.
- Status icons always sit next to a word. Unsponsored = the sponsored hand-and-heart with a **dashed** heart (meaning by shape, not colour).
- Directional icons (back, send) are mirrored in RTL; everything else is not.
- Sizes: 16, 20, 24 (default), 32, 48. Minimum 16 in badges.
- Preview: `design/icons.html` / `design/icons.png`.

### Spacing, shape, elevation
- 4-pt grid: 4, 8, 12, 16, 24, 32, 48. Screen padding 16 (phones), 24 (tablets).
- Radius: 12 for cards, 10 for inputs, full for chips and avatars.
- Elevation: borders instead of shadows in light mode; in dark mode, a lighter surface tone.
- Touch targets ≥ 44 pt / 48 dp.

## 5. Components
Button (primary / secondary / text / destructive, with a busy state) · TextField (label above, error below the field, hint) · Chip (filter) · Card · ListRow (avatar, title, meta, chevron flipped for RTL) · Badge (icon + word) · Skeleton (shaped like the content) · EmptyState (honest text + one action) · ErrorState (message + إعادة المحاولة) · OfflineBanner · Toast or Snackbar (with تراجع where safe) · BottomSheet · StatTile (number + label + delta) · Avatar (initials; no photos required). Icon (custom set, section 4).

## 6. Motion
- 150–250 ms, ease-out, using Reanimated. Screen transitions follow the platform.
- Under Reduce Motion: no movement, cross-fade only or nothing.
- No decorative looping animations (battery and data).

## 7. Platform differences
| | iOS | Android |
|---|---|---|
| Back | Swipe from the leading edge; in RTL that is the right edge | System back gesture or button; the hardware back closes sheets first |
| Sheets | Native page sheet | Material bottom sheet |
| Haptics | Light impact on send and approve | Only where the system haptics setting allows |
| Tabs | Bottom tab bar | Bottom navigation bar (Material 3) |
| Date picker | Native | Native |

RTL: `I18nManager.forceRTL(true)` at startup. Directional icons (back, chevrons, send) are mirrored; clocks, media controls and numbers are not.

## 8. Do's and Don'ts
**Do**
- Show the real count or an honest empty state: "لا توجد إعلانات بعد".
- Show who can see a piece of data next to it ("يراه المشرفون فقط").
- Keep death announcements sober.
- Work on a 2G-quality connection: cache first, small payloads.

**Don't**
- No «» marks in app text (owner, 2026-12-05): name screens and buttons plainly (أسرتي ← طلب تعديل); only quote user content or a word to type, with plain "…".
- Invent numbers, names, photos or testimonials anywhere, including the store listing.
- Collect location, contacts or a photo library without a clear need at that moment.
- Show orphan or ID data to anyone without the role for it.
- Use red or celebratory colours for deaths and martyrs.
- Use spinners for content loading (use skeletons).

## 9. Open items and assumptions to verify
- Login has no SMS (D41). To check with real reps: whether calling every new member is workable for 700+ households (the invite code skips the call for people the rep already knows), and how many accounts lack 3 registry facts (those need «السماح بجهاز جديد» each time, D42). Filling national IDs in the registry makes question login both possible and stronger.
- Pending accounts that never send a join request are kept. A scheduled cleanup (for example after 30 days) can be added if they pile up.
- Apple may treat a single-family app as not for the general public (Guideline 4.2 / 3.2). Plan: request **Unlisted App distribution**. Check the current guidelines before Phase 5.
- Logo: family logo in use (D19), sharp at every store size. The name «عائلة أبو طير» is small at home-screen size (48 px), which is normal for a detailed emblem. Notification icon: simplified mark from the logo (D20).
- Backend is Cloudflare (D14). What Cloudflare does not provide, and still comes from outside: **push delivery** (Expo push service → APNs/FCM), **crash reports** (Sentry), and the stores. D1 has no row-level security, so **every authorization check lives in the Worker** and is covered by tests per role.
- Existing data is PostgreSQL; D1 is SQLite. The legacy web app was analysed page by page in `docs/legacy-system-analysis.md` (fields, branches, roles, gaps). Its `schema.ts` is partial, so the real `pg_dump --schema-only` is still needed. The import script transforms types (UUIDs, timestamps, enums) once. Verify on the real schema when the owner shares it.
- Death anniversaries: **Gregorian, confirmed by the owner 2026-12-05** (D22). No Hijri conversion.
- Family history (D26): written by the admins (owner decision 2026-12-05). Restoring an older version is done from `app_text_revisions` by the developer for now; an in-app history of versions can follow if needed.
- Orphan bank accounts (legacy `orphans.bankAccountNumber`) are **not** in the app. Add only on an explicit owner decision, encrypted like the national ID and visible to the orphans committee only.
- Health labels (D30) are short free text. If the committee wants fixed categories for reporting, replace them with a list after the first months of use.
- Push delivery of the generic notification needs a real device test (D35).
- Durable Objects and some limits depend on the Cloudflare plan (Workers Paid is about $5/month). Verify current pricing before Phase 5.

## 10. Waivers
| Rule | Waived how | Why | Revisit |
|---|---|---|---|
| Tablet: two-pane layout for admin lists | Content is centred at a max width of 720 instead | Few committee members use tablets; one layout halves the testing | If the committee asks for it |
| Privacy policy and support URLs | Account screen shows «سيُضاف الرابط قبل النشر» (honest placeholder) | No hosted page yet; Apple and Google require both before submission | **Blocker for Phase 5** |
| Women's and children's photos | Not allowed (D46); announcement and chat images rely on reports and moderation | No reliable automatic check exists; a face classifier would itself process the photos | If misuse is reported often |

## 11. Phase 4 findings (2026-12-05)
Fixed during verification:
- Admin and account screens showed an English folder name as an extra header (D17).
- Orphan filter chips stretched to tall pills (horizontal ScrollView grew vertically).
- A stale refresh-token promise could be reused for one tick after it finished; now cleared immediately (found by a unit test).
- Chat reports were stored but nobody could see them, while the app told the user the committee received it. Added the review screen, push to the high committee, and remove/block actions (App Store 1.2).
- Household title used only the first word of the head's name; now first two words.
- Lint: setState inside an effect (person edit), impure `Date.now()` during render (age), missing tab-icon display name.

RTL audit (2026-12-05, second pass, all 47 screens checked by script, `design/tools/check-screens.mjs`):
- The first screenshots were only half RTL in the browser (text right-aligned, but tabs, chips and headers left-to-right). The web build now sets the document to RTL, so it matches the phone.
- Physical `textAlign: 'left'/'right'` replaced by natural alignment everywhere: React Native swaps left/right under RTL on phones but the web does not, so physical values gave different results per platform. Arabic inputs set `writingDirection: 'rtl'`; number fields keep `ltr`.
- Bug: the family chat screen crashed with "Maximum update depth exceeded" (a store selector returned a new array every render). Fixed with `useShallow`, also on «طلباتي».
- Guard tests (`src/__tests__/rtl-rules.test.ts`) fail the build on physical alignment, physical left/right spacing, or an array selector without `useShallow`.

Not verifiable here (needs a device): push notifications, SecureStore on real Keychain/Keystore, haptics, the share sheet for export, WebSocket behaviour on mobile networks in Gaza, screen readers (TalkBack/VoiceOver).
