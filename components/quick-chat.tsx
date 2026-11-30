'use client';
import { Send } from 'lucide-react';
import ChatLog from '@/components/chat-log';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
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

/** Phrases, emotes and a line to type, in the phone's chat sheet (`sheet`: the history is a
 * third tab) or under the history in the desktop column (`panel`). */
export default function QuickChat({
  layout,
  messages,
  you,
  names,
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
  participant: boolean;
  busy: boolean;
  chat: string;
  setChat: (text: string) => void;
  onSend: () => Promise<boolean>;
  onQuick: (say: QuickSay) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const off = !participant || busy;
  const log = <ChatLog messages={messages} you={you} names={names} />;
  return (
    <div className={`quick-chat quick-chat-${layout}`}>
      {layout === 'panel' && log}
      <Tabs defaultValue="phrases" className="quick-chat-tabs">
        <TabsList variant="line">
          <TabsTrigger value="phrases">{t('chat.phrases')}</TabsTrigger>
          <TabsTrigger value="emotes">{t('chat.emotes')}</TabsTrigger>
          {layout === 'sheet' && (
            <TabsTrigger value="log">{t('chat.log')}</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="phrases" className="phrase-list">
          {PHRASES.map((id) => (
            <button
              key={id}
              type="button"
              disabled={off}
              onClick={() => void onQuick({ phrase: id })}
            >
              {t(`phrase.${id}`)}
            </button>
          ))}
        </TabsContent>
        <TabsContent value="emotes" className="emote-grid">
          {EMOTE_IDS.map((id) => (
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
          ))}
        </TabsContent>
        {layout === 'sheet' && (
          <TabsContent value="log" className="quick-chat-log">
            {log}
          </TabsContent>
        )}
      </Tabs>
      <form
        className="chat-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!off && chat.trim()) await onSend();
        }}
      >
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
