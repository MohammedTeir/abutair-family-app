// Screenshots every screen (RTL, light/dark, phone/tablet) and checks each one: document is RTL, no Arabic text
// aligned left, nothing wider than the screen, no console errors. Needs: wrangler dev (local seed), the web export
// served on :8081, and ann_id.txt holding a local announcement id. Run: NODE_PATH=$(npm root -g) node check-screens.mjs
import { createRequire } from 'module'; import fs from 'fs'; const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = '/home/user/abutair/design/screens'; const BASE = 'http://127.0.0.1:8081';
import { execSync } from 'child_process';
const ANN = fs.readFileSync('ann_id.txt', 'utf8').trim();
const report = []; const b = await chromium.launch();
const settle = (p, ms = 1300) => p.waitForTimeout(ms);
// Automated checks on the rendered page: RTL document, Arabic text not pushed left, no horizontal overflow.
async function check(page, name, errors) {
  const r = await page.evaluate(() => {
    const ar = /[؀-ۿ]/; const bad = []; const flipped = []; const vw = document.documentElement.clientWidth;
    // Net mirror from transforms up the tree (an inverted list's empty view once showed upside-down text).
    const mirrored = (el) => { let sx = 1, sy = 1; for (let n = el; n && n !== document.documentElement; n = n.parentElement) { const t = getComputedStyle(n).transform; if (t && t !== 'none') { const m = new DOMMatrix(t); sx *= Math.sign(m.a || 1); sy *= Math.sign(m.d || 1); } } return sx < 0 || sy < 0; };
    for (const el of document.querySelectorAll('div,span,input,textarea')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && ar.test(n.textContent)) || ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && ar.test(el.value + el.placeholder));
      if (!own) continue; const cs = getComputedStyle(el); const rect = el.getBoundingClientRect();
      if (rect.width === 0) continue;
      if (mirrored(el)) flipped.push((el.textContent || '').trim().slice(0, 30));
      if (cs.direction !== 'rtl' || cs.textAlign === 'left') bad.push(`${(el.textContent || el.value || el.placeholder).trim().slice(0, 30)} [dir=${cs.direction} align=${cs.textAlign}]`);
    }
    const over = [...document.querySelectorAll('div')].filter((d) => { const r = d.getBoundingClientRect(); return r.width > 0 && r.right > vw + 1 && getComputedStyle(d).overflowX === 'visible' && !d.closest('[style*="overflow-x: auto"],[style*="overflow: auto"],[style*="overflow-x: scroll"]'); }).length;
    return { docDir: document.documentElement.dir, bad: [...new Set(bad)].slice(0, 5), over, flipped: [...new Set(flipped)].slice(0, 5) };
  });
  // The 409 "this number has an account" is the expected signal that opens the login questions (DESIGN D42).
  const errs = errors.splice(0).filter((e) => !(name === 'auth-4-questions' && e.includes('status of 409')));
  report.push({ screen: name, ...r, errors: [...new Set(errs)].slice(0, 3) });
}
async function session(viewport, scheme) {
  const ctx = await b.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 2 }); const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); }); page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  return { ctx, page, errors };
}
async function shot(page, errors, name) { await settle(page); await page.screenshot({ path: `${OUT}/${name}.png` }); await check(page, name, errors); }
// Active local admin account (admins never log in by questions, DESIGN D42): grant a new device in the LOCAL database,
// then sign in with the number only, exactly as after a high-committee "allow new device". Never a real account.
function grantLocal(phone) {
  const e164 = '+970' + phone.replace(/^0/, '');
  execSync(`npx wrangler d1 execute abutair --local --command "INSERT INTO device_grants (id, user_id, created_by, expires_at) SELECT lower(hex(randomblob(16))), id, 'check-screens', '2999-01-01T00:00:00Z' FROM users WHERE phone = '${e164}' AND status = 'active'"`, { cwd: '/home/user/abutair/apps/api', stdio: 'ignore' });
}
async function login(page, phone) {
  grantLocal(phone);
  await page.goto(BASE + '/phone'); await settle(page);
  await page.getByLabel('رقم الجوال', { exact: true }).fill(phone); await page.getByTestId('phone-submit').click(); await settle(page, 2500);
}
const go = (page, path) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);

