import { Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, paddingAll } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

/**
 * Android home-screen widget: today's score, water, tasks, medicines and what's next.
 * The app pushes fresh numbers with updateSnapshot() every time it loads Today.
 * Note: widget code runs in its own tiny runtime — no hooks, no outside variables.
 */
export type KaiTodayProps = {
  name: string;
  score: number; // 0..100
  water: string; // "1.2 / 2.5 L"
  tasks: string; // "2 do-now · 5 open"
  meds: string; // "1/3 doses"
  next: string; // "9:00 PM · Vitamin D"
  updated: string; // "10:42 PM"
};

const KaiToday = (props: KaiTodayProps) => {
  'widget';
  return (
    <Column modifiers={[fillMaxSize(), background('#111214'), cornerRadius(24), paddingAll(14)]}>
      <Row modifiers={[fillMaxWidth()]} horizontalArrangement="spaceBetween">
        <Text color="#FFD60A" style={{ fontSize: 13, fontWeight: '800' }}>
          Kai · today
        </Text>
        <Text color="#F5F5F7" style={{ fontSize: 20, fontWeight: '900' }}>
          {`${props.score}%`}
        </Text>
      </Row>
      <LinearProgressIndicator progress={props.score / 100} color="#FFD60A" trackColor="#26272B" modifiers={[fillMaxWidth(), height(6)]} />
      <Spacer modifiers={[height(8)]} />
      <Text color="#F5F5F7" style={{ fontSize: 13 }}>{`Water  ${props.water}`}</Text>
      <Text color="#F5F5F7" style={{ fontSize: 13 }}>{`Tasks  ${props.tasks}`}</Text>
      <Text color="#F5F5F7" style={{ fontSize: 13 }}>{`Meds  ${props.meds}`}</Text>
      <Spacer modifiers={[height(4)]} />
      <Text color="#8A8D94" style={{ fontSize: 12 }} maxLines={1}>{`Next: ${props.next}`}</Text>
    </Column>
  );
};

export default createWidget<KaiTodayProps>('KaiToday', KaiToday, {
  name: '',
  score: 0,
  water: 'Open Kai to sync',
  tasks: '—',
  meds: '—',
  next: '—',
  updated: '',
});
