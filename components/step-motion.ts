import { changeStep } from '@/web/puzzle-transition';

/** A page of a dialog opens out of what was pressed (`StepHead` in ./handicap-panel). */
export const openStep = (from: Element, draw: () => void) =>
  changeStep(true, () => from, draw);
/** And closes into what opened it, by its selector: that page is drawn anew. */
export const closeStep = (into: string, draw: () => void) =>
  changeStep(
    false,
    () =>
      document
        .querySelector('[data-slot="dialog-content"]:not([data-closed])')
        ?.querySelector(into),
    draw,
  );
