import type { Section } from './learning';

/** Hand-off from "Build with Kai" to the editor screen (kept in memory; no route params for big objects). */
export type Draft = { title: string; description: string; sections: Section[]; source: 'kai' | 'custom' };
let draft: Draft | null = null;
export const setDraft = (d: Draft | null) => {
  draft = d;
};
/** Read without clearing: the editor can mount twice during page transitions. Cleared on save or "Write my own". */
export const peekDraft = () => draft;
