'use client';
import { ChevronRight, Map as MapIcon, RotateCcw, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { LikeButton, StarRow } from './endgame-list';
import type { Cooling, LevelRecord, Stars } from '@/lib/endgames';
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
  best,
  record,
  cooling,
  capped,
  liked,
  onLike,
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
  /** The level's best stars before this pass, null the first time. */
  best: Stars | null;
  /** The level's record after this pass. */
  record: LevelRecord | null;
  /** Help seen here still counting against three stars. */
  cooling: Cooling | null;
  /** The stars were held down by that help, not by help in this try. */
  capped: boolean;
  liked: boolean;
  onLike: () => void;
  onAgain: () => void;
  /** The next level, or null after a track's last. */
  onNext: (() => void) | null;
  onMap: () => void;
}) {
  const { t, tn } = useLocale();
  const improved = solved && best !== null && stars > best;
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
        <LikeButton
          liked={liked}
          onClick={onLike}
          className="puzzle-result-like"
          size={21}
        />
        <DialogTitle className={solved ? 'passed' : ''}>
          {t(solved ? 'endgames.passed' : 'endgames.failed')}
        </DialogTitle>
        {solved && <StarRow n={stars} size={38} cap={cooling?.stars} />}
        <DialogDescription>
          {solved
            ? `${level} · ${t(capped ? `endgames.stars.capped.${stars as 1 | 2}` : `endgames.stars.${stars}`)}`
            : verdict}
        </DialogDescription>
        {solved && record && (
          <p className={`puzzle-result-record ${improved ? 'improved' : ''}`}>
            {improved ? (
              <>
                {t('endgames.record.up')} <StarRow n={best ?? 0} size={13} />
                <span aria-hidden="true">→</span>
                <StarRow n={stars} size={13} />
              </>
            ) : (
              <>
                {t('endgames.record.first')}{' '}
                <StarRow n={record.first} size={13} />
                <span aria-hidden="true">·</span>
                {t('endgames.record.best')}{' '}
                <StarRow n={Math.max(best ?? 0, stars)} size={13} />
              </>
            )}
            <span aria-hidden="true">·</span>
            {tn('endgames.record.passes', record.passes)}
          </p>
        )}
        {solved && cooling && stars < 3 && (
          <p className="puzzle-result-cooling">
            {tn('endgames.cooling.again', cooling.left)}
          </p>
        )}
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
