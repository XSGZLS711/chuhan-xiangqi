import { useEffect, useEffectEvent, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import type { LeisureFriend } from './leisure-friend';
import { opposite, type Side } from '@/lib/xiangqi';
import { playerName } from '@/lib/i18n';
import { CHAT_BUBBLE_MS, recentChat } from '@/lib/mobile-game';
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

// Seats unmount during review and simulation. Keep local deadlines on the
// table so returning never renews a bubble. Online messages use recentChat
// with the room's adjusted clock instead.
function useLocalBubble(message?: ChatMessage) {
  const [expired, setExpired] = useState(0);
  const at = message?.at;
  useEffect(() => {
    if (at === undefined) return;
    const remaining = at + CHAT_BUBBLE_MS - Date.now();
    const timer = setTimeout(() => setExpired(at), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [at]);
  return message && message.at > expired ? message : undefined;
}

export function useLeisureChat(
  clip: (src: string) => void,
  viewport?: CSSProperties,
  friend?: LeisureFriend,
) {
  const { t, locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  // Stable keys for the two seats, independent of Banqi's first reveal or
  // undoing it. Show only the seat names in the log.
  const [local, setMessages] = useState<ChatMessage[]>([]);
  const messages = friend ? friend.room.chat : local;
  const seat = friend?.room.you ?? 'red';
  const author = (s: Side) => {
    if (s === (friend ? friend.room.you : 'red')) return t('name.me');
    if (!friend) return t('leisure.opponent');
    const player = friend.room.players[s];
    return player ? playerName(locale, player.name) : t('room.status.waiting');
  };
  function bubble(side: Side) {
    if (!friend) return;
    const item = recentChat(friend.room, side, friend.now);
    return item && item.at > dismissed ? item : undefined;
  }
  const [dismissed, setDismissed] = useState(0);
  const last = local.at(-1);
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
    if (friend) {
      if (!(await friend.action('chat', say))) return false;
      if ('text' in say) setDraft('');
      setOpen(false);
      return true;
    }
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
  const mine = useLocalBubble(
    local.findLast((m) => m.side === 'red' && m.at > dismissed),
  );
  // A late reply to a dismissed message belongs in the log. It must
  // not cover the new move's capture or exposed-general warning.
  const theirs = useLocalBubble(
    local.findLast(
      (m, i) => m.side === 'black' && local[i - 1]?.at > dismissed,
    ),
  );
  return {
    open,
    setOpen,
    mine: friend ? bubble(seat) : mine,
    theirs: friend ? bubble(opposite(seat)) : theirs,
    dismiss() {
      setDismissed(friend ? (friend.room.chat.at(-1)?.at ?? 0) : Date.now());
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
            <SheetTitle>{t(friend ? 'chat.title' : 'leisure.chat')}</SheetTitle>
            <SheetClose
              className="sheet-close-button"
              aria-label={t('dock.chat.close')}
            >
              <X size={21} />
            </SheetClose>
          </div>
          <SheetDescription>
            {t(friend ? 'dock.chat.description' : 'leisure.localChat')}
          </SheetDescription>
          {friend?.notice && <p role="alert">{friend.notice}</p>}
          <QuickChat
            layout="sheet"
            messages={messages}
            you={friend ? friend.room.you : 'red'}
            authors={{ red: author('red'), black: author('black') }}
            participant={!friend || !!friend.room.you}
            busy={friend ? friend.busy : last?.side === 'red'}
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
