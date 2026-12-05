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
| D2 | Join with phone number + approval by a committee member or branch rep (or an invite code) | Private family data; no open sign-up |
| D3 | Account wall before content | Required: all content is private to the family. Onboarding explains why |
| D4 | Polygamy: one household per husband, one "بيت" per wife with her children inside it. If the husband dies, each widow's بيت becomes its own household headed by her | Matches how families count households and aid |
| D5 | Orphan = father deceased and age < 18. "Lost mother only" and "lost both parents" are flagged separately | Common local definition. The rule is configurable |
| D6 | National ID number: optional, encrypted at field level, visible to admins only, hidden behind a tap | Needed by sponsoring organisations; high risk if leaked |
| D7 | No precise location: no GPS, no street addresses, no house numbers. **Changed 2026-12-05 (owner approved with the elagha.net ideas):** a household may record a *coarse area* only (governorate + optional neighbourhood or camp name, max 40 characters) for displacement and aid, see D23 | Safety in a conflict zone; aid still needs to know roughly where people are |
| D8 | Branch reps can see and edit their own branch only. The high committee sees all branches | Least privilege |
| D9 | No payments in the app. Sponsorships and contributions are records only | Payment rails from Gaza are complicated; this avoids IAP issues |
| D10 | Existing PostgreSQL database will be imported later with a script (Postgres → D1 transform), run by the owner against production. Real data never passes through chat or dev machines | Privacy (rules 2 and 5) |
| D11 | Chat: family announcement channel, groups, 1:1, with report + block | Store UGC rules (Apple 1.2, Play UGC policy) |
| D13 | No web admin panel: all admin work is in the app | Owner decision |
| D14 | Backend entirely on Cloudflare: Workers + Hono + Zod, D1 (Drizzle), Durable Objects for realtime chat, R2 for photos, KV for cache, Workers rate limiting | Owner request; it fits: data is small (~5k people), chat fits Durable Objects WebSockets, low cost |
| D15 | Custom hand-drawn icon set (no icon library) | Owner request; distinct identity |
| D16 | No photos in v1 (no R2 bucket, no camera or photo-library permission) | Photos of minors and widows are the most sensitive data in the app; v1 ships without them. Adding them later needs: R2 private bucket, signed URLs, consent wording, and new privacy labels |
| D17 | Nested stacks (admin, account) use one shared header with an explicit back button | Found in Phase 4 screenshots: the parent stack printed the folder name ("admin") above the Arabic title |
| D19 | The family's own logo is the app icon, splash and welcome mark, used unchanged | Owner request. Source 1254 px (2026-12-05); the white outside the gold ring is cut away to transparency by a circle fit, nothing inside is redrawn or recoloured. Icon and Android adaptive background are white to match the logo's own white disc (`design/tools/logo-assets.py`) |
| D20 | Notification icon: the two figures whose raised arms form a roof, taken from the centre of the logo (option B, chosen 2026-12-05) | Android needs a one-colour shape readable at 24 dp; the full emblem and a handshake were tried and became blobs at that size. Source `design/notification/b-family-roof.svg`, render with `design/tools/notification-icon.mjs` |
| D18 | Export runs on the phone (CSV → share sheet), never by email or a server link | No web admin (D13); the file is deleted from the app cache after sharing; national ID numbers are never exported |
| D12 | Built for weak networks: cached content readable offline, queued writes, a data-saver mode, images loaded on tap in data-saver | Intermittent power and internet |

| D21 | Interactive family tree `/tree/[id]`: ancestors by father (up to 10), mother, spouses with marriage status, children, siblings. Tap a name to re-centre. **Names and vital status only** (no dates, IDs, notes), so every active member may browse it | The tree is the family's shared identity; names are already visible in the directory |
| D22 | «في الذاكرة» `/memorial`: deceased and martyrs, filter and search, newest first. «في مثل هذا اليوم»: death anniversaries by **Gregorian** month and day (dates are stored Gregorian), shown as a home card and on the memorial page. **No daily push**: with many martyrs it would notify every day | Remembrance without notification fatigue. A Hijri anniversary would need Hijri dates in the registry: open item |
| D23 | Displacement and needs per household (`household_status`): governorate, optional short area name, living status (home, with relatives, shelter, tent, abroad), needs (food, water, medicine, treatment, tent, clothes, money), short note. Edited by the head of household, the branch rep (own branch) or the high committee; read by the household, committees and branch rep (own branch). Never shown to other members. Every update and every dashboard view is audited. Dashboard `/admin/needs`, CSV export `kind=needs` | The committee needs to route aid; members should not see who is in a tent |
| D24 | Achievements on `persons`: education level (diploma → PhD) and major, Quran hafiz, tawjihi year and average (stored ×10). Entered by the rep, or requested by the head (change request `achievement`, approved by the rep). «فخر العائلة» `/pride` lists hafiz, degrees and **tawjihi averages of 90 and above only**; lower averages are stored but never listed | Celebrates without shaming anyone's grades |
| D25 | «أرقام العائلة» on the family tab: branches, households, living blood members, in-laws, martyrs, hafiz. Aggregates only, cached 10 minutes. Text under it says the numbers are what the registry holds so far | Honest counts; never invented |
| D26 | «تاريخ العائلة» `/history`: one long text, **written only by the owner through the high committee**, empty state until then. The app never seeds or drafts it (rule 1) | History must come from the family, not from us |
| D27 | New announcement kinds: مولود (birth), خطوبة (engagement), تخرّج وتفوّق (graduation, tawjihi). They take congratulations like weddings. Home filter chips added | Matches how the family shares news |
| D28 | Still excluded from the elagha.net ideas: a prisoners registry, public photo galleries, a public WhatsApp link, ads | Safety (detainee lists are dangerous), D16 no photos, privacy, no ads |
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
3. **رقم الجوال** → **رمز التحقق** (OTP).
4. **الانضمام**: enter an invite code from the branch rep, or pick branch → search your name in the registry → "this is me".
5. **بانتظار الموافقة**: honest waiting state with the branch rep's name; a push notification arrives when approved.
Notification permission is asked later, after the first announcement is read (rule 4).

