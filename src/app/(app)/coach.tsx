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
import { useKeyboardHeight } from '@/lib/keyboard';
import { useTheme, screenBg } from '@/lib/theme';

const CHIPS = [
  'Plan my day',
  'Analyze my last 7 days',
  'What should I do first today?',
  'Where am I slipping on my habits?',
  'How is my sleep affecting everything?',
  'Am I on track with money?',
  'Am I hitting my protein target?',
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
  const kb = useKeyboardHeight();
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
      // Never leave the composer locked: give up after 60 s with a clear message.
      const reply = await Promise.race([
        coachChat(prompt, history),
        new Promise<string>((_, rej) => setTimeout(() => rej(new Error('Kai took too long to answer. Try again.')), 60_000)),
      ]);
      setMessages((m) => [...m, { role: 'assistant', content: reply || '(no reply)' }]);
    } catch (e: any) {
      setMessages((m) => [...m, { role: 'assistant', content: `Couldn't answer: ${e?.message ?? e}` }]);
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
      style={{ flex: 1, backgroundColor: screenBg(c) }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}
    >
      <View style={{ flex: 1, paddingBottom: Platform.OS === 'ios' ? 0 : kb }}>
      <ScrollView
        ref={scroll as never}
        contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center', flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        {messages.length === 0 ? (
          <View style={{ gap: 12, paddingTop: 8 }}>
            <Row gap={12}>
              <Ionicons name="sparkles" size={20} color={c.accent} />
              <Text style={{ color: c.text, fontSize: 18, fontWeight: '600' }}>Hey{firstName ? ` ${firstName}` : ''}, I'm Kai.</Text>
            </Row>
            <Muted>
              I'm your life coach. I can see what you log here: tasks, habits, health, money and more. I can plan your day,
              find what's slipping and pick the one move that matters most. Ask me anything, or tap a prompt below.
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
          <Row gap={8} style={{ paddingVertical: 8 }}>
            <ActivityIndicator color={c.accent} />
            <Muted>Kai is thinking…</Muted>
          </Row>
        ) : null}
      </ScrollView>

      <View style={{ borderTopWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 12 }} keyboardShouldPersistTaps="handled">
          {CHIPS.map((q) => (
            <Chip key={q} label={q} onPress={() => send(q)} />
          ))}
        </ScrollView>
        <Row style={{ paddingHorizontal: 12, paddingBottom: 12, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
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
              borderRadius: 12,
              paddingHorizontal: 16,
              paddingVertical: 12,
              fontSize: 15,
              maxHeight: 120,
            }}
          />
          <Pressable
            onPress={() => send(input)}
            disabled={busy || !input.trim()}
            style={{
              width: 48,
              height: 48,
              borderRadius: 12,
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
      </View>
    </KeyboardAvoidingView>
  );
}
