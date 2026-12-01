import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { GuidedTour, useTourSpot } from './GuidedTour';
import { useCoachUnread } from '@/lib/coachStore';
import { useNetStatus } from '@/lib/offline';
import { DUR, EASE, R, useEnter } from './motion';
import { BlurView } from 'expo-blur';
import { HeaderInsetCtx } from './headerInset';
import { useSmsAutoSync } from '@/lib/sms';
import { moduleOn, SETTINGS_ITEM, titleFor, visibleNav, type NavItem } from '@/lib/nav';
import { screenBg, solid, useTheme } from '@/lib/theme';

const PANEL_W = 290;
const WIDE = 1000; // at or above this width the sidebar is always visible

/**
 * App frame: top bar with a ☰ button + slide-in sidebar.
 * Phones: the sidebar slides over the content with a dimmed backdrop and
 * its items cascade in. Wide screens (desktop browser): sidebar is pinned.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const wide = width >= WIDE;
  const { profile } = useAuth();
  useSmsAutoSync(!!profile?.sms_enabled, profile?.sms_senders);

  const [open, setOpen] = useState(false);
  const progress = useRef(new Animated.Value(0)).current; // 0 closed -> 1 open

  const [moving, setMoving] = useState(false);
  const [headerH, setHeaderH] = useState(insets.top + 54); // while the drawer slides, the page is drawn from a cached texture
  const animate = useCallback(
    (to: 0 | 1, done?: () => void) => {
      if (to === 1) setOpen(true);
      setMoving(true);
      Animated.timing(progress, {
        toValue: to,
        duration: to ? 280 : 200,
        easing: EASE,
        useNativeDriver: Platform.OS !== 'web',
      }).start(({ finished }) => {
        setMoving(false);
        if (finished && to === 0) setOpen(false);
        done?.();
      });
    },
    [progress],
  );

  // Android hardware back closes the menu first.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      animate(0);
      return true;
    });
    return () => sub.remove();
  }, [open, animate]);

  // Close on navigation.
  useEffect(() => {
    if (open) animate(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Close the drawer first, then switch screens: mounting a new screen while the drawer animates made both stutter.
  const go = (item: NavItem) => {
    if (wide) {
      if (item.path !== pathname) router.navigate(item.path as never);
      return;
    }
    if (item.path === pathname) return animate(0);
    animate(0, () => router.navigate(item.path as never));
  };

  const title = titleFor(pathname);
  const net = useNetStatus();
  // online saves sync in the background; only mention them if they're still waiting after a few seconds
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!net.pending) return setStuck(false);
    const t = setTimeout(() => setStuck(true), 6000);
    return () => clearTimeout(t);
  }, [net.pending]);
  const banner = !net.online ? (
    <View style={[styles.banner, { backgroundColor: c.cardAlt, borderColor: c.border }]}>
      <Ionicons name="cloud-offline-outline" size={16} color={c.warn} />
      <Text style={{ color: c.text, fontSize: 13, flex: 1 }}>
        No internet connection
        <Text style={{ color: c.muted }}>
          {' · '}
          {net.pending ? `${net.pending} change${net.pending > 1 ? 's' : ''} saved on this device, will sync when you're back online` : "you can keep logging, it'll sync later"}
        </Text>
      </Text>
    </View>
  ) : stuck ? (
    <View style={[styles.banner, { backgroundColor: c.cardAlt, borderColor: c.border }]}>
      <Ionicons name="sync-outline" size={16} color={c.muted} />
      <Text style={{ color: c.muted, fontSize: 13, flex: 1 }}>
        Syncing {net.pending} change{net.pending > 1 ? 's' : ''}
      </Text>
    </View>
  ) : null;

  const spot = useTourSpot();
  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top + 6, backgroundColor: wide ? screenBg(c) : 'transparent' }]}>
      {!wide ? (
        <Spotlight on={spot === 'menu'}>
          <Pressable
            onPress={() => animate(open ? 0 : 1)}
            hitSlop={10}
            accessibilityLabel="Open menu"
            style={({ pressed }) => [styles.menuBtn, spot === 'menu' ? { backgroundColor: c.accent, borderColor: c.accent } : { backgroundColor: c.card, borderColor: c.border }, { opacity: pressed ? 0.7 : 1 }]}
          >
            <MenuGlyph color={spot === 'menu' ? c.accentText : c.text} />
          </Pressable>
        </Spotlight>
      ) : null}
      <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
        {title}
      </Text>
      {pathname !== '/notifications' && moduleOn(profile, 'notifications') ? (
        <Spotlight on={spot === 'bell'}>
          <Pressable
            onPress={() => router.navigate('/notifications' as never)}
            hitSlop={10}
            accessibilityLabel="Notifications"
            style={({ pressed }) => [styles.menuBtn, spot === 'bell' ? { backgroundColor: c.accent, borderColor: c.accent } : { backgroundColor: c.card, borderColor: c.border }, { opacity: pressed ? 0.7 : 1 }]}
          >
            <Ionicons name={spot === 'bell' ? 'notifications' : 'notifications-outline'} size={19} color={spot === 'bell' ? c.accentText : c.text} />
          </Pressable>
        </Spotlight>
      ) : null}
    </View>
  );

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: screenBg(c) }}>
        <View style={[styles.pinned, { borderColor: c.border, backgroundColor: c.gradient ? c.card : c.card }]}>
          <SidebarContent pathname={pathname} onSelect={go} insetsTop={insets.top} />
        </View>
        <View style={{ flex: 1 }}>
          {topBar}
          {banner}
          <PageTransition id={pathname}>{children}</PageTransition>
        </View>
        <GuidedTour />
      </View>
    );
  }

  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-PANEL_W - 20, 0] });
  const backdrop = progress.interpolate({ inputRange: [0, 1], outputRange: [0, c.dark ? 0.6 : 0.35] });
  const contentShift = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 24] });
  const contentScale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] });

  return (
    <View style={{ flex: 1, backgroundColor: screenBg(c) }}>
      <Animated.View
        renderToHardwareTextureAndroid={moving}
        style={{ flex: 1, transform: [{ translateX: contentShift }, { scale: contentScale }] }}
      >
        <HeaderInsetCtx.Provider value={headerH}>
          <PageTransition id={pathname}>{children}</PageTransition>
        </HeaderInsetCtx.Provider>
        {/* Translucent header over the content: what scrolls under it shows through, softly blurred */}
        <View style={styles.overlayHeader} onLayout={(e) => setHeaderH(Math.round(e.nativeEvent.layout.height))}>
          <BlurView intensity={40} tint={c.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: translucent(c.gradient ? solid(c) : c.bg, 0.82) }]} />
          {topBar}
          {banner}
        </View>
      </Animated.View>
      <GuidedTour />

      {open ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: backdrop }]}>
            <Pressable style={{ flex: 1 }} onPress={() => animate(0)} accessibilityLabel="Close menu" />
          </Animated.View>
          <Animated.View
            renderToHardwareTextureAndroid={moving}
            style={[
              styles.panel,
              { width: PANEL_W, backgroundColor: solid(c), borderColor: c.border, transform: [{ translateX }] },
            ]}
          >
            <SidebarContent pathname={pathname} onSelect={go} insetsTop={insets.top} progress={progress} />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

