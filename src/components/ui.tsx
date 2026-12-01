import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { ActivityIndicator, Alert, Animated, Dimensions, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type TextInputProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import { Text, TextInput } from '@/components/typography';
import { addDays, prettyDate, today } from '@/lib/date';
import { useKeyboardHeight } from '@/lib/keyboard';
import { radius, shadow, space, tint, useTheme } from '@/lib/theme';
import { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { DUR, EASE, FadeIn, R, R_EASE, SkeletonCards, StaggerCtx, tap, usePop, usePressScale, useReduceMotion } from './motion';
import { DateField } from './pickers';
import { useHeaderInset } from './headerInset';
import { chooseAsync } from './ChoiceHost';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

/* ---------- layout ---------- */

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  contentStyle,
  loading,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** First load in progress: show skeleton cards instead of an empty screen. */
  loading?: boolean;
}) {
  const c = useTheme();
  const kb = useKeyboardHeight();
  const ref = React.useRef<{ scrollTo: (o: { x?: number; y?: number; animated?: boolean }) => void } | null>(null);
  const y = React.useRef(0);
  const counter = React.useRef(0);
  const stagger = React.useMemo(() => ({ next: () => counter.current++ }), []);
  const bg = c.gradient ? 'transparent' : c.bg;
  const top = useHeaderInset();

  // Native: when the keyboard opens, scroll the focused field above it.
  React.useEffect(() => {
    if (!kb || Platform.OS === 'web') return;
    const t = setTimeout(() => {
      const input: any = (TextInput as any).State?.currentlyFocusedInput?.();
      if (!input?.measureInWindow) return;
      input.measureInWindow((_x: number, iy: number, _w: number, ih: number) => {
        const visibleBottom = Dimensions.get('window').height - kb - 24;
        if (iy + ih > visibleBottom) ref.current?.scrollTo({ y: y.current + (iy + ih - visibleBottom), animated: true });
      });
    }, 60);
    return () => clearTimeout(t);
  }, [kb]);

  const inner = (
    <StaggerCtx.Provider value={stagger}>
      <View style={[styles.inner, contentStyle]}>{loading ? <SkeletonCards /> : children}</View>
    </StaggerCtx.Provider>
  );
  if (!scroll) return <View style={[styles.flex, { backgroundColor: bg, paddingBottom: kb, paddingTop: top }]}>{inner}</View>;
  return (
    <ScrollView
      ref={ref as never}
      style={[styles.flex, { backgroundColor: bg }]}
      contentContainerStyle={[styles.scrollContent, { paddingBottom: kb, paddingTop: top }]}
      scrollIndicatorInsets={{ top }}
      keyboardShouldPersistTaps="handled"
      overScrollMode="never"
      onScroll={(e) => (y.current = e.nativeEvent.contentOffset.y)}
      scrollEventThrottle={32}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.card} progressViewOffset={top} />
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
  animate = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  animate?: boolean;
}) {
  const c = useTheme();
  const press = usePressScale(0.98);
  const glass = c.gradient && Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px)' } as ViewStyle) : null;
  // Layout keys (used when cards sit in a grid) must live on the outermost wrapper.
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const { flex, flexBasis, flexGrow, flexShrink, minWidth, maxWidth, width, alignSelf, ...inner } = flat;
  const outer: ViewStyle = { flex, flexBasis, flexGrow, flexShrink, minWidth, maxWidth, width, alignSelf };
  const hasOuter = Object.values(outer).some((v) => v !== undefined);
  const base = [styles.card, { backgroundColor: c.card, borderColor: c.border }, shadow(c.dark), glass, inner];
  const body = onPress ? (
    <R.View style={[press.style, !animate && hasOuter ? outer : null]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tap();
          onPress();
        }}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={base}
      >
        {children}
      </Pressable>
    </R.View>
  ) : (
    <View style={[base, !animate && hasOuter ? outer : null]}>{children}</View>
  );
  return animate ? <FadeIn style={hasOuter ? outer : undefined}>{body}</FadeIn> : body;
}

