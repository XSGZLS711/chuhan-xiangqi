import { useLocale } from '@/lib/use-locale';
import type { MessageKey } from '@/lib/i18n';
import type { Endgame } from '@/lib/endgames';

/** A puzzle's title: Chinese reads its own, the others the mate it ends in, or its length. */
export function usePuzzleTitle() {
  const { locale, t } = useLocale();
  return (puzzle: Endgame) =>
    locale === 'zh'
      ? puzzle.name
      : puzzle.pattern
        ? t(`pattern.${puzzle.pattern}` as MessageKey)
        : t('endgames.mateIn', { n: puzzle.mate });
}
