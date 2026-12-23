'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';

import { cn } from '@/lib/utils';
import { holdBack } from '@/web/step-history';
import { Button } from '@/components/ui/button';
import { XIcon } from 'lucide-react';

type Step = RefObject<() => void>;
const StepContext = createContext<{
  step: Step | null;
  setStep: Dispatch<SetStateAction<Step | null>>;
} | null>(null);

/** Not in TypeScript's DOM library yet. */
type Watcher = { onclose: (() => void) | null; destroy(): void };

/** For a page that takes the place of a dialog's content. While it shows, what would close
 * the dialog (Esc, a tap outside, Android's Back) goes one page `back` instead, and the
 * dialog's own ✕ is hidden (`data-step` in app/globals.css). */
export function useDialogStep(back: () => void) {
  const setStep = useContext(StepContext)?.setStep;
  const latest = useRef(back);
  useLayoutEffect(() => {
    latest.current = back;
  });
  useLayoutEffect(() => {
    setStep?.(latest);
    return () => setStep?.((step) => (step === latest ? null : step));
  }, [setStep]);
  useEffect(() => {
    // Chrome 126 on. Before it, Back is a step through the browser's history.
    const { CloseWatcher } = window as { CloseWatcher?: new () => Watcher };
    if (!CloseWatcher) return holdBack(() => latest.current());
    let watcher: Watcher;
    const watch = () => {
      watcher = new CloseWatcher();
      watcher.onclose = () => {
        // Closed for good now, and this page may only have changed what it shows.
        watch();
        latest.current();
      };
    };
    watch();
    return () => watcher.destroy();
  }, []);
}

function Dialog({ onOpenChange, ...props }: DialogPrimitive.Root.Props) {
  const [step, setStep] = useState<Step | null>(null);
  const steps = useMemo(() => ({ step, setStep }), [step]);
  return (
    <StepContext.Provider value={steps}>
      <DialogPrimitive.Root
        data-slot="dialog"
        {...props}
        onOpenChange={(open, details) => {
          // The overlay takes every tap outside. One on the root itself came while a page was
          // opening or closing (`changeStep`), when nothing below can be tapped.
          if (
            details.reason === 'outside-press' &&
            details.event.target === document.documentElement
          )
            return details.cancel();
          if (open || !step || details.reason === 'close-press')
            return onOpenChange?.(open, details);
          details.cancel();
          // Esc would reach the page's CloseWatcher as well.
          if (details.reason === 'escape-key') details.event.preventDefault();
          step.current();
        }}
      />
    </StepContext.Provider>
  );
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
}) {
  const step = useContext(StepContext)?.step;
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-step={step ? '' : undefined}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        'font-heading text-base leading-none font-medium',
        className,
      )}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        'text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
