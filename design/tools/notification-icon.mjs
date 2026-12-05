// Renders the approved notification icon (option B, design/notification/b-family-roof.svg) to
// apps/mobile/assets/brand/notification-icon.png: white shape on transparent, 96x96 (Android xxxhdpi, 24 dp).
// Run: NODE_PATH=$(npm root -g) node design/tools/notification-icon.mjs
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const svg = fs.readFileSync(path.join(root, 'design/notification/b-family-roof.svg'), 'utf8');
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 96, height: 96 }, deviceScaleFactor: 1 });
await p.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', '<svg width="96" height="96" ')}</body></html>`);
await p.screenshot({ path: path.join(root, 'apps/mobile/assets/brand/notification-icon.png'), omitBackground: true, clip: { x: 0, y: 0, width: 96, height: 96 } });
await b.close(); console.log('notification-icon.png written');
