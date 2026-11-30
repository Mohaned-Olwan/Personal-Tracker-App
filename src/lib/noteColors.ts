/** Note background colours, a dark and a light shade each (like Keep). */
export const NOTE_COLORS: { id: string; name: string; dark: string; light: string }[] = [
  { id: 'default', name: 'Default', dark: '', light: '' },
  { id: 'coral', name: 'Coral', dark: '#5C2B29', light: '#FAAFA8' },
  { id: 'peach', name: 'Peach', dark: '#614A19', light: '#F39F76' },
  { id: 'sand', name: 'Sand', dark: '#635D19', light: '#FFF8B8' },
  { id: 'mint', name: 'Mint', dark: '#345920', light: '#E2F6D3' },
  { id: 'sage', name: 'Sage', dark: '#16504B', light: '#B4DDD3' },
  { id: 'fog', name: 'Fog', dark: '#2D555E', light: '#D4E4ED' },
  { id: 'storm', name: 'Storm', dark: '#1E3A5F', light: '#AECCDC' },
  { id: 'dusk', name: 'Dusk', dark: '#42275E', light: '#D3BFDB' },
  { id: 'blossom', name: 'Blossom', dark: '#5B2245', light: '#F6E2DD' },
  { id: 'clay', name: 'Clay', dark: '#442F19', light: '#E9E3D4' },
  { id: 'chalk', name: 'Chalk', dark: '#3C3F43', light: '#EFEFF1' },
];

export function noteBg(id: string | null | undefined, dark: boolean, fallback: string): string {
  const c = NOTE_COLORS.find((x) => x.id === id);
  if (!c || c.id === 'default') return fallback;
  return dark ? c.dark : c.light;
}
