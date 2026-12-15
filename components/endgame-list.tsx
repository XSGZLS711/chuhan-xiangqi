'use client';
/* oxlint-disable next/no-html-link-for-pages -- The brand returns to the lobby, a separate document. */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CalendarDays,
  ArrowLeft,
  Heart,
  Lock,
  Star,
  Swords,
  X,
} from 'lucide-react';
import {
  ENDGAME_SETS,
  chapterOf,
  currentLevel,
  endgameChapters,
  isOpen,
  levelId,
  loadEndgames,
  readLast,
  readLiked,
  readRecords,
  readStars,
  starTotals,
  toggleLiked,
  type Endgame,
  type EndgameChapter,
  type EndgameSet,
  type Stars,
} from '@/lib/endgames';
import { endgamesChanged, onEndgamesSynced } from '@/lib/endgame-sync';
import { useLocale } from '@/lib/use-locale';
import type { MessageKey } from '@/lib/i18n';
import { parseFen } from '@/lib/position';
import {
  Dialog,
  DialogTrigger,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogClose,
} from './ui/dialog';
import PositionDiagram from './position-diagram';
import { GameTopBar } from './game-bars';

/** Up to three stars, the earned ones filled; those past `cap`, out of reach for now, dashed. */
export function StarRow({
  n,
  size = 12,
  cap = 3,
}: {
  n: number;
  size?: number;
  cap?: number;
}) {
  return (
    <span className="star-row" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <Star
          key={i}
          size={size}
          className={i < n ? 'on' : i >= cap ? 'capped' : ''}
        />
      ))}
    </span>
  );
}

/** The heart a player gives a level they like: hollow, red once given. */
export function LikeButton({
  liked,
  onClick,
  className = '',
  size = 19,
}: {
  liked: boolean;
  onClick: () => void;
  className?: string;
  size?: number;
}) {
  const { t } = useLocale();
  return (
    <button
      className={`like-button ${liked ? 'on' : ''} ${className}`}
      aria-pressed={liked}
      aria-label={t(liked ? 'endgames.unlike' : 'endgames.like')}
      title={t(liked ? 'endgames.unlike' : 'endgames.like')}
      onClick={onClick}
    >
      <Heart size={size} />
    </button>
  );
}

/** A chapter's name, under its part's tab: its length of mate (the classic set's first, mates up to it). */
export function useChapterName() {
  const { t } = useLocale();
  return (chapter: EndgameChapter) =>
    chapter.set === 'basic'
      ? t('endgames.mateIn', { n: chapter.mate })
      : t(
          chapter.upTo
            ? 'endgames.chapter.classicUpTo'
            : 'endgames.chapter.classic',
          {
            n: chapter.mate,
          },
        );
}
/** A puzzle's title: Chinese reads its own, the others the mate it ends in, or its length. */
export function usePuzzleTitle() {
  const { locale, t } = useLocale();
  return (puzzle: Endgame) =>
    locale === 'zh'
      ? puzzle.name
      : puzzle.pattern
        ? t(`pattern.${puzzle.pattern}` as MessageKey)
        : t('endgames.mateIn', { n: puzzle.mate });
}

function LevelPreview({
  puzzle,
  onStart,
}: {
  puzzle: Endgame;
  onStart: () => void;
}) {
  const { t } = useLocale();
  const name = usePuzzleTitle()(puzzle);
  const board = useMemo(() => parseFen(puzzle.fen).board, [puzzle]);
  return (
    <Dialog>
      <DialogTrigger
        className="map-preview"
        aria-label={t('growth.preview')}
        title={t('growth.preview')}
      >
        <PositionDiagram board={board} title={name} />
      </DialogTrigger>
      <DialogContent className="map-study" showCloseButton={false}>
        <DialogTitle>{name}</DialogTitle>
        <DialogClose className="map-close" aria-label={t('dialog.close')}>
          <X size={18} />
        </DialogClose>
        <DialogDescription>
          {t('endgames.goal.short', { mate: puzzle.mate })}
        </DialogDescription>
        <PositionDiagram board={board} title={name} />
        <button className="primary-button" onClick={onStart}>
          {t('lobby.endgames.begin')}
        </button>
      </DialogContent>
    </Dialog>
  );
}

// The path winds across the page, a level every ROW pixels: its piece, its name under it, and
// its stars once passed.
const ROW = 104;
const TOP = 52;
const across = (i: number) => 50 + Math.sin(i * 0.95) * 27;

