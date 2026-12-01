// One pattern for screen-level settings: a small gear at the top (next to the tabs when there are tabs),
// opening a sheet with that screen's settings. Keeps the screen itself for logging and looking.
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect } from 'react';
import { BackHandler, Modal, Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Row } from '@/components/ui';
import { useTheme } from '@/lib/theme';

export function GearButton({ onPress, label = 'Settings' }: { onPress: () => void; label?: string }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
        backgroundColor: c.card, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name="settings-outline" size={18} color={c.muted} />
    </Pressable>
  );
}

/** Tabs (or anything) with the gear on the right. */
export function WithGear({ children, onGear, style, label }: { children: React.ReactNode; onGear: () => void; style?: StyleProp<ViewStyle>; label?: string }) {
  return (
    <Row gap={8} style={style}>
      <View style={{ flex: 1 }}>{children}</View>
      <GearButton onPress={onGear} label={label} />
    </Row>
  );
}

export function SettingsSheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      {/* solid base colour: glass themes have a transparent screen colour */}
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
        <Row style={{ paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.border }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '500', flex: 1 }} numberOfLines={1}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={c.text} />
          </Pressable>
        </Row>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}
