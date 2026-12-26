import { useEffect, useRef, useState } from 'react';
import { archiveGame, type ArchiveMode, type ArchiveSource } from './archive';
import { gameArchive } from './archive-storage';
import { uploadToAccount } from './archive-sync';
import { seated } from './game';
import type { Side } from './xiangqi';

export function useAutoArchive(
  room: (ArchiveSource & { serverNow?: number }) | null,
  id: string | null,
  mode: ArchiveMode,
  viewerSide: Side | null,
  signedIn: boolean,
  preset?: number,
): boolean {
  const queued = useRef(new Set<string>());
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!room?.result || !seated(room) || !id) return;
    const key = JSON.stringify([
      id,
      room.history.map((move) => [move.from, move.to]),
      room.result,
    ]);
    if (queued.current.has(key)) return;
    queued.current.add(key);
    const game = archiveGame(room, {
      id,
      mode,
      viewerSide,
      // A friend room by the server's clock: which ending came last is told by the date
      // (`endedAgain`), also between two devices of one player.
      date: new Date(room.serverNow ?? Date.now()).toISOString(),
      preset,
    });
    void gameArchive()
      .save(game)
      .then(() => setError(false))
      .catch(() => {
        queued.current.delete(key);
        setError(true);
      });
    // Signed in, the account keeps a copy too, sent once. The lobby resends any that failed.
    if (signedIn) void uploadToAccount(game).catch(() => {});
  }, [room, id, mode, viewerSide, signedIn, preset]);
  // True when this game could not be saved here; the page shows `archive.saveFailed`.
  return !!room?.result && !!id && error;
}
