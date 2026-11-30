import { useEffect, useState } from 'react';
import { Slider } from '@base-ui/react/slider';
import { AI_LEVELS, levelName, type AiLevel } from '@/lib/ai-game';
import { aiRecord, type ArchivedGame } from '@/lib/archive';
import { gameArchive } from '@/lib/archive-storage';
import { useLocale } from '@/lib/use-locale';

const LEVELS = Object.keys(AI_LEVELS) as AiLevel[];

/** The AI's strength on one slider, weakest first, with the player's record against the
 * chosen level from the games saved on this device. */
export default function AiLevelPicker({
  level,
  onChange,
}: {
  level: AiLevel;
  onChange: (level: AiLevel) => void;
}) {
  const { locale, t } = useLocale();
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
  const index = LEVELS.indexOf(level);
  const record = games && aiRecord(games, level);
  const played = record ? record.won + record.drawn + record.lost : 0;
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
              getAriaValueText={(_, value) => levelName(locale, LEVELS[value])}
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
      <p className="ai-level-record">
        {!record
          ? ' '
          : played
            ? t('ai.setup.record', record)
            : t('ai.setup.record.none')}
      </p>
    </fieldset>
  );
}
