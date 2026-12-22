import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import {
  givenPieces,
  HANDICAPS,
  handicapProblem,
  handicapText,
  sameHandicap,
  turned,
  type Handicap,
} from '@/lib/handicap';
import { opposite, initialBoard, type Side } from '@/lib/xiangqi';
import type { ErrorCode } from '@/lib/errors';
import { useLocale } from '@/lib/use-locale';
import ChessBoard from './chess-board';
import { DialogTitle } from './ui/dialog';
import '@/app/opening-picker.css';

/** The heading of a page that takes the place of a dialog's fields, with the way back. */
export function StepHead({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const back = useRef<HTMLButtonElement>(null);
  // What was pressed to get here is gone from the page: keep the keyboard in the dialog.
  useEffect(() => back.current?.focus({ preventScroll: true }), []);
  return (
    <div className="step-head">
      <button
        type="button"
        className="step-back"
        ref={back}
        aria-label={t('dock.back')}
        onClick={onBack}
      >
        <ChevronLeft size={22} />
      </button>
      <DialogTitle>{title}</DialogTitle>
      {children}
    </div>
  );
}

/** 让子: who gives, the usual handicaps at a tap, or any pieces taken off the board. The same
 * page for a game against the AI and for a friend room. */
export default function HandicapPanel({
  off,
  human,
  opponent,
  onChange,
  onDone,
}: {
  off: Handicap;
  human: Side;
  opponent: 'ai' | 'friend';
  onChange: (off: Handicap) => void;
  onDone: () => void;
}) {
  const { locale, t } = useLocale();
  const own = (n: number) => n > 44 === (human === 'red');
  const [giver, setGiver] = useState<Side>(
    off.some(own) ? human : opposite(human),
  );
  const [board] = useState(initialBoard);
  const problem = handicapProblem(off);
  // Back keeps what was chosen, as 好了 does; a start that cannot be played goes back to the
  // one the page opened with.
  const [opened] = useState(off);
  function back() {
    if (problem) onChange(opened);
    onDone();
  }
  return (
    <div className="setup-step">
      <StepHead title={t('handicap.title')} onBack={back}>
        <div className="handicap-giver">
          {[human, opposite(human)].map((side) => (
            <button
              type="button"
              key={side}
              aria-pressed={giver === side}
              onClick={() => {
                if (side === giver) return;
                setGiver(side);
                onChange(turned(off));
              }}
            >
              {t(
                side === human ? 'handicap.tab.me' : `handicap.tab.${opponent}`,
              )}
            </button>
          ))}
        </div>
      </StepHead>
      <div className="opening-chips handicap-chips">
        <button
          type="button"
          aria-pressed={!off.length}
          onClick={() => onChange([])}
        >
          {t('handicap.none')}
        </button>
        {HANDICAPS.map((quick) => {
          const squares = giver === 'red' ? quick : turned(quick);
          return (
            <button
              type="button"
              key={quick.join()}
              aria-pressed={sameHandicap(squares, off)}
              onClick={() => onChange(squares)}
            >
              {t('handicap.give', { pieces: givenPieces(locale, squares) })}
            </button>
          );
        })}
      </div>
      <div className="step-board">
        <ChessBoard
          board={board}
          faded={off}
          flipped={human === 'black'}
          animate={false}
          animationContext="handicap"
          onSquare={(n) => {
            if (!board[n] || board[n].kind === 'k') return;
            onChange(
              off.includes(n)
                ? off.filter((other) => other !== n)
                : [...off, n],
            );
          }}
        />
      </div>
      <div className="step-actions handicap-foot">
        <output className={problem ? 'step-error' : undefined}>
          {problem
            ? t(`err.${problem}` as `err.${ErrorCode}`)
            : off.length
              ? handicapText(locale, off, human, opponent)
              : t('handicap.hint')}
        </output>
        <button
          type="button"
          className="primary-button"
          disabled={!!problem}
          onClick={onDone}
        >
          {t('handicap.done')}
        </button>
      </div>
    </div>
  );
}
