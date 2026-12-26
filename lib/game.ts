import {Board,Side,Move,Result,initialBoard,legalMove,moveBoard,opposite,notation,inCheck,outcome} from './xiangqi';
import {AppError,type ErrorCode} from './errors';
import {NAME,REASON} from './tokens';
import {handicapBoard,handicapProblem,turned} from './handicap';
import {chatContent,chatTooFast,type ChatMessage} from './quick-chat';
/** `guest`: came in by the invitation. Only a guest's seat can be taken again before the first
 * game (`GameRoom.free`), never the seat of whoever made the room. `awaySince`: when the server
 * found that guest gone. */
export type Player={id:string;name:string;guest?:true;awaySince?:number};
/** The last thing that happened, as data, so each viewer reads it in their own language. Rooms
 * saved before the English interface hold a plain Chinese string instead; see `noteText`. */
export type RoomNote=
 |{key:'table-ready'}|{key:'friend-joined'}|{key:'started'}|{key:'draw-agreed'}|{key:'swapped'}
 |{key:'undo-ended';side:Side}|{key:'rematch-invited';side:Side}|{key:'resigned';side:Side}
 |{key:'declined';side:Side;offer:'draw'|'rematch'|'undo';at?:number}
 |{key:'undone';side:Side;from:number;to:number;text:string}
 |{key:'move';from:number;to:number;text:string;check:boolean};
/** How a timed room is played, in the units its maker chose: game time (局时) in minutes, and
 * in seconds the longest a move may take while game time lasts (步时), the time each move gets
 * once game time is spent (读秒, byoyomi) and the time each move adds to the mover's game time
 * (每步加时, Fischer). A room has byoyomi or an increment, never both. */
export type TimeControl={minutes:number;increment?:number;moveLimit?:number;byoyomi?:number};
/** What a room may be made with; the create dialog offers the same. */
export const TIME_OPTIONS={minutes:[0,10,20,30],moveLimit:[0,60,120,180,300],byoyomi:[0,10,20,30,60],increment:[0,5,10,20,30]} as const;
/** How a friend room takes back moves, chosen when it is made: under `ask` a side asks and
 * the other agrees, and only that side's own last move goes (with the reply to it, if played);
 * `never` allows none; under `free` either side takes back the latest move at once, whoever
 * played it, even after the game ended. Rooms made before the choice, AI games and replayed
 * archives have none, and read as `free`. */
export type UndoRule='ask'|'never'|'free';
export const UNDO_RULES:readonly UndoRule[]=['ask','never','free'];
/** What a side asks of the other in a window over the board. Each is asked once on the board as
 * it stands: turned down or withdrawn, it waits for a move, a take-back or the end of the game.
 * Asked again at once, over and over, it kept the other side from playing. */
export type Ask='draw'|'undo';
/** Who asked for what on the board as it stood `on`; what was asked before that no longer counts. */
export type Asked={on:string;red?:Ask[];black?:Ask[]};
type Standing=Pick<Room,'turnAt'|'asked'>&{history:unknown[];result:Result|null};
const standing=(r:Standing)=>`${r.history.length}:${r.turnAt}:${r.result?1:0}`;
export function canAsk(r:Standing,side:Side,kind:Ask):boolean{return r.asked?.on!==standing(r)||!r.asked[side]?.includes(kind);}
/** Puts the question to the other side. */
export function ask(r:Room,side:Side,kind:Ask):void{
 if(r.offer)throw new GameError('offer-pending');
 if(!canAsk(r,side,kind))throw new GameError('already-asked');
 const on=standing(r),asked=r.asked?.on===on?r.asked:{on};
 r.asked={...asked,[side]:[...(asked[side]??[]),kind]};r.offer={kind,side};
}
/** A draw offer or a request to take back stops play until it is answered or withdrawn
 * (Lucian's rule, 2026-12-25), on every board alike. A rematch invitation does not: a move turns it down. */
