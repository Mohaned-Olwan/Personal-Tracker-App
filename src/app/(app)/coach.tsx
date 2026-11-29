import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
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
import { ChatBubble } from '@/components/ChatBubble';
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
  const { session, profile } = useAuth();
  const firstName = profile?.name?.split(' ')[0];
  const key = `coach-history:${session!.user.id}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  // A screen (e.g. the cycle guide) can open Kai with a ready question: /coach?q=...
  const { q } = useLocalSearchParams<{ q?: string }>();
  const sentQ = useRef<string | null>(null);
  const loaded = useRef(false);
  const scroll = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((v) => v && setMessages(JSON.parse(v)))
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
      });
  }, [key]);

  useEffect(() => {
    AsyncStorage.setItem(key, JSON.stringify(messages.slice(-60))).catch(() => {});
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [messages, key]);

  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const send = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const history = messagesRef.current; // ref: always the latest list, even from timers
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

  useEffect(() => {
    if (!q || sentQ.current === q) return;
    const t = setInterval(() => {
      if (!loaded.current) return;
      clearInterval(t);
      sentQ.current = q;
      send(String(q));
    }, 100);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const clear = async () => {
    if (await confirmAsync('Clear conversation?', undefined, 'Clear')) setMessages([]);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}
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
              <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Hey{firstName ? ` ${firstName}` : ''}, I'm Kai.</Text>
            </Row>
            <Muted>
              Let's tackle your tasks, habits and fitness goals today. I can see your last 90 days of food, training,
              sleep, habits, tasks and money, so ask me anything or tap a prompt below.
            </Muted>
          </View>
        ) : (
          <Row style={{ justifyContent: 'flex-end' }}>
            <IconBtn name="trash-outline" onPress={clear} label="Clear chat" />
          </Row>
        )}
        {messages.map((m, i) => (
          <ChatBubble key={i} role={m.role} content={m.content} />
        ))}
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
            placeholder="Message Kai…"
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
