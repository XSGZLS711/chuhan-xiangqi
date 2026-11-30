'use client';
/* oxlint-disable next/no-html-link-for-pages -- The brand returns to the lobby, a separate document. */
import { useState } from 'react';
import { Check, Swords, X } from 'lucide-react';
import { ENDGAMES, readSolved, type Endgame } from '@/lib/endgames';
import { useLocale } from '@/lib/use-locale';
import type { MessageKey } from '@/lib/i18n';

/** 残局练习: the puzzles by the number of moves to mate, the solved ones ticked. */
export default function EndgameList({
  onPick,
  onClose,
}: {
  onPick: (puzzle: Endgame) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [solved] = useState(() =>
    readSolved(typeof localStorage === 'undefined' ? null : localStorage),
  );
  const groups = [...new Set(ENDGAMES.map((puzzle) => puzzle.mate))].sort(
    (a, b) => a - b,
  );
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
        <p className="endgame-progress">
          {t('endgames.progress', {
            solved: ENDGAMES.filter((puzzle) => solved.has(puzzle.id)).length,
            total: ENDGAMES.length,
          })}
        </p>
        {groups.map((mate) => (
          <section key={mate} className="endgame-group">
            <h2>{t('endgames.mateIn', { n: mate })}</h2>
            <div className="endgame-grid">
              {ENDGAMES.map((puzzle, i) =>
                puzzle.mate !== mate ? null : (
                  <button
                    key={puzzle.id}
                    className={`endgame-card ${solved.has(puzzle.id) ? 'solved' : ''}`}
                    onClick={() => onPick(puzzle)}
                  >
                    <strong>{t('endgames.number', { n: i + 1 })}</strong>
                    <span>
                      {puzzle.pattern
                        ? t(`pattern.${puzzle.pattern}` as MessageKey)
                        : t('endgames.mateIn', { n: puzzle.mate })}
                    </span>
                    {solved.has(puzzle.id) && (
                      <Check size={15} aria-label={t('endgames.solved')} />
                    )}
                  </button>
                ),
              )}
            </div>
          </section>
        ))}
      </section>
    </main>
  );
}
