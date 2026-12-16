import { Fragment } from 'react';
import type { LeisureFriend } from './leisure-friend';
import { opposite } from '@/lib/xiangqi';
import { ArrowRight, X } from 'lucide-react';
import { useLocale } from '@/lib/use-locale';
import { zhMessages } from '@/lib/locales/zh';
import { ranks, type LeisureGame, type LeisureMode } from '@/lib/leisure';
import { sidePieceName, type MessageKey } from '@/lib/i18n';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';
import { leisureBack } from './lobby-art';

export type LeisurePanel =
  | 'rules'
  | 'restart'
  | 'leave'
  | 'resign'
  | 'undo'
  | 'draw';

function Rules({ mode }: { mode: LeisureMode }) {
  const { t } = useLocale();
  const flip = mode === 'flip';
  return (
    <div className="leisure-rules">
      <h3>{t(flip ? 'leisure.firstFlip' : 'leisure.firstMove')}</h3>
      <p>{t(flip ? 'leisure.flipIntro' : 'leisure.hiddenIntro')}</p>
      {flip ? (
        <>
          <h3>{t('leisure.ranks')}</h3>
          <div className="leisure-ranks">
            {ranks.map((kind, i) => (
              <Fragment key={kind}>
                {i > 0 && <span aria-hidden="true">›</span>}
                <b aria-label={t(`piece.red.${kind}`)}>
                  {zhMessages[`piece.red.${kind}`]}
                </b>
              </Fragment>
            ))}
          </div>
          <p>{t('leisure.takeRule')}</p>
        </>
      ) : (
        <>
          <div className="leisure-example">
            <img src={leisureBack} alt="" />
            <span>{t('leisure.like', { piece: t('piece.red.h') })}</span>
            <ArrowRight aria-hidden="true" size={18} />
            <b>{zhMessages['piece.red.r']}</b>
            <span>{t('leisure.face', { piece: t('piece.red.r') })}</span>
          </div>
          <h3>{t('leisure.after')}</h3>
          <p>{t('leisure.afterRule')}</p>
        </>
      )}
      <h3>{t('leisure.ending')}</h3>
      <p>{t(flip ? 'leisure.flipEnd' : 'leisure.hiddenEnd')}</p>
    </div>
  );
}

const prompts = {
  undo: ['leisure.askUndo', 'leisure.undoBody', 'leisure.request'],
  draw: ['leisure.askDraw', 'leisure.drawBody', 'play.draw'],
  restart: ['leisure.restart', 'leisure.restartBody', 'leisure.start'],
  leave: ['leisure.leave', 'leisure.leaveBody', 'leisure.back'],
  resign: [
    'dialog.resign.title',
    'leisure.resignBody',
    'dialog.resign.confirm',
  ],
} as const;

export default function LeisureDialog({
  panel,
  game,
  friend,
  close,
  leave,
  restart,
  resign,
}: {
  panel: LeisurePanel | null;
  game: Pick<LeisureGame, 'position' | 'last' | 'human' | 'result'>;
  friend?: LeisureFriend;
  close: () => void;
  leave: () => void;
  restart: () => void;
  resign: () => void;
}) {
  const { t, locale } = useLocale();
  const { position, human, result, last } = game;
  const mode = position.mode;
  const title = t(mode === 'flip' ? 'lobby.flip' : 'lobby.hidden');
  let content;
  if (result) {
    const reasons: Record<typeof result.reason, MessageKey> = {
      empty: 'leisure.empty',
      blocked: 'leisure.blocked',
      mate: 'reason.mate',
      general: 'leisure.took',
      repeat: 'reason.repetition',
      quiet: mode === 'flip' ? 'leisure.quietFlip' : 'leisure.quietHidden',
      agreed: 'reason.agreed',
      resign:
        friend && result.winner !== 'draw'
          ? `reason.resigned.${opposite(result.winner)}`
          : 'leisure.resigned',
    };
    const verdict =
      result.winner === 'draw'
        ? 'result.draw'
        : result.winner === human
          ? 'result.won'
          : 'result.lost';
    content = (
      <>
        <DialogTitle>{title}</DialogTitle>
        <strong className="leisure-verdict" data-won={result.winner === human}>
          {friend && !friend.room.you && result.winner !== 'draw'
            ? t('result.sideWon', { side: t(`side.${result.winner}`) })
            : t(verdict)}
        </strong>
        <DialogDescription>
          {t(reasons[result.reason], {
            piece: last?.captured ? sidePieceName(locale, last.captured) : '',
          })}
          {last?.tookHidden &&
            last.captured &&
            result.reason !== 'resign' &&
            ' · ' +
              t('leisure.took', {
                piece: sidePieceName(locale, last.captured),
              })}
        </DialogDescription>
        <div className="leisure-actions">
          <button onClick={leave}>
            {t(friend ? 'leisure.back' : 'leisure.change')}
          </button>
          {(!friend || friend.room.you) && (
            <button
              disabled={friend?.busy}
              onClick={
                friend ? () => void friend.action('offer-rematch') : restart
              }
            >
              {t('room.rematch.again')}
            </button>
          )}
        </div>
      </>
    );
  } else if (panel === 'rules') {
    content = (
      <>
        <DialogTitle>{t('leisure.title', { mode: title })}</DialogTitle>
        <Rules mode={mode} />
        <div className="leisure-actions">
          <button onClick={close}>{t('leisure.return')}</button>
        </div>
      </>
    );
  } else if (panel) {
    const [heading, body, action] = prompts[panel];
    content = (
      <>
        <DialogTitle>{t(heading)}</DialogTitle>
        <DialogDescription>
          {t(friend && panel === 'resign' ? 'leisure.friendResign' : body)}
        </DialogDescription>
        <div className="leisure-actions">
          <button onClick={close}>{t('analysis.cancel')}</button>
          <button
            disabled={friend?.busy}
            onClick={() => {
              if (
                friend &&
                (panel === 'undo' || panel === 'draw' || panel === 'resign')
              ) {
                close();
                void friend.action(panel === 'draw' ? 'offer-draw' : panel, {
                  version: friend.room.version,
                });
              } else if (panel === 'leave') leave();
              else if (panel === 'restart') restart();
              else resign();
            }}
          >
            {t(action)}
          </button>
        </div>
      </>
    );
  } else return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !result) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={
          'leisure-dialog-body' + (panel === 'rules' ? ' is-rules' : '')
        }
      >
        {!result && (
          <button
            className="dialog-x"
            aria-label={t('dialog.close')}
            onClick={close}
          >
            <X size={18} />
          </button>
        )}
        {content}
        {result && friend?.notice && <output>{friend.notice}</output>}
      </DialogContent>
    </Dialog>
  );
}
