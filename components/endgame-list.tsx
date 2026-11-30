'use client';
/* oxlint-disable next/no-html-link-for-pages -- The brand returns to the lobby, a separate document. */
import { useEffect, useState } from 'react';
import { Check, Swords, X } from 'lucide-react';
import {
  ENDGAME_SETS,
  loadEndgames,
  readSolved,
  type Endgame,
} from '@/lib/endgames';
import { useLocale } from '@/lib/use-locale';
import type { MessageKey } from '@/lib/i18n';

/** 残局练习: the two sets, each by the number of moves to mate, the solved ones ticked. A
 * group opens on a tap, the first one open from the start. */
export default function EndgameList({
  onPick,
  onClose,
}: {
  onPick: (puzzle: Endgame) => void;
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const [solved] = useState(() =>
    readSolved(typeof localStorage === 'undefined' ? null : localStorage),
  );
  const [endgames, setEndgames] = useState<readonly Endgame[] | null>(null);
  useEffect(() => {
    let active = true;
    void loadEndgames().then((list) => {
      if (active) setEndgames(list);
    });
    return () => {
      active = false;
    };
  }, []);
  // Chinese reads each puzzle's own title; the others the mate it ends in, or its length.
  const title = (puzzle: Endgame) =>
    locale === 'zh'
      ? puzzle.name
      : puzzle.pattern
        ? t(`pattern.${puzzle.pattern}` as MessageKey)
        : t('endgames.mateIn', { n: puzzle.mate });
  return (
    <main className="app-shell editor-shell">
      <header className="site-header">
        <a className="brand" href="../">
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <div className="header-tools">
          <button
            className="text-button"
            aria-label={t('endgames.close')}
            onClick={onClose}
          >
            <X size={17} />
            <span className="tool-label">{t('endgames.close')}</span>
          </button>
        </div>
      </header>
      <section className="endgame-list">
        <h1 className="editor-title">
          <Swords size={20} />
          {t('endgames.title')}
        </h1>
        <p className="endgame-intro">{t('endgames.intro')}</p>
        {endgames && (
          <p className="endgame-progress">
            {t('endgames.progress', {
              solved: endgames.filter((puzzle) => solved.has(puzzle.id)).length,
              total: endgames.length,
            })}
          </p>
        )}
        {endgames &&
          ENDGAME_SETS.map((set, s) => {
            const puzzles = endgames.filter((puzzle) => puzzle.set === set);
            const groups = [...new Set(puzzles.map((p) => p.mate))].sort(
              (a, b) => a - b,
            );
            return (
              <section key={set} className="endgame-set">
                <h2>{t(`endgames.set.${set}`)}</h2>
                <p className="endgame-intro">{t(`endgames.set.${set}.note`)}</p>
                {groups.map((mate, g) => {
                  const group = puzzles.filter((p) => p.mate === mate);
                  return (
                    <details
                      key={mate}
                      className="endgame-group"
                      open={s === 0 && g === 0}
                    >
                      <summary>
                        {t('endgames.mateIn', { n: mate })}
                        <small>
                          {
                            group.filter((puzzle) => solved.has(puzzle.id))
                              .length
                          }{' '}
                          / {group.length}
                        </small>
                      </summary>
                      <div className="endgame-grid">
                        {group.map((puzzle) => (
                          <button
                            key={puzzle.id}
                            className={`endgame-card ${solved.has(puzzle.id) ? 'solved' : ''}`}
                            onClick={() => onPick(puzzle)}
                          >
                            <strong>
                              {t('endgames.number', { n: puzzle.number })}
                            </strong>
                            <span>{title(puzzle)}</span>
                            {puzzle.book && (
                              <span>{t(`endgames.book.${puzzle.book}`)}</span>
                            )}
                            {solved.has(puzzle.id) && (
                              <Check
                                size={15}
                                aria-label={t('endgames.solved')}
                              />
                            )}
                          </button>
                        ))}
                      </div>
                    </details>
                  );
                })}
              </section>
            );
          })}
      </section>
    </main>
  );
}
