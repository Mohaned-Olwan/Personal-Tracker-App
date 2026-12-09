import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, TextInput as RNTextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import Reanimated, {
  Easing as REasing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { FONT_FAMILY, Text } from '@/components/typography';

/** Reanimated, for components that use the shared motion helpers below. */
export const R = Reanimated;
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';

const native = Platform.OS !== 'web';

/* ---------- motion tokens: one curve, a few durations ---------- */
/** RN Animated version of the curve (older call sites). */
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);
/** Reanimated version of the same curve. */
export const R_EASE = REasing.bezier(0.22, 1, 0.36, 1);
export const DUR = { press: 140, fast: 180, base: 240, slow: 600 } as const;
export const SPRING = { damping: 18, stiffness: 160, mass: 0.9 } as const;

/** True when the phone/browser asks for less motion: entrances, count-ups and pops are skipped. */
export const useReduceMotion = useReducedMotion;

/* ---------- staggered entrance ---------- */

/** Each Screen resets this so its cards cascade in one after another. */
export const StaggerCtx = createContext<{ next: () => number }>({ next: () => 0 });

export function useStaggerIndex(): number {
  const ctx = useContext(StaggerCtx);
  const idx = useRef<number | null>(null);
  if (idx.current === null) idx.current = ctx.next();
  return idx.current;
}

/**
 * Mount animation driven by shared values (UI thread). Used instead of Reanimated "entering"
 * layout animations, which take items out of the page flow on web.
 */
