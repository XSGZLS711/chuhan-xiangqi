'use client';
import { MessageSquareQuote, Send } from 'lucide-react';
import ChatLog from '@/components/chat-log';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { useLocale } from '@/lib/use-locale';
import {
  CHAT_MAX,
  EMOTE_IDS,
  PHRASES,
  emoteImage,
  type EmoteId,
  type PhraseId,
} from '@/lib/quick-chat';
import type { PublicRoom } from '@/lib/game';
import type { Side } from '@/lib/xiangqi';

export type QuickSay = { phrase: PhraseId } | { emote: EmoteId };

/** One emote picture; `label` empty when a button around it already names it. */
export function EmoteImage({
  id,
  label = '',
  className,
}: {
  id: EmoteId;
  label?: string;
  className?: string;
}) {
  return (
    // A small static file served as is: Next's <Image> does not apply to this Vite app.
    // oxlint-disable-next-line nextjs/no-img-element
    <img
      className={className}
      src={emoteImage(id)}
      alt={label}
      title={label || undefined}
      draggable={false}
    />
  );
}

/** Phrases, emotes and a line to type. On the phone's chat sheet (`sheet`) they are three
 * tabs, the history the third; in the desktop column (`panel`) the history fills the card,
 * the emotes sit in one row under it and the phrases open from a button beside the input. */
export default function QuickChat({
  layout,
  messages,
  you,
  names,
  authors,
  participant,
  busy,
  chat,
  setChat,
  onSend,
  onQuick,
}: {
  layout: 'sheet' | 'panel';
  messages: PublicRoom['chat'];
  you: Side | null;
  names?: PublicRoom['players'];
  /** Seat names without colours, including before the first flip. */
  authors?: Record<Side, string>;
  participant: boolean;
  busy: boolean;
  chat: string;
  setChat: (text: string) => void;
  onSend: () => Promise<boolean>;
  onQuick: (say: QuickSay) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const off = !participant || busy;
  const log = (
    <ChatLog messages={messages} you={you} names={names} authors={authors} />
  );
  const phrases = PHRASES.map((id) => (
    <button
      key={id}
      type="button"
      disabled={off}
      onClick={() => void onQuick({ phrase: id })}
    >
      {t(`phrase.${id}`)}
    </button>
  ));
  const emotes = EMOTE_IDS.map((id) => (
    <button
      key={id}
      type="button"
      disabled={off}
      aria-label={t(`emote.${id}`)}
      title={t(`emote.${id}`)}
      onClick={() => void onQuick({ emote: id })}
    >
      <EmoteImage id={id} />
    </button>
  ));
  const panel = layout === 'panel';
  return (
    <div className={`quick-chat quick-chat-${layout}`}>
      {panel ? (
        <>
          {log}
          <div className="emote-row">{emotes}</div>
        </>
      ) : (
        <Tabs defaultValue="phrases" className="quick-chat-tabs">
          <TabsList variant="line">
            <TabsTrigger value="phrases">{t('chat.phrases')}</TabsTrigger>
            <TabsTrigger value="emotes">{t('chat.emotes')}</TabsTrigger>
            <TabsTrigger value="log">{t('chat.log')}</TabsTrigger>
          </TabsList>
          <TabsContent value="phrases" className="phrase-list">
            {phrases}
          </TabsContent>
          <TabsContent value="emotes" className="emote-grid">
            {emotes}
          </TabsContent>
          <TabsContent value="log" className="quick-chat-log">
            {log}
          </TabsContent>
        </Tabs>
      )}
      <form
        className="chat-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!off && chat.trim()) await onSend();
        }}
      >
        {panel && (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="phrase-trigger"
              disabled={off}
              aria-label={t('chat.phrases')}
              title={t('chat.phrases')}
            >
              <MessageSquareQuote size={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="start"
              sideOffset={8}
              className="phrase-menu"
            >
              {PHRASES.map((id) => (
                <DropdownMenuItem
                  key={id}
                  onClick={() => void onQuick({ phrase: id })}
                >
                  {t(`phrase.${id}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <input
          aria-label={t('chat.message')}
          placeholder={t(
            participant ? 'chat.placeholder' : 'chat.placeholder.watching',
          )}
          value={chat}
          maxLength={CHAT_MAX}
          disabled={!participant}
          enterKeyHint="send"
          onChange={(e) => setChat(e.target.value)}
        />
        <button aria-label={t('chat.send')} disabled={off || !chat.trim()}>
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