/** 残局闯关: the chapters along the top, the chosen one's levels as a winding path. Levels
 * open one at a time on each track (the basic set, the classic set); passed ones show their
 * stars. The chapter of the level being played, else of the last one opened (`readLast`),
 * else of where the basic track goes on, opens first, scrolled to that level. The way back
 * to the lobby stays at the top; `onClose`, when there is a game behind the map, returns to
 * it. */
export default function EndgameList({
  focus,
  onPick,
  onClose,
}: {
  focus?: string | null;
  onPick: (puzzle: Endgame) => void;
  onClose?: () => void;
}) {
  const { locale, t, tn } = useLocale();
  const chapterName = useChapterName();
  const title = usePuzzleTitle();
  // Under each level on the path: its own title in Chinese; elsewhere the mate it ends in, as
  // its length is already the chapter's name.
  const nodeName = (puzzle: Endgame) =>
    locale === 'zh'
      ? puzzle.name
      : puzzle.pattern && t(`pattern.${puzzle.pattern}` as MessageKey);
  const [stars, setStars] = useState<Map<string, Stars>>(() =>
    readStars(typeof localStorage === 'undefined' ? null : localStorage),
  );
  const [records, setRecords] = useState(() =>
    readRecords(typeof localStorage === 'undefined' ? null : localStorage),
  );
  const [liked, setLiked] = useState<string[]>(() =>
    readLiked(typeof localStorage === 'undefined' ? null : localStorage),
  );
  // Read again whenever the account's progress has come in.
  useEffect(
    () =>
      onEndgamesSynced(() => {
        setStars(readStars(localStorage));
        setRecords(readRecords(localStorage));
        setLiked(readLiked(localStorage));
      }),
    [],
  );
  const like = (id: string) => {
    setLiked(
      toggleLiked(
        typeof localStorage === 'undefined' ? null : localStorage,
        id,
      ),
    );
    endgamesChanged();
  };
  const [last] = useState(() => {
    const id =
      focus ??
      readLast(typeof localStorage === 'undefined' ? null : localStorage);
    return id && levelId(id);
  });
  const [endgames, setEndgames] = useState<readonly Endgame[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<EndgameSet | 'liked' | null>(null);
  const here = useRef<HTMLButtonElement | null>(null);
  const shell = useRef<HTMLElement | null>(null);
  const pinned = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let active = true;
    void loadEndgames().then((list) => {
      if (active) setEndgames(list);
    });
    return () => {
      active = false;
    };
  }, []);
  const chapters = useMemo(
    () => (endgames ? endgameChapters(endgames) : []),
    [endgames],
  );
  const start = endgames
    ? ((last ? chapterOf(chapters, last) : null) ??
      chapterOf(chapters, currentLevel(endgames, stars)?.id ?? ''))
    : null;
  // The two parts are two pages, each with its own chapters from 1: the part of the level
  // the map opens at, until the other is picked.
  const part = picked ?? start?.set ?? 'basic';
  const partChapters = chapters.filter((c) => c.set === part);
  const chapter =
    part === 'liked'
      ? null
      : (partChapters.find((c) => c.id === chosen) ??
        (start?.set === part
          ? start
          : endgames
            ? chapterOf(chapters, currentLevel(endgames, stars, part)?.id ?? '')
            : null));
  /** A level's place: its part, its chapter in that part, its number in the chapter. */
  const placeOf = (puzzle: Endgame) => {
    const track = chapters.filter((c) => c.set === puzzle.set);
    const at = track.findIndex((c) => c.puzzles.includes(puzzle));
    return { chapter: at + 1, n: track[at].puzzles.indexOf(puzzle) + 1 };
  };
  const likedLevels = endgames
    ? liked
        .map((id) => endgames.find((p) => p.id === id))
        .filter((p): p is Endgame => !!p)
        .reverse()
    : [];
  // The pinned rows sit under whichever bar is showing (the phone's or the site header), and
  // the level scrolled to is centred in what they leave of the screen: both heights as
  // variables on the page, kept as the rows wrap or the window turns.
  const ready = !!endgames;
  useEffect(() => {
    const page = shell.current;
    if (!page || typeof ResizeObserver === 'undefined') return;
    const bars = Array.from(
      page.querySelectorAll<HTMLElement>(
        ':scope > .game-top-bar, :scope > .site-header',
      ),
    );
    const measure = () => {
      const bar = Math.max(0, ...bars.map((el) => el.offsetHeight));
      page.style.setProperty('--endgame-bar', `${bar}px`);
      page.style.setProperty(
        '--endgame-pinned',
        `${bar + (pinned.current?.offsetHeight ?? 0)}px`,
      );
    };
    const watch = new ResizeObserver(measure);
    for (const el of bars) watch.observe(el);
    if (pinned.current) watch.observe(pinned.current);
    measure();
    return () => watch.disconnect();
  }, [ready]);
  useEffect(() => {
    here.current?.scrollIntoView({ block: 'center' });
  }, [chapter?.id]);
  const totals = starTotals(stars);
  const passedIn = (c: EndgameChapter) =>
    c.puzzles.filter((p) => stars.has(p.id)).length;
  const now =
    endgames && chapter
      ? chapter.puzzles.find(
          (p) => !stars.has(p.id) && isOpen(endgames, stars, p.id),
        )
      : undefined;
  const dailyLink = (
    <a className="map-daily" href="?daily">
      <CalendarDays size={16} />
      {t('growth.daily')}
    </a>
  );
  const path = chapter?.puzzles.map((_, i) => `${across(i)},${TOP + i * ROW}`);
  const height = chapter ? TOP + chapter.puzzles.length * ROW : 0;
  // The level to scroll to: the focused one in its chapter, else where the chapter goes on.
  const focusHere = chapter?.puzzles.some((p) => p.id === last);
  return (
    <main className="app-shell editor-shell endgame-shell" ref={shell}>
      <GameTopBar
        back={{ label: t('ai.back'), href: '../' }}
        title={t('endgames.title')}
        tools={dailyLink}
        sub={t('endgames.totals', totals)}
      />
      <header className="site-header">
        <a className="brand" href="../">
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <div className="header-tools">
          <a className="text-button" href="../" aria-label={t('ai.back')}>
            <ArrowLeft size={17} />
            <span className="tool-label">{t('ai.back')}</span>
          </a>
          {onClose && (
            <button
              className="text-button"
              aria-label={t('endgames.close')}
              onClick={onClose}
            >
              <X size={17} />
              <span className="tool-label">{t('endgames.close')}</span>
            </button>
          )}
        </div>
      </header>
      <section className="endgame-list">
        <div className="endgame-heading">
          <h1 className="editor-title">
            <Swords size={20} />
            {t('endgames.title')}
          </h1>
          {dailyLink}
          <span
            className="endgame-total"
            aria-label={t('endgames.totals', totals)}
          >
            <Star size={15} />
            {totals.stars}
          </span>
        </div>
        {(chapter || part === 'liked') && endgames && (
          <>
            {/* The tabs, the chapters and the chapter's progress stay put while the path scrolls. */}
            <div className="endgame-pinned" ref={pinned}>
              <div className="review-tabs endgame-parts" role="tablist">
                {ENDGAME_SETS.map((set) => {
                  const track = chapters.filter((c) => c.set === set);
                  return (
                    <button
                      key={set}
                      role="tab"
                      aria-selected={set === part}
                      onClick={() => {
                        setPicked(set);
                        setChosen(null);
                      }}
                    >
                      {t(`endgames.set.${set}`)}
                      <small>
                        {track.reduce((sum, c) => sum + passedIn(c), 0)} /{' '}
                        {track.reduce((sum, c) => sum + c.puzzles.length, 0)}
                      </small>
                    </button>
                  );
                })}
                <button
                  role="tab"
                  className="endgame-liked-tab"
                  aria-selected={part === 'liked'}
                  onClick={() => setPicked('liked')}
                >
                  <Heart size={14} />
                  {t('endgames.liked')}
                  <small>{likedLevels.length}</small>
                </button>
              </div>
              {chapter && (
                <>
                  <nav
                    className="endgame-chapters"
                    aria-label={t('endgames.chapters')}
                  >
                    {partChapters.map((c, i) => {
                      const passed = passedIn(c);
                      return (
                        <button
                          key={c.id}
                          aria-pressed={c === chapter}
                          className={passed === c.puzzles.length ? 'done' : ''}
                          onClick={() => setChosen(c.id)}
                        >
                          <span>
                            {t('endgames.chapter', { n: i + 1 })} ·{' '}
                            {chapterName(c)}
                          </span>
                          <small>
                            {passed} / {c.puzzles.length}
                          </small>
                        </button>
                      );
                    })}
                  </nav>
                  <div className="endgame-chapter-head">
                    <span className="endgame-chapter-seal">
                      {partChapters.indexOf(chapter) + 1}
                    </span>
                    <div>
                      <h2>{chapterName(chapter)}</h2>
                      <p>
                        {t('endgames.chapter.progress', {
                          passed: passedIn(chapter),
                          total: chapter.puzzles.length,
                          stars: chapter.puzzles.reduce(
                            (sum, p) => sum + (stars.get(p.id) ?? 0),
                            0,
                          ),
                        })}
                      </p>
                    </div>
                    {now && (
                      <LevelPreview puzzle={now} onStart={() => onPick(now)} />
                    )}
                  </div>
                </>
              )}
            </div>
            {part === 'liked' && (
              <section className="endgame-liked">
                {likedLevels.length === 0 ? (
                  <p className="endgame-liked-empty">
                    <Heart size={28} />
                    {t('endgames.liked.empty')}
                  </p>
                ) : (
                  likedLevels.map((puzzle) => {
                    const place = placeOf(puzzle);
                    const earned = stars.get(puzzle.id);
                    const passes = records.get(puzzle.id)?.passes;
                    return (
                      <div key={puzzle.id} className="endgame-liked-row">
                        <button onClick={() => onPick(puzzle)}>
                          <span className="endgame-disc">{place.n}</span>
                          <span className="endgame-liked-name">
                            <strong>{title(puzzle)}</strong>
                            <small>
                              {t(`endgames.set.${puzzle.set}`)} ·{' '}
                              {t('endgames.levelTitle', place)}
                            </small>
                          </span>
                          <span className="endgame-liked-score">
                            <StarRow n={earned ?? 0} size={13} />
                            {passes ? (
                              <small>{tn('endgames.passes', passes)}</small>
                            ) : null}
                          </span>
                        </button>
                        <LikeButton liked onClick={() => like(puzzle.id)} />
                      </div>
                    );
                  })
                )}
              </section>
            )}
            {chapter && (
              <>
                <div
                  className="endgame-path"
                  data-set={part}
                  style={{ height }}
                >
                  <svg
                    viewBox={`0 0 100 ${height}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <polyline points={path?.join(' ')} />
                  </svg>
                  {chapter.puzzles.map((puzzle, i) => {
                    const earned = stars.get(puzzle.id);
                    const open = isOpen(endgames, stars, puzzle.id);
                    const current = puzzle === now;
                    const label = `${t('endgames.level', { n: i + 1 })} · ${title(puzzle)}`;
                    return (
                      <button
                        key={puzzle.id}
                        ref={
                          focusHere
                            ? puzzle.id === last
                              ? here
                              : undefined
                            : current
                              ? here
                              : undefined
                        }
                        className={`endgame-node ${earned ? 'passed' : current ? 'current' : open ? '' : 'locked'} ${i === chapter.puzzles.length - 1 ? 'last' : ''}`}
                        style={{ left: `${across(i)}%`, top: TOP + i * ROW }}
                        disabled={!open}
                        title={open ? label : t('endgames.locked')}
                        aria-label={
                          earned
                            ? `${label} · ${tn('endgames.starsEarned', earned)}`
                            : open
                              ? label
                              : `${t('endgames.level', { n: i + 1 })} · ${t('endgames.locked')}`
                        }
                        onClick={() => onPick(puzzle)}
                      >
                        <span className="endgame-disc">
                          {open ? i + 1 : <Lock size={17} />}
                          {earned && (
                            <Check
                              size={18}
                              strokeWidth={3}
                              className="level-seal"
                              aria-hidden="true"
                            />
                          )}
                          {liked.includes(puzzle.id) && (
                            <Heart className="endgame-node-heart" size={15} />
                          )}
                        </span>
                        {nodeName(puzzle) && (
                          <span className="endgame-node-name">
                            {nodeName(puzzle)}
                          </span>
                        )}
                        {earned && (
                          <span className="endgame-node-score">
                            <StarRow n={earned} />
                            {(records.get(puzzle.id)?.passes ?? 0) > 1 && (
                              <small>×{records.get(puzzle.id)?.passes}</small>
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <footer className="endgame-sources">
              {ENDGAME_SETS.map((set) => (
                <p key={set}>
                  <strong>{t(`endgames.set.${set}`)}</strong>{' '}
                  {t(`endgames.set.${set}.note`)}
                </p>
              ))}
            </footer>
          </>
        )}
      </section>
    </main>
  );
}
