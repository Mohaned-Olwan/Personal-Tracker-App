import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, notify } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

const FEATURES: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }[] = [
  { icon: 'nutrition-outline', text: 'Calories & protein with AI meal estimates' },
  { icon: 'moon-outline', text: 'Prayers, sleep and training in one log' },
  { icon: 'flame-outline', text: 'Habits to build, habits to kill — with streaks' },
  { icon: 'chatbubble-ellipses-outline', text: 'Kai, your AI coach, reads your actual data' },
];

export default function Login() {
  const c = useTheme();
  const { signInWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);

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

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]}>
      <View style={styles.inner}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} />
        <Text style={[styles.title, { color: c.text }]}>Kai</Text>
        <Text style={{ color: c.accent, fontWeight: '800', letterSpacing: 2, fontSize: 12, marginTop: 2 }}>THE PERSONAL TRACKER</Text>
        <Text style={[styles.sub, { color: c.muted }]}>
          Track it daily. Measure it honestly. Fix what the numbers show.
        </Text>
        <View style={{ gap: 12, marginVertical: 28, alignSelf: 'stretch' }}>
          {FEATURES.map((f) => (
            <View key={f.text} style={styles.feature}>
              <Ionicons name={f.icon} size={20} color={c.accent} />
              <Text style={{ color: c.text, flex: 1, fontSize: 15 }}>{f.text}</Text>
            </View>
          ))}
        </View>
        <Btn title="Continue with Google" icon="logo-google" onPress={onSignIn} loading={busy} style={{ alignSelf: 'stretch' }} />
        <Text style={[styles.fine, { color: c.muted }]}>Your data is private to your account (row-level security).</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: 440, alignSelf: 'center', padding: 24, justifyContent: 'center', alignItems: 'center' },
  logo: { width: 96, height: 96, borderRadius: 22, marginBottom: 20 },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  sub: { fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  fine: { fontSize: 12, marginTop: 14, textAlign: 'center' },
});
