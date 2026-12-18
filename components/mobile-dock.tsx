'use client';
import { useState, type CSSProperties } from 'react';
import { useLocale } from '@/lib/use-locale';
import QuickChat, { type QuickSay } from '@/components/quick-chat';
import type { PublicRoom } from '@/lib/game';
import type { Side } from '@/lib/xiangqi';
import {
  GitBranch,
  MessageCircle,
  Undo2,
  Handshake,
  Flag,
  X,
  ScrollText,
} from 'lucide-react';
import { DropdownMenuItem } from './ui/dropdown-menu';
import { GameActionBar } from '@/components/game-bars';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from '@/components/ui/sheet';

export default function MobileDock({
  messages,
  you,
  names,
  chat,
  setChat,
  participant,
  busy,
  canUndo,
  canDraw,
  canResign,
  waiting,
  viewportStyle,
  onRecord,
  exploring,
  canExplore,
  onExplore,
  onUndo,
  onDraw,
  onResign,
  onSend,
  onQuick,
}: {
  messages: PublicRoom['chat'];
  you: Side | null;
  names?: PublicRoom['players'];
  chat: string;
  setChat: (text: string) => void;
  participant: boolean;
  busy: boolean;
  canUndo: boolean;
  canDraw: boolean;
  canResign: boolean;
  /** Before both players press 准备 the bar holds the chat button alone (Lucian's ask). */
  waiting: boolean;
  viewportStyle?: CSSProperties;
  onRecord: () => void;
  exploring: boolean;
  canExplore: boolean;
  onExplore: () => void;
  onUndo: () => void;
  onDraw: () => void;
  onResign: () => void;
  onSend: () => Promise<boolean>;
  onQuick: (say: QuickSay) => Promise<boolean>;
}) {
  const { t } = useLocale();
  const [chatOpen, setChatOpen] = useState(false);
  // What the opponent said is marked on the chat button until the sheet is opened.
  const newest = (list: PublicRoom['chat']) =>
    list.findLast((m) => m.side !== you)?.at ?? 0;
  const [seen, setSeen] = useState(() => newest(messages));
  const unread = !chatOpen && newest(messages) > seen;

  function changeChatOpen(open: boolean) {
    setChatOpen(open);
    setSeen(newest(messages));
  }
  async function sent(done: Promise<boolean>) {
    const ok = await done;
    if (ok) changeChatOpen(false);
    return ok;
  }

  return (
    <>
      <GameActionBar
        label={t('dock.toolbar')}
        more={
          !waiting && (
            <>
              <DropdownMenuItem disabled={!canDraw} onClick={onDraw}>
                <Handshake />
                {t('play.draw')}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!canResign} onClick={onResign}>
                <Flag />
                {t('play.resign')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onRecord}>
                <ScrollText />
                {t('dock.moves')}
              </DropdownMenuItem>
            </>
          )
        }
        actions={[
          {
            key: 'chat',
            icon: <MessageCircle size={21} />,
            label: t('dock.chat'),
            active: chatOpen,
            className: `dock-chat-button ${unread ? 'unread' : ''}`,
            onClick: () => changeChatOpen(true),
          },
          {
            key: 'undo',
            icon: <Undo2 size={21} />,
            label: t('play.undo'),
            disabled: !canUndo,
            onClick: onUndo,
          },
          {
            key: 'explore',
            icon: <GitBranch size={21} />,
            label: t(exploring ? 'dock.back' : 'play.explore'),
            active: exploring,
            disabled: !canExplore,
            onClick: onExplore,
          },
        ].slice(0, waiting ? 1 : 3)}
      />
      <Sheet open={chatOpen} onOpenChange={changeChatOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="game-sheet chat-sheet"
          style={viewportStyle}
          initialFocus={false}
        >
          <div className="sheet-grip" aria-hidden="true" />
          <div className="game-sheet-heading">
            <SheetTitle>{t('chat.title')}</SheetTitle>
            <SheetDescription className="sr-only">
              {t('dock.chat.description')}
            </SheetDescription>
            <SheetClose
              className="sheet-close-button"
              aria-label={t('dock.chat.close')}
            >
              <X size={21} />
            </SheetClose>
          </div>
          <QuickChat
            layout="sheet"
            messages={messages}
            you={you}
            names={names}
            participant={participant}
            busy={busy}
            chat={chat}
            setChat={setChat}
            onSend={() => sent(onSend())}
            onQuick={(say) => sent(onQuick(say))}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
