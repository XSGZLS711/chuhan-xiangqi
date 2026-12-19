import { useState } from 'react';
import { showDeparture } from '@/web/club-motion';
import { navigate } from '@/web/router';
import { Bot } from 'lucide-react';
import {
  aiLaunch,
  loadAiSetup,
  saveAiSetup,
  type AiLevel,
} from '@/lib/ai-game';
import type { Side } from '@/lib/xiangqi';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { SideStone } from './club-marks';
import AiLevelPicker from './ai-level-picker';
import '@/app/ai-setup.css';

export function LobbyAiSetup() {
  const { t } = useLocale();
  const [settings, setSettings] = useState(() =>
    loadAiSetup(trainingStorage()),
  );
  return (
    <>
      <AiSetupFields
        {...settings}
        setHuman={(human) => setSettings({ ...settings, human })}
        setLevel={(level) => setSettings({ ...settings, level })}
      />
      <button
        className="primary-button"
        onClick={(event) => {
          showDeparture(event.currentTarget);
          saveAiSetup(trainingStorage(), settings);
          navigate('/ai/' + aiLaunch(settings), { table: true });
        }}
      >
        <Bot size={18} />
        {t('ai.setup.start')}
      </button>
      <EngineCredit assetBase="./ai/" />
    </>
  );
}

export function AiSetupFields({
  human,
  level,
  setHuman,
  setLevel,
  custom = false,
}: {
  human: Side;
  level: AiLevel;
  setHuman: (side: Side) => void;
  setLevel: (level: AiLevel) => void;
  custom?: boolean;
}) {
  const { t } = useLocale();
  return (
    <>
      <fieldset>
        <legend>{t('ai.setup.side')}</legend>
        <div className="ai-choice-row">
          {(['red', 'black'] as Side[]).map((side) => (
            <button
              key={side}
              aria-pressed={human === side}
              className={human === side ? 'selected' : ''}
              onClick={() => setHuman(side)}
            >
              <SideStone side={side} />
              {sideChoice(
                t(
                  custom
                    ? side === 'red'
                      ? 'ai.setup.redPlain'
                      : 'ai.setup.blackPlain'
                    : side === 'red'
                      ? 'ai.setup.red'
                      : 'ai.setup.black',
                ),
              )}
            </button>
          ))}
        </div>
      </fieldset>
      <AiLevelPicker level={level} onChange={setLevel} />
    </>
  );
}

/** A side's label, "colour · who moves first", in parts: Latin languages set the second part
 * under the first, where Chinese keeps one line. */
function sideChoice(label: string) {
  const [colour, ...rest] = label.split(' · ');
  if (!rest.length) return label;
  return (
    <>
      <span className="ai-side-colour">{colour}</span>
      <span className="ai-side-dot"> · </span>
      <span className="ai-side-move">{rest.join(' · ')}</span>
    </>
  );
}

export function EngineCredit({ assetBase }: { assetBase: string }) {
  const { t } = useLocale();
  return (
    <p className="ai-engine-credit">
      {t('ai.engineCredit')}{' '}
      <a
        href="https://github.com/fairy-stockfish/fairy-stockfish.wasm"
        target="_blank"
        rel="noreferrer"
      >
        Fairy-Stockfish
      </a>{' '}
      ·{' '}
      <a href={`${assetBase}engine/SOURCE.md`} target="_blank" rel="noreferrer">
        {t('ai.license')}
      </a>
    </p>
  );
}
