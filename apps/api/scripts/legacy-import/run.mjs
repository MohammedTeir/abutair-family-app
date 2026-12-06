// D51: reads the old database (read-only SELECTs of the columns the import needs, nothing else), transforms, and writes
// the SQL file plus expected counts. Prints no personal data and no counts: the GitHub logs of this public repo are public.
// Env: LEGACY_DATABASE_URL (old Postgres), ID_ENC_KEY (same key as the Worker). Args: --out <sql> --expected <json> --stats <json>
import { writeFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';
import { transform } from './transform.mjs';
import { toSql, expectedCounts } from './sql.mjs';
import { makeEnc } from './enc.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const [outPath, expectedPath, statsPath] = [arg('--out'), arg('--expected'), arg('--stats')];
const { LEGACY_DATABASE_URL: url, ID_ENC_KEY: keyB64 } = process.env;
if (!url || !keyB64 || !outPath || !expectedPath) { console.error('missing LEGACY_DATABASE_URL, ID_ENC_KEY, --out or --expected'); process.exit(2); }

const HEALTH = 'has_chronic_illness, chronic_illness_type, has_war_injury, war_injury_type';
const QUERIES = {
  users: 'SELECT id, gender FROM users',
  families: `SELECT id, user_id, husband_name, husband_id, husband_birth_date, husband_job, has_disability, disability_type, ${HEALTH},
    wife_name, wife_id, wife_birth_date, wife_job, wife_pregnant, wife_has_disability, wife_disability_type, wife_has_chronic_illness, wife_chronic_illness_type,
    wife_has_war_injury, wife_war_injury_type, primary_phone, secondary_phone, original_residence, current_housing, is_displaced, displaced_location, landmark_near, is_abroad, war_damage_2023, war_damage_description,
    branch, social_status, admin_notes FROM families`,
  members: `SELECT id, family_id, full_name, member_id, birth_date, gender, relationship, is_disabled, disability_type, ${HEALTH} FROM members`,
  orphans: `SELECT id, family_id, orphan_name, orphan_id, orphan_birth_date, gender, guardian_name, guardian_id, guardian_birth_date, father_name, father_id, martyrdom_date, martyrdom_type,
    bank_account_number, account_holder_name, current_address, original_address, mobile_number, backup_mobile_number, (image IS NOT NULL AND image <> '') AS has_image,
    is_disabled, disability_type, ${HEALTH} FROM orphans`,
};

try {
  const sql = neon(url, { fullResults: false });
  const src = {};
  for (const [k, q] of Object.entries(QUERIES)) src[k] = await sql.query(q);
  const result = await transform(src, await makeEnc(keyB64));
  const runId = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const expected = expectedCounts(result);
  writeFileSync(outPath, toSql(result, { auditMeta: { runId, ...expected, ...result.stats } }), { mode: 0o600 });
  writeFileSync(expectedPath, JSON.stringify(expected), { mode: 0o600 });
  if (statsPath) writeFileSync(statsPath, JSON.stringify(result.stats), { mode: 0o600 });
  console.log('legacy import: SQL prepared');
} catch (e) {
  // The driver's message can contain the connection string; print the error class only.
  console.error(`legacy import failed: ${e?.name ?? 'Error'}${e?.code ? ` (${e.code})` : ''}`);
  process.exit(1);
}
