import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { moduleOn, type ModuleKey } from '@/lib/nav';
import { tint, useTheme } from '@/lib/theme';
import { tap } from './motion';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Slide = {
  key: string;
  module?: ModuleKey;
  icon: IconName;
  color: string;
  title: string;
  body: string;
  chips: { icon: IconName; text: string }[];
};

const SLIDES: Slide[] = [
  {
    key: 'welcome', icon: 'compass', color: '#FFD60A',
    title: 'Your whole life, on track',
    body: "Kai isn't just a gym buddy. It's one place for your health, habits, faith, tasks and money, with a coach that connects the dots.",
    chips: [{ icon: 'home', text: 'Today score' }, { icon: 'notifications', text: 'Smart reminders' }, { icon: 'analytics', text: 'Insights' }],
  },
  {
    key: 'kai', module: 'coach', icon: 'sparkles', color: '#A78BFA',
    title: 'Meet Kai, your life coach',
    body: 'Kai reads what you log and tells you the one move that matters most. Ask it to plan your day, review your week or fix a slipping habit.',
    chips: [{ icon: 'chatbubble-ellipses', text: '"Plan my day"' }, { icon: 'trending-up', text: 'Weekly review' }, { icon: 'flag', text: 'Goal setting' }],
  },
  {
    key: 'food', module: 'nutrition', icon: 'restaurant', color: '#FF9F0A',
    title: 'Food, the easy way',
    body: 'Describe a meal and Kai estimates the macros. Re-add recent foods in one tap. Food unlocks once you set your goals, with Kai or by hand.',
    chips: [{ icon: 'flash', text: 'AI macros' }, { icon: 'time', text: 'Recent foods' }, { icon: 'copy', text: 'Copy yesterday' }],
  },
  {
    key: 'water', module: 'water', icon: 'water', color: '#38BDF8',
    title: 'Drink enough water',
    body: 'Tap +250 ml from anywhere. Kai nudges you through the day until you hit your goal.',
    chips: [{ icon: 'add-circle', text: 'One-tap log' }, { icon: 'alarm', text: 'Water breaks' }],
  },
  {
    key: 'habits', module: 'habits', icon: 'flame', color: '#FF5A5F',
    title: 'Habits that stick',
    body: 'Streaks, a year-long heat map and daily alarms for timed habits, with an early heads-up if you want one.',
    chips: [{ icon: 'flame', text: 'Streaks' }, { icon: 'alarm', text: 'Daily alarm' }, { icon: 'ban', text: 'Quit tracker' }],
  },
  {
    key: 'meds', module: 'meds', icon: 'medkit', color: '#F472B6',
    title: 'Never miss a dose',
    body: 'Set your medicines and their times. Kai rings, then keeps nudging every 10 minutes until you tick it off.',
    chips: [{ icon: 'alarm', text: 'Dose alarms' }, { icon: 'repeat', text: 'Repeat until taken' }],
  },
  {
    key: 'tasks', module: 'tasks', icon: 'grid', color: '#818CF8',
    title: 'Do what matters first',
    body: 'Tasks sort into the urgent/important matrix, with deadlines down to the minute and a heads-up 30 minutes before.',
    chips: [{ icon: 'flash', text: 'Do now' }, { icon: 'calendar', text: 'Schedule' }, { icon: 'people', text: 'Delegate' }],
  },
  {
    key: 'money', module: 'finance', icon: 'wallet', color: '#FACC15',
    title: 'Money & debts',
    body: 'Track income and spending, plus who owes you and who you owe, so nothing gets forgotten.',
    chips: [{ icon: 'arrow-down', text: 'Owed to me' }, { icon: 'arrow-up', text: 'I owe' }],
  },
  {
    key: 'prayers', module: 'prayers', icon: 'moon', color: '#2DD4A3',
    title: 'Your prayers',
    body: 'Prayer-time reminders for your location, one-tap check-offs and a full-day streak.',
    chips: [{ icon: 'location', text: 'Local times' }, { icon: 'flame', text: 'Streak' }],
  },
  {
    key: 'cycle', module: 'period', icon: 'flower', color: '#F43F5E',
    title: 'Your cycle, understood',
    body: 'Predictions, symptoms, and food & training tips for each phase. Prayers pause automatically during your period.',
    chips: [{ icon: 'calendar', text: 'Predictions' }, { icon: 'nutrition', text: 'Phase tips' }],
  },
  {
    key: 'yours', icon: 'color-palette', color: '#5EEAD4',
    title: 'Make it yours',
    body: "Pick a theme, and switch off any tab you don't need in Settings. Its reminders and insights go away with it.",
    chips: [{ icon: 'color-palette', text: '12 themes' }, { icon: 'toggle', text: 'Hide tabs' }],
  },
];

