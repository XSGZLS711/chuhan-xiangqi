import { REASON } from './tokens';
export type Side = 'red' | 'black';
export type Kind = 'k' | 'a' | 'e' | 'h' | 'r' | 'c' | 'p';
export type Piece = { side: Side; kind: Kind; id: string };
export type Board = (Piece | null)[];
export const opposite = (s: Side): Side => s === 'red' ? 'black' : 'red';
export const sideLabel = (s: Side) => s === 'red' ? '红方' : '黑方';
export const label = (p: Piece) => ({red:{k:'帅',a:'仕',e:'相',h:'马',r:'車',c:'炮',p:'兵'},black:{k:'将',a:'士',e:'象',h:'马',r:'車',c:'炮',p:'卒'}})[p.side][p.kind];
export function initialBoard(): Board {
  const b: Board = Array(90).fill(null);
  const back: Kind[] = ['r','h','e','a','k','a','e','h','r'];
  for (const side of ['black','red'] as Side[]) {
    const row=side==='red'?9:0, cannon=side==='red'?7:2, pawn=side==='red'?6:3;
    back.forEach((kind,c)=>b[row*9+c]={side,kind,id:`${side}-${kind}-${c}`});
    [1,7].forEach(c=>b[cannon*9+c]={side,kind:'c',id:`${side}-c-${c}`});
    [0,2,4,6,8].forEach(c=>b[pawn*9+c]={side,kind:'p',id:`${side}-p-${c}`});
  } return b;
}
export function pseudoLegal(b: Board, from:number,to:number): boolean {
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>89||to<0||to>89||from===to)return false;
  const p=b[from], target=b[to]; if(!p||target?.side===p.side)return false;
  const x=from%9,y=Math.floor(from/9),X=to%9,Y=Math.floor(to/9),dx=X-x,dy=Y-y, ax=Math.abs(dx),ay=Math.abs(dy);
  const palace=X>=3&&X<=5&&(p.side==='red'?Y>=7:Y<=2);
  let between=0;
  if(dx===0||dy===0){const step=dx===0?Math.sign(dy)*9:Math.sign(dx);for(let i=from+step;i!==to;i+=step)if(b[i])between++;}
  switch(p.kind){
    case 'r':return (dx===0||dy===0)&&between===0;
    case 'c':return (dx===0||dy===0)&&between===(target?1:0);
    case 'h':return ((ax===2&&ay===1)&&!b[y*9+x+Math.sign(dx)])||((ax===1&&ay===2)&&!b[(y+Math.sign(dy))*9+x]);
    case 'e':return ax===2&&ay===2&&!b[(y+dy/2)*9+x+dx/2]&&(p.side==='red'?Y>=5:Y<=4);
    case 'a':return palace&&ax===1&&ay===1;
    case 'k':return (target?.kind==='k'&&dx===0&&between===0)||(palace&&ax+ay===1);
    case 'p':return (dx===0&&dy===(p.side==='red'?-1:1))||(dy===0&&ax===1&&(p.side==='red'?y<=4:y>=5));
  }
}
export function moveBoard(b: Board,from:number,to:number):Board{const n=b.slice();n[to]=n[from];n[from]=null;return n;}
export function inCheck(b:Board,side:Side):boolean{const king=b.findIndex(p=>p?.side===side&&p.kind==='k');return king<0||b.some((p,i)=>p&&p.side!==side&&pseudoLegal(b,i,king));}
export function legalMove(b:Board,from:number,to:number,side:Side):boolean{return b[from]?.side===side&&pseudoLegal(b,from,to)&&!inCheck(moveBoard(b,from,to),side);}
export function legalTargets(b:Board,from:number):number[]{const p=b[from];return p?Array.from({length:90},(_,i)=>i).filter(i=>legalMove(b,from,i,p.side)):[];}
export function hasLegalMove(b:Board,side:Side):boolean{return b.some((p,i)=>p?.side===side&&Array.from({length:90},(_,n)=>n).some(n=>legalMove(b,i,n,side)));}
export function positionKey(b:Board,side:Side):string{return b.map(p=>p?`${p.side[0]}${p.kind}`:'_').join('')+side;}
const cn=['零','一','二','三','四','五','六','七','八','九'];
export function notation(b:Board,from:number,to:number):string{
  const p=b[from]!;const x=from%9,y=Math.floor(from/9),X=to%9,Y=Math.floor(to/9);
  const num=(n:number)=>p.side==='red'?cn[n]:String(n),file=(c:number)=>num(p.side==='red'?9-c:c+1);
  const twins=b.map((q,i)=>({q,i})).filter(({q,i})=>q?.side===p.side&&q.kind===p.kind&&i%9===x).sort((a,z)=>p.side==='red'?a.i-z.i:z.i-a.i);
  const index=twins.findIndex(v=>v.i===from);
  const prefix=twins.length===1?label(p)+file(x):(twins.length===2?(index===0?'前':'后'):(index===0?'前':index===twins.length-1?'后':twins.length===3?'中':num(index+1)))+label(p);
  if(y===Y)return prefix+'平'+file(X);
  const direction=(p.side==='red'?Y<y:Y>y)?'进':'退';
  return prefix+direction+(['h','a','e'].includes(p.kind)?file(X):num(Math.abs(Y-y)));
}
/** Older rooms stored a simplified 车; the board draws 車. */
export const displayNotation = (text: string) => text.replaceAll('车', '車');
export type Move = {from:number;to:number;text:string;side:Side;captured:Piece|null;check:boolean;before:Board;clocks:{red:number;black:number};quietBefore:number};
export type Result = {winner:Side|'draw';reason:string};
const squares=Array.from({length:90},(_,i)=>i);
/** What a move does to the other side, as the repetition rules see it (Xiangqi Competition Rules 2011,
 * articles 24 to 26): 将 a check, 捉 a threat to win a piece, 杀 a threat of mate on the next move.
 * Anything else, an exchange offered included, is idle. */
