import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useTheme } from '@/lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const icon =
  (name: IconName, active: IconName) =>
  ({ color, focused }: { color: unknown; focused: boolean }) => (
    <Ionicons name={focused ? active : name} size={22} color={color as string} />
  );

export default function TabsLayout() {
  const c = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerTitleStyle: { fontWeight: '800' },
        headerShadowVisible: false,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.border },
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.muted,
        tabBarLabelStyle: { fontWeight: '700', fontSize: 11 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: icon('pulse-outline', 'pulse') }} />
      <Tabs.Screen name="nutrition" options={{ title: 'Food', tabBarIcon: icon('nutrition-outline', 'nutrition') }} />
      <Tabs.Screen name="habits" options={{ title: 'Habits', tabBarIcon: icon('flame-outline', 'flame') }} />
      <Tabs.Screen name="tasks" options={{ title: 'Tasks', tabBarIcon: icon('checkbox-outline', 'checkbox') }} />
      <Tabs.Screen
        name="coach"
        options={{ title: 'Coach', tabBarIcon: icon('chatbubble-ellipses-outline', 'chatbubble-ellipses') }}
      />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('grid-outline', 'grid') }} />
    </Tabs>
  );
}
