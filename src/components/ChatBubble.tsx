import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/typography';
import { Markdown } from '@/components/Markdown';
import { useTheme } from '@/lib/theme';

export function ChatBubble({ role, content }: { role: 'user' | 'assistant'; content: string }) {
  const c = useTheme();
  const mine = role === 'user';
  return (
    <View
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: mine ? '85%' : '94%',
        backgroundColor: mine ? c.accent : c.card,
        borderColor: c.border,
        borderWidth: mine ? 0 : 1,
        borderRadius: 16,
        borderBottomRightRadius: mine ? 6 : 18,
        borderBottomLeftRadius: mine ? 18 : 6,
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}
    >
      {mine ? (
        <Text selectable style={{ color: c.accentText, fontSize: 15, lineHeight: 21, fontWeight: '600' }}>
          {content}
        </Text>
      ) : (
        <Markdown text={content} />
      )}
    </View>
  );
}
