import { useEffect, type ReactNode } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { reportClientError } from '@/lib/telemetry';
import { LocaleProvider, useLocale } from '@/lib/use-locale';
import Waiting from './waiting';

function BrokenPage({ page, onLive }: { page: string; onLive: () => void }) {
  const { t } = useLocale();
  useEffect(() => {
    onLive();
    // The screens drew each step through history; now the page is loaded for it.
    const follow = () => location.reload();
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [onLive]);
  return (
    <Waiting
      page={page}
      failed
      back={{ href: '/', label: t('ai.back') }}
      retry={{ label: t('ai.retry'), onClick: () => location.reload() }}
    >
      {t('err.page-broken')}
    </Waiting>
  );
}

/** What stands in for the whole program when drawing it throws: without this React takes
 * everything off the page. React no longer passes such an error on to `window`, where
 * lib/telemetry.ts listens, so it is reported here. */
export default function CatchBroken({
  entry,
  onLive,
  children,
}: {
  /** The page the document loaded on, whose styles are surely here. */
  entry: 'home' | 'ai';
  /** Called once the stand-in answers taps, as the program's own is (web/club.tsx). */
  onLive: () => void;
  children: ReactNode;
}) {
  return (
    <ErrorBoundary
      onError={(error) => reportClientError('error', error)}
      fallback={
        <LocaleProvider page={entry}>
          <BrokenPage
            page={entry === 'home' ? 'daily-loading' : 'puzzle-loading'}
            onLive={onLive}
          />
        </LocaleProvider>
      }
    >
      {children}
    </ErrorBoundary>
  );
}