function SidebarContent({
  pathname,
  onSelect,
  insetsTop,
  progress,
}: {
  pathname: string;
  onSelect: (i: NavItem) => void;
  insetsTop: number;
  progress?: Animated.Value;
}) {
  const c = useTheme();
  const { profile } = useAuth();
  const kaiUnread = useCoachUnread();
  const sections = visibleNav(profile);
  let idx = 0;

  const row = (item: NavItem) => {
    const active = item.path === '/' ? pathname === '/' : pathname.startsWith(item.path);
    const i = idx++;
    // Staggered cascade: each row slides/fades in a little after the previous one.
    const start = Math.min(0.15 + i * 0.05, 0.8);
    const anim = progress
      ? {
          opacity: progress.interpolate({ inputRange: [0, start, 1], outputRange: [0, 0, 1] }),
          transform: [{ translateX: progress.interpolate({ inputRange: [0, start, 1], outputRange: [-16, -16, 0] }) }],
        }
      : null;
    return (
      <Animated.View key={item.path} style={anim}>
        <Pressable
          onPress={() => onSelect(item)}
          style={({ pressed }) => [
            styles.item,
            { backgroundColor: active ? c.accentSoft : pressed ? c.cardAlt : 'transparent' },
          ]}
        >
          <Ionicons name={(active ? item.icon : `${item.icon}-outline`) as never} size={20} color={active ? c.accent : c.muted} />
          <Text style={{ color: active ? c.accent : c.text, fontWeight: active ? '600' : '400', fontSize: 15, flex: 1 }}>{item.title}</Text>
          {item.path === '/coach' && kaiUnread && !active ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} /> : null}
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <View style={{ flex: 1, paddingTop: insetsTop + 14 }}>
      <View style={styles.brand}>
        <View style={[styles.brandMark, { backgroundColor: c.accent }]}>
          <Text style={{ color: c.accentText, fontWeight: '600', fontSize: 18 }}>K</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '600', fontSize: 16 }}>Kai</Text>
          <Text style={{ color: c.muted, fontSize: 11, fontWeight: '500' }}>Your life, on track</Text>
          <Text style={{ color: c.muted, fontSize: 12 }} numberOfLines={1}>
            {profile?.name ?? ''}
          </Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 16 }}>
        {sections.map((s) => (
          <View key={s.label} style={{ marginTop: 16 }}>
            <Text style={[styles.section, { color: c.muted }]}>{s.label}</Text>
            {s.items.map(row)}
          </View>
        ))}
      </ScrollView>
      <View style={{ padding: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>{row(SETTINGS_ITEM)}</View>
    </View>
  );
}

