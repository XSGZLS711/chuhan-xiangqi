import { CheckCircle2, ChevronRight, RotateCcw, X } from 'lucide-react';
import type { MatePuzzle } from '@/lib/mate-drills';
import { useLocale } from '@/lib/use-locale';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';

export default function MateResult({
  open,
  onClose,
  puzzle,
  fromMap,
  won,
  matched,
  answer,
  saved,
  verdict,
  counter,
  onAgain,
  onNext,
  onBack,
}: {
  open: boolean;
  onClose: () => void;
  puzzle: MatePuzzle;
  fromMap: boolean;
  won: boolean;
  matched: boolean;
  answer: boolean;
  saved: boolean;
  verdict: string;
  counter: string | null;
  onAgain: () => void;
  onNext: (() => void) | null;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const theme = t(`pattern.${puzzle.pattern}`);
  const back = t(fromMap ? 'endgames.map' : 'practice.mates');
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent
        className="ai-setup puzzle-result mate-result"
        showCloseButton={false}
      >
        <button
          className="ai-setup-close"
          aria-label={t('endgames.result.close')}
          onClick={onClose}
        >
          <X size={20} />
        </button>
        {counter && <small>{counter}</small>}
        <DialogTitle className={matched ? 'passed' : ''}>
          {matched && !answer && saved && <CheckCircle2 size={24} />}
          {matched
            ? (answer ? t('practice.answer') + ' · ' : '') + theme
            : t(won ? 'endgames.won' : 'endgames.failed')}
        </DialogTitle>
        <DialogDescription>
          {!won
            ? verdict
            : (matched ? '' : t('practice.again') + ' · ' + theme + ' · ') +
              t(`pattern.${puzzle.pattern}.gloss`)}
        </DialogDescription>
        {matched && !answer && !saved && (
          <p className="puzzle-result-cooling">{t('growth.noSave')}</p>
        )}
        <div className="puzzle-result-buttons">
          <button
            className={matched ? 'secondary-button' : 'primary-button'}
            onClick={onAgain}
          >
            <RotateCcw size={17} />
            {t('practice.again')}
          </button>
          {matched && onNext ? (
            <button className="primary-button" onClick={onNext}>
              {t('practice.nextPuzzle')}
              <ChevronRight size={17} />
            </button>
          ) : (
            <button
              className={matched ? 'primary-button' : 'secondary-button'}
              onClick={onBack}
            >
              {back}
            </button>
          )}
        </div>
        {matched && onNext && (
          <button className="puzzle-result-map" onClick={onBack}>
            {back}
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}
