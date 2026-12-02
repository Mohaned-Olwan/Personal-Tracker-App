import React, { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/typography';
import { solid, useTheme } from '@/lib/theme';
import { DialogCard, ModalBackdrop, tap } from './motion';

export type Choice<T extends string> = { value: T; label: string; sub?: string; primary?: boolean; danger?: boolean };
type Req = { title: string; message?: string; options: Choice<string>[]; resolve: (v: string | null) => void };

let current: Req | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Ask the user to pick one of a few options (works the same on web, Android and iOS). Resolves null on cancel. */
export function chooseAsync<T extends string>(title: string, message: string | undefined, options: Choice<T>[]): Promise<T | null> {
  return new Promise((resolve) => {
    current?.resolve(null);
    current = { title, message, options, resolve: resolve as (v: string | null) => void };
    emit();
  });
}

export function ChoiceHost() {
  const c = useTheme();
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  const req = current;
  const close = (v: string | null) => {
    if (!req) return;
    current = null;
    emit();
    req.resolve(v);
  };
  // Mounted only while asking, so it opens on top of any sheet that is already open (e.g. "Delete task?" over the task editor).
  if (!req) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close(null)} statusBarTranslucent>
      <ModalBackdrop onPress={() => close(null)} style={{ justifyContent: 'flex-end', padding: 12 }}>
        {req ? (
          <DialogCard
            style={{ width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: solid(c), borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12, marginBottom: 12 }}
          >
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: c.text, fontSize: 17, fontWeight: '500' }}>{req.title}</Text>
              {req.message ? <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>{req.message}</Text> : null}
            </View>
            {req.options.map((o) => (
              <Pressable
                key={o.value}
                accessibilityRole="button"
                accessibilityLabel={o.sub ? `${o.label}. ${o.sub}` : o.label}
                onPress={() => {
                  tap();
                  close(o.value);
                }}
                style={({ pressed }) => ({
                  padding: 14, minHeight: 48, borderRadius: 12, borderWidth: 1, opacity: pressed ? 0.8 : 1,
                  borderColor: o.primary ? (o.danger ? c.danger : c.accent) : c.border,
                  backgroundColor: o.primary ? (o.danger ? c.danger : c.accent) : c.cardAlt,
                })}
              >
                <Text style={{ color: o.primary ? (o.danger ? '#fff' : c.accentText) : c.text, fontWeight: '500', fontSize: 15 }}>{o.label}</Text>
                {o.sub ? <Text style={{ color: o.primary ? c.accentText : c.muted, fontSize: 13, opacity: o.primary ? 0.8 : 1 }}>{o.sub}</Text> : null}
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" onPress={() => close(null)} style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44 }}>
              <Text style={{ color: c.muted, fontWeight: '500' }}>Cancel</Text>
            </Pressable>
          </DialogCard>
        ) : null}
      </ModalBackdrop>
    </Modal>
  );
}