export function useEnter({ delay = 0, distance = 0, scaleFrom = 1, duration = DUR.base, enabled = true }: { delay?: number; distance?: number; scaleFrom?: number; duration?: number; enabled?: boolean } = {}) {
  const reduce = useReducedMotion();
  const on = enabled && !reduce;
  const t = useSharedValue(on ? 0 : 1);
  useEffect(() => {
    if (!on) return;
    t.value = withDelay(delay, withTiming(1, { duration, easing: R_EASE }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return useAnimatedStyle(() => ({
    opacity: t.value,
    transform: [{ translateY: (1 - t.value) * distance }, { scale: scaleFrom + (1 - scaleFrom) * t.value }],
  }));
}

/** Fade + small rise on mount, on the UI thread. Only the first few items of a screen animate. */
export function FadeIn({
  children,
  delay,
  style,
  distance = 8,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
  distance?: number;
}) {
  const i = useStaggerIndex();
  const still = delay == null && i > 5;
  const st = useEnter({ delay: delay ?? Math.min(i, 5) * 45, distance, enabled: !still });
  if (still) return <View style={style}>{children}</View>;
  return <Reanimated.View style={[style, st]}>{children}</Reanimated.View>;
}

/* ---------- count-up numbers ---------- */

/**
 * JS count-up (used for SVG values and on web). Throttled to ~30 updates a second so it doesn't
 * fight other animations; skipped entirely with reduce motion.
 */
export function useCountUp(target: number, duration: number = DUR.slow): number {
  const reduce = useReducedMotion();
  const [n, setN] = useState(reduce ? target : 0);
  const from = useRef(reduce ? target : 0);
  useEffect(() => {
    const a = from.current;
    if (a === target || reduce) {
      from.current = target;
      setN(target);
      return;
    }
    const start = Date.now();
    let raf = 0;
    let last = 0;
    const tick = () => {
      const now = Date.now();
      const t = Math.min(1, (now - start) / duration);
      if (t >= 1 || now - last >= 33) {
        last = now;
        const e = 1 - Math.pow(1 - t, 3);
        setN(a + (target - a) * e);
      }
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target, duration, reduce]);
  return n;
}

function fmtNum(n: number, decimals: number, suffix: string) {
  'worklet';
  const fixed = Math.abs(n).toFixed(decimals);
  const [int, dec] = fixed.split('.');
  let out = '';
  for (let k = 0; k < int.length; k++) {
    if (k > 0 && (int.length - k) % 3 === 0) out += ',';
    out += int[k];
  }
  return `${n < 0 ? '-' : ''}${out}${dec ? `.${dec}` : ''}${suffix}`;
}

const AnimatedInput = Reanimated.createAnimatedComponent(RNTextInput);

/**
 * Animated number. On phones it counts up on the UI thread (no re-renders); on web it uses the JS version.
 * Tabular figures so digits don't jump around.
 */
export function CountUp({
  value,
  decimals = 0,
  style,
  suffix = '',
}: {
  value: number;
  decimals?: number;
  style?: any;
  suffix?: string;
}) {
  const v = Number.isFinite(value) ? value : 0;
  if (!native) return <CountUpJs value={v} decimals={decimals} style={style} suffix={suffix} />;
  return <CountUpNative value={v} decimals={decimals} style={style} suffix={suffix} />;
}

function CountUpJs({ value, decimals, style, suffix }: { value: number; decimals: number; style?: any; suffix: string }) {
  const n = useCountUp(value);
  return <Text style={[{ fontVariant: ['tabular-nums'] }, style]}>{fmtNum(n, decimals, suffix)}</Text>;
}

function CountUpNative({ value, decimals, style, suffix }: { value: number; decimals: number; style?: any; suffix: string }) {
  const reduce = useReducedMotion();
  const sv = useSharedValue(reduce ? value : 0);
  useEffect(() => {
    sv.value = reduce ? value : withTiming(value, { duration: DUR.slow, easing: R_EASE });
  }, [value, reduce, sv]);
  const props = useAnimatedProps(() => {
    const t = fmtNum(sv.value, decimals, suffix);
    return { text: t, defaultValue: t } as Record<string, string>;
  });
  const flat = StyleSheet.flatten(style) ?? {};
  const w = Number(flat.fontWeight ?? 400) >= 600 ? 600 : Number(flat.fontWeight ?? 400) >= 500 ? 500 : 400;
  return (
    <AnimatedInput
      editable={false}
      caretHidden
      underlineColorAndroid="transparent"
      accessibilityLabel={fmtNum(value, decimals, suffix)}
      defaultValue={fmtNum(reduce ? value : 0, decimals, suffix)}
      animatedProps={props as never}
      maxFontSizeMultiplier={1.35}
      style={[style, { padding: 0, margin: 0, includeFontPadding: false, fontVariant: ['tabular-nums'], fontFamily: FONT_FAMILY[w as 400 | 500 | 600], fontWeight: 'normal' }]}
    />
  );
}

/* ---------- press feedback ---------- */

/** Scale to ~0.97 while pressed (UI thread). Put `style` on a Reanimated view (R.View). */
export function usePressScale(to = 0.97) {
  const s = useSharedValue(1);
  const reduce = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return {
    style,
    onPressIn: () => {
      if (!reduce) s.value = withTiming(to, { duration: DUR.press, easing: R_EASE });
    },
    onPressOut: () => {
      s.value = withTiming(1, { duration: DUR.press, easing: R_EASE });
    },
  };
}

/** A quick "pop" for completing something (habit ticked, goal reached). */
export function usePop() {
  const s = useSharedValue(1);
  const reduce = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const pop = () => {
    if (reduce) return;
    s.value = withSequence(withTiming(0.85, { duration: 90, easing: R_EASE }), withSpring(1, { damping: 9, stiffness: 260 }));
  };
  return { style, pop };
}

/* ---------- skeleton loaders ---------- */

/** A placeholder block that gently pulses while data loads (still with reduce motion). */
export function Skeleton({ height = 16, width = '100%', radius: r = 8, style }: { height?: number; width?: number | `${number}%`; radius?: number; style?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  const reduce = useReducedMotion();
  const o = useSharedValue(0.55);
  useEffect(() => {
    if (reduce) return;
    o.value = withRepeat(withTiming(1, { duration: 700, easing: REasing.inOut(REasing.quad) }), -1, true);
  }, [o, reduce]);
  const st = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Reanimated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ height, width, borderRadius: r, backgroundColor: c.cardAlt }, st, style]} />;
}

/** Card-shaped skeletons for a screen that is still loading its data. */
export function SkeletonCards({ count = 3 }: { count?: number }) {
  const c = useTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ gap: 16 }}>
      {Array.from({ length: count }, (_, k) => (
        <View key={k} style={{ backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 }}>
          <Skeleton height={18} width="45%" />
          <Skeleton height={12} width="85%" />
          <Skeleton height={12} width="65%" />
          {k === 0 ? <Skeleton height={64} radius={12} /> : null}
        </View>
      ))}
    </View>
  );
}

/* ---------- celebration (daily goal reached) ---------- */

/** A small burst of dots + success haptic. Mount it with a new `id` each time a goal is reached. */
export function Celebrate({ id, color }: { id: number; color?: string }) {
  const c = useTheme();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (id) tap('success');
  }, [id]);
  if (!id || reduce) return null;
  const cols = [color ?? c.accent, c.info, c.warn, c.accent];
  return (
    <View key={id} pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      {Array.from({ length: 14 }, (_, k) => (
        <Particle key={k} angle={(k / 14) * Math.PI * 2} color={cols[k % cols.length]} />
      ))}
    </View>
  );
}

