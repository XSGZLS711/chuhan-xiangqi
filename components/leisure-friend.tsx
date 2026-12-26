import type { ReactNode } from 'react';
import { Check, UserPlus, X } from 'lucide-react';
import type { PublicRoom } from '@/lib/game';
import type { LeisureView } from '@/lib/leisure';
import { useLocale } from '@/lib/use-locale';
import { opposite } from '@/lib/xiangqi';
import NextGameChoice from './next-game';
import OfferAnswer from './offer-answer';
import WatchNote from './watch-note';
import type { QuickSay } from './quick-chat';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog';

export type LeisureFriend = {
  room: PublicRoom;
  view: LeisureView;
  preparing: boolean;
  busy: boolean;
  action: (kind: string, extra?: Record<string, unknown>) => Promise<boolean>;
  /** Chat goes on its own, whatever `busy` says; `saying` while a message is on its way. */
  say: (what: QuickSay | { text: string }) => Promise<boolean>;
  saying: boolean;
  /** Takes a seat whose player has gone. */
  sit: (seat: 'red' | 'black') => void;
  rename: () => void;
  invite: () => void;
  manual: string;
  closeInvite: () => void;
  notice: string;
  connection: ReactNode;
  reconnect?: () => void;
  now: number;
  /** Opens the time and take-back choices, should the next game be 象棋. */
  terms?: () => void;
};

export function ReadyTable({ friend }: { friend: LeisureFriend }) {
  const { t } = useLocale();
  const { room, action, busy, invite, view, terms } = friend;
  const bottom = room.you ?? 'red';
  const mine = room.ready?.[bottom] && room.you;
  return (
    <div className="leisure-ready">
      {!room.ready || room.ready[opposite(bottom)] ? (
        <span className="leisure-seal">{t('room.ready.seal')}</span>
      ) : null}
      {room.ready && (
        <section className="leisure-card">
          <h2>{t(mine ? 'leisure.waiting' : 'leisure.both')}</h2>
          <NextGameChoice
            room={room}
            current={view.position.mode}
            busy={busy}
            action={action}
            openTerms={terms}
          />
          <WatchNote room={room} busy={busy} onSit={friend.sit} />
          {room.you && (
            <div className="leisure-actions">
              <button
                className="leisure-prepare"
                disabled={!!mine || busy}
                onClick={() => void action('ready')}
              >
                <Check size={17} />
                {t('room.ready')}
              </button>
              <button className="leisure-invite" onClick={invite}>
                <UserPlus size={17} />
                {t('room.invite')}
              </button>
            </div>
          )}
        </section>
      )}
      {!room.ready || room.ready[bottom] ? (
        <span className="leisure-seal mine">{t('room.ready.seal')}</span>
      ) : null}
    </div>
  );
}

export function FriendNotices({ friend }: { friend: LeisureFriend }) {
  const { t } = useLocale();
  const { manual, notice, reconnect, closeInvite } = friend;
  if (manual)
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) closeInvite();
        }}
      >
        <DialogContent className="leisure-dialog-body" showCloseButton={false}>
          <DialogTitle>{t('dialog.inviteLink')}</DialogTitle>
          <button
            className="dialog-x"
            aria-label={t('dialog.close')}
            onClick={closeInvite}
          >
            <X size={18} />
          </button>
          <DialogDescription>{t('msg.copyManually')}</DialogDescription>
          <input
            className="field-input invite-url"
            aria-label={t('dialog.inviteLink')}
            value={manual}
            readOnly
            onFocus={(event) => event.target.select()}
            onClick={(event) => event.currentTarget.select()}
          />
        </DialogContent>
      </Dialog>
    );
  if (reconnect)
    return (
      <button className="leisure-notice" onClick={reconnect}>
        {t('room.reconnect.label')}
      </button>
    );
  return notice ? <output className="leisure-notice">{notice}</output> : null;
}

export function LeisureOffer({ friend }: { friend: LeisureFriend }) {
  const { t } = useLocale();
  const { room, action, busy, reconnect, notice } = friend;
  const { offer, you } = room;
  if (!offer || !you) return null;
  const own = offer.side === you;
  // During play the one who asked waits on a line above the board, which stays in view;
  // only the one asked gets the window. A rematch is asked from the result, which the
  // window replaces, so there the asker keeps the window with 撤回.
  if (own && offer.kind !== 'rematch')
    return (
      <output className="leisure-notice leisure-wait">
        <span>{notice || t('room.waitingReply')}</span>
        {reconnect ? (
          <button onClick={reconnect}>{t('room.reconnect.label')}</button>
        ) : (
          <button
            disabled={busy}
            onClick={() =>
              void action('cancel-offer', { version: room.version })
            }
          >
            {t('room.offer.withdraw')}
          </button>
        )}
      </output>
    );
  return (
    <Dialog open>
      <DialogContent
        className="leisure-dialog-body leisure-offer"
        showCloseButton={false}
      >
        <DialogTitle>
          {t(own ? 'room.waitingReply' : `room.offer.${offer.kind}`)}
        </DialogTitle>
        {notice && <DialogDescription>{notice}</DialogDescription>}
        {reconnect || own ? (
          <div className="leisure-actions">
            {reconnect ? (
              <button onClick={reconnect}>{t('room.reconnect.label')}</button>
            ) : (
              <button
                disabled={busy}
                onClick={() =>
                  void action('cancel-offer', { version: room.version })
                }
              >
                {t('room.offer.withdraw')}
              </button>
            )}
          </div>
        ) : (
          <OfferAnswer
            key={offer.kind}
            className="leisure-actions"
            busy={busy}
            accept={
              offer.kind === 'undo' ? t('room.offer.acceptUndo') : undefined
            }
            onAnswer={(accept) =>
              void action('respond', { accept, version: room.version })
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
