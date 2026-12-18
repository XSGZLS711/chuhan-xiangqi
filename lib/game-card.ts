/** Deliberately no names, game ids, room URLs or account fields in the drawing: the final
 * board as the result screen shows it (its theme and side), the result line, the seal and
 * the club's name. */
export type CardData = {
  /** The board, already drawn (see `boardPicture`). */
  board: CanvasImageSource & { width: number; height: number };
  brand: string;
  result: string;
  seal: string;
};

const WIDTH = 1080,
  HEIGHT = 1350,
  /** The board's room on the card. */
  BOARD = { x: 60, y: 160, width: 960, height: 1060 };

export function drawCard(
  ctx: CanvasRenderingContext2D,
  { board, brand, result, seal }: CardData,
) {
  const wash = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  wash.addColorStop(0, '#20332e');
  wash.addColorStop(1, '#40584a');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d9bd83';
  ctx.strokeRect(24, 24, 1032, 1302);
  ctx.strokeStyle = '#bea16b66';
  ctx.strokeRect(31, 31, 1018, 1288);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffecca';
  ctx.font = '600 52px "Songti SC",Georgia,serif';
  ctx.fillText(brand, 78, 96, 665);
  ctx.fillStyle = '#aa3a2b';
  ctx.fillRect(778, 55, 217, 84);
  ctx.strokeStyle = '#edbd93';
  ctx.strokeRect(784, 61, 205, 72);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3dc';
  ctx.font = '600 40px "Songti SC",serif';
  ctx.fillText(seal, 886, 99, 180);
  const scale = Math.min(
      BOARD.width / board.width,
      BOARD.height / board.height,
    ),
    width = board.width * scale,
    height = board.height * scale;
  ctx.drawImage(
    board,
    BOARD.x + (BOARD.width - width) / 2,
    BOARD.y + (BOARD.height - height) / 2,
    width,
    height,
  );
  ctx.fillStyle = '#ffedcc';
  ctx.font = '36px "Songti SC",Georgia,serif';
  ctx.fillText(result, WIDTH / 2, 1268, 912);
}

/** What only shows while something happens on the board: tap targets, a capture in
 * flight, ripples, the check pulse, the stamp and the ink and confetti over it. The
 * card's seal already says how the game ended. */
const PASSING =
  '.tap-area, .move-dot, .capture-ghost, .land-ripple, .check-heartbeat, .move-trail, .board-effect, .board-ink, .board-shower';

/** The board as it stands on the screen, theme and pieces and all, drawn at the card's
 * size. The page's own fonts go with it. */
export async function boardPicture(frame: HTMLElement) {
  const { domToCanvas } = await import('modern-screenshot');
  const width = frame.offsetWidth || 1;
  return domToCanvas(frame, {
    scale: BOARD.width / width,
    backgroundColor: null,
    // The screen's board may still be landing: draw it where it rests.
    style: { transform: 'none', animation: 'none', opacity: '1' },
    filter: (node) => !(node instanceof Element && node.matches(PASSING)),
  });
}

/** The finished card as a PNG. */
export async function cardImage(
  frame: HTMLElement,
  text: Omit<CardData, 'board'>,
) {
  const board = await boardPicture(frame);
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  drawCard(ctx, { ...text, board });
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) throw new Error('png');
  return new File([blob], 'Chuhan-Xiangqi.png', { type: 'image/png' });
}

/** Saves the card. Phones and tablets that can share files get the system sheet, whose
 * 存储图像 / Save image puts it in the photo album; elsewhere it is downloaded. */
export async function saveCard(file: File) {
  if (
    matchMedia('(pointer: coarse)').matches &&
    navigator.canShare?.({ files: [file] })
  )
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as { name?: string } | null)?.name === 'AbortError') return;
    }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}