export function Row({
  children,
  style,
  gap = 8,
  ...a11y
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gap?: number;
} & Pick<ViewProps, 'accessible' | 'accessibilityLabel' | 'accessibilityRole'>) {
  return <View {...a11y} style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

/* ---------- text ---------- */

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useTheme();
  return <Text accessibilityRole="header" style={[styles.h1, { color: c.text }, style]}>{children}</Text>;
}
export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useTheme();
  return <Text accessibilityRole="header" style={[styles.h2, { color: c.text }, style]}>{children}</Text>;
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
  const press = usePressScale(0.97);
  const flexStyle = StyleSheet.flatten(style) ?? {};
  return (
    <R.View style={[press.style, flexStyle.flex != null ? { flex: flexStyle.flex } : null, flexStyle.alignSelf ? { alignSelf: flexStyle.alignSelf } : null]}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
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
        <Row gap={8}>
          {icon ? <Ionicons name={icon} size={small ? 15 : 18} color={fg} /> : null}
          <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>
        </Row>
      )}
    </Pressable>
    </R.View>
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
      onPress={() => {
        tap();
        onPress?.();
      }}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label ?? String(name).replace(/-outline$|-sharp$/, '').replace(/-/g, ' ')}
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
    <View style={[{ gap: 8 }, containerStyle]}>
      {label ? <Label>{label}</Label> : null}
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={label ?? props.placeholder}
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
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? c.accentSoft : c.cardAlt,
          borderColor: active ? c.accent : c.border,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Row gap={4}>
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
  const [w, setW] = React.useState(0);
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const PAD = 4, GAP = 4;
  const itemW = w ? (w - PAD * 2 - GAP * (n - 1)) / n : 0;
  const x = useSharedValue(0);
  const ready = React.useRef(false);
  React.useEffect(() => {
    if (!itemW) return;
    const to = idx * (itemW + GAP);
    // first layout: jump; afterwards: slide
    x.value = ready.current ? withTiming(to, { duration: DUR.fast, easing: R_EASE }) : to;
    ready.current = true;
  }, [idx, itemW, x]);
  const ind = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[styles.segment, { backgroundColor: c.cardAlt, borderColor: c.border }]}
    >
      {itemW ? (
        <R.View
          pointerEvents="none"
          style={[
            { position: 'absolute', top: PAD, bottom: PAD, left: PAD, width: itemW, borderRadius: radius.sm, backgroundColor: c.accentSoft, borderWidth: 1, borderColor: tint(c.accent, 0.45) },
            ind,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) tap();
              onChange(o.value);
            }}
            style={({ pressed }) => [styles.segmentItem, { opacity: pressed && !active ? 0.7 : 1 }, !itemW && active && { backgroundColor: c.accentSoft, borderColor: tint(c.accent, 0.45) }]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ color: active ? c.accent : c.text, opacity: active ? 1 : 0.78, fontWeight: active ? '600' : '500', fontSize: 13 }}>{o.label}</Text>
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
  color,
  label,
}: {
  checked: boolean;
  onPress?: () => void;
  size?: number;
  color?: string;
  label?: string;
}) {
  const c = useTheme();
  const col = color ?? c.accent;
  const { style: popStyle, pop } = usePop();
  const prev = React.useRef(checked);
  React.useEffect(() => {
    if (checked && !prev.current) pop();
    prev.current = checked;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checked]);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={() => {
        tap(checked ? 'light' : 'success');
        onPress?.();
      }}
      hitSlop={Math.max(8, (44 - size) / 2)}
    >
      <R.View
        style={[
          styles.check,
          {
            width: size,
            height: size,
            borderColor: checked ? col : c.border,
            backgroundColor: checked ? col : 'transparent',
          },
          popStyle,
        ]}
      >
        {checked ? <Ionicons name="checkmark" size={size - 6} color={c.accentText} /> : null}
      </R.View>
    </Pressable>
  );
}

