/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { archiveLabel, type ArchivedGame } from '@/lib/archive';
import { gameArchive } from '@/lib/archive-storage';
import { syncAccountArchive } from '@/lib/archive-sync';
import { withoutLevels } from '@/lib/endgames';
import { formatDateTime, localeMeta, reasonText } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';

/** The finished games this browser keeps, merged with the account's when signed in, without
 * the levels among them. */
export function useRecentGames(signedIn: boolean) {
  const [local, setLocal] = useState<ArchivedGame[]>([]);
  const [own, setOwn] = useState<ArchivedGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Signed in: this browser's games merged with the account's.
  const [synced, setSynced] = useState<ArchivedGame[] | null>(null);
  const [syncError, setSyncError] = useState(false);
  const games = (signedIn && synced) || own;
  useEffect(() => {
    let active = true;
    void gameArchive()
      .list()
      .then(async (games) => {
        const own = await withoutLevels(games);
        if (!active) return;
        setLocal(games);
        setOwn(own);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!signedIn || loading) return;
    let active = true;
    // Every game goes to the account, the levels too: they are only left out of the list.
    void syncAccountArchive(local)
      .then((games) => withoutLevels(games))
      .then((games) => {
        if (!active) return;
        setSynced(games);
        setSyncError(false);
      })
      .catch(() => {
        if (active) setSyncError(true);
      });
    return () => {
      active = false;
    };
  }, [signedIn, loading, local]);
  return { games, loading, error, syncError };
}

/** 最近对局 on the 我的 page; each game opens its review. */
export default function RecentGames({
  signedIn,
  recent: { games, loading, error, syncError },
}: {
  signedIn: boolean;
  recent: ReturnType<typeof useRecentGames>;
}) {
  const { locale, t, tn } = useLocale();
  const [index, setIndex] = useState(0);
  const pages = Math.ceil(games.length / 3);
  const page = Math.min(index, Math.max(0, pages - 1));
  const date = new Intl.DateTimeFormat(localeMeta(locale).intl, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return (
    <section className="recent-games" aria-labelledby="recent-title">
      <div className="recent-head">
        <h2 id="recent-title">{t('recent.title')}</h2>
        {pages > 1 && (
          <div className="recent-pages">
            <button
              aria-label={t('recent.prev')}
              disabled={page === 0}
              onClick={() => setIndex(page - 1)}
            >
              <ChevronLeft size={20} />
            </button>
            <output>
              {page + 1} / {pages}
            </output>
            <button
              aria-label={t('recent.next')}
              disabled={page === pages - 1}
              onClick={() => setIndex(page + 1)}
            >
              <ChevronRight size={20} />
            </button>
          </div>
        )}
      </div>
      <p className="sr-only">
        {t(signedIn ? 'recent.synced' : 'recent.local')}
      </p>
      {!loading && (error || syncError) && (
        <p role="alert">{t(error ? 'recent.readError' : 'recent.syncError')}</p>
      )}
      {loading ? (
        <p>{t('recent.loading')}</p>
      ) : games.length ? (
        <ul>
          {games.slice(page * 3, page * 3 + 3).map((game) => {
            const label = archiveLabel(game, locale);
            const draw = game.result.winner === 'draw';
            const outcome = draw
              ? 'draw'
              : !game.viewerSide
                ? 'watched'
                : game.viewerSide === game.result.winner
                  ? 'won'
                  : 'lost';
            return (
              <li key={game.id}>
                <a href={`./ai/?game=${encodeURIComponent(game.id)}&back=me`}>
                  <span
                    className="archive-result"
                    data-outcome={outcome}
                    title={reasonText(locale, game.result.reason)}
                  >
                    {draw && locale === 'zh'
                      ? t('result.tally.drawn')
                      : label.result}
                  </span>
                  <span className="recent-info">
                    <strong className="player-name">{label.opponent}</strong>
                    <small>
                      <time
                        dateTime={game.date}
                        title={formatDateTime(locale, game.date)}
                      >
                        {date.format(new Date(game.date))}
                      </time>{' '}
                      ·{' '}
                      {t(
                        game.mode.kind === 'ai'
                          ? 'recent.mode.ai'
                          : 'recent.mode.friend',
                      )}{' '}
                      · {tn('recent.moves', game.moves.length)}
                    </small>
                  </span>
                  <ChevronRight size={17} />
                </a>
              </li>
            );
          })}
        </ul>
      ) : error ? null : (
        <p>{t('recent.empty')}</p>
      )}
    </section>
  );
}
