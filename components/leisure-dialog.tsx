import { Fragment } from 'react';
import type { LeisureFriend } from './leisure-friend';
import { ArrowRight, X } from 'lucide-react';
import { useLocale } from '@/lib/use-locale';
import { zhMessages } from '@/lib/locales/zh';
import { ranks, type LeisureMode } from '@/lib/leisure';
import type { Side } from '@/lib/xiangqi';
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
  mode,
  friend,
  human,
  close,
  leave,
  restart,
  resign,
  draw,
}: {
  panel: LeisurePanel | null;
  mode: LeisureMode;
  friend?: LeisureFriend;
  human: Side | null;
  close: () => void;
  leave: () => void;
  restart: () => void;
  resign: () => void;
  draw: () => void;
}) {
  const { t } = useLocale();
  const title = t(mode === 'flip' ? 'lobby.flip' : 'lobby.hidden');
  let content;
  if (panel === 'rules') {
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
    const localDraw = !friend && panel === 'draw';
    content = (
      <>
        <DialogTitle>{t(localDraw ? 'play.draw' : heading)}</DialogTitle>
        <DialogDescription>
          {localDraw && human
            ? t('room.offer.panel.draw', { side: t(`side.${human}`) })
            : t(friend && panel === 'resign' ? 'leisure.friendResign' : body)}
        </DialogDescription>
        <div className="leisure-actions">
          <button onClick={close}>{t('analysis.cancel')}</button>
          <button
            disabled={friend?.busy || !!friend?.reconnect}
            onClick={() => {
              if (panel === 'leave') leave();
              else if (friend && panel !== 'restart') {
                close();
                void friend.action(panel === 'draw' ? 'offer-draw' : panel, {
                  version: friend.room.version,
                });
              } else if (panel === 'draw') draw();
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
        if (!open) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className={
          'leisure-dialog-body' + (panel === 'rules' ? ' is-rules' : '')
        }
      >
        <button
          className="dialog-x"
          aria-label={t('dialog.close')}
          onClick={close}
        >
          <X size={18} />
        </button>
        {content}
      </DialogContent>
    </Dialog>
  );
}