export function DateStepper({ date, onChange }: { date: string; onChange: (d: string) => void }) {
  const c = useTheme();
  const isToday = date === today();
  return (
    <View style={[styles.dateStepper, { backgroundColor: c.card, borderColor: c.border }]}>
      <IconBtn name="chevron-back" onPress={() => onChange(addDays(date, -1))} color={c.text} label="Previous day" />
      <View style={{ flex: 1 }}>
        <DateField value={date} onChange={(d) => d && onChange(d)} placeholder={prettyDate(date)} />
      </View>
      {!isToday ? (
        <Pressable onPress={() => onChange(today())} hitSlop={6}>
          <Text style={{ color: c.accent, fontWeight: '500', fontSize: 13, paddingHorizontal: 4 }}>Today</Text>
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
    <View style={{ gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: c.text, fontWeight: '500' }}>{label}</Text>
        <Text style={{ color: c.muted, fontVariant: ['tabular-nums'] }}>
          <Text style={{ color: c.text, fontWeight: '500' }}>{Math.round(value)}</Text> / {max}
          {unit}
          {max > 0 ? `  ·  ${over ? '+' : ''}${Math.round(Math.abs(max - value))}${unit} ${over ? 'over' : 'left'}` : ''}
        </Text>
      </Row>
      <View style={[styles.track, { backgroundColor: c.cardAlt }]}>
        <AnimatedFill pct={pct} color={fill} />
      </View>
    </View>
  );
}

function AnimatedFill({ pct, color }: { pct: number; color: string }) {
  const reduce = useReduceMotion();
  const v = useSharedValue(reduce ? Math.max(0, Math.min(1, pct)) : 0);
  React.useEffect(() => {
    const to = Math.max(0, Math.min(1, pct));
    v.value = reduce ? to : withTiming(to, { duration: DUR.slow, easing: R_EASE });
  }, [pct, v, reduce]);
  // transform (UI thread) instead of width (layout every frame)
  const st = useAnimatedStyle(() => ({ transform: [{ scaleX: v.value }] }));
  return <R.View style={[styles.fill, { width: '100%', backgroundColor: color, transformOrigin: 'left' }, st]} />;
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
      <Row gap={8}>
        {icon ? <Ionicons name={icon} size={14} color={c.muted} /> : null}
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' }}>{label}</Text>
      </Row>
      <Text accessibilityLabel={`${label} ${value}`} style={{ color, fontSize: 28, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{value}</Text>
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
      <View style={{ height, flexDirection: 'row', alignItems: 'stretch', gap: 8 }}>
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
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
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

export function Loading({ slowHint }: { slowHint?: boolean }) {
  const c = useTheme();
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    if (!slowHint) return;
    const t = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(t);
  }, [slowHint]);
  return (
    <View style={[styles.flex, { alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg, gap: 16, padding: 24 }]} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <ActivityIndicator color={c.accent} size="large" />
      {slow ? (
        <>
          <Text style={{ color: c.muted, textAlign: 'center' }}>This is taking longer than usual</Text>
          <Pressable accessibilityRole="button" onPress={() => (Platform.OS === 'web' ? window.location.reload() : null)}
            style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: c.border }}>
            <Text style={{ color: c.text }}>{Platform.OS === 'web' ? 'Reload' : 'Still loading…'}</Text>
          </Pressable>
        </>
      ) : null}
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

/** Themed confirm dialog (same look on web, Android and iOS). */
export async function confirmAsync(title: string, message?: string, destructiveLabel = 'Delete'): Promise<boolean> {
  const r = await chooseAsync(title, message, [{ value: 'yes', label: destructiveLabel, primary: true, danger: /delete|remove|clear/i.test(destructiveLabel) }]);
  return r === 'yes';
}

export const num = (s: string): number => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  inner: { width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, gap: 16, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 12 },
  h1: { fontSize: 28, fontWeight: '500' },
  h2: { fontSize: 17, fontWeight: '500' },
  t: { fontSize: 15, lineHeight: 22 },
  muted: { fontSize: 13, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' },
  btn: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSmall: { minHeight: 36, paddingHorizontal: 12, borderRadius: radius.sm },
  btnText: { fontWeight: '500', fontSize: 15 },
  iconBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 16, minHeight: 48, fontSize: 15 },
  chip: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space(3), minHeight: 36, justifyContent: 'center' },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.md, padding: 4, gap: 4 },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  check: { borderWidth: 1.5, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  dateStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 8,
  },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  stat: { flex: 1, minWidth: 140, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 4 },
});
