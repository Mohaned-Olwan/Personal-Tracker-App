import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { addDays, isValidYMD, prettyDate, today } from '@/lib/date';
import { radius, useTheme } from '@/lib/theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/* ---------- layout ---------- */

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  const inner = <View style={[styles.inner, contentStyle]}>{children}</View>;
  if (!scroll) return <View style={[styles.flex, { backgroundColor: c.bg }]}>{inner}</View>;
  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: c.bg }]}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} />
        ) : undefined
      }
    >
      {inner}
    </ScrollView>
  );
}

export function Card({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const c = useTheme();
  const base = [styles.card, { backgroundColor: c.card, borderColor: c.border }, style];
  if (onPress)
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.75 }]}>
        {children}
      </Pressable>
    );
  return <View style={base}>{children}</View>;
}

export function Row({
  children,
  style,
  gap = 8,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
}) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/* ---------- text ---------- */

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useTheme();
  return <Text style={[styles.h1, { color: c.text }, style]}>{children}</Text>;
}
export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useTheme();
  return <Text style={[styles.h2, { color: c.text }, style]}>{children}</Text>;
}
export function T({
  children,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const c = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[styles.t, { color: c.text }, style]}>
      {children}
    </Text>
  );
}
export function Muted({
  children,
  style,
  numberOfLines,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  const c = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[styles.muted, { color: c.muted }, style]}>
      {children}
    </Text>
  );
}
export function Label({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  return <Text style={[styles.label, { color: c.muted }]}>{children}</Text>;
}

/* ---------- inputs ---------- */

export function Btn({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  small,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  const bg =
    variant === 'primary'
      ? c.accent
      : variant === 'danger'
        ? c.dangerSoft
        : variant === 'secondary'
          ? c.cardAlt
          : 'transparent';
  const fg =
    variant === 'primary' ? c.accentText : variant === 'danger' ? c.danger : variant === 'ghost' ? c.accent : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        variant === 'secondary' && { borderWidth: 1, borderColor: c.border },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Row gap={6}>
          {icon ? <Ionicons name={icon} size={small ? 15 : 18} color={fg} /> : null}
          <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>
        </Row>
      )}
    </Pressable>
  );
}

export function IconBtn({
  name,
  onPress,
  color,
  size = 20,
  label,
}: {
  name: IconName;
  onPress?: () => void;
  color?: string;
  size?: number;
  label?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={name} size={size} color={color ?? c.muted} />
    </Pressable>
  );
}

export function Field({
  label,
  style,
  containerStyle,
  ...props
}: TextInputProps & { label?: string; containerStyle?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      {label ? <Label>{label}</Label> : null}
      <TextInput
        placeholderTextColor={c.muted}
        {...props}
        style={[
          styles.input,
          { backgroundColor: c.input, borderColor: c.border, color: c.text },
          props.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 },
          style,
        ]}
      />
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? c.accentSoft : c.cardAlt,
          borderColor: active ? c.accent : c.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Row gap={5}>
        {icon ? <Ionicons name={icon} size={14} color={active ? c.accent : c.muted} /> : null}
        <Text style={{ color: active ? c.accent : c.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      </Row>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const c = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: c.cardAlt, borderColor: c.border }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, active && { backgroundColor: c.card, borderColor: c.border }]}
          >
            <Text style={{ color: active ? c.text : c.muted, fontWeight: '700', fontSize: 13 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Check({
  checked,
  onPress,
  size = 24,
}: {
  checked: boolean;
  onPress?: () => void;
  size?: number;
}) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={[
        styles.check,
        {
          width: size,
          height: size,
          borderColor: checked ? c.accent : c.border,
          backgroundColor: checked ? c.accent : 'transparent',
        },
      ]}
    >
      {checked ? <Ionicons name="checkmark" size={size - 6} color={c.accentText} /> : null}
    </Pressable>
  );
}

export function DateStepper({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  const c = useTheme();
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(date);
  React.useEffect(() => setDraft(date), [date]);
  const isToday = date === today();
  return (
    <View style={[styles.dateStepper, { backgroundColor: c.card, borderColor: c.border }]}>
      <IconBtn name="chevron-back" onPress={() => onChange(addDays(date, -1))} color={c.text} label="Previous day" />
      {editing ? (
        <TextInput
          value={draft}
          onChangeText={setDraft}
          autoFocus
          placeholder="YYYY-MM-DD"
          placeholderTextColor={c.muted}
          onBlur={() => {
            setEditing(false);
            if (isValidYMD(draft)) onChange(draft);
            else setDraft(date);
          }}
          onSubmitEditing={() => {
            setEditing(false);
            if (isValidYMD(draft)) onChange(draft);
          }}
          style={[styles.dateInput, { color: c.text }]}
        />
      ) : (
        <Pressable onPress={() => setEditing(true)} style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{prettyDate(date)}</Text>
          <Text style={{ color: c.muted, fontSize: 12 }}>{date}</Text>
        </Pressable>
      )}
      {!isToday ? (
        <Pressable onPress={() => onChange(today())} hitSlop={6}>
          <Text style={{ color: c.accent, fontWeight: '700', fontSize: 13, paddingHorizontal: 4 }}>Today</Text>
        </Pressable>
      ) : null}
      <IconBtn name="chevron-forward" onPress={() => onChange(addDays(date, 1))} color={c.text} label="Next day" />
    </View>
  );
}

/* ---------- data display ---------- */

export function Progress({
  label,
  value,
  max,
  unit = '',
  color,
}: {
  label: string;
  value: number;
  max: number;
  unit?: string;
  color?: string;
}) {
  const c = useTheme();
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  const over = max > 0 && value > max;
  const fill = over ? c.warn : (color ?? c.accent);
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: c.text, fontWeight: '700' }}>{label}</Text>
        <Text style={{ color: c.muted, fontVariant: ['tabular-nums'] }}>
          <Text style={{ color: c.text, fontWeight: '700' }}>{Math.round(value)}</Text> / {max}
          {unit}
          {max > 0 ? `  ·  ${over ? '+' : ''}${Math.round(Math.abs(max - value))}${unit} ${over ? 'over' : 'left'}` : ''}
        </Text>
      </Row>
      <View style={[styles.track, { backgroundColor: c.cardAlt }]}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: fill }]} />
      </View>
    </View>
  );
}

