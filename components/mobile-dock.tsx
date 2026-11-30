'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocale } from '@/lib/use-locale';
import { EffectMenuItems } from '@/components/effect-settings';
import QuickChat, { type QuickSay } from '@/components/quick-chat';
import type { EffectSettings, SettingKey } from '@/lib/effect-settings';
import type { PublicRoom } from '@/lib/game';
import type { Side } from '@/lib/xiangqi';
import {
  Menu,
  MessageCircle,
  ScrollText,
  GitBranch,
  ArrowLeft,
  Undo2,
  Handshake,
  Flag,
  LogOut,
  PenLine,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

/** The phone's bottom row: the game menu and the chat on the left, the player's own seat on
 * the right. Every game command lives in the menu; the chat opens a panel of phrases and
 * emotes, with a line to type under them, that takes its room from the board's column
 * instead of covering the board. */
export default function MobileDock({
  seat,
  messages,
  you,
  names,
  chat,
  setChat,
  participant,
  busy,
  analysis,
  canUndo,
  canDraw,
  canResign,
  onUndo,
  onDraw,
  onResign,
  onRecord,
  onAnalysis,
  onRename,
  onSend,
  onQuick,
  sound,
  settings,
  onSetting,
  onFlip,
  onToggleSound,
}: {
  seat: ReactNode;
  messages: PublicRoom['chat'];
  you: Side | null;
  names?: PublicRoom['players'];
  chat: string;
  setChat: (text: string) => void;
  participant: boolean;
  busy: boolean;
  analysis: boolean;
  canUndo: boolean;
  canDraw: boolean;
  canResign: boolean;
  onUndo: () => void;
  onDraw: () => void;
  onResign: () => void;
  onRecord: () => void;
  onAnalysis: () => void;
  onRename: () => void;
  onSend: () => Promise<boolean>;
  onQuick: (say: QuickSay) => Promise<boolean>;
  sound: boolean;
  settings: EffectSettings;
  onSetting: (key: SettingKey, value: boolean) => void;
  onFlip: () => void;
  onToggleSound: () => void;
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
  useEffect(() => {
    if (!chatOpen) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChatOpen(false);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [chatOpen]);
  async function sent(done: Promise<boolean>) {
    const ok = await done;
    if (ok) changeChatOpen(false);
    return ok;
  }

  return (
    <>
      {chatOpen && (
        <section className="chat-dock-panel" aria-label={t('chat.title')}>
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
          <button
            className="chat-dock-close"
            aria-label={t('dock.chat.close')}
            onClick={() => changeChatOpen(false)}
          >
            <X size={18} />
          </button>
        </section>
      )}
      <nav className="mobile-dock" aria-label={t('dock.toolbar')}>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="dock-button dock-menu"
            aria-label={t('play.actions')}
          >
            <Menu size={22} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            sideOffset={10}
            className="game-menu-popover"
          >
            <DropdownMenuItem disabled={!canUndo} onClick={onUndo}>
              <Undo2 />
              <span>{t('play.undo')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canDraw} onClick={onDraw}>
              <Handshake />
              <span>{t('play.draw')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canResign} onClick={onResign}>
              <Flag />
              <span>{t('play.resign')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onRecord}>
              <ScrollText />
              <span>{t('dock.moves')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onAnalysis}>
              {analysis ? <ArrowLeft /> : <GitBranch />}
              <span>
                {t(analysis ? 'dock.exploring.exit' : 'play.explore')}
              </span>
            </DropdownMenuItem>
            {participant && (
              <DropdownMenuItem onClick={onRename}>
                <PenLine />
                <span>{t('dock.rename')}</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={onFlip}>
              <RotateCw />
              <span>{t('room.flip')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onToggleSound}>
              {sound ? <Volume2 /> : <VolumeX />}
              <span>{t(sound ? 'room.sound.off' : 'room.sound.on')}</span>
            </DropdownMenuItem>
            <EffectMenuItems settings={settings} onChange={onSetting} />
            <DropdownMenuItem onClick={() => window.location.assign('./')}>
              <LogOut />
              <span>{t('dock.leave')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          className={`dock-button dock-chat-button ${unread ? 'unread' : ''}`}
          aria-label={t(participant ? 'chat.quick' : 'chat.title')}
          aria-expanded={chatOpen}
          onClick={() => changeChatOpen(!chatOpen)}
        >
          <MessageCircle size={21} />
        </button>
        <div className="dock-seat">{seat}</div>
      </nav>
    </>
  );
}
