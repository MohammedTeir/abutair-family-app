import type { ReactNode } from 'react';
import { View } from 'react-native';
import { GOVERNORATES, GOVERNORATE_LABELS, LIVING_STATUSES, LIVING_STATUS_LABELS, NEEDS, NEED_LABELS, type Branch } from '@abutair/shared';
import { Chip } from '@/components/ui';
import { Text } from '@/components/text';
import { space } from '@/theme';

export type HouseholdFilter = { branchId?: string; governorate?: string; livingStatus?: string; need?: string; maxPriority?: number };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.xs }} accessibilityLabel={label}>
      <Text variant="label">{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{children}</View>
    </View>
  );
}

/** Pick households by what the registry knows. Each row narrows the selection; "الكل" clears it. */
export function FilterPicker({ value, onChange, branches }: { value: HouseholdFilter; onChange: (f: HouseholdFilter) => void; branches?: Branch[] }) {
  const set = <K extends keyof HouseholdFilter>(k: K, v: HouseholdFilter[K] | undefined) => onChange({ ...value, [k]: v });
  return (
    <View style={{ gap: space.md }}>
      {branches && branches.length > 1 ? (
        <Row label="الفرع">
          <Chip label="كل الفروع" selected={!value.branchId} onPress={() => set('branchId', undefined)} />
          {branches.map((b) => <Chip key={b.id} label={b.name} selected={value.branchId === b.id} onPress={() => set('branchId', b.id)} />)}
        </Row>
      ) : null}
      <Row label="المحافظة">
        <Chip label="الكل" selected={!value.governorate} onPress={() => set('governorate', undefined)} />
        {GOVERNORATES.map((g) => <Chip key={g} label={GOVERNORATE_LABELS[g]} selected={value.governorate === g} onPress={() => set('governorate', g)} />)}
      </Row>
      <Row label="مكان السكن">
        <Chip label="الكل" selected={!value.livingStatus} onPress={() => set('livingStatus', undefined)} />
        {LIVING_STATUSES.map((s) => <Chip key={s} label={LIVING_STATUS_LABELS[s]} selected={value.livingStatus === s} onPress={() => set('livingStatus', s)} />)}
      </Row>
      <Row label="الحاجة">
        <Chip label="الكل" selected={!value.need} onPress={() => set('need', undefined)} />
        {NEEDS.map((n) => <Chip key={n} label={NEED_LABELS[n]} selected={value.need === n} onPress={() => set('need', n)} />)}
      </Row>
      <Row label="الأولوية">
        <Chip label="الكل" selected={!value.maxPriority} onPress={() => set('maxPriority', undefined)} />
        {[1, 2, 3].map((n) => <Chip key={n} label={n === 1 ? 'أولوية 1 فقط' : `من 1 إلى ${n}`} selected={value.maxPriority === n} onPress={() => set('maxPriority', n)} />)}
      </Row>
      <Text variant="caption" color="muted">تعتمد التصفية على حالة السكن والأولوية المسجلتين. الأسر التي لم تسجّل حالتها لا تظهر عند اختيار محافظة أو حاجة.</Text>
    </View>
  );
}
