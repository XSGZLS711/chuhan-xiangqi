/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { loadAiSetup } from '@/lib/ai-game';
import { CLASSICS } from '@/lib/classics';
import { moveText } from '@/lib/notation';
import {
  openingFor,
  openingQuery,
  parseOpeningLaunch,
} from '@/lib/opening-practice';
import {
  OPENING_PATTERNS,
  MATE_PATTERNS,
  type PatternId,
} from '@/lib/patterns';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { moveBoard } from '@/lib/xiangqi';
import AiLevelPicker from './ai-level-picker';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import PositionDiagram from './position-diagram';
import '@/app/ai-setup.css';

const groups = [OPENING_PATTERNS, MATE_PATTERNS] as const;
const classic = (id: PatternId) => CLASSICS.find((c) => c.id === id)!;

export default function Gallery({ stats }: { stats: Map<PatternId, number> }) {
  const { t, notation } = useLocale();
  const [saved] = useState(() => {
    const query = new URLSearchParams(
      typeof location === 'undefined' ? '' : location.search,
    );
    query.delete('practice');
    return parseOpeningLaunch(query);
  });
  const [level, setLevel] = useState(
    () => saved?.level ?? loadAiSetup(trainingStorage()).level,
  );
  const [picked, setPicked] = useState<PatternId>(
    saved?.id ?? OPENING_PATTERNS[0],
  );
  const entry = classic(picked);
  const [step, setStep] = useState(entry.moves.length);
  const opening = openingFor(picked);
  const boards = [entry.board];
  const moves = entry.moves.map(([from, to], i) => {
    boards.push(moveBoard(boards[i], from, to));
    return moveText(boards[i], from, to, notation);
  });
  const name = t(`pattern.${picked}`);
  const launch = opening && openingQuery(opening, level);
  function select(id: PatternId) {
    setPicked(id);
    setStep(classic(id).moves.length);
  }
  return (
    <div className="gallery">
      <div className="gallery-tabs">
        {groups.map((ids, i) => (
          <button
            key={ids[0]}
            aria-pressed={i === (opening ? 0 : 1)}
            onClick={() => {
              if (!ids.some((id) => id === picked)) select(ids[0]);
            }}
          >
            {t(i ? 'growth.mates' : 'classics.openings')}
            <small>
              {ids.filter((id) => stats.has(id)).length} / {ids.length}
            </small>
          </button>
        ))}
      </div>
      {groups.map((ids, i) => (
        <div
          key={ids[0]}
          className="gallery-list"
          hidden={i !== (opening ? 0 : 1)}
        >
          {ids.map((id) => (
            <button
              key={id}
              aria-pressed={picked === id}
              onClick={() => select(id)}
            >
              {t(`pattern.${id}`)}
              {stats.has(id) && (
                <small>
                  <Check size={12} />×{stats.get(id)}
                </small>
              )}
            </button>
          ))}
        </div>
      ))}
      <div className="gallery-demo">
        <PositionDiagram
          board={boards[step]}
          last={entry.moves[step - 1]}
          title={name}
        />
        <div>
          <strong>{name}</strong>
          <p>{t(`pattern.${picked}.gloss`)}</p>
          <div className="gallery-steps">
            <button
              aria-label={t('review.nav.prev')}
              disabled={!step}
              onClick={() => setStep(step - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <output>
              {step}/{moves.length}
            </output>
            <button
              aria-label={t('review.nav.next')}
              disabled={step === moves.length}
              onClick={() => setStep(step + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
        <fieldset className="gallery-line" aria-label={t('record.title')}>
          {moves.map((move, i) => (
            <button
              key={i}
              aria-current={step === i + 1 ? 'step' : undefined}
              onClick={() => setStep(i + 1)}
            >
              <small>{i + 1}</small>
              {move}
            </button>
          ))}
        </fieldset>
      </div>
      {launch && (
        <Dialog>
          <DialogTrigger className="gallery-practice primary-button">
            {t('practice.start')}
            <ArrowRight size={18} />
          </DialogTrigger>
          <DialogContent
            className="ai-setup gallery-setup"
            showCloseButton={false}
          >
            <DialogClose
              className="ai-setup-close"
              aria-label={t('dialog.close')}
            >
              <X size={20} />
            </DialogClose>
            <DialogTitle>
              {t('openingPractice.title')} · {name}
            </DialogTitle>
            <AiLevelPicker level={level} onChange={setLevel} practice />
            <DialogClose
              className="primary-button"
              nativeButton={false}
              render={
                <a href={'./ai/?' + launch}>
                  <Bot size={18} />
                  {t('openingPractice.play')}
                </a>
              }
              onClick={() => {
                history.replaceState(
                  history.state,
                  '',
                  '?practice=gallery&' + launch,
                );
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
