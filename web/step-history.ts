// Android's Back on a page inside a dialog (`useDialogStep`), in a browser without
// CloseWatcher: Chrome before 126 and the web views built on one. There Back is a step
// through history, which would leave the screen and take the whole dialog with it. While
// such a page shows, the document stands on an entry of its own for Back to step off, and
// takes that entry back off when the page is left. None of these steps is a change of
// screen: the listeners below this one (web/club.tsx, app/page.tsx) never hear of them.

const MARK = 'dialogStep';
const needed =
  typeof window !== 'undefined' &&
  !('CloseWatcher' in window) &&
  /Android/.test(navigator.userAgent);

let step: (() => void) | null = null;
// Where the entry was made: a step to another address is a real change of screen.
let address = '';
// The next popstate there is this module's own doing.
let moving = false;

const standing = () => !!history.state?.[MARK];

/** On the entry while a page holds it, and off it otherwise. */
function settle() {
  if (moving || !!step === standing()) return;
  moving = true;
  address = location.href;
  if (step) history.forward();
  else history.back();
}

// Before any other listener: screens add theirs once they are drawn.
if (needed) {
  addEventListener(
    'popstate',
    (event) => {
      if (location.href !== address) moving = false;
      else if (moving || (!step && standing())) {
        // As asked here, or forward onto an entry already left.
        moving = false;
        event.stopImmediatePropagation();
        settle();
      } else if (step && !standing()) {
        // Back, from the entry: onto it again, and one page back in the dialog.
        event.stopImmediatePropagation();
        settle();
        step();
      }
    },
    true,
  );
  // Loaded again while on it: the dialog is gone.
  settle();
}

/** Back calls `back` instead of leaving the screen, until the returned function is called. */
export function holdBack(back: () => void): () => void {
  if (!needed) return () => {};
  step = back;
  address = location.href;
  if (!standing() && !moving)
    history.pushState({ ...history.state, [MARK]: true }, '', location.href);
  return () => {
    if (step === back) step = null;
    // The next page of the dialog may hold it at once.
    setTimeout(settle);
  };
}