export const unanswered=(r:{offer:Room['offer']}):boolean=>!!r.offer&&r.offer.kind!=='rematch';
/** What a friend room plays: 象棋, or one of the leisure boards (揭棋, 翻翻棋). */
export type GameMode='xiangqi'|'hidden'|'flip';
export const GAME_MODES:readonly GameMode[]=['xiangqi','hidden','flip'];
/** The next game as chosen at the 准备 table (Lucian's 2026-12-18 choice: either player may
 * change it there, which counts as their 准备, and the other's 准备 agrees to it). It takes
 * effect when the game begins; a leisure board ignores the clock and the take-back rule. `off`
 * is there when pieces are given away (`Room.off`), as the seats are now: they swap, and it with
 * them, when the next game begins. `by` is the one who changed it last. */
export type NextGame={mode:GameMode;clockMinutes:number;clockIncrement?:number;clockMoveLimit?:number;clockByoyomi?:number;undoRule:UndoRule;off?:number[];by:Side};
export const undoRule=(r:{undoRule?:UndoRule}):UndoRule=>r.undoRule??'free';
/** How many moves `side`'s own last move is from the end: 1, 2 once the other side has
 * answered it, 0 when it has made none. */
export function ownUndo(r:{history:{side:Side}[]},side:Side):number{const h=r.history;return h[h.length-1]?.side===side?1:h[h.length-2]?.side===side?2:0;}
/** Whether 悔棋 does anything for `side` now: takes back (`free`) or asks (`ask`). */
export function canUndo(r:Standing&{history:{side:Side}[];offer:{side:Side}|null;undoRule?:UndoRule},side:Side):boolean{const rule=undoRule(r);if(rule==='never')return false;if(rule==='free')return !!r.history.length||!!r.result;return !r.offer&&undoable(r,side)&&canAsk(r,side,'undo');}
/** Under `ask`: there is a move of its own to take back, or a game that ended before any move. */
const undoable=(r:{history:{side:Side}[];result:Result|null},side:Side)=>ownUndo(r,side)>0||(!r.history.length&&!!r.result);
/** A seat is null until someone sits there; the one who made the room took the other.
 * `clockIncrement`, `clockMoveLimit` and `clockByoyomi` (seconds) are only there when the room
 * has them, so rooms made before them keep their shape and read as 0. `ready` is there until
 * the first game starts: who has pressed 准备. Once both have it goes, so a game under way
 * reads like a room made before the button. `undoRule` is on friend rooms made since the
 * choice (`UndoRule`). After a game, 再来一局 brings `ready` back while the finished game
 * stays on (`result` set) until both have pressed it, so neither is pulled off the result
 * screen; `next` is there once someone has changed what the next game is (`NextGame`).
 * `asked` is there once a side has asked for a draw or a take-back (`canAsk`).
 * `off` is there when a side gives pieces away (让子): the squares of the opening this game
 * starts without. It belongs to the player, so it changes sides when the seats do. */
export type Room={id:string;board:Board;turn:Side;players:{red:Player|null;black:Player|null};ready?:{red:boolean;black:boolean};next?:NextGame;history:Move[];result:Result|null;offer:{kind:'draw'|'rematch'|'undo';side:Side}|null;asked?:Asked;undoRule?:UndoRule;off?:number[];clockMinutes:number;clockIncrement?:number;clockMoveLimit?:number;clockByoyomi?:number;clocks:{red:number;black:number};turnAt:number;quiet:number;round:number;note:string|RoomNote;chat:ChatMessage[];createdAt:number};
/** A seat as the pages see it. `free` when whoever opens the link may sit there instead
 * (`GameRoom.free`). */
export type SeatView={name:string;online:boolean;free?:true};
export type PublicRoom=Omit<Room,'players'> & {players:{red:SeatView|null;black:SeatView|null};you:Side|null;version:number;serverNow:number};
export class GameError extends AppError{constructor(code:ErrorCode,public status=400){super(code)}}
/** A room ready for its first move, from the opening or from `start`, a set-up position. */
export function newRoom(id:string,player:Player,clock:number|TimeControl,now:number,side:Side='red',start?:{board:Board;turn:Side}):Room{const {minutes:clockMinutes,increment=0,moveLimit=0,byoyomi=0}=typeof clock==='number'?{minutes:clock}:clock;return {id,board:start?.board??initialBoard(),turn:start?.turn??'red',players:side==='red'?{red:player,black:null}:{red:null,black:player},history:[],result:null,offer:null,clockMinutes,...(clockMinutes&&increment>0?{clockIncrement:increment}:{}),...(clockMinutes&&moveLimit>0?{clockMoveLimit:moveLimit}:{}),...(clockMinutes&&byoyomi>0?{clockByoyomi:byoyomi}:{}),clocks:{red:clockMinutes*60000,black:clockMinutes*60000},turnAt:now,quiet:0,round:1,note:{key:'table-ready'},chat:[],createdAt:now};}
/** A friend room: as `newRoom`, but its first game starts only once both players have pressed
 * 准备, and it takes back moves by `undo` and starts without the pieces of `off`. AI games and replayed archives start as soon as both
 * seats are taken. */
