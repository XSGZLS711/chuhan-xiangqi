import { label, type Board } from './xiangqi';

/** Deliberately no names, game ids, room URLs or account fields in the drawing.
 * The final board is always shown from Red's side. */
export type CardData = {
  board: Board;
  last: { from: number; to: number } | null;
  brand: string;
  result: string;
  seal: string;
};

export function drawCard(
  ctx: CanvasRenderingContext2D,
  { board, last, brand, result, seal }: CardData,
) {
  const line = (x: number, y: number, u: number, v: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
  };
  const circle = (
    x: number,
    y: number,
    r: number,
    colour: string | CanvasGradient,
  ) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  const wash = ctx.createLinearGradient(0, 0, 1080, 1350);
  wash.addColorStop(0, '#20332e');
  wash.addColorStop(1, '#40584a');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 1080, 1350);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#d9bd83';
  ctx.strokeRect(24, 24, 1032, 1302);
  ctx.strokeStyle = '#bea16b66';
  ctx.strokeRect(31, 31, 1018, 1288);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffecca';
  ctx.font = '600 52px "Songti SC",Georgia,serif';
  ctx.fillText(brand, 78, 100, 665);
  ctx.fillStyle = '#aa3a2b';
  ctx.fillRect(778, 59, 217, 84);
  ctx.strokeStyle = '#edbd93';
  ctx.strokeRect(784, 65, 205, 72);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3dc';
  ctx.font = '600 40px "Songti SC",serif';
  ctx.fillText(seal, 886, 103, 180);
  const wood = ctx.createLinearGradient(75, 165, 970, 1175);
  wood.addColorStop(0, '#d7af76');
  wood.addColorStop(0.42, '#f6dca7');
  wood.addColorStop(1, '#dbbb81');
  ctx.fillStyle = wood;
  ctx.fillRect(73, 165, 934, 1034);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#805933';
  ctx.strokeRect(84, 176, 912, 1012);
  const x = (i: number) => 140 + (i % 9) * 100,
    y = (i: number) => 232 + Math.floor(i / 9) * 100;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#825835';
  for (let i = 0; i < 10; i++) line(140, y(9 * i), 940, y(9 * i));
  for (let i = 0; i < 9; i++) {
    line(x(i), 232, x(i), 632);
    line(x(i), 732, x(i), 1132);
    if (!i || i === 8) line(x(i), 632, x(i), 732);
  }
  for (const top of [232, 932]) {
    line(440, top, 640, top + 200);
    line(640, top, 440, top + 200);
  }
  if (last) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#a53223';
    for (const square of [last.from, last.to]) {
      ctx.beginPath();
      ctx.arc(
        x(square),
        y(square),
        square === last.to ? 47 : 12,
        0,
        2 * Math.PI,
      );
      ctx.stroke();
    }
  }
  ctx.textAlign = 'center';
  ctx.font = '64px "Chuhan Pieces","Kaiti SC",serif';
  board.forEach((piece, i) => {
    if (!piece) return;
    const u = x(i),
      v = y(i);
    circle(u + 3, v + 6, 43, '#755232');
    const face = ctx.createRadialGradient(u - 14, v - 17, 1, u, v, 45);
    face.addColorStop(0, '#fff8de');
    face.addColorStop(1, '#eac589');
    circle(u, v, 43, face);
    const ink = piece.side === 'red' ? '#a52f25' : '#233730';
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.arc(u, v, 37, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.fillText(label(piece), u, v + 3, 64);
  });
  ctx.fillStyle = '#ffedcc';
  ctx.font = '36px "Songti SC",Georgia,serif';
  ctx.fillText(result, 540, 1260, 912);
}

export async function downloadCard(data: CardData) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  if (document.fonts) await document.fonts.load('64px "Chuhan Pieces"');
  drawCard(ctx, data);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  );
  if (!blob) throw new Error('png');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'Chuhan-Xiangqi.png';
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }
}
