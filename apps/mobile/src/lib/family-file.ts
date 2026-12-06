import type { FamilyFile, PersonCard } from '@abutair/shared';
import { GOVERNORATE_LABELS, LIVING_STATUS_LABELS, NEED_LABELS, WAR_DAMAGE_LABELS } from '@abutair/shared';
import { RELATION, ORPHAN_KIND } from './labels';

/** Every value from the server is escaped: names are user-entered text and must never become markup in the PDF. */
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const G = GOVERNORATE_LABELS as Record<string, string>; const S = LIVING_STATUS_LABELS as Record<string, string>; const N = NEED_LABELS as Record<string, string>;
const vital = (p: PersonCard) => (p.vitalStatus === 'martyr' ? 'شهيد' : p.vitalStatus === 'deceased' ? 'متوفى' : '');

/** D36: a printable family file (A4, RTL). Built on the phone from data the server already audited; nothing is stored. */
export function familyFileHtml(f: FamilyFile): string {
  const h = f.household;
  const people: { p: PersonCard; house: string }[] = [
    ...(h.head ? [{ p: h.head, house: '' }] : []),
    ...h.houses.flatMap((ho) => ho.members.map((p) => ({ p, house: ho.motherName ? `بيت ${ho.motherName}` : '' }))),
    ...h.others.map((p) => ({ p, house: '' })),
  ];
  const rows = people.map(({ p, house }, i) => {
    const hl = f.health[p.id];
    const health = hl ? [hl.chronicIllness && `مرض مزمن: ${hl.chronicIllness}`, hl.disability && `إعاقة: ${hl.disability}`, hl.warInjury && `إصابة حرب: ${hl.warInjury}`, hl.pregnantNow && (hl.pregnancyMonth ? `حامل في الشهر ${hl.pregnancyMonth}${hl.pregnancyOverdue ? '، تجاوزت موعد الولادة' : ''}` : 'حامل'), hl.nursing && 'مرضعة'].filter(Boolean).join('، ') : '';
    const status = [vital(p), p.orphanKind ? ORPHAN_KIND[p.orphanKind] : '', p.isWidow ? 'أرملة' : '', p.orphanKind ? (p.sponsored ? 'مكفول' : 'غير مكفول') : ''].filter(Boolean).join('، ');
    return `<tr><td>${i + 1}</td><td>${esc(p.fullName)}</td><td>${esc(p.relation ? RELATION[p.relation] : '')}${house ? `<br><small>${esc(house)}</small>` : ''}</td><td>${esc(p.birthDate ?? '')}</td><td>${esc(f.occupations[p.id] ?? '')}</td><td>${esc(status)}</td><td>${esc(health)}</td></tr>`;
  }).join('');
  const pr = f.profile; const st = f.status;
  const kv = (k: string, v: unknown) => (v ? `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>` : '');
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 14mm; } body { font-family: 'IBM Plex Sans Arabic', 'Noto Naskh Arabic', sans-serif; color: #1d1b16; font-size: 11pt; }
    h1 { font-size: 16pt; margin: 0 0 4px; } .meta { color: #5d5a52; font-size: 9pt; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; } th, td { border: 1px solid #c9c4b8; padding: 4px 6px; text-align: right; vertical-align: top; }
    thead th { background: #eef0e6; } table.kv th { width: 30%; background: #f6f5f0; } small { color: #5d5a52; }
    .sign { display: flex; gap: 24px; margin-top: 28px; } .sign div { flex: 1; border-top: 1px solid #1d1b16; padding-top: 6px; text-align: center; }
    .warn { border: 1px solid #b3261e; color: #b3261e; padding: 6px; font-size: 9pt; margin-bottom: 10px; }
  </style></head><body>
    <h1>ملف أسرة ${esc(h.head?.fullName ?? '')}</h1>
    <div class="meta">الفرع: ${esc(h.branchName)} · أُعدّ في ${esc(f.generatedAt.slice(0, 10))} · عدد الأفراد ${people.length}</div>
    <div class="warn">سري: يحتوي بيانات صحية وأرقام تواصل. للجنة العائلة والجهة المانحة المعنية فقط، ولا يُنشر.</div>
    <table class="kv">
      ${kv('الهاتف', pr?.phonePrimary)}${kv('هاتف بديل', pr?.phoneSecondary)}${kv('المنطقة الأصلية', pr?.originArea)}${kv('أقرب معلم', pr?.landmark)}${kv('دولة الاغتراب', pr?.abroadCountry)}
      ${kv('أضرار البيت', pr?.warDamage ? WAR_DAMAGE_LABELS[pr.warDamage] : '')}
      ${kv('السكن الآن', st ? `${S[st.status] ?? ''} · ${[G[st.governorate], st.area].filter(Boolean).join('، ')}` : '')}
      ${kv('الاحتياجات', st?.needs.length ? st.needs.map((n) => N[n] ?? n).join('، ') : '')}
      ${kv('الأولوية', pr?.admin?.priority ?? '')}
    </table>
    <table><thead><tr><th>#</th><th>الاسم</th><th>الصلة</th><th>الميلاد</th><th>المهنة</th><th>الحالة</th><th>الصحة</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="sign"><div>توقيع مندوب الفرع</div><div>توقيع اللجنة</div><div>الختم</div></div>
  </body></html>`;
}
