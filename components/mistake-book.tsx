/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Swords,
} from 'lucide-react';
import { archiveLabel, type ArchivedGame } from '@/lib/archive';
import { ratingLabel } from '@/lib/game-analysis';
import { type Drill } from '@/lib/growth';
import { formatDateTime, sideName } from '@/lib/i18n';
import { trainingSession, trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import PositionDiagram from './position-diagram';
import { MistakesArt } from './practice-art';
import '../app/mistake-book.css';

const PAGE_SIZE = 5;
const VIEW = 'chuhan-book-view';
const start = { completed: false, page: 0, scroll: 0 };

/** Only the tab, page and scroll offset travel back from the isolated board.
 * Never stash games, answers or opponent names in a second store. */
function readView() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(VIEW) ?? 'null');
    if (
      saved &&
      saved.session === trainingSession(trainingStorage()) &&
      typeof saved.completed === 'boolean' &&
      Number.isSafeInteger(saved.page) &&
      saved.page >= 0 &&
      Number.isFinite(saved.scroll)
    )
      return {
        completed: saved.completed as boolean,
        page: saved.page as number,
        scroll: saved.scroll as number,
      };
  } catch {
    /* Navigation still works with storage blocked. */
  }
  return start;
}
function path(game: ArchivedGame) {
  return `./ai/?game=${encodeURIComponent(game.id)}&back=book`;
}
function DrillRow({ item, completed }: { item: Drill; completed: boolean }) {
  const { t, locale } = useLocale();
  const { game, ply, before, rating } = item;
  const side = game.viewerSide!;
  const label = t('growth.move', { n: ply });
  return (
    <li className="book-row">
      <a href={path(game) + '&drill=' + ply} className="book-drill">
        <span aria-hidden="true">
          <PositionDiagram
            board={side === 'black' ? before.slice().reverse() : before}
            title={label}
          />
        </span>
        <div className="book-source">
          <div>
            <strong>{label}</strong>
            <span data-side={side}>{sideName(locale, side)}</span>
            <span data-rating={rating}>
              {ratingLabel(locale, rating, true)}
            </span>
          </div>
          <span>
            {archiveLabel(game, locale).opponent} ·{' '}
            {t(
              game.mode.kind === 'ai' ? 'recent.mode.ai' : 'recent.mode.friend',
            )}
          </span>
          <time dateTime={game.date}>{formatDateTime(locale, game.date)}</time>
        </div>
        <span className="book-go">
          {t('review.tab.practice')} <ChevronRight size={15} />
        </span>
      </a>
      {completed && (
        <a className="book-original" href={path(game) + '&focus=' + ply}>
          {t('book.review')} <ArrowRight size={15} />
        </a>
      )}
    </li>
  );
}

export default function MistakeBook({
  pending,
  done,
  unreviewed,
  reviewed,
  syncError,
  onOpenings,
}: {
  pending: Drill[];
  done: Drill[];
  unreviewed?: ArchivedGame;
  reviewed: number;
  syncError: boolean;
  onOpenings: () => void;
}) {
  const { t, locale } = useLocale();
  const [{ completed, page, scroll }, setView] = useState(readView);
  const body = useRef<HTMLElement>(null);
  const items = completed ? done : pending;
  const pages = Math.ceil(items.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  const empty = !reviewed && !unreviewed;
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = scroll;
  }, [completed, current, scroll]);
  return (
    <section
      ref={body}
      className="growth-body mistake-book"
      onClickCapture={(e) => {
        if (
          !(e.target instanceof Element) ||
          !e.target.closest('a, .book-openings')
        )
          return;
        try {
          sessionStorage.setItem(
            VIEW,
            JSON.stringify({
              completed,
              page: current,
              scroll: e.currentTarget.scrollTop,
              session: trainingSession(trainingStorage()),
            }),
          );
        } catch {
          /* The return will open the first page. */
        }
      }}
    >
      <div className="growth-filters">
        {[false, true].map((showDone) => (
          <button
            key={String(showDone)}
            aria-pressed={completed === showDone}
            onClick={() => setView({ ...start, completed: showDone })}
          >
            {t(showDone ? 'growth.done' : 'growth.needed', {
              n: showDone ? done.length : pending.length,
            })}
          </button>
        ))}
      </div>
      {syncError && <p role="alert">{t('recent.syncError')}</p>}
      <p>{t('growth.drillNote')}</p>
      <button className="book-openings" onClick={onOpenings}>
        <Swords size={18} /> {t('openingPractice.title')}{' '}
        <ChevronRight size={16} />
      </button>
      {items.length ? (
        <ul>
          {items
            .slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
            .map((item) => (
              <DrillRow key={item.key} item={item} completed={completed} />
            ))}
        </ul>
      ) : (
        <div className="book-empty">
          {done.length ? <BookOpenCheck size={48} /> : <MistakesArt />}
          <strong>
            {t(
              completed
                ? 'growth.noDone'
                : done.length
                  ? 'book.clear'
                  : empty
                    ? 'book.noGames'
                    : reviewed
                      ? 'book.noErrors'
                      : 'growth.noMistakes',
            )}
          </strong>
          {!completed && empty && (
            <a className="book-action" href="./ai/">
              {t('lobby.ai')} <ArrowRight size={17} />
            </a>
          )}
        </div>
      )}
      {pages > 1 && (
        <div className="book-pages">
          <button
            aria-label={t('recent.prev')}
            disabled={!current}
            onClick={() => setView({ completed, page: current - 1, scroll: 0 })}
          >
            <ChevronLeft size={18} />
          </button>
          <output>
            {current + 1} / {pages}
          </output>
          <button
            aria-label={t('recent.next')}
            disabled={current + 1 >= pages}
            onClick={() => setView({ completed, page: current + 1, scroll: 0 })}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}
      {unreviewed && !completed && (
        <a className="book-unreviewed" href={path(unreviewed)}>
          <div>
            {t('growth.reviewLast')}
            <small>
              {archiveLabel(unreviewed, locale).opponent} ·{' '}
              {formatDateTime(locale, unreviewed.date)}
            </small>
          </div>
          <ArrowRight size={17} />
        </a>
      )}
      <p className="growth-foot">{t('growth.local')}</p>
    </section>
  );
}
