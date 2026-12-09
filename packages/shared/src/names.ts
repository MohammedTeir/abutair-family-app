// Name search that ignores how a name was typed (DESIGN D69): hamza forms, taa marbuta, alef maqsura, tatweel,
// common diacritics and spaces. So ابوطير finds أبو طير, and محمد ابو طير finds محمد أبو طير.
const FOLD: [string, string][] = [['أ', 'ا'], ['إ', 'ا'], ['آ', 'ا'], ['ٱ', 'ا'], ['ة', 'ه'], ['ى', 'ي'], ['ـ', ''], [' ', ''],
  ...['ً', 'ٌ', 'ٍ', 'َ', 'ُ', 'ِ', 'ّ', 'ْ'].map((d): [string, string] => [d, ''])];

/** SQL expression: the column folded the same way as `nameKey`. Only literals from FOLD go into the SQL. */
export const nameKeySql = (col: string) => FOLD.reduce((e, [a, b]) => `REPLACE(${e}, '${a}', '${b}')`, col);

/** The search text folded; pass `%${nameKey(q)}%` to `${nameKeySql(col)} LIKE ?`. */
export const nameKey = (q: string) => FOLD.reduce((s, [a, b]) => s.split(a).join(b), q.trim().replace(/\s+/g, ' '));
