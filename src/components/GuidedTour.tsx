import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { moduleOn, type ModuleKey } from '@/lib/nav';
import { solid, useTheme } from '@/lib/theme';
import { EASE, tap } from './motion';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Stop = { path: string; module?: ModuleKey; icon: IconName; title: string; body: string; spot?: 'menu' | 'bell' };

/** The tour: one stop per tab the user switched on. It opens each tab as it goes. */
const STOPS: Stop[] = [
  { path: '/', icon: 'home', title: 'Today', body: 'Your day at a glance. The ring is your day score, the quick buttons log water or a meal in one tap, and every card opens its tab.' },
  { path: '/', icon: 'menu', title: 'Open the menu', body: 'Tap the highlighted button at the top left to reach every tab.', spot: 'menu' },
  { path: '/', module: 'notifications', icon: 'notifications', title: 'Your notifications', body: 'The highlighted bell at the top right opens your reminders and alarms.', spot: 'bell' },
  { path: '/coach', module: 'coach', icon: 'sparkles', title: 'Kai, your coach', body: 'Ask Kai to plan your day, review your week or fix a slipping habit. Kai sees what you log here.' },
  { path: '/nutrition', module: 'nutrition', icon: 'restaurant', title: 'Food', body: 'Set your goals once (with Kai or by hand), then log meals. Describe a meal and Kai estimates the calories and protein.' },
  { path: '/water', module: 'water', icon: 'water', title: 'Water', body: 'Tap an amount to log it. Water breaks remind you through the day until you hit your goal.' },
  { path: '/habits', module: 'habits', icon: 'flame', title: 'Habits', body: 'Every day, a few times a week, or on set days. Give a habit a time and it rings like an alarm.' },
  { path: '/meds', module: 'meds', icon: 'medkit', title: 'Medicines', body: 'Add a medicine and its times. It rings at each dose and keeps nudging until you tick it off.' },
  { path: '/tasks', module: 'tasks', icon: 'grid', title: 'To do', body: 'Sorted by important and urgent, so you always know what to do first. Add a time and you get a heads-up before the deadline.' },
  { path: '/training', module: 'training', icon: 'barbell', title: 'Training', body: 'Log your sets and see your PRs and weekly volume.' },
  { path: '/sleep', module: 'sleep', icon: 'bed', title: 'Sleep', body: 'Pick your bed and wake times and the hours are worked out for you. See your last 7 nights at a glance.' },
  { path: '/body', module: 'body', icon: 'body', title: 'Weight & body', body: 'Weigh in in the morning. The trend line smooths out daily water swings.' },
  { path: '/prayers', module: 'prayers', icon: 'moon', title: 'Prayers', body: 'One tap per prayer, with reminders at prayer times for your location.' },
  { path: '/period', module: 'period', icon: 'flower', title: 'Cycle', body: 'Log your period and get predictions, plus food and training tips for each phase.' },
  { path: '/learning', module: 'learning', icon: 'school', title: 'Learning', body: 'Pick a roadmap from the catalog, write your own, or let Kai build one for your goal. Tick topics off as you go.' },
  { path: '/finance', module: 'finance', icon: 'wallet', title: 'Money', body: 'Income and spending, plus a debts list: who owes you and who you owe.' },
  { path: '/notes', module: 'notes', icon: 'document-text', title: 'Notes', body: 'Notes and checklists with colours, labels, pins and reminders.' },
  { path: '/insights', module: 'insights', icon: 'analytics', title: 'Insights', body: 'Your trends over 7, 30 and 90 days, compared with the period before.' },
  { path: '/notifications', module: 'notifications', icon: 'notifications', title: 'Turn on notifications', body: 'Do this now on each device you use, so reminders and alarms can reach you.' },
  { path: '/settings', icon: 'settings', title: 'Make it yours', body: 'Themes, the glass look, notification times, and switching any tab on or off. You can replay this tour from here too.' },
];

let startRequested = false;
let finishedThisSession = false; // stops the tour restarting while intro_seen is still saving
const listeners = new Set<() => void>();

/** Which header button the tour is pointing at right now (AppShell draws the highlight). */
let spot: 'menu' | 'bell' | null = null;
const spotListeners = new Set<() => void>();
function setSpot(s: typeof spot) {
  if (s === spot) return;
  spot = s;
  spotListeners.forEach((l) => l());
}
export function useTourSpot() {
  return React.useSyncExternalStore(
    (l) => {
      spotListeners.add(l);
      return () => spotListeners.delete(l);
    },
    () => spot,
    () => spot,
  );
}
/** Settings → "Replay the tour". */
export function replayTour() {
  startRequested = true;
  listeners.forEach((l) => l());
}

export function GuidedTour() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { profile, updateProfile } = useAuth();
  const [i, setI] = useState<number | null>(null);
  const v = useRef(new Animated.Value(0)).current;

  const stops = STOPS.filter((s) => !s.module || moduleOn(profile, s.module));

  // start automatically the first time (right after setup), or when replayed from Settings
  useEffect(() => {
    if (profile && !profile.intro_seen && i === null && !finishedThisSession) setI(0);
  }, [profile, i]);
  useEffect(() => {
    const l = () => {
      if (startRequested) {
        startRequested = false;
        setI(0);
      }
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const stop = i !== null ? stops[i] : null;
  useEffect(() => {
    setSpot(stop?.spot ?? null);
    if (!stop) return;
    if (pathname !== stop.path) router.navigate(stop.path as never);
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 300, easing: EASE, useNativeDriver: Platform.OS !== 'web' }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  if (!stop || i === null) return null;

  const end = () => {
    finishedThisSession = true;
    setSpot(null);
    setI(null);
    if (profile && !profile.intro_seen) updateProfile({ intro_seen: true }).catch(() => {});
    router.navigate('/' as never);
  };
  const last = i === stops.length - 1;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12, paddingHorizontal: 12, zIndex: 50,
        opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
      }}
    >
      <View
        style={{
          width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: solid(c), borderRadius: 16, borderWidth: 1, borderColor: c.border,
          padding: 16, gap: 12, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 10,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={stop.icon} size={18} color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.muted, fontSize: 12 }}>
              Tour · {i + 1} of {stops.length}
            </Text>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '500' }}>{stop.title}</Text>
          </View>
          <Pressable onPress={end} hitSlop={10}>
            <Text style={{ color: c.muted, fontWeight: '500' }}>Skip</Text>
          </Pressable>
        </View>
        <Text style={{ color: c.text, fontSize: 14, lineHeight: 20 }}>{stop.body}</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {i > 0 ? (
            <Pressable
              onPress={() => setI(i - 1)}
              style={{ paddingHorizontal: 16, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ color: c.text, fontWeight: '500' }}>Back</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              tap();
              if (last) end();
              else setI(i + 1);
            }}
            style={{ flex: 1, minHeight: 40, borderRadius: 10, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: c.accentText, fontWeight: '500' }}>{last ? 'Done' : 'Next'}</Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}
