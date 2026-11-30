import { t, type Locale } from './i18n';
import type { Side } from './xiangqi';

/** Quick phrases and emotes for a friend room: one tap sends them, and each viewer reads a
 * phrase in their own language. A message stores the id; `text` keeps the Chinese phrase
 * (or the emote's emoji) for tabs that predate these and for anyone who reads the room JSON.
 */
export const PHRASES = [
  'greet',
  'nice',
  'think',
  'hurry',
  'slip',
  'sharp',
  'yield',
  'lag',
  'again',
  'thanks',
] as const;
export type PhraseId = (typeof PHRASES)[number];

/** The pictures are Microsoft's Fluent Emoji (MIT), `public/emotes/`; see SOURCE.md there. */
export const EMOTES = {
  smile: '😆',
  thumbs: '👍',
  think: '🤔',
  sweat: '😅',
  shock: '😱',
  cry: '😭',
  angry: '😡',
  cool: '😎',
  clap: '👏',
  rose: '🌹',
  sleep: '😴',
  tea: '🍵',
} as const;
export type EmoteId = keyof typeof EMOTES;
export const EMOTE_IDS = Object.keys(EMOTES) as EmoteId[];

export type ChatMessage = {
  side: Side;
  text: string;
  at: number;
  phrase?: PhraseId;
  emote?: EmoteId;
};

export const CHAT_MAX = 120;
/** Besides one message a second, a side may send this many in any `CHAT_BURST_MS`. */
export const CHAT_BURST = 5;
export const CHAT_BURST_MS = 15_000;

const isPhrase = (v: unknown): v is PhraseId =>
  (PHRASES as readonly unknown[]).includes(v);
const isEmote = (v: unknown): v is EmoteId =>
  typeof v === 'string' && Object.hasOwn(EMOTES, v);

/** What a `chat` action asks to say: a phrase or an emote by id, or free text. An unknown id
 * is refused rather than sent as text. Null when there is nothing to send. */
export function chatContent(
  a: Record<string, unknown>,
): Omit<ChatMessage, 'side' | 'at'> | null {
  if (a.phrase !== undefined)
    return isPhrase(a.phrase)
      ? { text: t('zh', `phrase.${a.phrase}`), phrase: a.phrase }
      : null;
  if (a.emote !== undefined)
    return isEmote(a.emote) ? { text: EMOTES[a.emote], emote: a.emote } : null;
  const text = (typeof a.text === 'string' ? a.text : '')
    .trim()
    .slice(0, CHAT_MAX);
  return text ? { text } : null;
}

/** Whether `side` has to wait before saying anything more. */
export function chatTooFast(
  chat: readonly ChatMessage[],
  side: Side,
  now: number,
): boolean {
  const mine = chat.filter((m) => m.side === side);
  const last = mine.at(-1);
  if (last && now - last.at < 1000) return true;
  return mine.filter((m) => now - m.at < CHAT_BURST_MS).length >= CHAT_BURST;
}

/** A message as this viewer reads it. An emote reads as its emoji. */
export function chatText(locale: Locale, m: ChatMessage): string {
  return m.phrase && isPhrase(m.phrase)
    ? t(locale, `phrase.${m.phrase}`)
    : m.text;
}

export const emoteImage = (id: EmoteId) => `/emotes/${id}.webp`;
/** An emote a renderer can draw, or null for text (or an id this build does not know). */
export const emoteOf = (m: ChatMessage): EmoteId | null =>
  m.emote && isEmote(m.emote) ? m.emote : null;
