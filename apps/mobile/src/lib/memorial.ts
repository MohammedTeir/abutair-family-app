import type { MemorialRow } from '@abutair/shared';
import { formatDate } from './format';

/** "الذكرى 3 · استُشهد 1 مايو 2023" — used on the memorial page and the home card. */
export const anniversaryText = (r: MemorialRow) =>
  `${r.years === 1 ? 'الذكرى الأولى' : `الذكرى ${r.years}`} · ${r.vitalStatus === 'martyr' ? 'استُشهد' : 'توفي'}${r.deathDate ? ` ${formatDate(r.deathDate)}` : ''}`;
