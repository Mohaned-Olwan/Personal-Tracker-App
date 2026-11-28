import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Card, Muted, Row, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const ITEMS: { href: Href; icon: IconName; title: string; sub: string }[] = [
  { href: '/prayers', icon: 'moon-outline', title: 'Prayers', sub: 'Five daily toggles + history' },
  { href: '/training', icon: 'barbell-outline', title: 'Training & Sleep', sub: 'Sets, PRs, bedtime, hours' },
  { href: '/finance', icon: 'wallet-outline', title: 'Finance', sub: 'Income, expenses, net' },
  { href: '/notes', icon: 'document-text-outline', title: 'Notes', sub: 'Searchable notes' },
  { href: '/profile', icon: 'person-circle-outline', title: 'Profile', sub: 'Targets, details, log out' },
];

export default function More() {
  const c = useTheme();
  const { profile } = useAuth();
  return (
    <Screen>
      <Muted>Signed in as {profile?.name ?? 'you'}</Muted>
      {ITEMS.map((it) => (
        <Card key={it.title} onPress={() => router.push(it.href)} style={{ paddingVertical: 14 }}>
          <Row gap={14}>
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                backgroundColor: c.accentSoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={it.icon} size={21} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{it.title}</Text>
              <Muted>{it.sub}</Muted>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
