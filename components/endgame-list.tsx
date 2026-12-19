'use client';
/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEventHandler,
} from 'react';
import {
  ChevronRight,
  CalendarDays,
  ArrowLeft,
  Heart,
  Check,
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
  loadedEndgames,
  readLast,
  readLiked,
  readPractised,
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
import { levelAccess } from '@/lib/mate-drills';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { usePuzzleTitle } from './puzzle-title';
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
// The path and hit targets share the same coordinates. Leave room to the right for unlocked names.
const ROW = 98;
const TOP = 65;
const across = (i: number) => [15, 43, 23, 56, 30, 48, 18, 45][i % 8];

/** A level's disc on the map (or in the liked list), which its board grows out of and back into. */
export function levelDisc(id: string) {
  return document.querySelector(
    `[data-level="${CSS.escape(id)}"] .endgame-disc`,
  );
}

/** 残局闯关: the chapters along the top, the chosen one's levels as a winding path. Levels
 * open one at a time on each track (the basic set, the classic set); passed ones show their
 * stars. The chapter of the level being played, else of the last one opened (`readLast`),
 * else of where the basic track goes on, opens first, scrolled to that level. The way back
 * to the lobby stays at the top; `onClose`, when there is a game behind the map, returns to
 * it. */
export default function EndgameList({
  focus,
  unsaved,
  onPick,
  onBack,
  onClose,
}: {
  focus?: string | null;
  unsaved?: ReadonlyMap<string, Stars>;
  onPick: (puzzle: Endgame, list: readonly Endgame[]) => void;
  onBack?: MouseEventHandler<HTMLAnchorElement>;
  onClose?: () => void;
}) {
  const { t, tn } = useLocale();
  const chapterName = useChapterName();
  const title = usePuzzleTitle();
  const [stars, setStars] = useState<Map<string, Stars>>(() =>
    readStars(trainingStorage(), unsaved),
  );
  const [records, setRecords] = useState(() => readRecords(trainingStorage()));
  const [practised, setPractised] = useState(() =>
    readPractised(trainingStorage()),
  );
  const [liked, setLiked] = useState<string[]>(() =>
    readLiked(trainingStorage()),
  );
  // Read again whenever the account's progress has come in.
  useEffect(() => {
    function refresh() {
      const store = trainingStorage();
      setStars(readStars(store, unsaved));
      setRecords(readRecords(store));
      setLiked(readLiked(store));
      setPractised(readPractised(store));
    }
    const unsubscribe = onEndgamesSynced(refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [unsaved]);
  const like = (id: string) => {
    setLiked(toggleLiked(trainingStorage(), id));
    endgamesChanged();
  };
  const [last] = useState(() => {
    const id = focus ?? readLast(trainingStorage());
    return id && levelId(id);
  });
  // Back from a level the map is drawn in the same frame, for its disc.
  const [endgames, setEndgames] = useState(loadedEndgames);
  const [loadFailed, setLoadFailed] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<EndgameSet | 'liked' | null>(null);
  const here = useRef<HTMLButtonElement | null>(null);
  const shell = useRef<HTMLElement | null>(null);
  const pinned = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let active = true;
    void loadEndgames().then(
      (list) => {
        if (active) setEndgames(list);
      },
      () => {
        if (active) setLoadFailed(true);
      },
    );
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
        back={{ label: t('ai.back'), href: '../', onClick: onBack }}
        title={t('endgames.title')}
        tools={
          onClose ? (
            <button
              className="text-button"
              onClick={onClose}
              aria-label={t('endgames.close')}
            >
              <X size={18} />
            </button>
          ) : undefined
        }
      />
      <header className="site-header">
        <a className="brand" href="../" onClick={onBack}>
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <div className="header-tools">
          <a
            className="text-button"
            href="../"
            aria-label={t('ai.back')}
            onClick={onBack}
          >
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
        {!endgames && (
          <div className="puzzle-loading">
            <output>
              {t(loadFailed ? 'err.network-unstable' : 'recent.loading')}
            </output>
            {loadFailed && (
              <button
                className="secondary-button"
                onClick={() => location.reload()}
              >
                {t('ai.retry')}
              </button>
            )}
          </div>
        )}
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
                  <div className="map-chapter">
                    <select
                      aria-label={t('endgames.chapters')}
                      value={chapter.id}
                      onChange={(event) => setChosen(event.target.value)}
                    >
                      {partChapters.map((c, i) => (
                        <option key={c.id} value={c.id}>
                          {t('club.chapter', { n: i + 1 })} · {chapterName(c)}
                        </option>
                      ))}
                    </select>
                    <span>
                      {t('club.mapProgress', {
                        n: passedIn(chapter),
                        total: chapter.puzzles.length,
                      })}
                    </span>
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
                    const access = levelAccess(
                      endgames,
                      puzzle,
                      stars,
                      practised,
                    );
                    const place = placeOf(puzzle);
                    const earned = stars.get(puzzle.id);
                    const passes = records.get(puzzle.id)?.passes;
                    return (
                      <div
                        key={puzzle.id}
                        className="endgame-liked-row"
                        data-level={puzzle.id}
                      >
                        <button
                          disabled={access === 'locked'}
                          onClick={() => onPick(puzzle, endgames)}
                        >
                          <span className="endgame-disc">{place.n}</span>
                          <span className="endgame-liked-name">
                            <strong>{title(puzzle)}</strong>
                            <small>
                              {t(`endgames.set.${puzzle.set}`)} ·{' '}
                              {t('endgames.levelTitle', place)}
                            </small>
                          </span>
                          <span className="endgame-liked-score">
                            {access === 'locked' ? (
                              <Lock
                                size={15}
                                aria-label={t('endgames.locked')}
                              />
                            ) : access === 'practice' ? (
                              <Check
                                size={15}
                                aria-label={t('practice.mates')}
                              />
                            ) : (
                              <StarRow n={earned ?? 0} size={13} />
                            )}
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
                    {now && (
                      <polyline
                        className="cleared"
                        points={path
                          ?.slice(0, chapter.puzzles.indexOf(now) + 1)
                          .join(' ')}
                      />
                    )}
                  </svg>
                  {chapter.puzzles.map((puzzle, i) => {
                    const earned = stars.get(puzzle.id);
                    const open =
                      levelAccess(endgames, puzzle, stars, practised) !==
                      'locked';
                    const lit = !earned && open && practised.has(puzzle.id);
                    const current = puzzle === now;
                    const label = `${t('endgames.level', { n: i + 1 })} · ${title(puzzle)}`;
                    return (
                      <button
                        key={puzzle.id}
                        data-level={puzzle.id}
                        ref={
                          focusHere
                            ? puzzle.id === last
                              ? here
                              : undefined
                            : current
                              ? here
                              : undefined
                        }
                        className={`endgame-node ${earned ? 'passed' : current ? 'current' : open ? '' : 'locked'} ${lit ? 'practised' : ''} ${i === chapter.puzzles.length - 1 ? 'last' : ''}`}
                        style={{ left: `${across(i)}%`, top: TOP + i * ROW }}
                        disabled={!open}
                        title={open ? label : t('endgames.locked')}
                        aria-label={
                          earned
                            ? `${label} · ${tn('endgames.starsEarned', earned)}`
                            : lit
                              ? `${label} · ${t('practice.mates')} ✓`
                              : open
                                ? label
                                : `${t('endgames.level', { n: i + 1 })} · ${t('endgames.locked')}`
                        }
                        onClick={() => onPick(puzzle, endgames)}
                      >
                        <span className="endgame-disc">
                          {i + 1}
                          {!open && <Lock size={15} className="lock-mark" />}
                          {lit && (
                            <Check
                              className="practice-check"
                              size={13}
                              strokeWidth={3}
                            />
                          )}
                          {earned && <StarRow n={earned} size={11} />}
                          {liked.includes(puzzle.id) && (
                            <Heart className="endgame-node-heart" size={15} />
                          )}
                        </span>
                        {open && (
                          <span className="trail-label">
                            <strong>{title(puzzle)}</strong>
                            {current && <ChevronRight size={16} />}
                            {earned && records.get(puzzle.id)?.passes ? (
                              <small>
                                {tn(
                                  'endgames.passes',
                                  records.get(puzzle.id)!.passes,
                                )}
                              </small>
                            ) : null}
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
            {now && (
              <div className="map-continue">
                <button
                  className="primary-button"
                  onClick={() => onPick(now, endgames)}
                >
                  {t('lobby.endgames.go')} · {title(now)}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
