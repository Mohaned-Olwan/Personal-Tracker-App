import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ModuleKey } from '@/lib/nav';
import { tint, useTheme } from '@/lib/theme';
import { EASE, tap } from './motion';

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
    body: 'Describe a meal and Kai estimates the macros. Re-add recent foods in one tap. Food tracking starts once you set your goals, with Kai or by hand.',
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
    body: 'Your to do list sorts into the urgent/important matrix, with deadlines down to the minute and a heads-up 30 minutes before.',
    chips: [{ icon: 'flash', text: 'Do now' }, { icon: 'calendar', text: 'Schedule' }, { icon: 'people', text: 'Delegate' }],
  },
  {
    key: 'money', module: 'finance', icon: 'wallet', color: '#FACC15',
    title: 'Money & debts',
    body: 'Track income and spending, plus who owes you and who you owe, so nothing gets forgotten.',
    chips: [{ icon: 'arrow-down', text: 'Owed to me' }, { icon: 'arrow-up', text: 'I owe' }],
  },
  {
    key: 'fits', icon: 'person-circle', color: '#2DD4A3',
    title: 'Fits your life',
    body: "Cutting, bulking or not training at all, Kai adapts. Muslims get prayer times, women get a cycle tracker, and you switch off anything you don't need.",
    chips: [{ icon: 'options', text: 'Pick what to track' }, { icon: 'moon', text: 'Prayer times' }, { icon: 'flower', text: 'Cycle tracker' }],
  },
  {
    key: 'prayers', module: 'prayers', icon: 'moon', color: '#2DD4A3',
    title: 'Your prayers',
    body: 'Prayer-time reminders for your location, one-tap check-offs and a full-day streak',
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
    body: "Pick a theme, and switch off any tab you don't need. Its reminders and insights go away with it. Sign in to start.",
    chips: [{ icon: 'color-palette', text: '12 themes' }, { icon: 'toggle', text: 'Hide tabs' }],
  },
];

/**
 * Welcome slides, shown once on this device before signing in.
 * Tap anywhere to go to the next picture; "Skip" ends it.
 * (Prayers and Cycle get one combined "Fits your life" slide here, since we don't know you yet.)
 */
export function IntroSlides({ onDone }: { onDone: () => void }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const slides = SLIDES.filter((s) => s.key !== 'prayers' && s.key !== 'cycle');
  const [i, setI] = useState(0);
  const [visible, setVisible] = useState(true);
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 360, easing: EASE, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [i, v]);

  const finish = () => {
    setVisible(false);
    onDone();
  };
  const next = () => {
    tap();
    if (i >= slides.length - 1) finish();
    else setI(i + 1);
  };
  const s = slides[i];

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={finish} statusBarTranslucent>
      <Pressable onPress={next} style={{ flex: 1 }}>
        <View
          style={{ flex: 1, backgroundColor: c.dark ? '#0F0F10' : '#FAFAFA', paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {slides.map((x, k) => (
                <View key={x.key} style={{ height: 4, width: k === i ? 20 : 8, borderRadius: 2, backgroundColor: k <= i ? c.text : c.border }} />
              ))}
            </View>
            <Pressable onPress={finish} hitSlop={12}>
              <Text style={{ color: c.muted, fontWeight: '600' }}>Skip</Text>
            </Pressable>
          </View>

          <Animated.View
            style={{
              flex: 1,
              justifyContent: 'center',
              alignItems: 'center',
              gap: 24,
              maxWidth: 520,
              width: '100%',
              alignSelf: 'center',
              opacity: v,
              transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
            }}
          >
            {/* picture: the module's icon, then what it does as small tags */}
            <View style={{ alignItems: 'center', gap: 20 }}>
              <View style={{ width: 104, height: 104, borderRadius: 28, backgroundColor: tint(s.color, 0.16), borderWidth: 1, borderColor: tint(s.color, 0.3), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={s.icon} size={44} color={s.color} />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                {s.chips.map((ch) => (
                  <View
                    key={ch.text}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
                      backgroundColor: c.dark ? '#17181C' : '#FFFFFF', borderWidth: 1, borderColor: c.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
                    }}
                  >
                    <Ionicons name={ch.icon} size={14} color={c.muted} />
                    <Text style={{ color: c.text, fontWeight: '500', fontSize: 12 }}>{ch.text}</Text>
                  </View>
                ))}
              </View>
            </View>

            <Text style={{ color: c.dark ? '#FFFFFF' : '#111111', fontSize: 28, fontWeight: '500', textAlign: 'center' }}>{s.title}</Text>
            <Text style={{ color: c.muted, fontSize: 16, lineHeight: 23, textAlign: 'center' }}>{s.body}</Text>
          </Animated.View>

          <View style={{ alignItems: 'center', gap: 12 }}>
            <View style={{ backgroundColor: c.accent, borderRadius: 10, paddingVertical: 16, width: '100%', maxWidth: 420, alignItems: 'center' }}>
              <Text style={{ color: c.accentText, fontWeight: '500', fontSize: 16 }}>{i === slides.length - 1 ? "Let's go" : 'Next'}</Text>
            </View>
            <Text style={{ color: c.muted, fontSize: 12 }}>Tap anywhere to continue</Text>
          </View>
        </View>
      </Pressable>
    </Modal>
  );
}
