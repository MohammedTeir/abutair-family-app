import type { MemorialRow } from '@abutair/shared';
import { formatDate } from './format';

/** "الذكرى ٣ · استُشهد ١ مايو ٢٠٢٣" — used on the memorial page and the home card. */
export const anniversaryText = (r: MemorialRow) =>
  `${r.years === 1 ? 'الذكرى الأولى' : `الذكرى ${r.years}`} · ${r.vitalStatus === 'martyr' ? 'استُشهد' : 'توفي'}${r.deathDate ? ` ${formatDate(r.deathDate)}` : ''}`;
