import { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronRight,
  ClipboardPaste,
  Eraser,
  Pencil,
  Plus,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { MessageKey } from '@/lib/i18n';
import { errorInfo, errorText, type ErrorInfo } from '@/lib/errors';
import { handicapText } from '@/lib/handicap';
import {
  changeSides,
  openingFor,
  planLine,
  planProblem,
  recordPlan,
  type OpeningId,
  type OpeningPlan,
} from '@/lib/opening-practice';
import {
  readOpenings,
  removeWork,
  saveOpening,
  type SavedOpening,
} from '@/lib/opening-store';
import { OPENING_PATTERNS } from '@/lib/patterns';
import { parseRecord } from '@/lib/record';
import { trainingStorage } from '@/lib/training';
import { cleanName, NAME_LIMIT, planFor, type Work } from '@/lib/workshop';
import { useLocale } from '@/lib/use-locale';
import { initialBoard, legalTargets, type Side } from '@/lib/xiangqi';
import ChessBoard from './chess-board';
import { givePiece, SideSwitch, StepHead } from './handicap-panel';
import PositionDiagram from './position-diagram';
import { closeStep, openStep } from './step-motion';

/** 自定义, which the player's own openings open out of. */
const OWN = '.opening-kinds button:last-child';
export const EMPTY: OpeningPlan = { id: null, moves: [], off: [] };
const GROUPS: [MessageKey, readonly OpeningId[]][] = [
  ['opening.group.first', OPENING_PATTERNS.slice(0, 6)],
  ['opening.group.both', OPENING_PATTERNS.slice(6)],
];

/** `planLine`, in the reader's notation. */
function useLine(plan: OpeningPlan) {
  const { notation } = useLocale();
  return useMemo(() => planLine(plan, notation), [plan, notation]);
}

/** What a plan is called: its pattern, the name it was saved under, or what it is. */
function usePlanName() {
  const { t } = useLocale();
  return (plan: OpeningPlan) =>
    plan.id
      ? t(`pattern.${plan.id}`)
      : (plan.name ??
        t(plan.moves.length ? 'opening.own.title' : 'handicap.game'));
}

/** The setup's own row for the start: what the game opens on, and the way to change it. */
export function OpeningRow({
  opening,
  human,
  onOpen,
}: {
  opening: OpeningPlan | null;
  human: Side;
  onOpen: (row: Element) => void;
}) {
  const { locale, t, tn } = useLocale();
  const name = usePlanName();
  const count = opening?.moves.length ?? 0;
  const mine = (count % 2 ? 'black' : 'red') === human;
  return (
    <button
      type="button"
      className="opening-row"
      data-set={opening ? '' : undefined}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className="opening-row-label">{t('opening.label')}</span>
      <span className="opening-row-value">
        <strong>{opening ? name(opening) : t('opening.standard')}</strong>
        {opening && (
          <small>
            {[
              handicapText(locale, opening.off, human, 'ai'),
              count ? tn('opening.set', count) : '',
              t(`opening.${count ? 'next' : 'first'}.${mine ? 'me' : 'ai'}`),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        )}
      </span>
      <ChevronRight size={17} />
    </button>
  );
}

/** Takes the place of the setup's fields: the standard set, the gallery's openings or the
 * player's own. */
export default function OpeningPicker({
  opening,
  human,
  onHuman,
  onChange,
  onDone,
}: {
  opening: OpeningPlan | null;
  human: Side;
  /** The setup's own choice of side, `opening` turned with it. */
  onHuman: (side: Side) => void;
  onChange: (plan: OpeningPlan | null) => void;
  onDone: () => void;
}) {
  const { locale, t, tn } = useLocale();
  const nameOf = usePlanName();
  const [view, setView] = useState<'pick' | 'saved' | 'play'>('pick');
  const [saved, setSaved] = useState(() => readOpenings(trainingStorage()));
  // What was played out stays when the player steps back by mistake.
  const [draft, setDraft] = useState(EMPTY);
  const { board, texts, last } = useLine(opening ?? EMPTY);
  const name = opening ? nameOf(opening) : t('opening.standard.name');
  if (view === 'play')
    return (
      <PlayOpening
        human={human}
        plan={draft}
        onPlan={setDraft}
        onHuman={onHuman}
        onBack={() => {
          closeStep(saved.length ? '.opening-new' : OWN, () => {
            if (draft.name) setDraft(EMPTY);
            setView(saved.length ? 'saved' : 'pick');
          });
        }}
        onSaved={() => setSaved(readOpenings(trainingStorage()))}
        onUse={(plan) => {
          onChange(plan);
          onDone();
        }}
      />
    );
  if (view === 'saved')
    return (
      <div className="setup-step">
        <StepHead
          title={t('opening.own.title')}
          onBack={() => closeStep(OWN, () => setView('pick'))}
        />
        <button
          type="button"
          className="opening-new"
          onClick={(event) =>
            openStep(event.currentTarget, () => setView('play'))
          }
        >
          <Plus size={18} />
          {t('opening.own.new')}
        </button>
        {saved.length > 0 && (
          <>
            <p className="opening-group">{t('opening.own.saved')}</p>
            <ul className="opening-saved">
              {saved.map((entry) => (
                <SavedRow
                  key={entry.id}
                  entry={entry}
                  human={human}
                  onPick={(plan) => {
                    onChange(plan);
                    closeStep(OWN, () => setView('pick'));
                  }}
                  onRemove={() => {
                    removeWork(trainingStorage(), entry.id);
                    setSaved(readOpenings(trainingStorage()));
                  }}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    );
  return (
    <div className="setup-step">
      <StepHead title={t('opening.pick')} onBack={onDone} />
      <div className="opening-chips opening-kinds">
        <button
          type="button"
          aria-pressed={!opening}
          onClick={() => onChange(null)}
        >
          {t('opening.standard')}
        </button>
        <button
          type="button"
          aria-pressed={!!opening && !opening.id}
          onClick={(event) =>
            openStep(event.currentTarget, () =>
              setView(saved.length ? 'saved' : 'play'),
            )
          }
        >
          <Pencil size={15} />
          {t('opening.own')}
          <ChevronRight size={15} />
        </button>
      </div>
      {GROUPS.map(([group, ids]) => (
        <div key={group}>
          <p className="opening-group">{t(group)}</p>
          <div className="opening-chips">
            {ids.map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={opening?.id === id}
                onClick={() => {
                  const { human: _, ...plan } = openingFor(id)!;
                  onChange(plan);
                }}
              >
                {t(`pattern.${id}`)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="opening-demo">
        <PositionDiagram board={board} last={last} title={name} />
        <div>
          <strong>{name}</strong>
          <p>
            {!opening
              ? t('opening.standard.gloss')
              : opening.id
                ? t(`pattern.${opening.id}.gloss`)
                : [
                    handicapText(locale, opening.off, human, 'ai'),
                    texts.length ? tn('opening.length', texts.length) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
          </p>
          {texts.length > 0 && (
            <ol>
              {texts.slice(0, 6).map((text, i) => (
                <li key={i} data-side={i % 2 ? 'black' : 'red'}>
                  {text}
                </li>
              ))}
              {texts.length > 6 && <li>…</li>}
            </ol>
          )}
        </div>
      </div>
      <button type="button" className="primary-button" onClick={onDone}>
        {opening ? t('opening.use', { name }) : t('opening.use.standard')}
      </button>
    </div>
  );
}

function SavedRow({
  entry,
  human,
  onPick,
  onRemove,
}: {
  entry: SavedOpening;
  human: Side;
  onPick: (plan: OpeningPlan) => void;
  onRemove: () => void;
}) {
  const { locale, t, tn } = useLocale();
  const nameOf = usePlanName();
  const plan = useMemo(() => planFor(entry, human), [entry, human]);
  const { board, texts, last } = useLine(plan);
  // The second tap deletes; moving on puts the bin back.
  const [asking, setAsking] = useState(false);
  const name = nameOf(plan);
  return (
    <li>
      <button
        type="button"
        className="opening-saved-pick"
        onClick={() => onPick(plan)}
      >
        <PositionDiagram board={board} last={last} title={name} />
        <span>
          <strong>{name}</strong>
          <small>
            {[
              handicapText(locale, plan.off, human, 'ai'),
              texts.length ? tn('opening.length', texts.length) : '',
              texts.slice(0, 3).join(' '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </span>
      </button>
      <button
        type="button"
        className="opening-delete"
        data-asking={asking ? '' : undefined}
        aria-label={t('opening.delete', { name })}
        onClick={() => (asking ? onRemove() : setAsking(true))}
        onBlur={() => setAsking(false)}
      >
        {asking ? t('opening.delete.confirm') : <Trash2 size={17} />}
      </button>
    </li>
  );
}

/** The player moves both sides, or pastes a record; before the first move pieces can be
 * given away. */
export function PlayOpening({
  human,
  plan,
  onPlan: setPlan,
  onHuman,
  onBack,
  onSaved,
  onUse,
}: {
  human: Side;
  /** What has been played out so far, `EMPTY` at first. */
  plan: OpeningPlan;
  onPlan: (plan: OpeningPlan) => void;
  onHuman: (side: Side) => void;
  onBack: () => void;
  onSaved: (work: Work) => void;
  /** Left out in 棋局工坊, where an opening is made to be saved. */
  onUse?: (plan: OpeningPlan) => void;
}) {
  const { locale, t, tn } = useLocale();
  const [mode, setMode] = useState<'play' | 'paste' | 'name' | 'give'>('play');
  const [picked, setPicked] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [unsaved, setUnsaved] = useState(false);
  const { board, texts, turn, last } = useLine(plan);
  const problem = useMemo(() => planProblem(plan), [plan]);
  const read = useMemo((): {
    plan?: OpeningPlan;
    error?: ErrorInfo;
  } => {
    if (!text.trim()) return {};
    try {
      return { plan: recordPlan(parseRecord(text)) };
    } catch (error) {
      return { error: errorInfo(error, 'record-empty') };
    }
  }, [text]);
  /** Any change is a new opening: the name belonged to the one before. */
  function change(next: OpeningPlan) {
    setPlan({ id: null, moves: next.moves, off: next.off });
    setPicked(null);
  }
  function changeHuman(side: Side) {
    setPlan(changeSides(plan));
    onHuman(side);
  }
  const backToPlay = () => closeStep('.opening-paste', () => setMode('play'));
  if (mode === 'paste')
    return (
      <div className="setup-step">
        <StepHead title={t('opening.paste')} onBack={backToPlay} />
        <textarea
          className="opening-text"
          value={text}
          aria-label={t('opening.paste')}
          onChange={(event) => setText(event.target.value)}
        />
        <output className={read.error ? 'step-error' : 'opening-group'}>
          {read.error
            ? errorText(locale, read.error)
            : read.plan
              ? [
                  handicapText(locale, read.plan.off, human, 'ai'),
                  tn('opening.paste.read', read.plan.moves.length),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : t('opening.paste.hint')}
        </output>
        <button
          type="button"
          className="primary-button"
          disabled={!read.plan}
          onClick={() => {
            change(read.plan!);
            backToPlay();
          }}
        >
          {t('opening.paste.put')}
        </button>
      </div>
    );
  // 让子 is done on the board that is there already; only a tap means something else.
  const giving = mode === 'give';
  const targets = picked === null ? [] : legalTargets(board, picked);
  const ready = (plan.moves.length > 0 || plan.off.length > 0) && !problem;
  return (
    <div className="setup-step">
      <StepHead
        title={t('opening.play')}
        onBack={mode === 'name' ? () => setMode('play') : onBack}
      >
        <button
          type="button"
          className="opening-paste"
          onClick={(event) =>
            openStep(event.currentTarget, () => setMode('paste'))
          }
        >
          <ClipboardPaste size={15} />
          {t('opening.paste')}
        </button>
      </StepHead>
      <div className="step-switches">
        <SideSwitch
          human={human}
          onHuman={changeHuman}
          disabled={mode === 'name'}
        />
        <small>
          {texts.length
            ? t('opening.play.ply', { n: texts.length })
            : t('ai.setup.toMove', { side: t('side.red') })}
        </small>
      </div>
      <p className="opening-line">
        {problem ? (
          <span className="step-error" role="alert">
            {t(`err.${problem}` as MessageKey)}
          </span>
        ) : texts.length ? (
          <span>
            {texts.slice(-3).map((move, i, shown) => (
              <b
                key={texts.length - shown.length + i}
                data-side={
                  (texts.length - shown.length + i) % 2 ? 'black' : 'red'
                }
              >
                {move}
              </b>
            ))}
          </span>
        ) : (
          <span>
            {handicapText(locale, plan.off, human, 'ai') ||
              t(giving ? 'handicap.hint' : 'opening.play.hint')}
          </span>
        )}
      </p>
      <div className="step-board">
        <ChessBoard
          board={giving ? initialBoard() : board}
          faded={giving ? plan.off : undefined}
          selected={picked}
          targets={targets}
          last={last ? { from: last[0], to: last[1] } : null}
          flipped={human === 'black'}
          // The moves tried travel as in a game, quietly; the set itself is not dealt.
          deals={false}
          captureEffects={false}
          animationContext="opening"
          onSquare={(n) => {
            // What is being named stays as it is.
            if (mode === 'name') return;
            if (giving) {
              const off = givePiece(plan.off, n);
              if (off !== plan.off) change({ ...plan, off });
            } else if (picked !== null && targets.includes(n))
              change({ ...plan, moves: [...plan.moves, [picked, n]] });
            else setPicked(!problem && board[n]?.side === turn ? n : null);
          }}
        />
      </div>
      {mode === 'name' ? (
        <form
          className="step-actions"
          onSubmit={(event) => {
            event.preventDefault();
            const kept = cleanName(name);
            if (!kept) return;
            if (!saveOpening(trainingStorage(), plan, name, human)) {
              setUnsaved(true);
              return;
            }
            const named = { ...plan, name: kept };
            setPlan(named);
            setUnsaved(false);
            setMode('play');
            onSaved({ kind: 'opening', side: human, plan: named });
          }}
        >
          <input
            className="opening-name"
            value={name}
            maxLength={NAME_LIMIT}
            aria-label={t('opening.save.name')}
            placeholder={t('opening.save.name')}
            onChange={(event) => setName(event.target.value)}
          />
          <button className="primary-button" disabled={!name.trim()}>
            {t('opening.save')}
          </button>
          {unsaved && (
            <p className="step-error" role="alert">
              {t('opening.save.failed')}
            </p>
          )}
        </form>
      ) : (
        <div className="step-actions">
          {plan.moves.length ? (
            <button
              type="button"
              className="opening-tool"
              onClick={() =>
                change({ ...plan, moves: plan.moves.slice(0, -1) })
              }
            >
              <Undo2 size={17} />
              {t('opening.play.back')}
            </button>
          ) : (
            <button
              type="button"
              className="opening-tool"
              data-set={giving || plan.off.length ? '' : undefined}
              data-on={giving ? '' : undefined}
              onClick={() => {
                setPicked(null);
                setMode(giving ? 'play' : 'give');
              }}
            >
              {giving ? <Check size={17} /> : <Eraser size={17} />}
              {t(giving ? 'handicap.done' : 'handicap.title')}
            </button>
          )}
          <button
            type="button"
            className={onUse ? 'opening-tool' : 'primary-button'}
            disabled={!ready || !!plan.name}
            onClick={() => {
              setName('');
              setUnsaved(false);
              setPicked(null);
              setMode('name');
            }}
          >
            <BookmarkPlus size={17} />
            {t('opening.save')}
          </button>
          {onUse && (
            <button
              type="button"
              className="primary-button"
              disabled={!ready}
              onClick={() => onUse(plan)}
            >
              {t('opening.own.use')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
