'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Ellipsis, Maximize, Minimize } from 'lucide-react';
import { useLocale } from '@/lib/use-locale';
import {
  canFullscreenPortrait,
  toggleFullscreenPortrait,
} from '@/lib/orientation';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

/** The phone's top bar, the same in every game: back, the game in two lines, the page's
 * own tools, and ⋯ for what is rarely needed. Wide screens keep the site header. */
export function GameTopBar({
  back,
  title,
  sub,
  tools,
  menu,
}: {
  back: { label: string; href?: string; onClick?: () => void };
  title: ReactNode;
  sub?: ReactNode;
  tools?: ReactNode;
  /** The ⋯ menu's items. */
  menu?: ReactNode;
}) {
  const { t } = useLocale();
  const fullscreen = useFullscreen();
  return (
    <div className="game-top-bar">
      {back.href ? (
        <a className="game-top-back" href={back.href} aria-label={back.label}>
          <ArrowLeft size={21} />
        </a>
      ) : (
        <button
          className="game-top-back"
          aria-label={back.label}
          onClick={back.onClick}
        >
          <ArrowLeft size={21} />
        </button>
      )}
      <div className="game-top-title">
        <strong>{title}</strong>
        {sub && <span>{sub}</span>}
      </div>
      {tools}
      {menu && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="game-top-menu"
            aria-label={t('play.actions')}
          >
            <Ellipsis size={21} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="bottom"
            align="end"
            sideOffset={6}
            className="game-menu-popover"
          >
            {menu}
            {fullscreen.can && (
              <DropdownMenuItem onClick={toggleFullscreenPortrait}>
                {fullscreen.on ? <Minimize /> : <Maximize />}
                <span>
                  {t(fullscreen.on ? 'play.fullscreenExit' : 'play.fullscreen')}
                </span>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

/** Full screen, upright, where a phone's browser can do it (the menu's last item). */
function useFullscreen() {
  const [can] = useState(canFullscreenPortrait);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!can) return;
    const update = () => setOn(!!document.fullscreenElement);
    update();
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, [can]);
  return { can, on };
}

export type GameAction = {
  key: string;
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Lit while what it opened is showing (the hint, the chat). */
  active?: boolean;
  /** A word from the button, such as the move a hint recommends. */
  bubble?: ReactNode;
  className?: string;
};
/** The phone's bottom row: four labelled buttons in fixed places, the first the game's
 * helper (chat or hint), the second 悔棋. */
export function GameActionBar({
  label,
  actions,
}: {
  label: string;
  actions: GameAction[];
}) {
  return (
    <nav className="game-action-bar" aria-label={label}>
      {actions.map((action) => (
        <button
          key={action.key}
          className={`game-action ${action.active ? 'active' : ''} ${action.className ?? ''}`}
          disabled={action.disabled}
          onClick={action.onClick}
        >
          {action.icon}
          <span>{action.label}</span>
          {action.bubble && (
            <output className="action-bubble" aria-live="polite">
              {action.bubble}
            </output>
          )}
        </button>
      ))}
    </nav>
  );
}
