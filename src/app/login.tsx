import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from '@/components/typography';
import { SafeAreaView } from 'react-native-safe-area-context';
import { IntroSlides } from '@/components/IntroSlides';
import { FadeIn } from '@/components/motion';
import { Btn, notify } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useTheme, screenBg } from '@/lib/theme';

const FEATURES: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }[] = [
  { icon: 'sparkles-outline', text: 'Kai, a life coach that reads what you log' },
  { icon: 'grid-outline', text: 'To do list by priority, habits with alarms, notes' },
  { icon: 'heart-outline', text: 'Food, water, sleep, training & medicines' },
  { icon: 'wallet-outline', text: 'Money and debts: who owes who' },
  { icon: 'notifications-outline', text: 'Reminders that keep everything on track' },
];

export default function Login() {
  const c = useTheme();
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  // Welcome slides come first, once per device
  const [welcome, setWelcome] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem('welcome-seen')
      .then((v) => setWelcome(v !== '1'))
      .catch(() => setWelcome(false));
  }, []);

  const onSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e: any) {
      notify('Sign-in failed', e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  if (welcome === null) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: screenBg(c) }]}>
      {welcome ? (
        <IntroSlides
          onDone={() => {
            setWelcome(false);
            AsyncStorage.setItem('welcome-seen', '1').catch(() => {});
          }}
        />
      ) : null}
      <View style={styles.inner}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} />
        <Text style={[styles.title, { color: c.text }]}>Kai</Text>
        <Text style={{ color: c.accent, fontWeight: '600', fontSize: 12, marginTop: 2 }}>The Personal Tracker</Text>
        <Text style={[styles.sub, { color: c.muted }]}>
          Your whole life, on track. One app for your health, habits, tasks and money, with a coach in your pocket.
        </Text>
        <View style={{ gap: 12, marginVertical: 28, alignSelf: 'stretch' }}>
          {FEATURES.map((f, i) => (
            <FadeIn key={f.text} delay={150 + i * 90} style={styles.feature}>
              <Ionicons name={f.icon} size={20} color={c.accent} />
              <Text style={{ color: c.text, flex: 1, fontSize: 15 }}>{f.text}</Text>
            </FadeIn>
          ))}
        </View>
        <Btn title="Continue with Google" icon="logo-google" onPress={onSignIn} loading={busy} style={{ alignSelf: 'stretch' }} />
        <Text style={[styles.fine, { color: c.muted }]}>Your data is private to your account (row-level security)</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: 440, alignSelf: 'center', padding: 24, justifyContent: 'center', alignItems: 'center' },
  logo: { width: 96, height: 96, borderRadius: 22, marginBottom: 20 },
  title: { fontSize: 30, fontWeight: '500' },
  sub: { fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fine: { fontSize: 12, marginTop: 16, textAlign: 'center' },
});