export function newFriendRoom(id:string,player:Player,clock:number|TimeControl,now:number,side:Side='red',undo:UndoRule='ask',off:number[]=[]):Room{return {...newRoom(id,player,clock,now,side,{board:handicapBoard(off),turn:'red'}),undoRule:undo,...(off.length?{off}:{}),ready:{red:false,black:false}};}
/** Both seats are taken. */
export function seated(r:{players:{red:unknown;black:unknown}}):boolean{return !!r.players.red&&!!r.players.black;}
/** Both are seated and have pressed 准备 (rooms made before the button need only the seats):
 * moves count and the clocks run. */
export function started(r:{players:{red:unknown;black:unknown};ready?:{red:boolean;black:boolean}}):boolean{return seated(r)&&!r.ready;}
export function playerSide(r:Room,id:string):Side|null{return r.players.red?.id===id?'red':r.players.black?.id===id?'black':null;}
/** How long a move may take from the start of the turn, for a side with `main` ms of game time
 * left: the move limit when it ends first, else what is left of game time and then byoyomi. */
export function turnBudget(r:Pick<Room,'clockMoveLimit'|'clockByoyomi'>,main:number):number{const step=(r.clockMoveLimit??0)*1000;return step&&step<main?step:Math.max(0,main)+(r.clockByoyomi??0)*1000;}
export function clockDeadline(r:Room):number{return r.clockMinutes&&started(r)&&!r.result?r.turnAt+turnBudget(r,r.clocks[r.turn]):Infinity;}
/** A side's clock at `now`, untimed rooms aside: its game time, the time until it loses if it
 * does not move (for the side not to move, what its next turn will give it) and the second line
 * a clock shows when there is one: the move limit counting down, or byoyomi once game time is
 * spent (until then its length). */
