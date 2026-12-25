'use client';
/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkPlus,
  Bot,
  Check,
  CheckCircle2,
  ChevronLeft,
  CircleAlert,
  Copy,
  Ellipsis,
  FileInput,
  FlipVertical2,
  FolderOpen,
  LayoutGrid,
  LocateFixed,
  ScrollText,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import ChessBoard from './chess-board';
import PositionDiagram from './position-diagram';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { WorkDialog, type WorkView } from './work-dialog';
import { errorInfo, errorText, type ErrorInfo } from '@/lib/errors';
import {
  pieceName,
  sideName,
  sidePieceName,
  type MessageKey,
  type Params,
} from '@/lib/i18n';
import { historyMoveText } from '@/lib/notation';
import {
  boardFen,
  canStand,
  isOpening,
  PIECE_LIMIT,
  positionProblem,
  withIds,
  type Position,
} from '@/lib/position';
import {
  parseRecord,
  replayRecord,
  RecordMoveError,
  type ImportedRecord,
} from '@/lib/record';
import { useLocale } from '@/lib/use-locale';
import {
  initialBoard,
  label,
  pseudoLegal,
  type Board,
  type Kind,
  type Piece,
  type Side,
} from '@/lib/xiangqi';

const KINDS: Kind[] = ['k', 'a', 'e', 'h', 'r', 'c', 'p'];
const SIDES: Side[] = ['red', 'black'];
type Brush = { side: Side; kind: Kind } | null;
type Note = { key: MessageKey; params?: Params };
type Source = {
  text: string;
  checked: boolean;
  error?: ErrorInfo | 'file' | null;
};
type Draft = {
  positions: Position[];
  flipped: boolean;
  importing: boolean;
  source: Source;
};

/** Keep both drafts in memory while this tab visits setup or replay. Browser
 * history carries only a marker, never the pasted text. */
export function useEditorHistory(setEditing: (show: boolean) => void) {
  const [draft, setDraft] = useState<Draft>();
  const edits = useRef<Draft | null>(null);
  const remember = useCallback((next: Draft) => {
    edits.current = next;
  }, []);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    if (!draft) return;
    function navigate(event: PopStateEvent) {
      if (edits.current) {
        setDraft(edits.current);
        edits.current = null;
      }
      setChoosing(!!event.state?.editorSetup);
      setEditing(!!event.state?.editor);
    }
    window.addEventListener('popstate', navigate);
    return () => window.removeEventListener('popstate', navigate);
  }, [draft, setEditing]);
  function leave(next: Draft, setup: boolean) {
    edits.current = null;
    setDraft(next);
    setChoosing(setup);
    window.history.replaceState({ editor: true }, '');
    window.history.pushState({ editorSetup: setup }, '');
  }
  return { draft, remember, leave, choosing, play: () => setChoosing(false) };
}

/** A record is there, though a move in it may still need correcting. */
function readsAsRecord(text: string) {
  try {
    parseRecord(text);
    return true;
  } catch (error) {
    return errorInfo(error, 'record-empty').code !== 'record-empty';
  }
}
function preview(source: Source) {
  if (!source.checked) return { error: source.error };
  try {
    const record = parseRecord(source.text);
    return { record, room: replayRecord(record).room };
  } catch (error) {
    const failed = error instanceof RecordMoveError ? error : null;
    return {
      error: errorInfo(error, 'record-empty'),
      failed,
      room: failed ? replayRecord(failed.prefix).room : undefined,
    };
  }
}

/** The two workspaces only exchange positions on an explicit load. A failed
 * read shows the last legal position without touching the player's board. */
