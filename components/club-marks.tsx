import { useLocale } from '@/lib/use-locale';
import type { Side } from '@/lib/xiangqi';
import { zhMessages } from '@/lib/locales/zh';

export function SideStone({ side }: { side: Side }) {
  return (
    <span aria-hidden="true" className={`side-stone ${side}`}>
      {zhMessages[`piece.${side}.k`]}
    </span>
  );
}

export function Streak({ days }: { days: number }) {
  const { t } = useLocale();
  return (
    <span className="day-streak" aria-label={t('growth.streak', { n: days })}>
      <img src="/art/streak.svg" alt="" width={27} height={27} />
      {t('club.days', { n: days })}
    </span>
  );
}
