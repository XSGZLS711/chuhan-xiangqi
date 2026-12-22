import { useState, type ReactNode } from 'react';
import { showDeparture } from '@/web/club-motion';
import { navigate } from '@/web/router';
import { Bot } from 'lucide-react';
import {
  aiLaunch,
  loadAiSetup,
  saveAiSetup,
  type AiLevel,
} from '@/lib/ai-game';
import {
  changeSides,
  openingQuery,
  type OpeningPlan,
} from '@/lib/opening-practice';
import type { Side } from '@/lib/xiangqi';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { SideStone } from './club-marks';
import AiLevelPicker from './ai-level-picker';
import OpeningPicker, { OpeningRow } from './opening-picker';
import { closeStep, openStep } from './step-motion';
import { DialogTitle } from './ui/dialog';
import '@/app/ai-setup.css';

/** The setup before the table: the lobby's card, and an opening's 开始练习 in the gallery. */
export function LobbyAiSetup({
  initial = null,
  onStart,
}: {
  /** The gallery's opening, already chosen; the table then leads back there. */
  initial?: OpeningPlan | null;
  onStart?: () => void;
}) {
  const { t } = useLocale();
  const [opening, setOpening] = useState(initial);
  const [picking, setPicking] = useState(false);
  const [settings, setSettings] = useState(() =>
    loadAiSetup(trainingStorage()),
  );
  function setHuman(human: Side) {
    if (human !== settings.human && opening) setOpening(changeSides(opening));
    setSettings({ ...settings, human });
  }
  if (picking)
    return (
      <OpeningPicker
        opening={opening}
        human={settings.human}
        onHuman={setHuman}
        onChange={setOpening}
        onDone={() => closeStep('.opening-row', () => setPicking(false))}
      />
    );
  return (
    <>
      <DialogTitle>{t('ai.setup.title')}</DialogTitle>
      <AiSetupFields
        {...settings}
        setHuman={setHuman}
        setLevel={(level) => setSettings({ ...settings, level })}
        custom={!!opening?.moves.length}
      >
        <OpeningRow
          opening={opening}
          human={settings.human}
          onOpen={(row) => openStep(row, () => setPicking(true))}
        />
      </AiSetupFields>
      <button
        className="primary-button"
        onClick={(event) => {
          showDeparture(event.currentTarget);
          saveAiSetup(trainingStorage(), settings);
          onStart?.();
          navigate(
            '/ai/' +
              (opening
                ? '?' +
                  openingQuery(
                    { ...opening, human: settings.human },
                    settings.level,
                    !!initial,
                  )
                : aiLaunch(settings)),
            { table: true },
          );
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
  children,
}: {
  human: Side;
  level: AiLevel;
  setHuman: (side: Side) => void;
  setLevel: (level: AiLevel) => void;
  /** The start decides who moves first, not the colour. */
  custom?: boolean;
  children?: ReactNode;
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
      {children}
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
