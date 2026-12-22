import { useMemo, useState } from 'react';
import { BookmarkPlus, Bot, Check, Copy, Play, Send, X } from 'lucide-react';
import { loadAiSetup, saveAiSetup, type AiSetup } from '@/lib/ai-game';
import { handicapText } from '@/lib/handicap';
import { sideName, sideShort, t, type Locale } from '@/lib/i18n';
import { planLine } from '@/lib/opening-practice';
import { ownsWork, saveWork } from '@/lib/opening-store';
import type { Position } from '@/lib/position';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import {
  cleanName,
  hasGoal,
  NAME_LIMIT,
  planFor,
  playQuery,
  workName,
  workQuery,
  workSetup,
  workType,
  type Goal,
  type Work,
} from '@/lib/workshop';
import type { Side } from '@/lib/xiangqi';
import { showDeparture } from '@/web/club-motion';
import { navigate } from '@/web/router';
import { AiSetupFields } from './ai-setup';
import PositionDiagram from './position-diagram';
import { Dialog, DialogClose, DialogContent, DialogTitle } from './ui/dialog';
import '@/app/workshop.css';

const goalText = (locale: Locale, goal: Goal, turn: Side) =>
  t(locale, `workshop.goal.${goal}`, { side: sideShort(locale, turn) });

/** What a work is in a line under its name: 红先胜, or 共 10 步 · 轮到红方. */
export function useWorkNote() {
  const { locale, tn, t } = useLocale();
  return (work: Work, human?: Side) => {
    if (work.kind === 'endgame')
      return goalText(locale, work.goal, work.position.turn);
    const viewer = human ?? work.side;
    const { off, moves } = planFor(work, viewer);
    const side = sideName(locale, moves.length % 2 ? 'black' : 'red');
    return [
      handicapText(locale, off, viewer, 'ai'),
      moves.length ? tn('opening.length', moves.length) : '',
      t(moves.length ? 'workshop.turn' : 'ai.setup.toMove', { side }),
    ]
      .filter(Boolean)
      .join(' · ');
  };
}
export function WorkFigure({ work, human }: { work: Work; human?: Side }) {
  const { notation } = useLocale();
  const { board, last } = useMemo(
    () =>
      work.kind === 'endgame'
        ? { board: work.position.board, last: undefined }
        : planLine(planFor(work, human ?? work.side), notation),
    [work, human, notation],
  );
  return <PositionDiagram board={board} last={last} title={workName(work)} />;
}
export function WorkTag({ work }: { work: Work }) {
  const { t } = useLocale();
  const type = workType(work);
  return (
    <span className="work-tag" data-type={type}>
      {t(`workshop.type.${type}`)}
    </span>
  );
}

/** Opens the table on a work, to come back to 棋局工坊 from. */
export function playWork(work: Work, setup: AiSetup) {
  if (!hasGoal(work))
    // The position chose the side, so the next game keeps the one before.
    saveAiSetup(
      trainingStorage(),
      work.kind === 'opening' ? setup : { level: setup.level },
    );
  navigate('/ai/?' + playQuery(work, setup), { table: true });
}

/** Before a game from a work: the side and the level, where its goal does not set them. A
 * link from a friend opens on it too, and there it can be kept. */
