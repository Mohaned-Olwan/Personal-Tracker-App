// Exchange rates on a given day, from the free open currency-api (github.com/fawazahmed0/exchange-api, CC0):
// daily rates for 150+ currencies including EGP, with history, served from jsDelivr and a Cloudflare mirror.
import AsyncStorage from '@react-native-async-storage/async-storage';

export const CURRENCIES = ['EGP', 'USD', 'EUR', 'GBP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'TRY', 'INR', 'PKR', 'NGN', 'KES', 'ZAR', 'MAD', 'CAD', 'AUD'];

const mem = new Map<string, number>();
const ymd = (d: Date) => d.toISOString().slice(0, 10);

async function fetchJson(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** How many `to` one `from` was worth on `date` (YYYY-MM-DD). Falls back to the latest rate if that day is missing. */
export async function rateOn(from: string, to: string, date: string): Promise<number> {
  const f = from.toLowerCase(), t = to.toLowerCase();
  if (f === t) return 1;
  const today = ymd(new Date());
  const day = date >= today ? 'latest' : date;
  const key = `fx:${f}:${t}:${day}`;
  if (mem.has(key)) return mem.get(key)!;
  if (day !== 'latest') {
    const saved = await AsyncStorage.getItem(key).catch(() => null);
    if (saved) {
      mem.set(key, Number(saved));
      return Number(saved);
    }
  }
  const urls = [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${day}/v1/currencies/${f}.min.json`,
    `https://${day}.currency-api.pages.dev/v1/currencies/${f}.min.json`,
    ...(day !== 'latest' ? [`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${f}.min.json`] : []),
  ];
  for (const u of urls) {
    try {
      const j = await fetchJson(u);
      const r = Number(j?.[f]?.[t]);
      if (r > 0) {
        mem.set(key, r);
        if (day !== 'latest') AsyncStorage.setItem(key, String(r)).catch(() => {});
        return r;
      }
    } catch {
      /* try the next mirror */
    }
  }
  throw new Error(`No ${from}→${to} rate available`);
}

export const round2 = (n: number) => Math.round(n * 100) / 100;
