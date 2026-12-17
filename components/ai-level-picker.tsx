import { useEffect, useState } from 'react';
import { Slider } from '@base-ui/react/slider';
import { AI_LEVELS, levelName, type AiLevel } from '@/lib/ai-game';
import { aiRecord, type ArchivedGame } from '@/lib/archive';
import { gameArchive } from '@/lib/archive-storage';
import { useLocale } from '@/lib/use-locale';

const LEVELS = Object.keys(AI_LEVELS) as AiLevel[];

/** Only regular matches count towards the record against a level. */
function LevelRecord({ level }: { level: AiLevel }) {
  const { t } = useLocale();
  const [games, setGames] = useState<ArchivedGame[] | null>(null);
  useEffect(() => {
    let active = true;
    void gameArchive()
      .list()
      .then((list) => {
        if (active) setGames(list);
      })
      // Without the archive the picker simply shows no record.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const record = games && aiRecord(games, level);
  const played = record ? record.won + record.drawn + record.lost : 0;
  return (
    <p className="ai-level-record">
      {!record
        ? ' '
        : played
          ? t('ai.setup.record', record)
          : t('ai.setup.record.none')}
    </p>
  );
}

/** The same slider for a match and a fixed opening, weakest first. */
export default function AiLevelPicker({
  level,
  onChange,
  practice = false,
}: {
  level: AiLevel;
  onChange: (level: AiLevel) => void;
  practice?: boolean;
}) {
  const { locale, t } = useLocale();
  const index = LEVELS.indexOf(level);
  return (
    <fieldset className="ai-level">
      <legend>{t('ai.setup.level')}</legend>
      <Slider.Root
        value={index}
        min={0}
        max={LEVELS.length - 1}
        step={1}
        thumbAlignment="edge"
        onValueChange={(value) => onChange(LEVELS[value as number])}
      >
        <strong className="ai-level-name" key={level}>
          {levelName(locale, level)}
        </strong>
        <Slider.Control className="ai-level-control">
          <Slider.Track className="ai-level-track">
            <Slider.Indicator className="ai-level-fill" />
            <Slider.Thumb
              className="ai-level-thumb"
              aria-label={t('ai.setup.level')}
              // Its own text keeps the slider from making a number formatter
              // (tens of ms on a phone) the first time the dialog opens.
              aria-valuetext={levelName(locale, level)}
            >
              <span aria-hidden>{index + 1}</span>
            </Slider.Thumb>
          </Slider.Track>
        </Slider.Control>
      </Slider.Root>
      <div className="ai-level-ends" aria-hidden>
        <span>{levelName(locale, LEVELS[0])}</span>
        <span>{levelName(locale, LEVELS[LEVELS.length - 1])}</span>
      </div>
      {!practice && <LevelRecord level={level} />}
    </fieldset>
  );
}