/** First-run tour. Tap anywhere to go to the next picture; "Skip" ends it. */
export function IntroSlides() {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, updateProfile } = useAuth();
  const slides = SLIDES.filter((s) => !s.module || moduleOn(profile, s.module));
  const [i, setI] = useState(0);
  const [visible, setVisible] = useState(true);
  const v = useRef(new Animated.Value(0)).current;
  const float = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [i, v]);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(float, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [float]);

  const finish = () => {
    setVisible(false);
    updateProfile({ intro_seen: true }).catch(() => {});
  };
  const next = () => {
    tap();
    if (i >= slides.length - 1) finish();
    else setI(i + 1);
  };
  const s = slides[i];
  const bob = float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={finish} statusBarTranslucent>
      <Pressable onPress={next} style={{ flex: 1 }}>
        <LinearGradient
          colors={[tint(s.color, c.dark ? 0.2 : 0.16), c.dark ? '#050506' : '#FFFFFF', c.dark ? '#050506' : '#FFFFFF']}
          style={{ flex: 1, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 5 }}>
              {slides.map((x, k) => (
                <View key={x.key} style={{ height: 5, width: k === i ? 22 : 6, borderRadius: 3, backgroundColor: k <= i ? s.color : tint(s.color, 0.25) }} />
              ))}
            </View>
            <Pressable onPress={finish} hitSlop={12}>
              <Text style={{ color: c.muted, fontWeight: '800' }}>Skip</Text>
            </Pressable>
          </View>

          <Animated.View
            style={{
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
              gap: 22,
              maxWidth: 520,
              width: '100%',
              alignSelf: 'center',
              opacity: v,
              transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
            }}
          >
            {/* "picture" */}
            <View style={{ width: 260, height: 230, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', width: 230, height: 230, borderRadius: 115, backgroundColor: tint(s.color, 0.1) }} />
              <View style={{ position: 'absolute', width: 170, height: 170, borderRadius: 85, backgroundColor: tint(s.color, 0.14) }} />
              <Animated.View style={{ transform: [{ translateY: bob }] }}>
                <LinearGradient
                  colors={[s.color, tint(s.color, 0.65)]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ width: 104, height: 104, borderRadius: 32, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name={s.icon} size={52} color="#111" />
                </LinearGradient>
              </Animated.View>
              {s.chips.map((ch, k) => {
                const pos = [
                  { left: -4, top: 18 },
                  { right: -6, top: 70 },
                  { left: 10, bottom: 8 },
                ][k];
                return (
                  <Animated.View
                    key={ch.text}
                    style={[
                      {
                        position: 'absolute',
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 11,
                        paddingVertical: 7,
                        borderRadius: 99,
                        backgroundColor: c.dark ? '#17181C' : '#FFFFFF',
                        borderWidth: 1,
                        borderColor: tint(s.color, 0.4),
                        transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, k % 2 ? 6 : -6] }) }],
                      },
                      pos,
                    ]}
                  >
                    <Ionicons name={ch.icon} size={13} color={s.color} />
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{ch.text}</Text>
                  </Animated.View>
                );
              })}
            </View>

            <Text style={{ color: c.dark ? '#FFFFFF' : '#111111', fontSize: 28, fontWeight: '900', textAlign: 'center', letterSpacing: -0.6 }}>{s.title}</Text>
            <Text style={{ color: c.muted, fontSize: 16, lineHeight: 23, textAlign: 'center' }}>{s.body}</Text>
          </Animated.View>

          <View style={{ alignItems: 'center', gap: 10 }}>
            <View style={{ backgroundColor: s.color, borderRadius: 16, paddingVertical: 15, width: '100%', maxWidth: 420, alignItems: 'center' }}>
              <Text style={{ color: '#111', fontWeight: '900', fontSize: 16 }}>{i === slides.length - 1 ? "Let's go" : 'Next'}</Text>
            </View>
            <Text style={{ color: c.muted, fontSize: 12 }}>Tap anywhere to continue</Text>
          </View>
        </LinearGradient>
      </Pressable>
    </Modal>
  );
}
