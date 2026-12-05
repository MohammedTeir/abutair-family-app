// NOTE (2026-12-05): icon, adaptive icon, splash and in-app logo now come from the family's logo via
// design/tools/logo-assets.py. Running this script would overwrite them with the old placeholder;
// The notification icon now comes from design/tools/notification-icon.mjs (D20). Kept for history only.
// Brand mark: the Gazan arch (قنطرة) sheltering an olive tree. Renders every store/launcher asset.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = '/home/user/abutair/apps/mobile/assets/brand/';
const leaf = (x1, y1, x2, y2, b = 0.4) => { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -(y2 - y1) * b, ny = (x2 - x1) * b; return `<path d="M${x1} ${y1}Q${mx + nx} ${my + ny} ${x2} ${y2}Q${mx - nx} ${my - ny} ${x1} ${y1}Z" fill="currentColor" stroke="none"/>`; };
const mark = (sw = 1.6) => `<g fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M4.5 21V10.5a7.5 7.5 0 0 1 15 0V21"/><path d="M2.8 21h18.4"/><path d="M12 1.2l.9 1.1-.9 1.1-.9-1.1z" fill="currentColor"/>
  <path d="M12 20.4v-7"/><path d="M12 16.2c-1.3-.3-2.4-1.1-3-2.5"/><path d="M12 14.2c1.2-.4 2.1-1.2 2.6-2.5"/><path d="M12 13.6V9.6"/>
  ${leaf(9, 13.7, 6.6, 12.5)}${leaf(14.6, 11.7, 17.2, 10.9)}${leaf(12, 9.6, 10.9, 6.9)}${leaf(12, 9.6, 13.6, 7.2)}</g>`;
const svg = (size, { bg, fg, scale }) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${fg}">${bg ? `<rect width="24" height="24" fill="${bg}"/>` : ''}<g transform="translate(12 12) scale(${scale}) translate(-12 -11.2)">${mark()}</g></svg>`;
const jobs = [
  ['icon.png', 1024, { bg: '#3B5A2B', fg: '#FAF7F0', scale: 0.72 }],
  ['adaptive-foreground.png', 1024, { fg: '#FAF7F0', scale: 0.5 }],
  ['adaptive-monochrome.png', 1024, { fg: '#FFFFFF', scale: 0.5 }],
  ['notification-icon.png', 96, { fg: '#FFFFFF', scale: 0.85 }],
  ['splash.png', 512, { fg: '#3B5A2B', scale: 0.9 }],
  ['splash-dark.png', 512, { fg: '#A9C78F', scale: 0.9 }],
];
const b = await chromium.launch();
const p = await b.newPage();
for (const [name, size, o] of jobs) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(`<html><body style="margin:0;background:transparent">${svg(size, o)}</body></html>`);
  await p.screenshot({ path: OUT + name, omitBackground: !o.bg, clip: { x: 0, y: 0, width: size, height: size } });
}
await b.close();
console.log('ok');
