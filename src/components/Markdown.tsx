import React from 'react';
import { View, type TextStyle } from 'react-native';
import { Text } from '@/components/typography';
import { useTheme } from '@/lib/theme';

/**
 * Tiny Markdown renderer for AI replies (no dependency).
 * Supports: # headings, - / * / • bullets, 1. lists, **bold**, *italic*, `code`,
 * | tables |, and <br>. Anything else renders as plain text.
 */
export function Markdown({ text, color, size = 15 }: { text: string; color?: string; size?: number }) {
  const c = useTheme();
  const fg = color ?? c.text;
  const lines = text.replace(/<br\s*\/?>/gi, '\n').replace(/\r/g, '').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  const base: TextStyle = { color: fg, fontSize: size, lineHeight: size * 1.45 };

  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();

    if (!t || /^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      i++;
      continue;
    }

    // table: consecutive lines starting with |
    if (t.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
        if (!cells.every((x) => /^:?-{2,}:?$/.test(x))) rows.push(cells);
        i++;
      }
      // Phone screens are too narrow for real tables, so each row becomes a small card:
      // first column = title, the rest = "Header: value" lines.
      const [head, ...body] = rows;
      const dataRows = body.length ? body : [head];
      const headers = body.length ? head : [];
      blocks.push(
        <View key={key++} style={{ gap: 8 }}>
          {dataRows.map((r, ri) => (
            <View key={ri} style={{ backgroundColor: c.cardAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 4 }}>
              <Text style={[base, { fontWeight: '600' }]}>{inline(r[0] ?? '', fg, c.card)}</Text>
              {r.slice(1).map((cell, ci) =>
                cell && cell !== '-' && cell !== '—' ? (
                  <Text key={ci} style={[base, { fontSize: size - 1 }]}>
                    {headers[ci + 1] ? <Text style={{ color: c.muted, fontWeight: '500' }}>{stripMd(headers[ci + 1])}: </Text> : null}
                    {inline(cell, fg, c.card)}
                  </Text>
                ) : null,
              )}
            </View>
          ))}
        </View>,
      );
      continue;
    }

    // heading
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const lvl = h[1].length;
      blocks.push(
        <Text key={key++} style={[base, { fontWeight: '600', fontSize: size + (lvl <= 2 ? 3 : 1), marginTop: 4 }]}>
          {inline(h[2], fg, c.cardAlt)}
        </Text>,
      );
      i++;
      continue;
    }

    // list item
    const li = t.match(/^([-*•]|\d+[.)])\s+(.*)$/);
    if (li) {
      const bullet = /\d/.test(li[1]) ? li[1].replace(')', '.') : '•';
      const indent = line.length - line.trimStart().length > 1 ? 14 : 0;
      blocks.push(
        <View key={key++} style={{ flexDirection: 'row', gap: 8, paddingLeft: indent }}>
          <Text style={[base, { minWidth: 16, color: c.accent, fontWeight: '600' }]}>{bullet}</Text>
          <Text style={[base, { flex: 1 }]}>{inline(li[2], fg, c.cardAlt)}</Text>
        </View>,
      );
      i++;
      continue;
    }

    // paragraph
    blocks.push(
      <Text key={key++} style={base}>
        {inline(t, fg, c.cardAlt)}
      </Text>,
    );
    i++;
  }

  return <View style={{ gap: 8 }}>{blocks}</View>;
}

const stripMd = (x: string) => x.replace(/[*_`]/g, '');

/** **bold**, *italic* / _italic_, `code` */
function inline(s: string, color: string, codeBg: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**') || tok.startsWith('__')) out.push(<Text key={k++} style={{ fontWeight: '600', color }}>{tok.slice(2, -2)}</Text>);
    else if (tok.startsWith('`')) out.push(<Text key={k++} style={{ fontFamily: 'monospace', backgroundColor: codeBg }}>{tok.slice(1, -1)}</Text>);
    else out.push(<Text key={k++} style={{ fontWeight: '500' }}>{tok.slice(1, -1)}</Text>);
    last = m.index + tok.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}
