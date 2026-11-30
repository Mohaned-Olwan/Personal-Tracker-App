import type { KaiTodayProps } from './KaiToday';

/** Push today's numbers to the Android home-screen widget (no-op if the widget module isn't available). */
export function syncWidget(props: KaiTodayProps) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const w = require('./KaiToday').default;
    w?.updateSnapshot?.(props);
  } catch {
    /* widget not installed in this build */
  }
}