### Tabs
- **الرئيسية**: announcements feed (filter chips: الكل · وفيات · أفراح · مواليد · خطوبات · تخرّج وتفوّق · اجتماعات · تنبيهات). Card «في مثل هذا اليوم» when there are death anniversaries today (D22). Admin-only cards on top: لوحة الحصر, طلبات الانضمام (count). FAB "إعلان جديد" for roles that can post.
  - Announcement detail (condolence or congratulation reactions, no comments at launch)
  - New announcement form (type, audience: all or a branch, text, optional photo)
- **المحادثات**: list (the family channel is pinned) → conversation → group info, report, block, mute; new chat → pick a person.
- **العائلة**: search bar, «أرقام العائلة» (D25), links to شجرة العائلة (D21), في الذاكرة (D22), فخر العائلة (D24), تاريخ العائلة (D26), then branches list → branch → households → household → person. Fields shown depend on role (section 2). Every person screen links to their tree.
- **أسرتي**: my household: houses (بيوت) per wife, members, status badges (أرملة, يتيم, شهيد, متوفى), card «السكن والاحتياجات» (D23). Actions: add newborn, request a change, record a death, add an achievement (all as requests), update living status and needs.
- **الإدارة** (admin roles):
  - **لوحة الحصر**: totals by branch (households, people, widows, orphans, unsponsored orphans, sponsorships ending in 30 days)
  - **الأيتام**: filterable list (branch, sponsored or not, age, lost father, mother or both) → orphan file: provider (المعيل), sponsors, sponsorship history, documents (later)
  - **الكفالات**: sponsors (person or organisation) → sponsorship form (amount, currency, frequency, start, end)
  - **الطلبات**: join requests and change requests to approve or reject
  - **سجل التدقيق**: audit log (high committee only)
  - **السكن والاحتياجات**: counts by need, governorate and living status; filter; open the household (D23)
  - **تصدير**: CSV export (households, orphans, needs), high committee only, logged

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
- Invent numbers, names, photos or testimonials anywhere, including the store listing.
- Collect location, contacts or a photo library without a clear need at that moment.
- Show orphan or ID data to anyone without the role for it.
- Use red or celebratory colours for deaths and martyrs.
- Use spinners for content loading (use skeletons).

## 9. Open items and assumptions to verify
- SMS OTP delivery to Palestinian numbers (Jawwal, Ooredoo) is unverified. Plan B: WhatsApp OTP (Twilio Verify) or invite codes only. **Needs a real test from Gaza.**
- Apple may treat a single-family app as not for the general public (Guideline 4.2 / 3.2). Plan: request **Unlisted App distribution**. Check the current guidelines before Phase 5.
- Logo: family logo in use (D19), sharp at every store size. The name «عائلة أبو طير» is small at home-screen size (48 px), which is normal for a detailed emblem. Notification icon: simplified mark from the logo (D20).
- Backend is Cloudflare (D14). What Cloudflare does not provide, and still comes from outside: **SMS/WhatsApp OTP** (e.g. Twilio Verify), **push delivery** (Expo push service → APNs/FCM), **crash reports** (Sentry), and the stores. D1 has no row-level security, so **every authorization check lives in the Worker** and is covered by tests per role.
- Existing data is PostgreSQL; D1 is SQLite. The legacy web app was analysed page by page in `docs/legacy-system-analysis.md` (fields, branches, roles, gaps). Its `schema.ts` is partial, so the real `pg_dump --schema-only` is still needed. The import script transforms types (UUIDs, timestamps, enums) once. Verify on the real schema when the owner shares it.
- Death anniversaries use Gregorian dates (D22). If the family wants Hijri anniversaries, the registry needs Hijri death dates or a conversion step. **Ask the owner.**
- Family history text (D26) is empty until the owner provides it through the high committee.
- Durable Objects and some limits depend on the Cloudflare plan (Workers Paid is about $5/month). Verify current pricing before Phase 5.

## 10. Waivers
| Rule | Waived how | Why | Revisit |
|---|---|---|---|
| Tablet: two-pane layout for admin lists | Content is centred at a max width of 720 instead | Few committee members use tablets; one layout halves the testing | If the committee asks for it |
| Privacy policy and support URLs | Account screen shows «سيُضاف الرابط قبل النشر» (honest placeholder) | No hosted page yet; Apple and Google require both before submission | **Blocker for Phase 5** |
| Photos | Not in v1 (D16) | Sensitivity of minors' and widows' photos | After v1 feedback |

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