function Particle({ angle, color }: { angle: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: 750, easing: R_EASE });
  }, [t]);
  const dist = 70 + (Math.abs(Math.sin(angle * 3)) * 30);
  const st = useAnimatedStyle(() => ({
    opacity: 1 - t.value,
    transform: [{ translateX: Math.cos(angle) * dist * t.value }, { translateY: Math.sin(angle) * dist * t.value }, { scale: 1 - t.value * 0.4 }],
  }));
  return <Reanimated.View style={[{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: color }, st]} />;
}

export function tap(kind: 'light' | 'success' | 'warning' = 'light') {
  if (!native) return;
  if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  else
    Haptics.notificationAsync(
      kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
    ).catch(() => {});
}

/* ---------- toast ("Logged ✓") ---------- */

type ToastMsg = { id: number; text: string; icon: React.ComponentProps<typeof Ionicons>['name']; tone: 'good' | 'bad'; action?: { label: string; onPress: () => void } };
let push: ((m: ToastMsg) => void) | null = null;
let seq = 0;

/** Show a short animated confirmation. Use after every successful log/save. */
export function toast(text = 'Logged', opts?: { icon?: ToastMsg['icon']; tone?: 'good' | 'bad'; action?: ToastMsg['action'] }) {
  const tone = opts?.tone ?? 'good';
  tap(tone === 'good' ? 'success' : 'warning');
  push?.({ id: ++seq, text, icon: opts?.icon ?? (tone === 'good' ? 'checkmark-circle' : 'alert-circle'), tone, action: opts?.action });
}

export function ToastHost() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const v = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    push = (m) => {
      setMsg(m);
      if (timer.current) clearTimeout(timer.current);
      v.setValue(0);
      pop.setValue(0);
      Animated.parallel([
        Animated.timing(v, { toValue: 1, duration: 220, easing: EASE, useNativeDriver: native }),
        Animated.timing(pop, { toValue: 1, duration: 220, easing: EASE, useNativeDriver: native }),
      ]).start();
      timer.current = setTimeout(() => {
        Animated.timing(v, { toValue: 0, duration: 220, useNativeDriver: native }).start(() => setMsg(null));
      }, m.action ? 5000 : 1600);
    };
    return () => {
      push = null;
    };
  }, [v, pop]);

  if (!msg) return null;
  const col = msg.tone === 'good' ? c.accent : c.danger;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { alignItems: 'center', zIndex: 9999 }]}>
      <Animated.View
        style={{
          marginTop: insets.top + 12,
          opacity: v,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
          ],
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderRadius: 12,
          backgroundColor: c.dark ? '#1C1D21' : '#FFFFFF',
          borderWidth: 1,
          borderColor: c.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
          shadowColor: '#000',
          shadowOpacity: 0.12,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <Animated.View style={{ opacity: pop }}>
          <Ionicons name={msg.icon} size={22} color={col} />
        </Animated.View>
        <Text style={{ color: c.dark ? '#F5F5F7' : '#111', fontWeight: '600', fontSize: 14 }}>{msg.text}</Text>
        {msg.action ? (
          <Pressable
            hitSlop={10}
            accessibilityRole="button"
            onPress={() => {
              const a = msg.action!;
              if (timer.current) clearTimeout(timer.current);
              setMsg(null);
              a.onPress();
            }}
            style={{ paddingHorizontal: 8, paddingVertical: 4, marginLeft: 4 }}
          >
            <Text style={{ color: c.accent, fontWeight: '700', fontSize: 14 }}>{msg.action.label}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

/* ---------- theme background ---------- */

/** Full-screen background: solid colour, or (glass on) a soft tone shift. */
export function Backdrop() {
  const c = useTheme();
  if (!c.gradient) return <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]} />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/* ---------- modal backdrop ---------- */

/** Dimmed, blurred backdrop for dialogs and sheets. Tap to close. Fades in on the UI thread. */
export function ModalBackdrop({ onPress, children, style }: { onPress?: () => void; children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  const st = useEnter({ duration: DUR.fast });
  return (
    <Reanimated.View style={[StyleSheet.absoluteFill, style, st]}>
      {/* Android: expo-blur draws a translucent layer (real blur there costs frames); iOS/web blur for real */}
      <BlurView intensity={28} tint={c.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onPress} style={[StyleSheet.absoluteFill, { backgroundColor: c.dark ? 'rgba(0,0,0,0.5)' : 'rgba(15,20,30,0.25)' }]} />
      {children}
    </Reanimated.View>
  );
}

/** Dialog card that fades and scales in (0.95 → 1). */
export function DialogCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const st = useEnter({ scaleFrom: 0.95 });
  return (
    <Reanimated.View accessibilityViewIsModal style={[style, st]}>
      {children}
    </Reanimated.View>
  );
}