export function StartWork({
  work,
  shared = false,
  onStart,
}: {
  work: Work;
  shared?: boolean;
  onStart: (setup: AiSetup) => void;
}) {
  const { locale, t, tn } = useLocale();
  const noteOf = useWorkNote();
  const [setup, setSetup] = useState(() => {
    const last = loadAiSetup(trainingStorage());
    return workSetup(
      work,
      work.kind === 'opening' ? { ...last, human: work.side } : last,
    );
  });
  // One's own work, opened by its link, is neither from a friend nor to be kept again.
  const [sent] = useState(() => shared && !ownsWork(trainingStorage(), work));
  const [kept, setKept] = useState<boolean | null>(null);
  const goal = hasGoal(work);
  const plies = work.kind === 'opening' ? work.plan.moves.length : 0;
  const from = sent && (
    <small className="work-from">{t(`workshop.from.${workType(work)}`)}</small>
  );
  return (
    <>
      <div className={goal ? 'work-goal' : 'work-lead'}>
        {goal && from}
        {goal && <DialogTitle>{work.name}</DialogTitle>}
        <WorkFigure work={work} human={setup.human} />
        {goal ? (
          <p>
            <b>{noteOf(work)}</b>
            {t(`workshop.against.${work.goal}`, {
              side: t(
                setup.human === 'red'
                  ? 'ai.setup.redPlain'
                  : 'ai.setup.blackPlain',
              ),
            })}
          </p>
        ) : (
          <div>
            {from}
            <DialogTitle>{workName(work)}</DialogTitle>
            <small>
              {plies
                ? `${tn('opening.set', plies)} · ${t('workshop.turn', { side: sideName(locale, plies % 2 ? 'black' : 'red') })}`
                : work.kind === 'endgame'
                  ? `${noteOf(work)} · ${t('ai.setup.toMove', { side: sideName(locale, work.position.turn) })}`
                  : noteOf(work, setup.human)}
            </small>
          </div>
        )}
      </div>
      {!goal && (
        <AiSetupFields
          {...setup}
          setHuman={(human) => setSetup({ ...setup, human })}
          setLevel={(level) => setSetup({ ...setup, level })}
          custom={work.kind === 'endgame' || plies > 0}
        />
      )}
      <button
        className="primary-button"
        onClick={(event) => {
          showDeparture(event.currentTarget);
          onStart(setup);
        }}
      >
        <Bot size={18} />
        {t(goal ? 'workshop.start' : 'ai.setup.start')}
      </button>
      {sent && (
        <button
          className="secondary-button"
          disabled={!!kept}
          onClick={() => setKept(saveWork(trainingStorage(), work))}
        >
          {kept ? <Check size={17} /> : <BookmarkPlus size={17} />}
          {t(kept ? 'workshop.kept' : 'workshop.keep')}
        </button>
      )}
      {kept === false && (
        <p className="step-error" role="alert">
          {t('opening.save.failed')}
        </p>
      )}
    </>
  );
}

/** 发给朋友: the system's share sheet on a phone or tablet, a link to copy elsewhere or where
 * the sheet is refused. */
