'use client';
import { Streak } from './club-marks';
import { useEffect, useId, useRef, type CSSProperties } from 'react';
import confetti from 'canvas-confetti';
import { ChevronRight, Map as MapIcon, RotateCcw, X } from 'lucide-react';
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
const FIRST = 0.25;
const STEP = 0.42;
const FALL = 0.42;
const LAND = 0.62;
// One star, points rounded by its stroke: five points about (50, 52) in a 100 box.
const STAR = Array.from({ length: 10 }, (_, k) => {
  const r = k % 2 ? 20 : 45;
  const a = (Math.PI / 5) * k - Math.PI / 2;
  return `${(50 + r * Math.cos(a)).toFixed(1)},${(53 + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');
const GOLD = ['#ffe9a8', '#f6c64f', '#fff6d6', '#e0a12e'];

/** The three stars of a pass, in their sockets. Those the level had before (`kept`) stand
 * from the start and glint as each new one lands; the new ones slam down one after another,
 * light up their socket and throw a pinch of gold. Once all are in they shine together and
 * go on twinkling. A star out of reach for now (`cap`) leaves a dashed socket. */
function SlamStars({
  stars,
  kept,
  cap,
  animate,
}: {
  stars: Stars;
  kept: number;
  cap: number;
  animate: boolean;
}) {
  const id = useId();
  const sparks = useRef<HTMLCanvasElement | null>(null);
  const landing = (i: number) => FIRST + (i - kept) * STEP + FALL * LAND;
  const lands = Array.from({ length: stars - kept }, (_, k) =>
    landing(kept + k),
  );
  const done = (lands.at(-1) ?? 0) + 0.15;
  // A pinch of gold stars from each landing, on a canvas over the card. The landing is the
  // start of its ring of dust, so the gold keeps time with the stylesheet.
  const fire = useRef<ReturnType<typeof confetti.create> | null>(null);
  useEffect(() => {
    if (!sparks.current) return;
    const create = confetti.create(sparks.current, {
      resize: true,
      disableForReducedMotion: true,
    });
    fire.current = create;
    return () => create.reset();
  }, [animate]);
  function burst(slot: Element) {
    const canvas = sparks.current;
    if (!canvas || !fire.current) return;
    const box = canvas.getBoundingClientRect();
    const star = slot.getBoundingClientRect();
    void fire.current({
      particleCount: 16,
      spread: 360,
      startVelocity: 13,
      decay: 0.88,
      gravity: 0.55,
      ticks: 70,
      scalar: 0.75,
      shapes: ['star'],
      colors: GOLD,
      origin: {
        x: (star.left + star.width / 2 - box.left) / box.width,
        y: (star.top + star.height / 2 - box.top) / box.height,
      },
    });
  }
  return (
    <>
      {animate && (
        <canvas ref={sparks} className="puzzle-sparks" aria-hidden="true" />
      )}
      <span
        className="puzzle-stars"
        data-motion={animate ? 'on' : 'off'}
        aria-hidden="true"
        style={
          {
            '--done': `${done}s`,
            animation: lands
              .map((at) => `puzzle-thud 0.22s ease-out ${at}s`)
              .join(', '),
          } as CSSProperties
        }
      >
        {[0, 1, 2].map((i) => {
          const earned = i < stars;
          const slam = i >= kept && earned;
          const gradient = `${id}-gold-${i}`;
          const clip = `${id}-clip-${i}`;
          return (
            <span
              key={i}
              className={`puzzle-star ${earned ? 'earned' : ''} ${slam ? 'slam' : earned ? 'kept' : ''} ${i >= cap ? 'capped' : ''}`}
              style={
                {
                  '--land': `${slam ? landing(i) : 0}s`,
                } as CSSProperties
              }
            >
              {earned && <i className="rays" />}
              <svg className="socket" viewBox="0 0 100 100">
                <polygon points={STAR} />
              </svg>
              {earned && (
                <svg
                  className="gem"
                  viewBox="0 0 100 100"
                  style={{
                    // A new star slams down; every star there glints as a later one lands.
                    animation: [
                      ...(slam
                        ? [
                            `puzzle-slam ${FALL}s ${landing(i) - FALL * LAND}s both`,
                          ]
                        : [`puzzle-glint 0.4s ease-out 0.05s`]),
                      ...lands
                        .filter((at) => at > (slam ? landing(i) : 0))
                        .map((at) => `puzzle-glint 0.4s ease-out ${at}s`),
                    ].join(', '),
                  }}
                >
                  <defs>
                    <linearGradient id={gradient} x1="0" y1="0" x2="0.3" y2="1">
                      <stop offset="0" stopColor="#fff3b0" />
                      <stop offset="0.45" stopColor="#f5c04a" />
                      <stop offset="1" stopColor="#c9811c" />
                    </linearGradient>
                    <clipPath id={clip}>
                      <polygon points={STAR} />
                    </clipPath>
                  </defs>
                  <polygon
                    className="body"
                    points={STAR}
                    fill={`url(#${gradient})`}
                  />
                  <g clipPath={`url(#${clip})`}>
                    <ellipse
                      className="gloss"
                      cx="44"
                      cy="30"
                      rx="20"
                      ry="11"
                    />
                    <rect
                      className="shine"
                      x="-30"
                      y="-10"
                      width="16"
                      height="130"
                    />
                  </g>
                </svg>
              )}
              {earned && (
                <>
                  <i className="spark a" />
                  <i className="spark b" />
                  <i className="spark c" />
                </>
              )}
              {slam && (
                <i
                  className="dust"
                  onAnimationStart={(event) => {
                    if (event.currentTarget.parentElement)
                      burst(event.currentTarget.parentElement);
                  }}
                />
              )}
            </span>
          );
        })}
      </span>
    </>
  );
}

/** The end of a 残局闯关 level: passed, under the level's name, its stars slamming down, or
 * not. ✕ leaves the board to look at; the banner above it still says how it went. */
export default function PuzzleResult({
  daily,
  animate,
  streakDays,
  saved,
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
  daily: boolean;
  animate: boolean;
  streakDays: number;
  saved: boolean;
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
        {!daily && (
          <LikeButton
            liked={liked}
            onClick={onLike}
            className="puzzle-result-like"
            size={21}
          />
        )}
        <DialogTitle className={solved ? 'passed' : ''}>
          {solved ? name : t('endgames.failed')}
        </DialogTitle>
        {solved && (
          <SlamStars
            animate={animate}
            stars={stars}
            kept={kept}
            cap={cooling?.stars ?? 3}
          />
        )}
        <DialogDescription className={solved ? 'sr-only' : ''}>
          {solved
            ? `${t('endgames.passed')} · ${level} · ${t(capped ? `endgames.stars.capped.${stars as 1 | 2}` : `endgames.stars.${stars}`)}`
            : verdict}
        </DialogDescription>
        {daily &&
          solved &&
          (saved ? (
            <Streak days={streakDays} />
          ) : (
            <p className="puzzle-result-cooling">{t('growth.noSave')}</p>
          ))}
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
              {t(daily ? 'ai.back' : 'endgames.map')}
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
