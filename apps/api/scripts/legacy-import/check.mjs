// D51: checks for the import job. Reads `wrangler d1 execute --json` output files and prints pass/fail only, never
// counts or rows: the logs of this public repository are public.
//   node check.mjs schema-sql | count-sql | branches-sql        print a query
//   node check.mjs schema <out.json>                            production is ready and has no families of its own
//   node check.mjs counts <out.json> <expected.json>            imported rows match what the script produced
//   node check.mjs branch-ids <out.json>                        branch ids, one per line (for clearing the census cache)
import { readFileSync } from 'node:fs';
import { countSql } from './sql.mjs';

const [cmd, file, expectedFile] = process.argv.slice(2);
const row = (f) => { const j = JSON.parse(readFileSync(f, 'utf8')); return (Array.isArray(j) ? j[0] : j).results; };
const fail = (msg) => { console.error(`::error::${msg}`); process.exit(1); };

if (cmd === 'schema-sql') {
  console.log(`SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'orphan_file') AS orphan_file,
    (SELECT COUNT(*) FROM sqlite_master WHERE name = 'branches' AND sql LIKE '%is_holding%') AS holding,
    (SELECT COUNT(*) FROM sqlite_master WHERE name = 'persons' AND sql LIKE '%branch_id%') AS person_branch,
    (SELECT COUNT(*) FROM households WHERE id NOT LIKE 'lg-%') AS own_households`.replace(/\s+/g, ' '));
} else if (cmd === 'count-sql') {
  console.log(countSql());
} else if (cmd === 'branches-sql') {
  console.log('SELECT id FROM branches');
} else if (cmd === 'schema') {
  const r = row(file)[0];
  if (!(r.orphan_file && r.holding && r.person_branch)) fail('Production does not have migrations 0012-0014 yet. Release v1.0.2 (or newer) first, then run the import. قاعدة الإنتاج تنقصها تحديثات 0012 إلى 0014: انشر الإصدار أولًا');
  if (r.own_households > 0) fail('Production already has families registered through the app. The import stops here: merging them with the old records is a decision for the owner. في الإنتاج أسر مسجلة من التطبيق: الدمج قرار المالك');
  console.log('schema: ready; production has no families of its own');
} else if (cmd === 'counts') {
  const got = row(file)[0]; const want = JSON.parse(readFileSync(expectedFile, 'utf8'));
  // Exact, except that a record the import would remove but someone touched in the app stays (sql.mjs untouched): bounded by _slack.
  const slack = want._slack ?? {};
  const bad = Object.keys(want).filter((k) => k !== '_slack' && !(Number(got[k]) >= Number(want[k]) && Number(got[k]) <= Number(want[k]) + Number(slack[k] ?? 0)));
  if (bad.length) fail(`imported rows do not match in: ${bad.join(', ')}`);
  console.log('counts: match');
} else if (cmd === 'branch-ids') {
  for (const r of row(file)) console.log(r.id);
} else fail(`unknown command ${cmd}`);
