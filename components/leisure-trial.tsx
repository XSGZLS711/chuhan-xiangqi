import { useEffect, useState } from 'react';
import { ArrowLeft, RotateCcw, Undo2 } from 'lucide-react';
import type { LeisureGame } from '@/lib/leisure';
import { leisureTargets, playLeisure } from '@/lib/leisure';
import { pieceName, sidePieceName } from '@/lib/i18n';
import { opposite } from '@/lib/xiangqi';
import { useLocale } from '@/lib/use-locale';
import LeisureBoard, { useLeisureMotion } from './leisure-board';

// This component only receives a simulated game. It has no reference to the
// live table, its deal, the computer timer or the room's action dispatcher.
export default function LeisureTrial({
  start,
  wide,
  reverse,
  effects,
  close,
}: {
  start: LeisureGame;
  wide: boolean;
  reverse: boolean;
  /** Whether pieces travel (吃子/将军动画). */
  effects: boolean;
  close: () => void;
}) {
  const { t, tn, locale } = useLocale();
  const [line, setLine] = useState([start]);
  const [selected, select] = useState<number | null>(null);
  const [motion, play] = useLeisureMotion(effects);
  const ply = line.length - 1;
  const game = line[ply];
  const { position, last, result } = game;
  const { mode, board, turn, down } = position;
  const targets = selected === null ? [] : leisureTargets(position, selected);
  const role = selected !== null && down[selected] && board[selected];
  function choose(to: number) {
    const from =
      selected !== null && targets.includes(to)
        ? selected
        : mode === 'flip' && down[to]
          ? to
          : null;
    if (from === null) return select(selected === to ? null : to);
    const next = playLeisure(game, { from, to });
    if (next !== game) {
      setLine([...line, next]);
      play(position, next.last);
    }
    select(null);
  }
  function back(to: number) {
    setLine(line.slice(0, to + 1));
    play();
    select(null);
  }
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [close]);
  const status = result
    ? result.winner === 'draw'
      ? t('result.draw')
      : t('result.sideWon', { side: t(`side.${result.winner}`) })
    : !turn
      ? t('leisure.firstFlip')
      : position.takeGeneralFrom !== null
        ? t('leisure.canTake', { piece: t(`piece.${opposite(turn)}.k`) })
        : role
          ? t('leisure.like', { piece: pieceName(locale, role) })
          : t('room.pill.toMove', { side: t(`side.${turn}`) });
  return (
    <>
      <header className="leisure-top">
        <button
          className="leisure-back"
          onClick={close}
          aria-label={t('play.backToGame')}
        >
          <ArrowLeft size={21} />
        </button>
        <h1>{tn('play.exploring', ply)}</h1>
        <output>{status}</output>
      </header>
      <div className="leisure-simulation">
        {t('leisure.simulated')}
        {ply > 0 &&
          last?.captured &&
          ' · ' +
            t('leisure.took', { piece: sidePieceName(locale, last.captured) })}
      </div>
      <div className="leisure-stage">
        <div className="leisure-set">
          <LeisureBoard
            position={position}
            last={last}
            motion={motion}
            wide={wide}
            reverse={reverse}
            locked={!!result}
            selected={selected}
            targets={targets}
            onPoint={choose}
          />
        </div>
      </div>
      <nav className="game-action-bar" aria-label={t('play.explore')}>
        <button
          className="game-action"
          disabled={!ply}
          onClick={() => back(ply - 1)}
        >
          <Undo2 size={20} />
          <span>{t('play.backOne')}</span>
        </button>
        <button className="game-action" disabled={!ply} onClick={() => back(0)}>
          <RotateCcw size={20} />
          <span>{t('play.reset')}</span>
        </button>
        <button className="game-action" onClick={close}>
          <ArrowLeft size={20} />
          <span>{t('play.backToGame')}</span>
        </button>
      </nav>
    </>
  );
}
