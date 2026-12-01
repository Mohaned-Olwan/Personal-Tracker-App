import React, { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { solid, useTheme } from '@/lib/theme';
import { tap } from './motion';

export type Choice<T extends string> = { value: T; label: string; sub?: string; primary?: boolean };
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
  return (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={() => close(null)}>
      <Pressable onPress={() => close(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end', padding: 12 }}>
        <Pressable
          onPress={() => {}}
          style={{ width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: solid(c), borderRadius: 16, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12, marginBottom: 12 }}
        >
          {req ? (
            <>
              <View style={{ gap: 4 }}>
                <Text style={{ color: c.text, fontSize: 17, fontWeight: '500' }}>{req.title}</Text>
                {req.message ? <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>{req.message}</Text> : null}
              </View>
              {req.options.map((o) => (
                <Pressable
                  key={o.value}
                  onPress={() => {
                    tap();
                    close(o.value);
                  }}
                  style={({ pressed }) => ({
                    padding: 14, borderRadius: 12, borderWidth: 1, opacity: pressed ? 0.8 : 1,
                    borderColor: o.primary ? c.accent : c.border, backgroundColor: o.primary ? c.accent : c.cardAlt,
                  })}
                >
                  <Text style={{ color: o.primary ? c.accentText : c.text, fontWeight: '500', fontSize: 15 }}>{o.label}</Text>
                  {o.sub ? <Text style={{ color: o.primary ? c.accentText : c.muted, fontSize: 13, opacity: o.primary ? 0.8 : 1 }}>{o.sub}</Text> : null}
                </Pressable>
              ))}
              <Pressable onPress={() => close(null)} style={{ alignItems: 'center', paddingVertical: 8 }}>
                <Text style={{ color: c.muted, fontWeight: '500' }}>Cancel</Text>
              </Pressable>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
