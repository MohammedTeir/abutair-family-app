/** Source rules that keep the app right-to-left and stable. Found by the screen checks of 2026-12-05. */
import fs from 'fs';
import path from 'path';

const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === '__tests__' ? [] : files(path.join(dir, e.name))) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);
const src = files(path.join(__dirname, '..')).map((f) => ({ f: path.relative(path.join(__dirname, '..'), f), s: fs.readFileSync(f, 'utf8') }));

test('no physical text alignment (left/right flips differently on Android, iOS and web; use natural alignment)', () => {
  expect(src.filter(({ s }) => /textAlign:\s*'(left|right)'/.test(s)).map(({ f }) => f)).toEqual([]);
});
test('no physical left/right margins, paddings or borders (they do not mirror)', () => {
  expect(src.filter(({ s }) => /(margin|padding|border)(Left|Right)/.test(s)).map(({ f }) => f)).toEqual([]);
});
test('zustand selectors that build arrays use useShallow (otherwise: endless re-render, React error 185)', () => {
  const bad = src.filter(({ s }) => /use(?!Shallow)[A-Z]\w*\(\(s\) => s\.\w+\.(filter|map)\((?:[^()]|\([^()]*\))*\)\)/.test(s)).map(({ f }) => f);
  expect(bad).toEqual([]);
});
