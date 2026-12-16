import { useEffect, useEffectEvent, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import { CHAT_BUBBLE_MS } from '@/lib/mobile-game';
import {
  chatContent,
  chatText,
  emoteOf,
  phraseSound,
  type ChatMessage,
} from '@/lib/quick-chat';
import { useLocale } from '@/lib/use-locale';
import QuickChat, { EmoteImage, type QuickSay } from './quick-chat';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from './ui/sheet';

// These replies stay on the device. Free text gets a gesture, never a
// fabricated answer about the position or the opponent's hidden pieces.
function response(message: ChatMessage): QuickSay {
  switch (message.phrase) {
    case 'greet':
      return { phrase: 'greet' };
    case 'nice':
    case 'sharp':
      return { phrase: 'thanks' };
    case 'think':
    case 'lag':
      return { emote: 'tea' };
    case 'hurry':
      return { emote: 'sweat' };
    case 'thanks':
      return { emote: 'rose' };
    default:
      return { emote: message.emote === 'thumbs' ? 'smile' : 'thumbs' };
  }
}

export function LeisureBubble({ message }: { message: ChatMessage }) {
  const { t, locale } = useLocale();
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), CHAT_BUBBLE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  const emote = emoteOf(message);
  return emote ? (
    <output className="avatar-emote" aria-live="polite">
      <EmoteImage id={emote} label={t(`emote.${emote}`)} />
    </output>
  ) : (
    <output className="avatar-bubble" aria-live="polite">
      <span className="bubble-text">{chatText(locale, message)}</span>
    </output>
  );
}

export function useLeisureChat(
  clip: (src: string) => void,
  viewport?: CSSProperties,
) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  // Stable keys for the two seats, independent of Banqi's first reveal or
  // undoing it. Show only the seat names in the log.
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [dismissed, setDismissed] = useState(0);
  const last = messages.at(-1);
  const speak = useEffectEvent((message: ChatMessage) => {
    const voice = phraseSound(locale, message);
    if (voice) clip(voice);
  });
  useEffect(() => {
    if (!last) return;
    speak(last);
    if (last.side !== 'red') return;
    const timer = setTimeout(() => {
      const answer = chatContent(response(last))!;
      const at = Date.now();
      setMessages((prev) => [...prev, { ...answer, side: 'black', at }]);
    }, 950);
    return () => clearTimeout(timer);
  }, [last]);

  async function send(say: QuickSay | { text: string }) {
    const content = chatContent(say);
    if (!content || last?.side === 'red') return false;
    const at = Date.now();
    setMessages((prev) => [
      ...prev.slice(-58),
      { ...content, side: 'red', at },
    ]);
    if ('text' in say) setDraft('');
    setOpen(false);
    return true;
  }
  return {
    open,
    setOpen,
    mine: messages.findLast((m) => m.side === 'red' && m.at > dismissed),
    // A late reply to a dismissed message belongs in the log. It must
    // not cover the new move's capture or exposed-general warning.
    theirs: messages.findLast(
      (m, i) => m.side === 'black' && messages[i - 1]?.at > dismissed,
    ),
    dismiss() {
      setDismissed(Date.now());
    },
    reset() {
      setMessages([]);
      setDraft('');
      setOpen(false);
    },
    sheet: (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="game-sheet chat-sheet leisure-chat"
          style={viewport}
          initialFocus={false}
        >
          <div className="sheet-grip" aria-hidden="true" />
          <div className="game-sheet-heading">
            <SheetTitle>{t('leisure.chat')}</SheetTitle>
            <SheetClose
              className="sheet-close-button"
              aria-label={t('dock.chat.close')}
            >
              <X size={21} />
            </SheetClose>
          </div>
          <SheetDescription>{t('leisure.localChat')}</SheetDescription>
          <QuickChat
            layout="sheet"
            messages={messages}
            you="red"
            authors={{ red: t('name.me'), black: t('leisure.opponent') }}
            participant
            busy={last?.side === 'red'}
            chat={draft}
            setChat={setDraft}
            onSend={() => send({ text: draft })}
            onQuick={send}
          />
        </SheetContent>
      </Sheet>
    ),
  };
}
