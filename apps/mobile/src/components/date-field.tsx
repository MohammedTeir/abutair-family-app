import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './text';
import { Icon } from './icon';
import { useTheme } from '@/hooks/use-theme';
import { radius, space, MIN_TOUCH } from '@/theme';

export const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const daysIn = (y: number, m: number) => new Date(Date.UTC(y || 2000, m, 0)).getUTCDate();
type Part = 'day' | 'month' | 'year';

/**
 * Date picker built from the app's own parts (works the same on iOS, Android and web; no native module).
 * Three boxes, day · month · year (read right to left); each opens a list. Emits YYYY-MM-DD in Latin digits once all
 * three are chosen, '' otherwise. Nothing is prefilled: no guess is made for the user.
 */
export function DateField({ label, value, onChange, error, minYear = 1920, maxYear = new Date().getFullYear(), testID = 'date' }: {
  label: string; value: string; onChange: (iso: string) => void; error?: string; minYear?: number; maxYear?: number; testID?: string;
}) {
  const { c } = useTheme();
  const init = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const [d, setD] = useState(init ? Number(init[3]) : 0);
  const [m, setM] = useState(init ? Number(init[2]) : 0);
  const [y, setY] = useState(init ? Number(init[1]) : 0);
  const [open, setOpen] = useState<Part | null>(null);
  const emit = (nd: number, nm: number, ny: number) => {
    const day = nm && nd > daysIn(ny, nm) ? daysIn(ny, nm) : nd; // 31 → 30 when the month changes
    setD(day); setM(nm); setY(ny);
    onChange(day && nm && ny ? `${ny}-${String(nm).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '');
  };
  const options: Record<Part, { v: number; label: string }[]> = {
    day: Array.from({ length: m ? daysIn(y, m) : 31 }, (_, i) => ({ v: i + 1, label: String(i + 1) })),
    month: MONTHS_AR.map((name, i) => ({ v: i + 1, label: `${name} (${i + 1})` })),
    year: Array.from({ length: maxYear - minYear + 1 }, (_, i) => ({ v: maxYear - i, label: String(maxYear - i) })),
  };
  const titles: Record<Part, string> = { day: 'اليوم', month: 'الشهر', year: 'السنة' };
  const shown: Record<Part, string> = { day: d ? String(d) : 'اليوم', month: m ? MONTHS_AR[m - 1]! : 'الشهر', year: y ? String(y) : 'السنة' };
  const pick = (part: Part, v: number) => { setOpen(null); emit(part === 'day' ? v : d, part === 'month' ? v : m, part === 'year' ? v : y); };
  return (
    <View style={styles.wrap} accessibilityLabel={label}>
      <Text variant="label">{label}</Text>
      <View style={styles.row}>
        {(['day', 'month', 'year'] as Part[]).map((part) => {
          const set = part === 'day' ? !!d : part === 'month' ? !!m : !!y;
          return (
            <Pressable key={part} onPress={() => setOpen(part)} accessibilityRole="button" accessibilityLabel={`${label}: ${titles[part]}${set ? ` ${shown[part]}` : ''}`}
              testID={`${testID}-${part}`}
              style={[styles.box, part === 'month' && { flex: 1.4 }, { backgroundColor: c.surface, borderColor: error ? c.danger : c.border }]}>
              <Text color={set ? 'text' : 'muted'} numberOfLines={1} style={{ flex: 1 }}>{shown[part]}</Text>
              <Icon name="calendar" size={18} color={c.muted} />
            </Pressable>
          );
        })}
      </View>
      {error ? <Text variant="caption" color="danger" accessibilityRole="alert">⚠ {error}</Text> : null}
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.4)' }]} onPress={() => setOpen(null)} accessibilityLabel="إغلاق">
          <Pressable style={[styles.sheet, { backgroundColor: c.bg }]} onPress={() => undefined}>
            <Text variant="label" style={{ padding: space.lg }} accessibilityRole="header">{open ? titles[open] : ''}</Text>
            {open ? (
              <FlatList data={options[open]} keyExtractor={(o) => String(o.v)} style={{ maxHeight: 420 }} initialNumToRender={options[open].length}
                initialScrollIndex={open === 'year' ? Math.max(0, Math.min(maxYear - minYear, maxYear - (y || 1990) - 2)) : undefined} // opens near 1990 (adults), selects nothing
                getItemLayout={(_, i) => ({ length: MIN_TOUCH, offset: MIN_TOUCH * i, index: i })}
                renderItem={({ item }) => {
                  const sel = (open === 'day' ? d : open === 'month' ? m : y) === item.v;
                  return (
                    <Pressable onPress={() => pick(open, item.v)} accessibilityRole="button" accessibilityState={{ selected: sel }} testID={`${testID}-opt-${item.v}`}
                      style={[styles.opt, { borderColor: c.hairline }, sel && { backgroundColor: c.primaryContainer }]}>
                      <Text color={sel ? 'primary' : 'text'}>{item.label}</Text>
                    </Pressable>
                  );
                }} />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  row: { flexDirection: 'row', gap: space.sm },
  box: { flex: 1, minHeight: MIN_TOUCH, borderWidth: 1.5, borderRadius: radius.input, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  backdrop: { flex: 1, justifyContent: 'center', padding: space.xl },
  sheet: { borderRadius: radius.card, overflow: 'hidden', maxWidth: 420, width: '100%', alignSelf: 'center' },
  opt: { height: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
});
