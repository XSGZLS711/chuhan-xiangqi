'use client';
import { useRef, type MouseEventHandler, type ReactNode } from 'react';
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
// On a short landscape phone the seats sit to the left and right of the
// board. Keep the popup over the board instead of the opponent's avatar.
function menuShift(bar: HTMLElement | null, width: number) {
  if (
    !bar ||
    !matchMedia('(max-height: 500px) and (orientation: landscape)').matches
  )
    return 0;
  const rect = bar.getBoundingClientRect();
  return Math.max(0, (rect.width - width) / 2);
}

// The menu normally sits six pixels above More. Lift it only if a clock or a
// long name reaches its column. Base UI measures again on viewport changes.
function menuOffset(bar: HTMLElement | null, width: number, height: number) {
  if (!bar) return 6;
  const trigger = bar.querySelector('.game-more');
  const table = bar.closest('main');
  if (!trigger || !table) return 6;
  const { left: anchor, top } = trigger.getBoundingClientRect();
  const left = anchor + menuShift(bar, width);
  let bottom = top;
  for (const el of table.querySelectorAll(
    '.player-avatar, .player-name, .presence-dot, .player-clock, .leisure-avatar, .leisure-name b, .leisure-name small',
  )) {
    const r = el.getBoundingClientRect();
    if (
      r.width &&
      r.height &&
      r.left < left + width &&
      r.right > left &&
      r.bottom > top - height - 6
    )
      bottom = Math.min(bottom, r.top);
  }
  return top - bottom + 6;
}

export function GameActionBar({
  label,
  actions,
  more,
  moreOpen,
  onMoreOpenChange,
}: {
  label: string;
  actions: GameAction[];
  more?: ReactNode;
  moreOpen?: boolean;
  onMoreOpenChange?: (open: boolean) => void;
}) {
  const bar = useRef<HTMLElement>(null);
  const { t } = useLocale();
  return (
    <nav ref={bar} className="game-action-bar" aria-label={label}>
      {more && (
        <DropdownMenu open={moreOpen} onOpenChange={onMoreOpenChange}>
          <DropdownMenuTrigger className="game-action game-more">
            <Ellipsis size={21} />
            <span>{t('club.more')}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            alignOffset={({ positioner }) =>
              menuShift(bar.current, positioner.width)
            }
            sideOffset={({ positioner }) =>
              menuOffset(bar.current, positioner.width, positioner.height)
            }
            className="game-menu-popover"
          >
            {more}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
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
