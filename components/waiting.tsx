import type { ReactNode } from 'react';
import { useLocale } from '@/lib/use-locale';

/** What stands in for a screen until it can be drawn as it will stay: a line saying what it
 * waits for, a way back, and a button to try again. A table or a page still short of what it
 * shows waits here, and never as a half-filled one. */
export default function Waiting({
  page,
  back,
  retry,
  failed,
  className = '',
  children,
}: {
  /** daily-loading in the lobby's styles, puzzle-loading in the game's. */
  page: string;
  /** What to do, or the address and its name. */
  back?: (() => void) | { href: string; label: string };
  retry?: { label: string; onClick: () => void; disabled?: boolean };
  failed?: boolean;
  /** Names the line. */
  className?: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <main className={`app-shell ${page}`}>
      {typeof back === 'function' ? (
        <button className="text-button game-top-back" onClick={back}>
          {t('ai.back')}
        </button>
      ) : (
        back && (
          <a className="text-button game-top-back" href={back.href}>
            {back.label}
          </a>
        )
      )}
      <output className={className} role={failed ? 'alert' : undefined}>
        {children}
      </output>
      {retry && (
        <button
          className="secondary-button"
          disabled={retry.disabled}
          onClick={retry.onClick}
        >
          {retry.label}
        </button>
      )}
    </main>
  );
}
