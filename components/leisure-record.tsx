import {
  ArrowLeft,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { sidePieceName } from '@/lib/i18n';
import type { LeisureFrame } from '@/lib/leisure-record';
import { useLocale } from '@/lib/use-locale';
import LeisureBoard, { useLeisureMotion } from './leisure-board';

// Stable coordinates from the first seat, even in a rotated view.
function square(i: number, flip: boolean) {
  const cols = flip ? 4 : 9;
  return (
    String.fromCharCode(97 + (i % cols)) +
    ((flip ? 7 : 9) - Math.floor(i / cols))
  );
}

export default function LeisureRecord({
  frames,
  ply,
  wide,
  reverse,
  effects,
  close,
}: {
  frames: LeisureFrame[];
  ply: number;
  wide: boolean;
  reverse: boolean;
  /** Whether pieces travel (吃子/将军动画). */
  effects: boolean;
  close: () => void;
}) {
  const { t, locale } = useLocale();
  const end = frames.length - 1;
  const [index, setIndex] = useState(end);
  const [motion, play] = useLeisureMotion(effects);
  // One step on is played as it was; a step back or a jump lays the board out.
  function show(next: number) {
    setIndex(next);
    if (next === index + 1) play(frames[index].position, frames[next].last);
    else if (next !== index) play();
  }
  const current = useRef<HTMLButtonElement>(null);
  const { position, last } = frames[index];
  const flip = position.mode === 'flip';
  const offset = ply - end;
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [index, wide]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close]);
  return (
    <>
      <header className="leisure-top">
        <button
          className="leisure-back"
          onClick={close}
          aria-label={t('play.backToGame')}
        >
          <ArrowLeft size={21} />
          <span>{t('play.backToGame')}</span>
        </button>
        <h1>{t('record.title')}</h1>
        <output>
          {index + offset} / {ply}
        </output>
      </header>
      <div className="leisure-stage">
        <div className="leisure-set">
          <LeisureBoard
            position={position}
            last={last}
            motion={motion}
            wide={wide}
            reverse={reverse}
            locked
            selected={null}
            targets={[]}
            onPoint={() => {}}
          />
        </div>
      </div>
      <nav className="leisure-replay" aria-label={t('record.title')}>
        <div className="leisure-steps">
          {frames.map(({ position, last }, i) => {
            const piece = last && position.board[last.to];
            return (
              <button
                key={i}
                ref={i === index ? current : null}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => show(i)}
              >
                {last && piece ? (
                  <>
                    <small>{i + offset}</small>
                    {square(last.from, flip)}
                    {last.from !== last.to && ' → ' + square(last.to, flip)}
                    {' ' + sidePieceName(locale, piece)}
                    {last.captured &&
                      ' · ' +
                        t('leisure.took', {
                          piece: sidePieceName(locale, last.captured),
                        })}
                  </>
                ) : (
                  t('chart.start')
                )}
              </button>
            );
          })}
        </div>
        <div className="leisure-scrub">
          <button
            disabled={!index}
            onClick={() => show(0)}
            aria-label={t('record.nav.start')}
          >
            <ChevronFirst />
          </button>
          <button
            disabled={!index}
            onClick={() => show(index - 1)}
            aria-label={t('record.nav.prev')}
          >
            <ChevronLeft />
          </button>
          <button
            disabled={index === end}
            onClick={() => show(index + 1)}
            aria-label={t('record.nav.next')}
          >
            <ChevronRight />
          </button>
          <button
            disabled={index === end}
            onClick={() => show(end)}
            aria-label={t('record.nav.latest')}
          >
            <ChevronLast />
          </button>
        </div>
      </nav>
    </>
  );
}
