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
import { SideStone } from './club-marks';
import { DialogTitle, useDialogStep } from './ui/dialog';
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
  useDialogStep(onBack);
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

/** 执红 or 执黑, where a start is made: the setup's own choice is out of sight there. */
export function SideSwitch({
  human,
  onHuman,
  disabled,
}: {
  human: Side;
  onHuman: (side: Side) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  return (
    <fieldset className="step-switch side-switch" disabled={disabled}>
      <legend className="sr-only">{t('ai.setup.side')}</legend>
      <div>
        {(['red', 'black'] as Side[]).map((side) => (
          <button
            type="button"
            key={side}
            aria-pressed={human === side}
            onClick={() => {
              if (side !== human) onHuman(side);
            }}
          >
            <SideStone side={side} />
            {t(`opening.side.${side}`)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** 让子: the player's colour, who gives, the usual handicaps at a tap, or any pieces taken off
 * the board. The same page for a game against the AI and for a friend room. */
export default function HandicapPanel({
  off,
  human,
  opponent,
  onChange,
  onHuman,
  onDone,
}: {
  off: Handicap;
  human: Side;
  opponent: 'ai' | 'friend';
  onChange: (off: Handicap) => void;
  /** Changes the player's colour; whoever holds `off` turns it, so the same person gives.
   * Left out where the seats are already taken. */
  onHuman?: (side: Side) => void;
  onDone: () => void;
}) {
  const { locale, t } = useLocale();
  const side = (n: number): Side => (n > 44 ? 'red' : 'black');
  const [chosen, setChosen] = useState<Side>(() => opposite(human));
  // Pieces off one side only say who gives; the tab is a choice while none are, or both give.
  const giver =
    off.length && off.every((n) => side(n) === side(off[0]))
      ? side(off[0])
      : chosen;
  const [board] = useState(initialBoard);
  const problem = handicapProblem(off);
  // Back keeps what was chosen, as 好了 does; a start that cannot be played goes back to the
  // one the page opened with.
  const [opened, setOpened] = useState(off);
  function back() {
    if (problem) onChange(opened);
    onDone();
  }
  return (
    <div className="setup-step">
      <StepHead title={t('handicap.title')} onBack={back} />
      <div className="step-switches">
        {onHuman && (
          <SideSwitch
            human={human}
            onHuman={(next) => {
              // Who gives is a person, not a colour.
              setChosen(opposite(chosen));
              setOpened(turned(opened));
              onHuman(next);
            }}
          />
        )}
        <div className="step-switch handicap-giver">
          <div>
            {[human, opposite(human)].map((who) => (
              <button
                type="button"
                key={who}
                aria-pressed={giver === who}
                onClick={() => {
                  if (who === giver) return;
                  setChosen(who);
                  onChange(turned(off));
                }}
              >
                {t(
                  who === human
                    ? 'handicap.tab.me'
                    : `handicap.tab.${opponent}`,
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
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
              ? [
                  handicapText(locale, off, human, opponent),
                  opponent === 'ai' &&
                    t(`opening.first.${human === 'red' ? 'me' : 'ai'}`),
                ]
                  .filter(Boolean)
                  .join(' · ')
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