/** Screen change: a short fade on the UI thread (cards inside then rise in). Off with reduce motion. */
function PageTransition({ id, children }: { id: string; children: React.ReactNode }) {
  return <PageFade key={id}>{children}</PageFade>;
}
function PageFade({ children }: { children: React.ReactNode }) {
  const st = useEnter({ duration: DUR.fast });
  return <R.View style={[{ flex: 1 }, st]}>{children}</R.View>;
}

/** Three-line menu glyph with a shorter middle bar. */
function MenuGlyph({ color }: { color: string }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ width: 18, height: 2, borderRadius: 2, backgroundColor: color }} />
      <View style={{ width: 12, height: 2, borderRadius: 2, backgroundColor: color }} />
      <View style={{ width: 18, height: 2, borderRadius: 2, backgroundColor: color }} />
    </View>
  );
}

/** #RRGGBB (or rgba) at the given opacity. */
function translucent(col: string, a: number) {
  if (/^#[0-9a-f]{6}$/i.test(col)) return `${col}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
  return col;
}

const styles = StyleSheet.create({
  overlayHeader: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  menuBtn: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '500', flex: 1 },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRightWidth: 1,
    borderTopRightRadius: 24,
    borderBottomRightRadius: 24,
    overflow: 'hidden',
  },
  pinned: { width: 260, borderRightWidth: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  brandMark: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  section: { fontSize: 11, fontWeight: '600', marginLeft: 12, marginBottom: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12 },
});

/** Tour highlight: a pulsing accent ring around a header button. */
function Spotlight({ on, children }: { on: boolean; children: React.ReactNode }) {
  const c = useTheme();
  const v = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    if (!on) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, v]);
  return (
    <View>
      {on ? (
        <>
          <View pointerEvents="none" style={{ position: 'absolute', top: -6, left: -6, right: -6, bottom: -6, borderRadius: 16, borderWidth: 2, borderColor: c.accent }} />
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute', top: -6, left: -6, right: -6, bottom: -6, borderRadius: 16, borderWidth: 2, borderColor: c.accent,
              opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
            }}
          />
        </>
      ) : null}
      {children}
    </View>
  );
}
