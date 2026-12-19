import { flushSync } from 'react-dom';

// The dialog is a portal. Match its surface to the whole incoming table,
// keeping the lobby underneath instead of zooming a screenshot of the lobby.
let moving: ViewTransition | undefined;

export function stopTableTurn() {
  moving?.skipTransition();
  moving = undefined;
  delete document.documentElement.dataset.tableTurn;
  delete document.documentElement.dataset.tableView;
}

/** The end of the turn under way, if one is. */
export function tableTurn(): Promise<unknown> | undefined {
  return moving?.finished;
}

export function afterTableTurn(run: () => void) {
  let cancelled = false;
  let frame = 0;
  let timer = 0;
  const schedule = () => {
    if (cancelled) return;
    frame = requestAnimationFrame(() => {
      timer = window.setTimeout(run, 0);
    });
  };
  if (moving) void moving.finished.then(schedule, schedule);
  else schedule();
  return () => {
    cancelled = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}

/** The menu's backdrop arrives with the lobby, already dim. Finishing its
 * fade, rather than turning the animation off for the turn, keeps it from
 * fading in again from clear once the turn is over. */
function settleBackdrop() {
  for (const backdrop of document.querySelectorAll(
    '[data-slot="dialog-overlay"][data-open]',
  ))
    for (const fade of backdrop.getAnimations?.() ?? []) fade.finish();
}

export function changeTable(open: boolean, draw: () => void) {
  const root = document.documentElement;
  // Two clicks before the outgoing snapshot must not start two games.
  if (
    open &&
    root.dataset.tableTurn === 'open' &&
    root.dataset.tableView === 'dialog'
  )
    return;
  stopTableTurn();
  const view = open ? 'table' : 'dialog';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    draw();
    return;
  }
  if (!document.startViewTransition) {
    root.dataset.tableTurn = open ? 'open' : 'close';
    flushSync(draw);
    stopTableTurn();
    document
      .querySelector(
        open ? '.leisure-table, .entry-pending, .table-view' : '.club-dialog',
      )
      ?.animate?.(
        [
          { opacity: 0.35, clipPath: 'inset(9% 5% round 24px)' },
          { opacity: 1, clipPath: 'inset(0 round 0px)' },
        ],
        { duration: 245, easing: 'ease-out' },
      );
    return;
  }
  root.dataset.tableTurn = open ? 'open' : 'close';
  root.dataset.tableView = open ? 'dialog' : 'table';
  const turn = document.startViewTransition(() => {
    if (moving !== turn) return;
    root.dataset.tableView = view;
    flushSync(draw);
    if (!open) settleBackdrop();
  });
  moving = turn;
  // A backdrop mounted after the first commit is settled once the lobby is
  // captured, still well before the turn ends.
  void turn.ready.then(
    () => {
      if (!open && moving === turn) settleBackdrop();
    },
    () => {},
  );
  const finish = () => {
    if (moving === turn) {
      moving = undefined;
      stopTableTurn();
    }
  };
  void turn.finished.then(finish, finish);
  return turn.updateCallbackDone;
}
