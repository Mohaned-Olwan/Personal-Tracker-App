import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';

const native = Platform.OS !== 'web';
/** One easing curve for the whole app. */
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/* ---------- staggered entrance ---------- */

/** Each Screen resets this so its cards cascade in one after another. */
export const StaggerCtx = createContext<{ next: () => number }>({ next: () => 0 });

export function useStaggerIndex(): number {
  const ctx = useContext(StaggerCtx);
  const idx = useRef<number | null>(null);
  if (idx.current === null) idx.current = ctx.next();
  return idx.current;
}

/** Fade + slide up on mount. */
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
  const still = delay == null && i > 4; // long lists: only the first screenful animates
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  const [moving, setMoving] = useState(!still);
  useEffect(() => {
    if (still) return;
    // start on the next frame, after the screen has mounted, so the first frames aren't dropped
    const raf = requestAnimationFrame(() =>
      Animated.timing(v, {
        toValue: 1,
        duration: 280,
        delay: delay ?? Math.min(i, 4) * 40,
        easing: EASE,
        useNativeDriver: native,
      }).start(() => setMoving(false)),
    );
    return () => cancelAnimationFrame(raf);
  }, [v, i, delay, still]);
  if (still) return <View style={style}>{children}</View>;
  return (
    <Animated.View
      // fading a card with children: draw it once as a texture instead of re-compositing every frame (Android)
      renderToHardwareTextureAndroid={moving}
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/* ---------- count-up numbers ---------- */

/**
 * Tweens a number when it changes. On first render it shows the value at once: animating every number and
 * ring while a screen mounts re-rendered them each frame and made the APK stutter.
 * Updates are capped at ~30 per second for the same reason.
 */
export function useCountUp(target: number, duration = 500): number {
  const [n, setN] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const a = from.current;
    if (a === target) return;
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
  }, [target, duration]);
  return n;
}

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
  const n = useCountUp(Number.isFinite(value) ? value : 0);
  return (
    <Text style={style}>
      {n.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {suffix}
    </Text>
  );
}

/* ---------- press feedback ---------- */

export function usePressScale(to = 0.97) {
  const s = useRef(new Animated.Value(1)).current;
  const animate = (v: number) => Animated.timing(s, { toValue: v, duration: 120, easing: EASE, useNativeDriver: native }).start();
  return {
    style: { transform: [{ scale: s }] },
    onPressIn: () => animate(to),
    onPressOut: () => animate(1),
  };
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

type ToastMsg = { id: number; text: string; icon: React.ComponentProps<typeof Ionicons>['name']; tone: 'good' | 'bad' };
let push: ((m: ToastMsg) => void) | null = null;
let seq = 0;

/** Show a short animated confirmation. Use after every successful log/save. */
export function toast(text = 'Logged', opts?: { icon?: ToastMsg['icon']; tone?: 'good' | 'bad' }) {
  const tone = opts?.tone ?? 'good';
  tap(tone === 'good' ? 'success' : 'warning');
  push?.({ id: ++seq, text, icon: opts?.icon ?? (tone === 'good' ? 'checkmark-circle' : 'alert-circle'), tone });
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
      }, 1600);
    };
    return () => {
      push = null;
    };
  }, [v, pop]);

  if (!msg) return null;
  const col = msg.tone === 'good' ? c.accent : c.danger;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', zIndex: 9999 }]}>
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
