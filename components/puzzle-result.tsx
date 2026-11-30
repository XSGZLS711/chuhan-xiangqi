'use client';
import { ChevronRight, Map as MapIcon, RotateCcw, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { StarRow } from './endgame-list';
import type { Stars } from '@/lib/endgames';
import { useLocale } from '@/lib/use-locale';

/** The end of a 残局闯关 level: passed, with its stars and the line played, or not. ✕ leaves
 * the board to look at; the banner above it still says how it went. */
export default function PuzzleResult({
  open,
  onOpenChange,
  solved,
  stars,
  level,
  moves,
  verdict,
  onAgain,
  onNext,
  onMap,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  solved: boolean;
  stars: Stars;
  level: string;
  moves: readonly string[];
  /** Why a failed try failed, already in words. */
  verdict: string;
  onAgain: () => void;
  /** The next level, or null after a track's last. */
  onNext: (() => void) | null;
  onMap: () => void;
}) {
  const { t } = useLocale();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ai-setup puzzle-result" showCloseButton={false}>
        <button
          className="ai-setup-close"
          aria-label={t('endgames.result.close')}
          onClick={() => onOpenChange(false)}
        >
          <X size={20} />
        </button>
        <DialogTitle className={solved ? 'passed' : ''}>
          {t(solved ? 'endgames.passed' : 'endgames.failed')}
        </DialogTitle>
        {solved && <StarRow n={stars} size={38} />}
        <DialogDescription>
          {solved ? `${level} · ${t(`endgames.stars.${stars}`)}` : verdict}
        </DialogDescription>
        {solved && moves.length > 0 && (
          <ol className="puzzle-result-line">
            {moves.map((move, i) => (
              <li key={i} className={i % 2 ? 'black' : 'red'}>
                {move}
              </li>
            ))}
          </ol>
        )}
        <div className="puzzle-result-buttons">
          <button className="secondary-button" onClick={onAgain}>
            <RotateCcw size={17} />
            {t(solved ? 'endgames.again' : 'endgames.retry')}
          </button>
          {solved && onNext ? (
            <button className="primary-button" onClick={onNext}>
              {t('endgames.nextLevel')}
              <ChevronRight size={17} />
            </button>
          ) : (
            <button className="primary-button" onClick={onMap}>
              <MapIcon size={17} />
              {t('endgames.map')}
            </button>
          )}
        </div>
        {solved && onNext && (
          <button className="puzzle-result-map" onClick={onMap}>
            {t('endgames.map')}
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}
