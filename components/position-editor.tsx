'use client';
/* oxlint-disable next/no-html-link-for-pages -- The brand returns to the lobby, a separate document. */
import { useRef, useState } from 'react';
import {
  Bot,
  Copy,
  Eraser,
  FileInput,
  FlipVertical2,
  LayoutGrid,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import ChessBoard from './chess-board';
import { errorInfo, errorText, type ErrorInfo } from '@/lib/errors';
import { pieceName, sideName, type MessageKey, type Params } from '@/lib/i18n';
import {
  boardFen,
  canStand,
  parseFen,
  PIECE_LIMIT,
  positionProblem,
  withIds,
  type Position,
} from '@/lib/position';
import { parseRecord, type ImportedRecord } from '@/lib/record';
import { useLocale } from '@/lib/use-locale';
import {
  initialBoard,
  label,
  type Board,
  type Kind,
  type Piece,
  type Side,
} from '@/lib/xiangqi';

const KINDS: Kind[] = ['k', 'a', 'e', 'h', 'r', 'c', 'p'];
type Brush = { side: Side; kind: Kind } | 'erase' | null;
type Note = { key: MessageKey; params?: Params } | { error: ErrorInfo };

/** 摆棋: pieces are placed from a tray, picked up and moved, or erased; the side to move
 * is chosen; a FEN or a whole record can be pasted in. The position is checked as it
 * changes, and a playable one can be played against the AI or analysed. */
export default function PositionEditor({
  initial,
  flipped: initialFlip,
  error = null,
  onPlay,
  onAnalyse,
  onImport,
  onClose,
}: {
  initial: Position;
  flipped: boolean;
  /** Why the link the page opened with could not be read. */
  error?: ErrorInfo | null;
  onPlay: (position: Position) => void;
  onAnalyse: (position: Position) => void;
  /** A pasted record with moves, to replay. */
  onImport: (record: ImportedRecord) => void;
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const [board, setBoard] = useState<Board>(initial.board);
  const [turn, setTurn] = useState<Side>(initial.turn);
  const [brush, setBrush] = useState<Brush>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(initialFlip);
  const [note, setNote] = useState<Note | null>(null);
  const [fenDraft, setFenDraft] = useState<string | null>(null);
  const [record, setRecord] = useState('');
  const [importError, setImportError] = useState<ErrorInfo | null>(error);
  const [copied, setCopied] = useState(false);
  // New pieces get ids of their own, so the board can tell them apart while they move.
  const serial = useRef(0);
  const problem = positionProblem(board, turn);
  const fen = boardFen(board, turn);
  const count = (side: Side, kind: Kind) =>
    board.filter((p) => p?.side === side && p.kind === kind).length;
  const left = (side: Side, kind: Kind) =>
    PIECE_LIMIT[kind] - count(side, kind);
  const named = (side: Side, kind: Kind) =>
    pieceName(locale, { side, kind, id: '' });

  function load(position: Position) {
    setBoard(position.board);
    setTurn(position.turn);
    setPicked(null);
    setNote(null);
  }
  function put(next: Board) {
    setBoard(next);
    setNote(null);
  }
  function square(n: number) {
    const here = board[n];
    if (brush === 'erase') {
      if (here) put(board.map((p, i) => (i === n ? null : p)));
      return;
    }
    if (brush) {
      const { side, kind } = brush;
      if (here?.side === side && here.kind === kind) {
        put(board.map((p, i) => (i === n ? null : p)));
        return;
      }
      if (!canStand(side, kind, n)) {
        setNote({
          key: 'editor.cannotStand',
          params: { piece: named(side, kind) },
        });
        return;
      }
      // The general is one of a kind: placing it again moves it.
      const king =
        kind === 'k' && left(side, kind) <= 0
          ? board.findIndex((p) => p?.side === side && p.kind === 'k')
          : -1;
      if (king < 0 && left(side, kind) <= 0) {
        setNote({ key: 'editor.full', params: { piece: named(side, kind) } });
        return;
      }
      const piece: Piece =
        king >= 0
          ? board[king]!
          : { side, kind, id: `${side}-${kind}-n${serial.current++}` };
      put(board.map((p, i) => (i === n ? piece : i === king ? null : p)));
      return;
    }
    if (picked === null) {
      if (here) setPicked(n);
      return;
    }
    const piece = board[picked]!;
    if (n !== picked) {
      if (!canStand(piece.side, piece.kind, n)) {
        setNote({
          key: 'editor.cannotStand',
          params: { piece: pieceName(locale, piece) },
        });
        return;
      }
      put(board.map((p, i) => (i === n ? piece : i === picked ? null : p)));
    }
    setPicked(null);
  }
  function choose(next: Brush) {
    setPicked(null);
    setBrush((current) =>
      next !== null &&
      current !== null &&
      (next === current ||
        (next !== 'erase' &&
          current !== 'erase' &&
          next.side === current.side &&
          next.kind === current.kind))
        ? null
        : next,
    );
  }
  function loadFen() {
    if (fenDraft === null) return;
    try {
      load(parseFen(fenDraft));
      setFenDraft(null);
    } catch (error) {
      setNote({ error: errorInfo(error, 'fen-invalid') });
    }
  }
  function readRecord() {
    try {
      const read = parseRecord(record);
      setImportError(null);
      if (read.moves.length) onImport(read);
      else load(read.start);
    } catch (error) {
      setImportError(errorInfo(error, 'record-empty'));
    }
  }
  async function copyFen() {
    try {
      await navigator.clipboard.writeText(fen);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* The field is there to select by hand. */
    }
  }
  const position = (): Position => ({ board: withIds(board), turn });
  // Where the chosen piece may go, for the pieces whose points are few.
  const targets =
    brush && brush !== 'erase' && 'kaep'.includes(brush.kind)
      ? Array.from({ length: 90 }, (_, i) => i).filter(
          (i) => !board[i] && canStand(brush.side, brush.kind, i),
        )
      : [];
  const status: string = note
    ? 'error' in note
      ? errorText(locale, note.error)
      : t(note.key, note.params)
    : problem
      ? errorText(locale, { code: problem, message: '' })
      : t('editor.ready');

  return (
    <main className="app-shell editor-shell">
      <header className="site-header">
        <a className="brand" href="../">
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <div className="header-tools">
          <button
            className="text-button"
            aria-label={t('editor.close')}
            onClick={onClose}
          >
            <X size={17} />
            <span className="tool-label">{t('editor.close')}</span>
          </button>
        </div>
      </header>
      <div className="editor-layout">
        <section className="editor-board">
          <h1 className="editor-title">
            <LayoutGrid size={20} />
            {t('editor.title')}
          </h1>
          <ChessBoard
            board={board}
            flipped={flipped}
            selected={picked}
            targets={targets}
            onSquare={square}
            animate={false}
            animationContext="editor"
          />
          <output
            className={`editor-status ${problem || (note && 'error' in note) ? 'bad' : 'good'}`}
          >
            {status}
          </output>
        </section>
        <aside className="editor-panel">
          <fieldset className="editor-palette">
            <legend>{t('editor.pieces')}</legend>
            {(['red', 'black'] as Side[]).map((side) => (
              <div className="editor-tray" key={side}>
                {KINDS.map((kind) => {
                  const n = left(side, kind),
                    on =
                      brush !== null &&
                      brush !== 'erase' &&
                      brush.side === side &&
                      brush.kind === kind;
                  return (
                    <button
                      key={kind}
                      className={`editor-chip ${on ? 'selected' : ''}`}
                      aria-pressed={on}
                      aria-label={t('editor.piece.label', {
                        piece: named(side, kind),
                        n,
                      })}
                      // The general can always be placed: it moves.
                      disabled={n <= 0 && kind !== 'k'}
                      onClick={() => choose({ side, kind })}
                    >
                      <span className={`piece ${side}`}>
                        <span>{label({ side, kind, id: '' })}</span>
                      </span>
                      {kind !== 'k' && <small>{n}</small>}
                    </button>
                  );
                })}
              </div>
            ))}
            <div className="editor-tools">
              <button
                className={brush === 'erase' ? 'selected' : ''}
                aria-pressed={brush === 'erase'}
                onClick={() => choose('erase')}
              >
                <Eraser size={16} />
                {t('editor.erase')}
              </button>
              <button
                onClick={() => load({ board: initialBoard(), turn: 'red' })}
              >
                <LayoutGrid size={16} />
                {t('editor.opening')}
              </button>
              <button
                onClick={() => {
                  // The generals stay, at home, so the board is never without them.
                  const kings = withIds(
                    initialBoard().map((p) => (p?.kind === 'k' ? p : null)),
                  );
                  load({ board: kings, turn });
                }}
              >
                <Trash2 size={16} />
                {t('editor.clear')}
              </button>
              <button onClick={() => setFlipped(!flipped)}>
                <FlipVertical2 size={16} />
                {t('editor.flip')}
              </button>
            </div>
          </fieldset>
          <fieldset>
            <legend>{t('editor.turn')}</legend>
            <div className="ai-choice-row">
              {(['red', 'black'] as Side[]).map((side) => (
                <button
                  key={side}
                  aria-pressed={turn === side}
                  className={turn === side ? 'selected' : ''}
                  onClick={() => {
                    setTurn(side);
                    setNote(null);
                  }}
                >
                  {t('ai.setup.toMove', { side: sideName(locale, side) })}
                </button>
              ))}
            </div>
          </fieldset>
          <div className="editor-actions">
            <button
              className="primary-button"
              disabled={!!problem}
              onClick={() => onPlay(position())}
            >
              <Bot size={18} />
              {t('editor.play')}
            </button>
            <button
              className="secondary-button"
              disabled={!!problem}
              onClick={() => onAnalyse(position())}
            >
              <Sparkles size={18} />
              {t('editor.analyse')}
            </button>
          </div>
          <label className="editor-field">
            <span>{t('editor.fen')}</span>
            <span className="editor-fen">
              <input
                value={fenDraft ?? fen}
                spellCheck={false}
                autoComplete="off"
                onChange={(event) => setFenDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') loadFen();
                }}
              />
              {fenDraft !== null && fenDraft !== fen ? (
                <button onClick={loadFen}>{t('editor.fen.load')}</button>
              ) : (
                <button
                  aria-label={t('export.copy')}
                  title={t('export.copy')}
                  onClick={copyFen}
                >
                  <Copy size={15} />
                  {copied && <span>{t('export.copied')}</span>}
                </button>
              )}
            </span>
          </label>
          <label className="editor-field">
            <span>{t('editor.import')}</span>
            <textarea
              rows={4}
              value={record}
              spellCheck={false}
              placeholder={t('editor.import.placeholder')}
              onChange={(event) => {
                setRecord(event.target.value);
                setImportError(null);
              }}
            />
          </label>
          {importError && (
            <p className="editor-import-error" role="alert">
              {errorText(locale, importError)}
            </p>
          )}
          <button
            className="secondary-button"
            disabled={!record.trim()}
            onClick={readRecord}
          >
            <FileInput size={17} />
            {t('editor.import.read')}
          </button>
        </aside>
      </div>
    </main>
  );
}
