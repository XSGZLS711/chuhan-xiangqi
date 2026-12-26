'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/lib/use-locale';

/** How long the two buttons wait before they take a tap. */
const HOLD_MS = 500;

/** 婉拒 and 同意, in the window that a request (提和, 悔棋) opens over the board. The window can
 * come up under a finger already on its way to a move, and that tap used to agree to a draw,
 * so the buttons stay dim and take nothing for their first half second. */
export default function OfferAnswer({
  className,
  busy,
  accept,
  onAnswer,
}: {
  className: string;
  busy?: boolean;
  /** The word on the second button, when it is not 同意. */
  accept?: string;
  onAnswer: (accept: boolean) => void;
}) {
  const { t } = useLocale();
  const [held, setHeld] = useState(true);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Counted from the first frame drawn, which waits while the page is out of sight.
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => setHeld(false), HOLD_MS);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, []);
  // Not `disabled` while they wait: the window puts the keyboard on 婉拒 as it opens.
  const answer = (yes: boolean) => ({
    disabled: busy,
    'aria-disabled': held || undefined,
    onClick: () => {
      if (!held) onAnswer(yes);
    },
  });
  return (
    <div className={className}>
      <button {...answer(false)}>{t('room.offer.decline')}</button>
      <button {...answer(true)}>{accept ?? t('room.offer.accept')}</button>
    </div>
  );
}
