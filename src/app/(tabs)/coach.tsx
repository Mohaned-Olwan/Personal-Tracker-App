import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Chip, confirmAsync, IconBtn, Muted, Row } from '@/components/ui';
import { coachChat, type ChatMessage } from '@/lib/ai';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

const CHIPS = [
  'Analyze my last 7 days',
  'How is my sleep affecting my workouts?',
  'Summarize my pending high-priority tasks',
  'Am I hitting my protein target?',
  'Where am I slipping on my habits?',
  'Give me one thing to fix tomorrow',
];

export default function Coach() {
  const c = useTheme();
  const { session } = useAuth();
  const key = `coach-history:${session!.user.id}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((v) => v && setMessages(JSON.parse(v)))
      .catch(() => {});
  }, [key]);

  useEffect(() => {
    AsyncStorage.setItem(key, JSON.stringify(messages.slice(-60))).catch(() => {});
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [messages, key]);

  const send = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const history = messages;
    setMessages([...history, { role: 'user', content: prompt }]);
    setInput('');
    setBusy(true);
    try {
      const reply = await coachChat(prompt, history);
      setMessages((m) => [...m, { role: 'assistant', content: reply || '(no reply)' }]);
    } catch (e: any) {
      setMessages((m) => [...m, { role: 'assistant', content: `Error: ${e?.message ?? e}` }]);
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    if (await confirmAsync('Clear conversation?', undefined, 'Clear')) setMessages([]);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <ScrollView
        ref={scroll as never}
        contentContainerStyle={{ padding: 16, gap: 10, width: '100%', maxWidth: 760, alignSelf: 'center', flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        {messages.length === 0 ? (
          <View style={{ gap: 12, paddingTop: 8 }}>
            <Row gap={10}>
              <Ionicons name="sparkles" size={20} color={c.accent} />
              <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Your coach sees your data</Text>
            </Row>
            <Muted>
              Profile, tasks, notes, and the last 14 days of food, prayers, training, sleep, habits and finance are
              loaded server-side. Ask anything.
            </Muted>
          </View>
        ) : (
          <Row style={{ justifyContent: 'flex-end' }}>
            <IconBtn name="trash-outline" onPress={clear} label="Clear chat" />
          </Row>
        )}
        {messages.map((m, i) => {
          const mine = m.role === 'user';
          return (
            <View
              key={i}
              style={{
                alignSelf: mine ? 'flex-end' : 'flex-start',
                maxWidth: '88%',
                backgroundColor: mine ? c.accent : c.card,
                borderColor: c.border,
                borderWidth: mine ? 0 : 1,
                borderRadius: 16,
                borderBottomRightRadius: mine ? 4 : 16,
                borderBottomLeftRadius: mine ? 16 : 4,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text selectable style={{ color: mine ? c.accentText : c.text, fontSize: 15, lineHeight: 22 }}>
                {m.content}
              </Text>
            </View>
          );
        })}
        {busy ? (
          <Row gap={8} style={{ paddingVertical: 6 }}>
            <ActivityIndicator color={c.accent} />
            <Muted>Reading your numbers…</Muted>
          </Row>
        ) : null}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 10 }} keyboardShouldPersistTaps="handled">
          {CHIPS.map((q) => (
            <Chip key={q} label={q} onPress={() => send(q)} />
          ))}
        </ScrollView>
        <Row style={{ paddingHorizontal: 10, paddingBottom: 10, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask your coach…"
            placeholderTextColor={c.muted}
            multiline
            onKeyPress={(e: any) => {
              if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                e.preventDefault?.();
                send(input);
              }
            }}
            style={{
              flex: 1,
              color: c.text,
              backgroundColor: c.input,
              borderColor: c.border,
              borderWidth: 1,
              borderRadius: 14,
              paddingHorizontal: 14,
              paddingVertical: 11,
              fontSize: 15,
              maxHeight: 120,
            }}
          />
          <Pressable
            onPress={() => send(input)}
            disabled={busy || !input.trim()}
            style={{
              width: 46,
              height: 46,
              borderRadius: 14,
              backgroundColor: c.accent,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: busy || !input.trim() ? 0.4 : 1,
            }}
          >
            <Ionicons name="arrow-up" size={22} color={c.accentText} />
          </Pressable>
        </Row>
      </View>
    </KeyboardAvoidingView>
  );
}