export type Threat='check'|'chase'|'kill'|'idle';
/** The squares where the piece on `from` threatens a capture that counts as a chase: of a chariot by a
 * lesser piece, or of a piece nothing can retake for. A general and a soldier may chase for ever, a
 * soldier still on its own bank is not worth chasing, and two pieces of one kind that can take each
 * other are an offer to exchange. */
function chased(b:Board,from:number):number[]{
  const p=b[from];if(!p||p.kind==='k'||p.kind==='p')return [];
  return squares.filter(to=>{
    const t=b[to];if(!t||t.kind==='k'||!legalMove(b,from,to,p.side))return false;
    if(t.kind==='p'&&(t.side==='red'?to>=45:to<45))return false;
    if(t.kind===p.kind&&legalMove(b,to,from,t.side))return false;
    if(t.kind==='r'&&p.kind!=='r')return true;
    const taken=moveBoard(b,from,to);return !squares.some(i=>legalMove(taken,i,to,t.side));
  });
}
function mateThreat(b:Board,side:Side):boolean{const other=opposite(side);return squares.some(from=>b[from]?.side===side&&squares.some(to=>{if(!legalMove(b,from,to,side))return false;const n=moveBoard(b,from,to);return inCheck(n,other)&&!hasLegalMove(n,other);}));}
export function moveThreat(m:Pick<Move,'before'|'from'|'to'|'side'|'check'>):Threat{
  if(m.check)return 'check';
  // A general stepping out of check is idle, whatever its step uncovers (26.1.2).
  if(m.before[m.from]?.kind==='k'&&inCheck(m.before,m.side))return 'idle';
  const after=moveBoard(m.before,m.from,m.to);
  // The piece that moved chases whatever it now attacks; another piece only what the move opened to it.
  if(squares.some(from=>{if(after[from]?.side!==m.side)return false;const now=chased(after,from);if(from===m.to)return now.length>0;if(!now.length)return false;const was=chased(m.before,from);return now.some(to=>!was.includes(to));}))return 'chase';
  return mateThreat(after,m.side)?'kill':'idle';
}
/** The pieces that can cross the river; generals, advisors and elephants alone can never mate. */
const ATTACKERS:Kind[]=['r','h','c','p'];
export function outcome(board:Board,turn:Side,history:Move[],quiet:number):Result|null{
  if(!hasLegalMove(board,turn))return {winner:opposite(turn),reason:inCheck(board,turn)?REASON.mate:REASON.stalemate};
  // With no chariot, horse, cannon or soldier left on either side, nobody can mate: drawn at once.
  if(!board.some(p=>p&&ATTACKERS.includes(p.kind)))return {winner:'draw',reason:REASON.material};
  const key=positionKey(board,turn),matches:number[]=[];
  history.forEach((m,i)=>{if(positionKey(m.before,m.side)===key)matches.push(i);});
  if(matches.length>=2){
    const segment=history.slice(matches[matches.length-2]),own=(side:Side)=>segment.filter(m=>m.side===side);
    const checking=(side:Side)=>{const moves=own(side);return moves.length>0&&moves.every(m=>m.check);};const red=checking('red'),black=checking('black');
    // Checking for ever loses whatever the other side does (25.1); both doing it is a draw.
    if(red!==black)return {winner:red?'black':'red',reason:REASON.perpetual};
    if(!red){
      // A side whose every move in the cycle is a check, a chase or a mate threat must change its
      // move (24.13, 25.3); when both must, or neither, the game is drawn (25.2, 26.9.4).
      const threats=(side:Side)=>own(side).map(moveThreat),forced=(t:Threat[])=>t.length>0&&!t.includes('idle');
      const r=threats('red'),k=threats('black');
      if(forced(r)!==forced(k))return {winner:forced(r)?'black':'red',reason:(forced(r)?r:k).includes('chase')?REASON.chase:REASON.kill};
    }
    return {winner:'draw',reason:REASON.repetition};
  }
  if(quiet>=120)return {winner:'draw',reason:REASON.quiet};
  return null;
}
