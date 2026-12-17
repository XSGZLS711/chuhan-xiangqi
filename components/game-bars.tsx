'use client';
import type { MouseEventHandler, ReactNode } from 'react';
import { ArrowLeft, Ellipsis } from 'lucide-react';
import { useLocale } from '@/lib/use-locale';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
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
  back: {
    label: string;
    href?: string;
    onClick?: MouseEventHandler<HTMLAnchorElement | HTMLButtonElement>;
  };
  title: ReactNode;
  sub?: ReactNode;
  tools?: ReactNode;
  /** The ⋯ menu's items. */
  menu?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="game-top-bar">
      {back.href ? (
        <a
          className="game-top-back"
          href={back.href}
          aria-label={back.label}
          onClick={back.onClick}
        >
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
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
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
export function GameActionBar({
  label,
  actions,
  more,
}: {
  label: string;
  actions: GameAction[];
  more?: ReactNode;
}) {
  const { t } = useLocale();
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
      {more && (
        <DropdownMenu>
          <DropdownMenuTrigger className="game-action game-more">
            <Ellipsis size={21} />
            <span>{t('club.more')}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="end"
            sideOffset={6}
            className="game-menu-popover"
          >
            {more}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