export function clockView(r:Omit<Room,'players'>&{players:{red:unknown;black:unknown}},s:Side,now:number):{main:number;left:number;extra:{kind:'step'|'byoyomi';ms:number}|null}|null{
 if(!r.clockMinutes)return null;
 const running=started(r)&&!r.result&&r.turn===s,spent=running?Math.max(0,now-r.turnAt):0;
 const main=Math.max(0,r.clocks[s]-spent),left=Math.max(0,turnBudget(r,r.clocks[s])-spent);
 const step=(r.clockMoveLimit??0)*1000,byoyomi=(r.clockByoyomi??0)*1000;
 const extra=byoyomi&&!main?{kind:'byoyomi' as const,ms:left}:step?{kind:'step' as const,ms:Math.max(0,step-spent)}:byoyomi?{kind:'byoyomi' as const,ms:byoyomi}:null;
 return {main,left,extra};
}
export function expireClock(r:Room,now:number):boolean{if(now>=clockDeadline(r)){r.clocks[r.turn]=Math.max(0,r.clocks[r.turn]-(now-r.turnAt));r.result={winner:opposite(r.turn),reason:REASON.timeout};r.offer=null;return true;}return false;}
export function applyAction(r:Room,id:string,a:Record<string,unknown>,now:number):void{
 const side=playerSide(r,id);const type=a.action;
 if(type==='join'){if(side)return;const open:Side|null=!r.players.red?'red':!r.players.black?'black':null;if(!open)throw new GameError('room-full',409);r.players[open]={id,name:cleanName(a.name),guest:true};r.turnAt=now;r.note={key:'friend-joined'};return;}
 if(!side)throw new GameError('spectator',403);
 if(type==='name'){r.players[side]!.name=cleanName(a.name);return;}
 if(type==='chat'){const said=chatContent(a);if(!said)throw new GameError('chat-empty');if(chatTooFast(r.chat,side,now))throw new GameError('chat-too-fast',429);r.chat=[...r.chat,{side,...said,at:now}].slice(-60);return;}
 if(type==='ready'){if(!r.ready||r.ready[side])return;r.ready={...r.ready,[side]:true};if(r.ready.red&&r.ready.black){delete r.ready;if(r.result)beginNext(r,now);else{applyNext(r);r.board=handicapBoard(r.off??[]);r.clocks={red:r.clockMinutes*60000,black:r.clockMinutes*60000};r.turnAt=now;r.note={key:'started'};}}return;}
 if(type==='settings'){chooseNext(r,side,a);return;}
 if(!seated(r))throw new GameError('waiting-for-friend');
 // Both pressed 再来一局 at once: the second joins the first, without agreeing to a change it has not seen.
 if(type==='offer-rematch'&&r.ready&&r.result){if(!(r.next&&r.next.by!==side))applyAction(r,id,{action:'ready'},now);return;}
 if(r.ready)throw new GameError('waiting-for-ready');
 if(type==='undo'){
  const rule=undoRule(r);
  if(rule==='never')throw new GameError('undo-not-allowed');
  if(rule==='ask'){if(!r.offer&&!undoable(r,side))throw new GameError('nothing-to-undo');ask(r,side,'undo');return;}
  if(!r.history.length&&!r.result)throw new GameError('nothing-to-undo');
  takeBack(r,side,r.history.length?1:0,now);return;
 }
 if(type==='offer-rematch'){if(r.offer&&r.offer.kind!=='rematch')throw new GameError('offer-pending');if(r.result){awaitNext(r,side);return;}r.offer={kind:'rematch',side};r.note={key:'rematch-invited',side};return;}
 if(type==='cancel-offer'){if(!r.offer||r.offer.side!==side)throw new GameError('no-offer-to-cancel');r.offer=null;return;}
 if(type==='respond'){
  if(!r.offer||r.offer.side===side)throw new GameError('no-offer-to-answer');
  if(a.accept!==true){r.note={key:'declined',side,offer:r.offer.kind,at:now};r.offer=null;return;}
  if(r.offer.kind==='draw'){if(r.result)throw new GameError('game-over');r.result={winner:'draw',reason:REASON.agreed};r.note={key:'draw-agreed'};}
  else if(r.offer.kind==='undo')takeBack(r,r.offer.side,ownUndo(r,r.offer.side),now);
  else beginNext(r,now);
  r.offer=null;return;
 }
 if(r.result)throw new GameError('game-finished');
 if(type==='resign'){r.result={winner:opposite(side),reason:REASON.resigned[side]};r.offer=null;r.note={key:'resigned',side};return;}
 if(type==='offer-draw'){ask(r,side,'draw');return;}
 if(type==='move'){
  if(r.turn!==side)throw new GameError('not-your-turn');
  if(unanswered(r))throw new GameError('offer-pending');
  const from=a.from as number,to=a.to as number;
  if(!legalMove(r.board,from,to,side))throw new GameError('illegal-move');
  const clocks={...r.clocks};if(r.clockMinutes)r.clocks[side]=Math.max(0,r.clocks[side]-(now-r.turnAt))+(r.clockIncrement??0)*1000;
  const next=moveBoard(r.board,from,to),turn=opposite(side),text=notation(r.board,from,to),captured=r.board[to];
  r.history.push({from,to,text,side,captured,check:inCheck(next,turn),before:r.board,clocks,quietBefore:r.quiet});
  r.board=next;r.turn=turn;r.turnAt=now;r.quiet=captured?0:r.quiet+1;r.result=outcome(next,turn,r.history,r.quiet);r.offer=null;r.note={key:'move',from,to,text,check:inCheck(next,turn)};return;
 }
 throw new GameError('unknown-action');
}
/** Takes back the last `plies` moves for `side`, who asked, and plays on from there; with none,
 * reopens a game that ended before its first move, both clocks full. */
