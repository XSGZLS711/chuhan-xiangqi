'use client';
import type { CSSProperties } from 'react';
import { ChevronRight, Map as MapIcon, RotateCcw, Star, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { LikeButton } from './endgame-list';
import type { Cooling, Stars } from '@/lib/endgames';
import { useLocale } from '@/lib/use-locale';

// The stars slam onto the card one after another: the first falls this long after it opens,
// each next one the step after, and each fall takes FALL, landing at LAND of it.
const FIRST = 0.2;
const STEP = 0.38;
const FALL = 0.42;
const LAND = 0.62;

/** The three stars of a pass. Those the level had before (`kept`) stand from the start; the
 * new ones slam down one after another. A star out of reach for now (`cap`) is a dashed
 * frame. */
function SlamStars({
  stars,
  kept,
  cap,
}: {
  stars: Stars;
  kept: number;
  cap: number;
}) {
  const landing = (i: number) => FIRST + (i - kept) * STEP + FALL * LAND;
  const lands = Array.from({ length: stars - kept }, (_, k) =>
    landing(kept + k),
  );
  return (
    <span
      className="puzzle-stars"
      aria-hidden="true"
      style={{
        animation: lands
          .map((at) => `puzzle-thud 0.2s ease-out ${at}s`)
          .join(', '),
      }}
    >
      {[0, 1, 2].map((i) => {
        const slam = i >= kept && i < stars;
        return (
          <span
            key={i}
            className={`puzzle-star ${i >= cap ? 'capped' : ''}`}
            style={
              slam
                ? ({
                    '--fall': `${landing(i) - FALL * LAND}s`,
                    '--land': `${landing(i)}s`,
                  } as CSSProperties)
                : undefined
            }
          >
            <Star className="frame" />
            {i < stars && <Star className={`earned ${slam ? 'slam' : ''}`} />}
            {slam && <i className="dust" />}
          </span>
        );
      })}
    </span>
  );
}

/** The end of a 残局闯关 level: passed, under the level's name, its stars slamming down, or
 * not. ✕ leaves the board to look at; the banner above it still says how it went. */
export default function PuzzleResult({
  open,
  onOpenChange,
  solved,
  stars,
  name,
  level,
  verdict,
  best,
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
  /** The level's own title, over a pass. */
  name: string;
  /** Where the level stands, for a screen reader. */
  level: string;
  /** Why a failed try failed, already in words. */
  verdict: string;
  /** The level's best stars before this pass, null the first time. */
  best: Stars | null;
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
  // A raise keeps the stars the level had; a first pass, or one that raises nothing, slams
  // all of its own.
  const kept = best !== null && stars > best ? best : 0;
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
          {solved ? name : t('endgames.failed')}
        </DialogTitle>
        {solved && (
          <SlamStars stars={stars} kept={kept} cap={cooling?.stars ?? 3} />
        )}
        <DialogDescription className={solved ? 'sr-only' : ''}>
          {solved
            ? `${t('endgames.passed')} · ${level} · ${t(capped ? `endgames.stars.capped.${stars as 1 | 2}` : `endgames.stars.${stars}`)}`
            : verdict}
        </DialogDescription>
        {solved && cooling && stars < 3 && (
          <p className="puzzle-result-cooling">
            {tn('endgames.cooling.again', cooling.left)}
          </p>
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