// Auth + onboarding (new local test number each run)
{
  const { ctx, page, errors } = await session({ width: 360, height: 740 }, 'light');
  await page.goto(BASE + '/'); await settle(page, 1800); await shot(page, errors, 'auth-1-welcome');
  await page.getByTestId('welcome-start').click(); await shot(page, errors, 'auth-2-privacy');
  await page.goto(BASE + '/phone'); await settle(page); await page.getByTestId('phone-submit').click(); await shot(page, errors, 'auth-3-phone-error');
  // An active number without a grant goes to the login questions.
  await page.getByLabel('رقم الجوال', { exact: true }).fill('0590000000'); await page.getByTestId('phone-submit').click(); await settle(page, 2000); await shot(page, errors, 'auth-4-questions');
  await page.goto(BASE + '/phone'); await settle(page);
  const phone = '0593' + String(Date.now()).slice(-6);
  await page.getByLabel('رقم الجوال', { exact: true }).fill(phone); await page.getByTestId('phone-submit').click(); await settle(page, 2500); await shot(page, errors, 'onboard-1-join');
  try {
    await page.getByLabel('الاسم الرباعي').fill('اسم تجريبي محلي للاختبار'); await page.getByLabel('اختيار الفرع').click(); await settle(page);
    await page.getByRole('button', { name: 'فرع تجريبي ١' }).click(); await page.getByRole('button', { name: 'أرسل طلب الانضمام' }).click(); await settle(page, 2500);
    await shot(page, errors, 'onboard-2-pending');
  } catch (e) { report.push({ screen: 'onboard-2-pending', skipped: String(e).slice(0, 120) }); }
  await ctx.close();
}
const routes = [
  ['tab-home', '/'], ['tab-chats', '/chats'], ['tab-family', '/family'], ['tab-household', '/household'], ['tab-admin', '/admin'],
  ['announcement', `/announcement/${ANN}`], ['announcement-new', '/announcement/new'], ['chat-family', '/chat/family-channel'], ['chat-new', '/chat/new'],
  ['branch', '/branch/demo-b1'], ['household', '/household/demo-h1'], ['household-request', '/household/request'], ['person', '/person/demo-f1'],
  ['account', '/account'], ['account-delete', '/account/delete'], ['account-requests', '/account/requests'],
  ['admin-orphans', '/admin/orphans'], ['admin-orphan', '/admin/orphan/demo-c1'], ['admin-care', '/admin/care?id=demo-c1'], ['admin-sponsorship-new', '/admin/sponsorship-new?orphanId=demo-c1'],
  ['admin-sponsors', '/admin/sponsors'], ['admin-sponsor-new', '/admin/sponsor-new'], ['admin-requests', '/admin/requests'], ['admin-users', '/admin/users'],
  ['admin-invite', '/admin/invite'], ['admin-branch-new', '/admin/branch-new'], ['admin-household-new', '/admin/household-new'],
  ['admin-person-new', '/admin/person-new?householdId=demo-h1'], ['admin-person-edit', '/admin/person-edit?id=demo-f1'], ['admin-audit', '/admin/audit'],
  ['admin-export', '/admin/export'], ['admin-reports', '/admin/reports'],
  ['tree', '/tree/demo-c1'], ['tree-father', '/tree/demo-f1'], ['memorial', '/memorial'], ['pride', '/pride'], ['history', '/history'],
  ['household-status', '/household/status?id=demo-h1'], ['admin-needs', '/admin/needs'],
  ['notifications', '/notifications'], ['household-profile', '/household/profile?id=demo-h1'], ['household-aid-request', '/household/aid-request'],
  ['admin-priority', '/admin/priority?id=demo-h1'], ['admin-health', '/admin/health?id=demo-w1&gender=f'], ['admin-aid-requests', '/admin/aid-requests'], ['admin-aid-request', '/admin/aid-request?id=demo-ar1'],
  ['admin-campaigns', '/admin/campaigns'], ['admin-campaign-new', '/admin/campaign-new'], ['admin-campaign', '/admin/campaign/demo-camp1'], ['admin-campaign-recipients', '/admin/campaign-recipients?id=demo-camp1'],
  ['admin-notify', '/admin/notify'], ['admin-completeness', '/admin/completeness'],
  ['admin-device-grant', '/admin/device-grant'],
];
for (const [label, viewport, scheme, only] of [
  ['phone', { width: 360, height: 740 }, 'light', null],
  ['dark', { width: 360, height: 740 }, 'dark', ['tab-home', 'household', 'tab-admin', 'admin-orphan', 'chat-family', 'announcement-new', 'tree', 'memorial', 'admin-needs', 'admin-campaign', 'notifications', 'admin-priority']],
  ['tablet', { width: 820, height: 1180 }, 'light', ['tab-home', 'tab-admin', 'household', 'tree', 'pride', 'admin-campaign', 'admin-completeness']],
]) {
  const { ctx, page, errors } = await session(viewport, scheme); await login(page, '0590000000');
  for (const [name, path] of routes) { if (only && !only.includes(name)) continue; await go(page, path); await settle(page, 1200); await shot(page, errors, `${label}-${name}`); }
  await ctx.close();
}
// D48: the parent picker with results, and the add-missing-parent form.
{
  const { ctx, page, errors } = await session({ width: 360, height: 740 }, 'light'); await login(page, '0590000000');
  await go(page, '/admin/parent-link?id=demo-c2&role=father&name=' + encodeURIComponent('اسم تجريبي (ابنة)') + '&gender=f&fam=1'); await settle(page);
  try {
    await page.getByTestId('parent-search').fill('تجريبي'); await settle(page, 1800); await shot(page, errors, 'phone-admin-parent-search');
    await page.getByTestId('parent-add-new').click(); await settle(page); await shot(page, errors, 'phone-admin-parent-add');
    await go(page, '/household/request'); await settle(page); await page.getByRole('button', { name: 'ربط بالوالد' }).click(); await settle(page);
    // The demo account is not the head here, so the head-only search would rightly answer 403: shoot the form only.
    await shot(page, errors, 'phone-household-request-parent');
  } catch (e) { report.push({ screen: 'phone-admin-parent', skipped: String(e).slice(0, 120) }); }
  await ctx.close();
}
await b.close();
fs.writeFileSync('report.json', JSON.stringify(report, null, 1));
const issues = report.filter((r) => r.skipped || r.docDir !== 'rtl' || r.bad?.length || r.flipped?.length || r.over || r.errors?.length);
console.log('screens checked:', report.length, '| with issues:', issues.length);
for (const i of issues) console.log(JSON.stringify(i));
