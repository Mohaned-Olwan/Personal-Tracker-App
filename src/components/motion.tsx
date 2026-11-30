import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';

const native = Platform.OS !== 'web';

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
  distance = 14,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
  distance?: number;
}) {
  const i = useStaggerIndex();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 420,
      delay: delay ?? Math.min(i, 10) * 55,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: native,
    }).start();
  }, [v, i, delay]);
  return (
    <Animated.View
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

export function useCountUp(target: number, duration = 700): number {
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = Date.now();
    const a = from.current;
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      const val = a + (target - a) * e;
      setN(val);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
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

export function usePressScale(to = 0.96) {
  const s = useRef(new Animated.Value(1)).current;
  const animate = (v: number) =>
    Animated.spring(s, { toValue: v, useNativeDriver: native, speed: 40, bounciness: 6 }).start();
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
        Animated.spring(v, { toValue: 1, useNativeDriver: native, speed: 16, bounciness: 9 }),
        Animated.sequence([
          Animated.delay(120),
          Animated.spring(pop, { toValue: 1, useNativeDriver: native, speed: 14, bounciness: 14 }),
        ]),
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
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
          ],
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 16,
          paddingVertical: 11,
          borderRadius: 99,
          backgroundColor: c.dark ? '#1C1D21' : '#FFFFFF',
          borderWidth: 1,
          borderColor: col,
          shadowColor: '#000',
          shadowOpacity: 0.25,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <Ionicons name={msg.icon} size={22} color={col} />
        </Animated.View>
        <Text style={{ color: c.dark ? '#F5F5F7' : '#111', fontWeight: '800', fontSize: 14 }}>{msg.text}</Text>
      </Animated.View>
    </View>
  );
}

/* ---------- theme background ---------- */

/** Full-screen background: solid colour, or the theme's soft gradient with glow blobs. */
export function Backdrop() {
  const c = useTheme();
  if (!c.gradient) return <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]} />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={c.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {Platform.OS === 'web' ? (
        <>
          <Glow color={c.accent} style={{ top: -120, right: -80 }} />
          <Glow color={c.info} style={{ bottom: -140, left: -100 }} />
        </>
      ) : null}
    </View>
  );
}

function Glow({ color, style }: { color: string; style: ViewStyle }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 7000, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(v, { toValue: 0, duration: 7000, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: 340,
          height: 340,
          borderRadius: 170,
          backgroundColor: color,
          opacity: 0.13,
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, 40] }) },
            { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }) },
          ],
        },
        Platform.OS === 'web' ? ({ filter: 'blur(60px)' } as never) : null,
        style,
      ]}
    />
  );
}