function takeBack(r:Room,side:Side,plies:number,now:number):void{
 r.result=null;r.offer=null;r.turnAt=now;
 if(!plies){r.clocks={red:r.clockMinutes*60000,black:r.clockMinutes*60000};r.note={key:'undo-ended',side};return;}
 const m=r.history.splice(-plies)[0];r.board=m.before;r.turn=m.side;r.clocks=m.clocks;r.quiet=m.quietBefore;r.note={key:'undone',side,from:m.from,to:m.to,text:m.text};
}
/** 再来一局 after a game: back to the 准备 table, the one who pressed it ready. */
export function awaitNext(r:Room,side:Side):void{const ready={red:false,black:false};ready[side]=true;r.ready=ready;r.offer=null;r.note={key:'rematch-invited',side};}
/** The next game begins: seats swap, pieces given away with them, and the board and clocks are new, under the terms chosen
 * at the 准备 table. */
export function beginNext(r:Room,now:number):void{applyNext(r);const red=r.players.red;r.players.red=r.players.black;r.players.black=red;if(r.off)r.off=turned(r.off);r.board=handicapBoard(r.off??[]);r.history=[];r.result=null;r.turn='red';r.quiet=0;r.round++;r.clocks={red:r.clockMinutes*60000,black:r.clockMinutes*60000};r.turnAt=now;r.offer=null;r.note={key:'swapped'};}
/** The terms chosen at the 准备 table become the room's. A leisure board has no clock, gives no
 * pieces away and takes back by asking. */
function applyNext(r:Room):void{const n=r.next;if(!n)return;delete r.next;delete r.off;delete r.clockIncrement;delete r.clockMoveLimit;delete r.clockByoyomi;if(n.mode!=='xiangqi'){r.clockMinutes=0;r.undoRule='ask';return;}if(n.off)r.off=n.off;r.clockMinutes=n.clockMinutes;if(n.clockIncrement)r.clockIncrement=n.clockIncrement;if(n.clockMoveLimit)r.clockMoveLimit=n.clockMoveLimit;if(n.clockByoyomi)r.clockByoyomi=n.clockByoyomi;r.undoRule=n.undoRule;}
/** Either player changes the next game at the 准备 table. That is their 准备, and the other's
 * is taken back: they have not seen it yet. A time the create dialog offers, or the room's own
 * (local test rooms have shorter ones), as in a new room: byoyomi or an increment, not both. Pages from before 让子 send no `off`, which keeps it. */
function chooseNext(r:Room,side:Side,a:Record<string,unknown>):void{
 if(!r.ready)throw new GameError('bad-request');
 const mode=a.mode as GameMode,undo=(a.undoRule??undoRule(r)) as UndoRule;
 if(!GAME_MODES.includes(mode)||!UNDO_RULES.includes(undo))throw new GameError('bad-request');
 const [m,l,b,i]=[a.clockMinutes,a.clockMoveLimit,a.clockByoyomi,a.clockIncrement].map((v)=>Number(v??0));
 const fits=(list:readonly number[],v:number,own=0)=>list.includes(v)||v===own;
 if(!fits(TIME_OPTIONS.minutes,m,r.clockMinutes)||!fits(TIME_OPTIONS.moveLimit,l,r.clockMoveLimit)||!fits(TIME_OPTIONS.byoyomi,b,r.clockByoyomi)||!fits(TIME_OPTIONS.increment,i,r.clockIncrement)||(!m&&(l||b||i))||(b&&i))throw new GameError('bad-clock');
 const off=(a.off??(r.next??r).off??[]) as number[],problem=handicapProblem(off);if(problem)throw new GameError(problem);
 r.next={mode,clockMinutes:m,...(m&&i?{clockIncrement:i}:{}),...(m&&l?{clockMoveLimit:l}:{}),...(m&&b?{clockByoyomi:b}:{}),undoRule:undo,...(off.length?{off}:{}),by:side};
 const ready={red:false,black:false};ready[side]=true;r.ready=ready;
}
/** A seat's name as sent: text (or a number) without control characters, at most 16 long;
 * anything else, an object included (which once read "[object Object]"), is the default. */
export function cleanName(v:unknown):string{return (typeof v==='string'||typeof v==='number'?String(v):NAME.player).replace(/\p{Cc}/gu,'').trim().slice(0,16)||NAME.player;}
