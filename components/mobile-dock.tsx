'use client';
import { useState, type CSSProperties, type ReactNode } from 'react';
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
  RefreshCw,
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
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetClose,
} from '@/components/ui/sheet';

/** The phone's bottom row: the game menu and the chat on the left, the player's own seat on
 * the right. Every game command lives in the menu; the chat opens a sheet of phrases and
 * emotes, with a line to type under them. */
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
  rematch,
  viewportStyle,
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
  /** 再来一局, for a player: a finished game's next step once the result screen is closed. */
  rematch?: { label: string; disabled: boolean; onClick: () => void };
  viewportStyle?: CSSProperties;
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
  async function sent(done: Promise<boolean>) {
    const ok = await done;
    if (ok) changeChatOpen(false);
    return ok;
  }

  return (
    <>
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
            {rematch && (
              <DropdownMenuItem
                disabled={rematch.disabled}
                onClick={rematch.onClick}
              >
                <RefreshCw />
                <span>{rematch.label}</span>
              </DropdownMenuItem>
            )}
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
          aria-haspopup="dialog"
          aria-expanded={chatOpen}
          onClick={() => changeChatOpen(true)}
        >
          <MessageCircle size={21} />
        </button>
        <div className="dock-seat">{seat}</div>
      </nav>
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
