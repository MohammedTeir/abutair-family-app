const dateFmt = new Intl.DateTimeFormat('ar-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('ar-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
export const formatDate = (iso: string) => dateFmt.format(new Date(iso));
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
/** Date and time, for short expiries (device grants). */
export const formatWhen = (iso: string) => `${formatDate(iso)} ${formatTime(iso)}`;
export function relativeTime(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'الآن';
  const m = Math.floor(s / 60); if (m < 60) return m === 1 ? 'منذ دقيقة' : m === 2 ? 'منذ دقيقتين' : m <= 10 ? `منذ ${m} دقائق` : `منذ ${m} دقيقة`;
  const h = Math.floor(m / 60); if (h < 24) return h === 1 ? 'منذ ساعة' : h === 2 ? 'منذ ساعتين' : h <= 10 ? `منذ ${h} ساعات` : `منذ ${h} ساعة`;
  const d = Math.floor(h / 24); if (d === 1) return 'أمس'; if (d < 7) return d === 2 ? 'منذ يومين' : `منذ ${d} أيام`;
  return formatDate(iso);
}
export const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Gaza' }).format(new Date());
export const formatMoney = (minor: number, currency: string) => `${(minor / 100).toLocaleString('ar-u-nu-latn')} ${({ ILS: '₪', USD: '$', JOD: 'د.أ', EUR: '€' } as Record<string, string>)[currency] ?? currency}`;
export const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
/** Keeps a phone number or code left-to-right inside Arabic text (Unicode isolate), so "+970…" does not become "…970+". */
export const ltr = (s: string | null | undefined) => (s ? `⁦${s}⁩` : '');
/**
 * Keep only the fields the form set. The shared schemas fill defaults (fatherId: null, isFamilyMember: true, …) even when partial,
 * and a PATCH carrying them would wipe fields the screen never showed.
 */
export const onlySent = <T extends Record<string, unknown>>(parsed: T, input: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(parsed).filter(([k]) => k in input)) as Partial<T>;

/** An Arabic count with the right noun form: 1 فرد، 2 فردان، 3–10 أفراد، 11+ فردًا. forms = [one, two, few, many]. */
export function countAr(n: number, forms: [string, string, string, string]): string {
  if (n === 1) return forms[0];
  if (n === 2) return forms[1];
  const r = n % 100;
  return `${n} ${r >= 3 && r <= 10 ? forms[2] : forms[3]}`;
}
export const PEOPLE: [string, string, string, string] = ['فرد واحد', 'فردان', 'أفراد', 'فردًا'];
export const HOUSES: [string, string, string, string] = ['بيت واحد', 'بيتان', 'بيوت', 'بيتًا'];
export const YEARS: [string, string, string, string] = ['سنة واحدة', 'سنتان', 'سنوات', 'سنة'];
