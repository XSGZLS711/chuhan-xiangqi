import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import {
  handicapProblem,
  handicapText,
  turned,
  type Handicap,
} from '@/lib/handicap';
import { initialBoard, type Side } from '@/lib/xiangqi';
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

/** A tap on the opening gives the piece on `n` away, another puts it back. */
export function givePiece(off: Handicap, n: number): Handicap {
  const piece = initialBoard()[n];
  if (!piece || piece.kind === 'k') return off;
  return off.includes(n) ? off.filter((other) => other !== n) : [...off, n];
}

/** 让子 for a friend room, whose rules have no board of their own to do it on. */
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
      <StepHead title={t('handicap.title')} onBack={back}>
        {onHuman && (
          <SideSwitch
            human={human}
            onHuman={(next) => {
              setOpened(turned(opened));
              onHuman(next);
            }}
          />
        )}
      </StepHead>
      <p className="opening-line">
        <output className={problem ? 'step-error' : undefined}>
          {problem
            ? t(`err.${problem}` as `err.${ErrorCode}`)
            : handicapText(locale, off, human, opponent) || t('handicap.hint')}
        </output>
      </p>
      <div className="step-board">
        <ChessBoard
          board={board}
          faded={off}
          flipped={human === 'black'}
          animate={false}
          animationContext="handicap"
          onSquare={(n) => onChange(givePiece(off, n))}
        />
      </div>
      <div className="step-actions">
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
