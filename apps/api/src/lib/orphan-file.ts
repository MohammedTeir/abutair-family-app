// D49: the orphan file (bank or wallet account, guardian ID and phones, addresses, photo) is kept while the person is an
// orphan and for one year after (sponsorship paperwork often runs late), then removed by the daily cron. Also removed
// once the person is recorded as deceased.
import type { Env } from '../env';
import { all, run } from './db';
import { removeMedia } from './media';
import { today } from './http';

export async function purgeAgedOrphanFiles(env: Env) {
  const t = today();
  const keepYears = Number(env.ORPHAN_MAX_AGE || 18) + 1;
  const cutoff = `${Number(t.slice(0, 4)) - keepYears}${t.slice(4)}`;
  const gone = await all<{ person_id: string }>(env,
    `SELECT f.person_id FROM orphan_file f JOIN persons p ON p.id = f.person_id WHERE p.vital_status <> 'alive' OR (p.birth_date IS NOT NULL AND p.birth_date <= ?)`, cutoff);
  for (let i = 0; i < gone.length; i += 90) {
    const chunk = gone.slice(i, i + 90).map((r) => r.person_id);
    await run(env, `DELETE FROM orphan_file WHERE person_id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
  }
  const photos = await all<{ id: string }>(env,
    `SELECT m.id FROM media m JOIN persons p ON p.id = m.ref_id WHERE m.kind = 'orphan' AND m.deleted_at IS NULL AND (p.vital_status <> 'alive' OR (p.birth_date IS NOT NULL AND p.birth_date <= ?))`, cutoff);
  if (photos.length) await removeMedia(env, photos.map((p) => p.id));
  return { files: gone.length, photos: photos.length };
}
