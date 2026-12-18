import { Dialog } from '@base-ui/react/dialog';
import { sidePieceName, type MessageKey } from '@/lib/i18n';
import type { LeisureGame } from '@/lib/leisure';
import { leisureResultEffect } from '@/lib/presentation';
import { useLocale } from '@/lib/use-locale';
import { opposite } from '@/lib/xiangqi';
import LeisureBoard from './leisure-board';
import type { LeisureFriend } from './leisure-friend';
import { ResultPlayers, useResultStage } from './result-screen';

const tableBoard = () =>
  document.querySelector('.leisure-stage .leisure-board');

type Props = Pick<LeisureGame, 'position' | 'last' | 'human'> & {
  result: NonNullable<LeisureGame['result']>;
  friend?: LeisureFriend;
  mine: string;
  theirs: string;
  wide: boolean;
  reverse: boolean;
  animate: boolean;
  live: boolean;
  onMount: (node: HTMLDivElement | null) => void;
  onStamp: (kind: 'mate' | 'result', delay: number) => void;
  leave: () => void;
  restart: () => void;
};

export default function LeisureResult(props: Props) {
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <EndPosition {...props} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Measure the board only once the dialog's portal exists. Both seats see
// the same public position, in the orientation they played it.
function EndPosition({
  position,
  last,
  human,
  result,
  friend,
  mine,
  theirs,
  wide,
  reverse,
  animate,
  live,
  onMount,
  onStamp,
  leave,
  restart,
}: Props) {
  const { t, locale } = useLocale();
  const mode = position.mode;
  const reasons: Record<typeof result.reason, MessageKey> = {
    empty: 'leisure.empty',
    blocked: 'leisure.blocked',
    mate: 'reason.mate',
    general: 'leisure.took',
    repeat: 'reason.repetition',
    perpetual: 'reason.perpetual',
    quiet: mode === 'flip' ? 'leisure.quietFlip' : 'leisure.quietHidden',
    agreed: 'reason.agreed',
    resign:
      friend && result.winner !== 'draw'
        ? `reason.resigned.${opposite(result.winner)}`
        : 'leisure.resigned',
  };

  const captured = last?.captured ? sidePieceName(locale, last.captured) : '';
  // A ruling added after this page was built still gets a plain result.
  const reason = t(reasons[result.reason] ?? 'stamp.over', {
    piece: captured,
  });
  const effect = live ? leisureResultEffect(result, reason, locale) : null;
  const { boardRef, motion, landed, stamp, me, outcome, seal } = useResultStage(
    {
      from: tableBoard,
      viewer: friend && !friend.room.you ? null : human,
      winner: result.winner,
      effect,
      animate: live && animate,
      onStamp,
    },
  );
  const players = {
    red: { name: human === 'red' ? mine : theirs },
    black: { name: human === 'red' ? theirs : mine },
  };
  return (
    <Dialog.Popup
      ref={onMount}
      className="result-screen leisure-end"
      data-motion={motion ? 'on' : 'off'}
      data-mode={mode}
      data-wide={wide || undefined}
    >
      <div className="result-sheet leisure-dialog-body">
        <Dialog.Title className="leisure-end-title">
          {t(mode === 'flip' ? 'lobby.flip' : 'lobby.hidden')}
        </Dialog.Title>
        <ResultPlayers
          me={me}
          players={players}
          outcome={outcome}
          seal={seal}
          badgeClass="leisure-verdict"
        />
        <Dialog.Description className="result-how">
          {reason}
          {last?.tookHidden &&
            captured &&
            result.reason !== 'resign' &&
            result.reason !== 'agreed' &&
            ' · ' + t('leisure.took', { piece: captured })}
        </Dialog.Description>
        <div className="result-board">
          <div ref={boardRef} className="result-board-frame" inert>
            <LeisureBoard
              position={position}
              last={last}
              motion={null}
              wide={wide}
              reverse={reverse}
              locked
              selected={null}
              targets={[]}
              onPoint={() => {}}
              effect={motion && landed ? stamp : null}
              shower={outcome !== 'lost'}
            />
          </div>
        </div>
        {friend?.notice && (
          <output className="leisure-end-notice">{friend.notice}</output>
        )}
        <div className="result-actions leisure-actions">
          <button onClick={leave}>
            {t(friend ? 'leisure.back' : 'leisure.change')}
          </button>
          {(!friend || friend.room.you) && (
            <button
              disabled={friend?.busy}
              onClick={
                friend
                  ? () =>
                      void friend.action('offer-rematch', {
                        version: friend.room.version,
                      })
                  : restart
              }
            >
              {t('room.rematch.again')}
            </button>
          )}
        </div>
      </div>
    </Dialog.Popup>
  );
}