export default function PositionEditor({
  initial,
  flipped: initialFlip,
  error = null,
  text = '',
  importFirst = false,
  draft,
  onEdit,
  onLeave,
  onPlay,
  onAnalyse,
  onImport,
  onPractise,
  onClose,
}: {
  initial: Position;
  flipped: boolean;
  /** Why the link the page opened with could not be read. */
  error?: ErrorInfo | null;
  text?: string;
  /** 导入棋谱 rather than 摆残局. */
  importFirst?: boolean;
  draft?: Draft;
  onEdit: (draft: Draft) => void;
  onLeave: (draft: Draft, setup: boolean) => void;
  onPlay: (position: Position) => void;
  onAnalyse: (position: Position) => void;
  onImport: (record: ImportedRecord) => void;
  /** A saved position is about to be played. */
  onPractise: (position: Position) => void;
  onClose: () => void;
}) {
  const { locale, t, tn, notation } = useLocale();
  const [positions, setPositions] = useState(draft?.positions ?? [initial]);
  const { board, turn } = positions[positions.length - 1];
  const [brush, setBrush] = useState<Brush>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(draft?.flipped ?? initialFlip);
  const [note, setNote] = useState<Note | null>(null);
  const [importing, setImporting] = useState(
    draft?.importing ?? (importFirst || !!error),
  );
  const [source, setSource] = useState<Source>(
    draft?.source ?? { text, checked: false, error },
  );
  const [work, setWork] = useState<WorkView | null>(null);
  const [saving, setSaving] = useState(false);
  const [copy, setCopy] = useState<'copied' | 'manual'>();
  const input = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const fileRead = useRef(0);
  const problem = positionProblem(board, turn);
  const fen = boardFen(board, turn);
  const left = (side: Side, kind: Kind) =>
    PIECE_LIMIT[kind] -
    board.filter((p) => p?.side === side && p.kind === kind).length;
  const read = useMemo(() => preview(source), [source]);
  const example = useMemo(() => {
    const { room } = replayRecord(parseRecord('h2e2 h9g7 h0g2 i9h9'));
    return {
      room,
      text: room.history.map((m) => historyMoveText(m, notation)).join(' '),
    };
  }, [notation]);

  useEffect(() => {
    // After Back the browser can go Forward without another press of Play or
    // Review. Keep edits for that trip without redrawing the game on each key.
    if (draft) onEdit({ positions, flipped, source, importing });
  }, [draft, onEdit, positions, flipped, source, importing]);

  function leave(setup: boolean) {
    onLeave({ positions, flipped, source, importing }, setup);
  }
  function cancelSelection() {
    setBrush(null);
    setPicked(null);
    setNote(null);
  }
  function change(next: Board, side = turn) {
    setNote(null);
    setPicked(null);
    setCopy(undefined);
    if (boardFen(next, side) === fen) return;
    // Keep one undo step for clearing the whole board or loading a preview too.
    setPositions([
      ...positions.slice(-63),
      { board: withIds(next), turn: side },
    ]);
  }
  function square(n: number) {
    const here = board[n];
    setNote(null);
    if (brush) {
      const { side, kind } = brush;
      if (here?.side === side && here.kind === kind) {
        change(board.map((p, i) => (i === n ? null : p)));
        return;
      }
      const piece: Piece = { side, kind, id: '' };
      if (!canStand(side, kind, n)) {
        setNote({
          key: 'editor.cannotStand',
          params: { piece: pieceName(locale, piece) },
        });
        return;
      }
      // A general moves when placed again. Release a spent brush: a
      // disabled tray button would otherwise leave no way to put it down.
      const king =
        kind === 'k'
          ? board.findIndex((p) => p?.side === side && p.kind === 'k')
          : -1;
      if (king < 0 && left(side, kind) <= 0) {
        setBrush(null);
        setNote({
          key: 'editor.full',
          params: { piece: pieceName(locale, piece) },
        });
        return;
      }
      change(board.map((p, i) => (i === n ? piece : i === king ? null : p)));
      if (left(side, kind) <= 1) setBrush(null);
      return;
    }
    if (picked === n) {
      change(board.map((p, i) => (i === n ? null : p)));
      return;
    }
    if (picked === null) {
      setPicked(here ? n : null);
      return;
    }
    const piece = board[picked]!;
    if (!canStand(piece.side, piece.kind, n)) {
      setNote({
        key: 'editor.cannotStand',
        params: { piece: pieceName(locale, piece) },
      });
      return;
    }
    change(board.map((p, i) => (i === n ? piece : i === picked ? null : p)));
  }
  function readRecord() {
    input.current?.blur();
    setSource({ text: source.text, checked: true });
  }
  function locate() {
    const field = input.current,
      failed = read.failed;
    if (!field || !failed || failed.offset < 0) return;
    const end = failed.offset + failed.token.length;
    // setSelectionRange selects off-screen text but can leave a long record
    // scrolled to its end. Measure the wrapped prefix without altering undo.
    const measure = field.cloneNode(false) as HTMLTextAreaElement;
    measure.removeAttribute('id');
    measure.style.cssText = `position:absolute;visibility:hidden;min-height:0;height:0;overflow:hidden;border:0;width:${field.clientWidth}px`;
    measure.value = field.value.slice(0, end);
    field.parentElement?.appendChild(measure);
    const scroll = measure.scrollHeight - field.clientHeight / 2;
    measure.remove();
    field.focus();
    field.setSelectionRange(failed.offset, end);
    field.scrollTop = scroll;
  }
  function openFile(selected: File) {
    const readId = ++fileRead.current;
    const reader = new FileReader();
    // An earlier read may finish after a paste or another edit.
    function finish(contents?: string) {
      if (readId !== fileRead.current) return;
      const value: Source =
        contents !== undefined &&
        !contents.includes('\0') &&
        !contents.includes('\ufffd')
          ? { text: contents.replace(/\r\n?/g, '\n'), checked: true }
          : { text: '', checked: false, error: 'file' };
      setSource((current) => (current === source ? value : current));
    }
    if (selected.size > 1_000_000) return finish();
    // Older xiangqi programs save their records in GBK, which GB18030 covers, or in Big5. Either
    // reads most bytes as some character, so what it gives must also read as a record.
    const older = ['gb18030', 'big5'];
    let guess = false;
    reader.onerror = () => finish();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') return;
      const contents = reader.result;
      if (!contents.includes('\ufffd') && (!guess || readsAsRecord(contents)))
        return finish(contents);
      const encoding = older.shift();
      if (!encoding) return finish();
      guess = true;
      reader.readAsText(selected, encoding);
    };
    reader.readAsText(selected);
  }
  async function copyFen() {
    try {
      await navigator.clipboard.writeText(fen);
      setCopy('copied');
      setTimeout(() => setCopy(undefined), 1600);
    } catch {
      setCopy('manual');
    }
  }
  const held = brush ?? (picked !== null && board[picked]);
  const targets =
    held && 'kaep'.includes(held.kind)
      ? board.flatMap((p, i) =>
          !p && canStand(held.side, held.kind, i) ? [i] : [],
        )
      : [];
  const king = (side: Side) =>
    board.findIndex((p) => p?.side === side && p.kind === 'k');
  const facing =
    problem === 'position-check' &&
    pseudoLegal(board, king('red'), king('black'));
  const status = note
    ? t(note.key, note.params)
    : picked !== null
      ? t('editor.picked')
      : facing
        ? t('editor.facing')
        : problem
          ? errorText(locale, { code: problem, message: '' })
          : t('editor.ready');

  const bad = !!note || (!!problem && picked === null);

  const sample = !source.text && !read.error;
  const shown = sample ? example.room : read.room;
  const last = shown?.history.at(-1);
  const winner = shown?.result?.winner ?? read.record?.winner;
  const style = read.record?.style ?? read.failed?.prefix.style;
  const format =
    style === 'chinese' || style === 'vietnamese'
      ? t(`editor.format.${style}`)
      : (style?.toUpperCase() ?? 'FEN');
  const importPanel = importing && (
    <div className="editor-layout editor-import">
      <section className="editor-source">
        <div className="editor-line">
          <label htmlFor="editor-source">{t('record.title')}</label>
          <input
            ref={file}
            hidden
            type="file"
            accept=".txt,.pgn,.fen,text/plain"
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              if (selected) openFile(selected);
              event.currentTarget.value = '';
            }}
          />
          {source.text ? (
            <button onClick={() => setSource({ text: '', checked: false })}>
              <Trash2 size={15} /> {t('editor.clear')}
            </button>
          ) : (
            <button onClick={() => file.current?.click()}>
              <FolderOpen size={16} /> {t('editor.openFile')}
            </button>
          )}
        </div>
        <textarea
          id="editor-source"
          ref={input}
          rows={5}
          value={source.text}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-invalid={!!read.error}
          aria-describedby={read.error ? 'editor-error' : undefined}
          placeholder={t('editor.import.placeholder')}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter')
              readRecord();
          }}
          onChange={(event) => {
            const pasted =
              (event.nativeEvent as InputEvent).inputType === 'insertFromPaste';
            setSource({ text: event.target.value, checked: pasted });
            if (pasted) event.currentTarget.blur();
          }}
        />
        {read.error && (
          <div id="editor-error" className="editor-import-error" role="alert">
            <span>
              {read.error === 'file'
                ? t('editor.fileError')
                : errorText(locale, read.error)}
            </span>
            {read.failed && read.failed.offset >= 0 && (
              <button onClick={locate}>
                <LocateFixed size={16} />
                {t('editor.locate')}
              </button>
            )}
          </div>
        )}
        {read.record && read.room ? (
          <div className="editor-actions">
            <button
              className="secondary-button"
              onClick={() => {
                cancelSelection();
                change(read.room.board, read.room.turn);
                setImporting(false);
              }}
            >
              <LayoutGrid size={17} /> {t('editor.usePosition')}
            </button>
            <button
              className="primary-button"
              onClick={() => {
                leave(false);
                if (read.record.moves.length) onImport(read.record);
                else onAnalyse(read.record.start);
              }}
            >
              <ScrollText size={17} />{' '}
              {t(read.record.moves.length ? 'review.title' : 'editor.analyse')}
            </button>
          </div>
        ) : (
          <button className="primary-button" onClick={readRecord}>
            <FileInput size={18} /> {t('editor.import.read')}
          </button>
        )}
        {read.record && read.room.history.length < read.record.moves.length && (
          <p className="editor-import-error">
            {t('ai.imported.cut', { n: read.room.history.length })}
          </p>
        )}
      </section>
      {shown && (
        <section
          className={sample ? 'editor-example' : 'editor-preview'}
          aria-label={t('editor.preview')}
        >
          <PositionDiagram
            board={shown.board}
            last={last && [last.from, last.to]}
            title={t('editor.preview')}
          />
          {sample ? (
            <div>
              <p>{example.text}</p>
              <button
                onClick={() => setSource({ text: example.text, checked: true })}
              >
                {t('editor.example')} <ArrowUpRight size={17} />
              </button>
            </div>
          ) : (
            <output>
              <span>
                {format}{' '}
                {last && ' · ' + tn('recent.moves', shown.history.length)}
              </span>
              <strong>
                {winner
                  ? winner === 'draw'
                    ? t('result.draw')
                    : t('result.sideWon', {
                        side: sideName(locale, winner),
                      })
                  : t('room.pill.toMove', {
                      side: sideName(locale, shown.turn),
                    })}
              </strong>
            </output>
          )}
        </section>
      )}
    </div>
  );
  return (
    <main className="app-shell editor-shell position-editor">
      <header className="editor-bar">
        <a className="brand" href="/">
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <button
          className="editor-back"
          aria-label={t('workshop.back')}
          onClick={() => {
            // A record put on the board goes back to its text first.
            if (importing || !source.checked) return onClose();
            cancelSelection();
            setImporting(true);
          }}
        >
          <ChevronLeft size={22} />
        </button>
        <h1>{t(importing ? 'editor.import' : 'workshop.endgame')}</h1>
        {!importing && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={t('club.more')}>
              <Ellipsis size={21} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="work-menu">
              <DropdownMenuItem
                disabled={!!problem}
                onClick={() => {
                  leave(false);
                  onAnalyse({ board, turn });
                }}
              >
                <Sparkles />
                {t('editor.analyse')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setFlipped(!flipped)}>
                <FlipVertical2 />
                {t('editor.flip')}
              </DropdownMenuItem>
              {/* Open until it says so: nothing else on the page would. */}
              <DropdownMenuItem closeOnClick={false} onClick={copyFen}>
                {copy === 'copied' ? <Check /> : <Copy />}
                <span aria-live="polite">
                  {copy === 'copied'
                    ? t('export.copied')
                    : `${t('export.copy')} FEN`}
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      {importPanel || (
        <div className="editor-layout">
          <section className="editor-board">
            <ChessBoard
              board={board}
              flipped={flipped}
              selected={picked}
              targets={targets}
              onSquare={square}
              animate={false}
              animationContext="editor"
            />
            <output className={`editor-status ${bad ? 'bad' : 'good'}`}>
              {bad ? <CircleAlert size={16} /> : <CheckCircle2 size={16} />}
              {status}
            </output>
          </section>
          <aside className="editor-panel">
            <div className="editor-tools">
              <button
                disabled={positions.length < 2}
                onClick={() => {
                  cancelSelection();
                  setCopy(undefined);
                  setPositions(positions.slice(0, -1));
                }}
              >
                <Undo2 size={17} />
                {t('play.backOne')}
              </button>
              <button
                onClick={() => {
                  cancelSelection();
                  change(initialBoard(), 'red');
                }}
              >
                <LayoutGrid size={17} />
                {t('editor.opening')}
              </button>
              <button
                onClick={() => {
                  cancelSelection();
                  change(
                    initialBoard().map((p) => (p?.kind === 'k' ? p : null)),
                  );
                }}
              >
                <Trash2 size={17} />
                {t('editor.clear')}
              </button>
            </div>
            <fieldset
              className="editor-palette"
              aria-label={t('editor.pieces')}
            >
              {SIDES.map((side) => (
                <div className="editor-tray" key={side}>
                  {KINDS.map((kind) => {
                    const piece = { side, kind, id: '' };
                    const n = left(side, kind),
                      on =
                        !!brush && brush.side === side && brush.kind === kind;
                    return (
                      <button
                        key={kind}
                        className="editor-chip"
                        aria-pressed={on}
                        aria-label={t('editor.piece.label', {
                          piece: sidePieceName(locale, piece),
                          n,
                        })}
                        disabled={n <= 0 && kind !== 'k'}
                        onClick={() => {
                          cancelSelection();
                          if (!on) setBrush({ side, kind });
                        }}
                      >
                        <span className={`piece ${side}`}>
                          <span>{label(piece)}</span>
                        </span>
                        {kind !== 'k' && <small>{n}</small>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </fieldset>
            <fieldset className="editor-turn" aria-label={t('editor.turn')}>
              {SIDES.map((side) => (
                <button
                  key={side}
                  aria-pressed={turn === side}
                  onClick={() => change(board, side)}
                >
                  <span className={side} />
                  {t('ai.setup.toMove', { side: sideName(locale, side) })}
                </button>
              ))}
            </fieldset>
            {copy === 'manual' && (
              <input
                aria-label={t('editor.fen')}
                readOnly
                value={fen}
                onFocus={(e) => e.currentTarget.select()}
              />
            )}
            <div className="editor-actions">
              <button
                className="secondary-button"
                disabled={!!problem}
                onClick={() => {
                  leave(true);
                  onPlay({ board, turn });
                }}
              >
                <Bot size={18} />
                {t('editor.play')}
              </button>
              <button
                className="primary-button"
                disabled={!!problem}
                onClick={() => {
                  cancelSelection();
                  if (isOpening({ board, turn })) {
                    setNote({ key: 'workshop.standard' });
                    return;
                  }
                  setWork({ kind: 'save', position: { board, turn } });
                  setSaving(true);
                }}
              >
                <BookmarkPlus size={18} />
                {t('opening.save')}
              </button>
            </div>
          </aside>
        </div>
      )}
      <WorkDialog
        view={work}
        open={saving}
        onView={setWork}
        onClose={() => setSaving(false)}
        onLeave={() => onPractise({ board, turn })}
      />
    </main>
  );
}