export function Stat({
  label,
  value,
  sub,
  icon,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: IconName;
  tone?: 'good' | 'bad' | 'neutral';
}) {
  const c = useTheme();
  const color = tone === 'good' ? c.accent : tone === 'bad' ? c.danger : c.text;
  return (
    <View style={[styles.stat, { backgroundColor: c.card, borderColor: c.border }]}>
      <Row gap={6}>
        {icon ? <Ionicons name={icon} size={14} color={c.muted} /> : null}
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>{label}</Text>
      </Row>
      <Text style={{ color, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</Text>
      {sub ? <Text style={{ color: c.muted, fontSize: 12 }}>{sub}</Text> : null}
    </View>
  );
}

/** Minimal dependency-free bar chart. Handles negative values (finance) with a zero line. */
export function Bars({
  data,
  color,
  height = 110,
  format = (v: number) => String(Math.round(v)),
}: {
  data: { label: string; value: number }[];
  color?: string;
  height?: number;
  format?: (v: number) => string;
}) {
  const c = useTheme();
  const max = Math.max(0, ...data.map((d) => d.value));
  const min = Math.min(0, ...data.map((d) => d.value));
  const span = max - min || 1;
  const zeroFromBottom = (-min / span) * height;
  const barColor = color ?? c.accent;
  return (
    <View>
      <View style={{ height, flexDirection: 'row', alignItems: 'stretch', gap: 6 }}>
        {min < 0 ? (
          <View
            style={{ position: 'absolute', left: 0, right: 0, bottom: zeroFromBottom, height: 1, backgroundColor: c.border }}
          />
        ) : null}
        {data.map((d, i) => {
          const h = (Math.abs(d.value) / span) * height;
          const neg = d.value < 0;
          return (
            <View key={i} style={{ flex: 1, position: 'relative' }}>
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: neg ? zeroFromBottom - h : zeroFromBottom,
                  height: Math.max(h, d.value !== 0 ? 2 : 0),
                  backgroundColor: neg ? c.danger : barColor,
                  borderRadius: 4,
                  opacity: i === data.length - 1 ? 1 : 0.72,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
        {data.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ color: c.muted, fontSize: 10 }}>{d.label}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: c.muted, fontSize: 11, marginTop: 4, textAlign: 'right' }}>
        peak {format(max)}
        {min < 0 ? ` · low ${format(min)}` : ''}
      </Text>
    </View>
  );
}

export function Empty({ text, icon = 'sparkles-outline' }: { text: string; icon?: IconName }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 20, gap: 8 }}>
      <Ionicons name={icon} size={26} color={c.muted} />
      <Text style={{ color: c.muted, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  const c = useTheme();
  return (
    <View style={[styles.flex, { alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }]}>
      <ActivityIndicator color={c.accent} size="large" />
    </View>
  );
}

export function Divider() {
  const c = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginVertical: 4 }} />;
}

/* ---------- cross-platform dialogs ---------- */

export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') window.alert(message ? `${title}\n\n${message}` : title);
  else Alert.alert(title, message);
}

export function confirmAsync(title: string, message?: string, destructiveLabel = 'Delete'): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: destructiveLabel, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

export const num = (s: string): number => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  inner: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, gap: 14, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 12 },
  h1: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  h2: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  t: { fontSize: 15, lineHeight: 21 },
  muted: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  btn: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSmall: { minHeight: 34, paddingHorizontal: 12, borderRadius: radius.sm },
  btnText: { fontWeight: '800', fontSize: 15 },
  iconBtn: { padding: 6, borderRadius: radius.sm },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, minHeight: 46, fontSize: 15 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7 },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.md, padding: 3, gap: 3 },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  check: { borderWidth: 2, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  dateStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 6,
  },
  dateInput: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', paddingVertical: 6 },
  track: { height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  stat: { flex: 1, minWidth: 140, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 4 },
});
