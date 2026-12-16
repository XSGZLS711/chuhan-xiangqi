import { ChevronDown } from 'lucide-react';
import { AI_LEVELS, levelName, type AiLevel } from '@/lib/ai-game';
import { useLocale } from '@/lib/use-locale';
import '@/app/opening-level.css';

/** An opening lesson doesn't count towards the level's match record. */
export default function OpeningLevel({
  level,
  onChange,
}: {
  level: AiLevel;
  onChange: (level: AiLevel) => void;
}) {
  const { locale, t } = useLocale();
  return (
    <label className="opening-level">
      {t('ai.setup.level')}
      <select
        value={level}
        onChange={(e) => onChange(e.target.value as AiLevel)}
      >
        {(Object.keys(AI_LEVELS) as AiLevel[]).map((id) => (
          <option key={id} value={id}>
            {levelName(locale, id)}
          </option>
        ))}
      </select>
      <ChevronDown size={16} aria-hidden />
    </label>
  );
}