function ShareWork({
  work,
  saved,
  onTry,
}: {
  work: Work;
  saved: boolean;
  onTry: (button: HTMLElement) => void;
}) {
  const { t } = useLocale();
  const noteOf = useWorkNote();
  const [copied, setCopied] = useState<boolean | null>(null);
  const [sheet] = useState(
    () => !!navigator.share && matchMedia('(pointer: coarse)').matches,
  );
  const link = `${location.origin}/ai/?${workQuery(work)}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  async function send() {
    try {
      await navigator.share({
        text: t('workshop.share', { name: workName(work) }),
        url: link,
      });
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== 'AbortError')
        await copy();
    }
  }
  const copyButton = (
    <button
      className={sheet ? 'secondary-button' : 'primary-button'}
      onClick={() => void copy()}
    >
      {copied ? <Check size={17} /> : <Copy size={17} />}
      <span aria-live="polite">
        {t(copied ? 'msg.inviteCopied' : 'workshop.copy')}
      </span>
    </button>
  );
  return (
    <>
      <DialogTitle>{t(saved ? 'workshop.saved' : 'workshop.send')}</DialogTitle>
      <div className="work-card">
        <WorkFigure work={work} />
        <span className="work-copy">
          <strong>{workName(work)}</strong>
          <span className="work-meta">
            <WorkTag work={work} />
            <small>{noteOf(work)}</small>
          </span>
          <small>{t('workshop.send.hint')}</small>
        </span>
      </div>
      {copied === false && (
        <label className="work-link">
          <span>{t('msg.copyManually')}</span>
          <input
            className="field-input"
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
      {sheet && (
        <button className="primary-button" onClick={() => void send()}>
          <Send size={17} />
          {t('workshop.send')}
        </button>
      )}
      <div className="work-pair">
        {copyButton}
        <button
          className="secondary-button"
          onClick={(event) => onTry(event.currentTarget)}
        >
          <Play size={17} />
          {t('workshop.try')}
        </button>
      </div>
    </>
  );
}

/** 保存残局: a name and what the side to move is to do. */
function SaveEndgame({
  position,
  onSaved,
}: {
  position: Position;
  onSaved: (work: Work) => void;
}) {
  const { locale, t } = useLocale();
  const [name, setName] = useState('');
  const [goal, setGoal] = useState<Goal>('win');
  const [failed, setFailed] = useState(false);
  return (
    <form
      className="work-form"
      onSubmit={(event) => {
        event.preventDefault();
        const work: Work = {
          kind: 'endgame',
          name: cleanName(name),
          goal,
          position,
        };
        if (!work.name) return;
        if (saveWork(trainingStorage(), work)) onSaved(work);
        else setFailed(true);
      }}
    >
      <DialogTitle>{t('workshop.save')}</DialogTitle>
      <div className="work-save">
        <PositionDiagram board={position.board} title={t('editor.preview')} />
        <label>
          <span className="field-label">{t('workshop.name')}</span>
          <input
            className="field-input"
            value={name}
            maxLength={NAME_LIMIT}
            placeholder={t('opening.save.name')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </div>
      <fieldset className="work-goals">
        <legend className="field-label">{t('workshop.goal')}</legend>
        <div>
          {(['win', 'draw', 'free'] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={goal === value}
              onClick={() => setGoal(value)}
            >
              {goalText(locale, value, position.turn)}
            </button>
          ))}
        </div>
      </fieldset>
      {failed && (
        <p className="step-error" role="alert">
          {t('opening.save.failed')}
        </p>
      )}
      <button className="primary-button" disabled={!cleanName(name)}>
        <BookmarkPlus size={18} />
        {t('opening.save')}
      </button>
    </form>
  );
}

export type WorkView =
  | { kind: 'save'; position: Position }
  | { kind: 'share'; work: Work; saved: boolean }
  | { kind: 'start'; work: Work };
/** The dialogs a work goes through, one taking the other's place: save it, send it, and
 * choose how to play it. */
export function WorkDialog({
  view,
  open,
  onView,
  onClose,
  onLeave,
}: {
  view: WorkView | null;
  open: boolean;
  onView: (view: WorkView) => void;
  onClose: () => void;
  /** The table is about to open. */
  onLeave?: () => void;
}) {
  const { t } = useLocale();
  function start(work: Work, setup: AiSetup) {
    onLeave?.();
    playWork(work, setup);
  }
  return (
    <Dialog open={open && !!view} onOpenChange={(next) => !next && onClose()}>
      {view && (
        <DialogContent
          key={view.kind}
          className="ai-setup work-dialog"
          showCloseButton={false}
        >
          <DialogClose
            className="ai-setup-close"
            aria-label={t('dialog.close')}
          >
            <X size={20} />
          </DialogClose>
          {view.kind === 'save' ? (
            <SaveEndgame
              position={view.position}
              onSaved={(work) => onView({ kind: 'share', work, saved: true })}
            />
          ) : view.kind === 'share' ? (
            <ShareWork
              work={view.work}
              saved={view.saved}
              onTry={(button) => {
                const { work } = view;
                if (!hasGoal(work)) return onView({ kind: 'start', work });
                showDeparture(button);
                start(work, workSetup(work, loadAiSetup(trainingStorage())));
              }}
            />
          ) : (
            <StartWork
              work={view.work}
              onStart={(setup) => start(view.work, setup)}
            />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
