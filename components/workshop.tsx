/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useEffect, useState, type ReactNode } from 'react';
import {
  Ellipsis,
  FileInput,
  Footprints,
  LayoutGrid,
  Pencil,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  readWorks,
  removeWork,
  renameWork,
  type SavedWork,
} from '@/lib/opening-store';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import {
  cleanName,
  GOAL_LEVEL,
  hasGoal,
  NAME_LIMIT,
  playQuery,
  workName,
  workType,
  type WorkType,
} from '@/lib/workshop';
import type { Side } from '@/lib/xiangqi';
import { EMPTY, PlayOpening } from './opening-picker';
import { Dialog, DialogClose, DialogContent, DialogTitle } from './ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  useWorkNote,
  WorkDialog,
  WorkFigure,
  WorkTag,
  type WorkView,
} from './work-dialog';
import '@/app/ai-setup.css';

const TYPES = ['opening', 'handicap', 'endgame'] as const;

/** 棋局工坊: make an opening or an endgame, keep it, send it, and practise from it. */
export default function Workshop() {
  const { t, tn } = useLocale();
  const noteOf = useWorkNote();
  const [works, setWorks] = useState(() => readWorks(trainingStorage()));
  const [type, setType] = useState<WorkType | 'all'>('all');
  // What a dialog shows stays in it while it closes.
  const [view, setView] = useState<WorkView | null>(null);
  const [open, setOpen] = useState<
    'work' | 'play' | 'rename' | 'delete' | null
  >(null);
  const [edited, setEdited] = useState<SavedWork | null>(null);
  function show(next: WorkView) {
    setView(next);
    setOpen('work');
  }
  // The side a new opening is made for: it is saved, and shared, with it.
  const [human, setHuman] = useState<Side>('red');
  const [draft, setDraft] = useState(EMPTY);
  const refresh = () => setWorks(readWorks(trainingStorage()));
  useEffect(() => {
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  const shown = works.filter(
    ({ work }) => type === 'all' || workType(work) === type,
  );
  return (
    <section className="workshop">
      <div className="workshop-make">
        <button onClick={() => setOpen('play')}>
          <Footprints size={22} />
          <strong>{t('opening.play')}</strong>
          <small>{t('workshop.opening.note')}</small>
        </button>
        <a href="./ai/?edit">
          <LayoutGrid size={22} />
          <strong>{t('workshop.endgame')}</strong>
          <small>{t('workshop.endgame.note')}</small>
        </a>
        <a href="./ai/?edit&import">
          <FileInput size={22} />
          <strong>{t('editor.import')}</strong>
          <small>{t('workshop.import.note')}</small>
        </a>
      </div>
      <div className="workshop-head">
        <h2>{t('workshop.mine')}</h2>
        {works.length > 0 && (
          <fieldset aria-label={t('workshop.mine')}>
            {(['all', ...TYPES] as const).map((key) => (
              <button
                key={key}
                aria-pressed={type === key}
                onClick={() => setType(key)}
              >
                {t(key === 'all' ? 'workshop.all' : `workshop.type.${key}`)}
              </button>
            ))}
          </fieldset>
        )}
      </div>
      {!shown.length && (
        <p className="workshop-empty">
          {t(works.length ? 'workshop.none' : 'workshop.empty')}
        </p>
      )}
      <ul className="workshop-list">
        {shown.map((saved) => {
          const { work, done } = saved;
          const goal = hasGoal(work);
          const inside = (
            <>
              <WorkFigure work={work} />
              <span className="work-copy">
                <strong>{workName(work)}</strong>
                <span className="work-meta">
                  <WorkTag work={work} />
                  <small>
                    {noteOf(work)}
                    {goal &&
                      ' · ' +
                        (done ? tn('workshop.done', done) : t('workshop.todo'))}
                  </small>
                </span>
              </span>
            </>
          );
          return (
            <li key={saved.id}>
              {goal ? (
                // Nothing to choose: the card itself grows into the board.
                <a
                  className="workshop-open"
                  href={`./ai/?${playQuery(work, { human: work.position.turn, level: GOAL_LEVEL })}`}
                >
                  {inside}
                </a>
              ) : (
                <button
                  className="workshop-open"
                  onClick={() => show({ kind: 'start', work })}
                >
                  {inside}
                </button>
              )}
              <button
                className="workshop-tool"
                aria-label={`${t('workshop.send')} · ${workName(work)}`}
                title={t('workshop.send')}
                onClick={() => show({ kind: 'share', work, saved: false })}
              >
                <Send size={18} />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="workshop-tool"
                  aria-label={`${t('club.more')} · ${workName(work)}`}
                >
                  <Ellipsis size={19} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="work-menu">
                  <DropdownMenuItem
                    onClick={() => {
                      setEdited(saved);
                      setOpen('rename');
                    }}
                  >
                    <Pencil />
                    {t('workshop.rename')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setEdited(saved);
                      setOpen('delete');
                    }}
                  >
                    <Trash2 />
                    {t('opening.delete.confirm')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>
      <Panel open={open === 'play'} onClose={() => setOpen(null)}>
        <PlayOpening
          human={human}
          plan={draft}
          onPlan={setDraft}
          onHuman={setHuman}
          onBack={() => setOpen(null)}
          onSaved={(work) => {
            refresh();
            setDraft(EMPTY);
            show({ kind: 'share', work, saved: true });
          }}
        />
      </Panel>
      <WorkDialog
        view={view}
        open={open === 'work'}
        onView={setView}
        onClose={() => setOpen(null)}
      />
      <Panel open={open === 'rename'} onClose={() => setOpen(null)}>
        {edited && (
          <Rename
            name={workName(edited.work)}
            onRename={(name) => {
              if (!renameWork(trainingStorage(), edited.id, name)) return false;
              refresh();
              setOpen(null);
              return true;
            }}
          />
        )}
      </Panel>
      <Panel open={open === 'delete'} onClose={() => setOpen(null)}>
        {edited && (
          <>
            <DialogTitle>
              {t('workshop.delete', { name: workName(edited.work) })}
            </DialogTitle>
            <p>{t('workshop.delete.note')}</p>
            <div className="work-pair">
              <button
                className="secondary-button"
                onClick={() => setOpen(null)}
              >
                {t('workshop.delete.keep')}
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  removeWork(trainingStorage(), edited.id);
                  refresh();
                  setOpen(null);
                }}
              >
                <Trash2 size={17} />
                {t('opening.delete.confirm')}
              </button>
            </div>
          </>
        )}
      </Panel>
    </section>
  );
}

function Panel({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="ai-setup work-dialog" showCloseButton={false}>
        <DialogClose className="ai-setup-close" aria-label={t('dialog.close')}>
          <X size={20} />
        </DialogClose>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Rename({
  name: before,
  onRename,
}: {
  name: string;
  onRename: (name: string) => boolean;
}) {
  const { t } = useLocale();
  const [name, setName] = useState(before);
  const [failed, setFailed] = useState(false);
  return (
    <form
      className="work-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (cleanName(name)) setFailed(!onRename(name));
      }}
    >
      <DialogTitle>{t('workshop.rename')}</DialogTitle>
      <input
        className="field-input"
        value={name}
        maxLength={NAME_LIMIT}
        aria-label={t('workshop.name')}
        onChange={(event) => setName(event.target.value)}
      />
      {failed && (
        <p className="step-error" role="alert">
          {t('opening.save.failed')}
        </p>
      )}
      <button className="primary-button" disabled={!cleanName(name)}>
        {t('opening.save')}
      </button>
    </form>
  );
}
