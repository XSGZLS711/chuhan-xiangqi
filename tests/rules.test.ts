import assert from 'node:assert/strict';
import './leisure.test';
import {initialBoard,legalMove,legalTargets,moveBoard,pseudoLegal,inCheck,hasLegalMove,notation,opposite,outcome,moveThreat,type Move,type Board,type Side,type Kind} from '../lib/xiangqi';
import {newRoom,newFriendRoom,applyAction,cleanName,clockDeadline,clockView,expireClock,playerSide,started,canAsk,canUndo,type Room,type UndoRule} from '../lib/game';
import {pack,unpack} from '../lib/room-wire';
let count=0;const test=(name:string,fn:()=>void)=>{fn();count++;console.log('✓ '+name);};
const code=(fn:()=>void,c:string)=>assert.throws(fn,(e:{code?:string})=>e.code===c);
function setup(pieces:[number,Side,Kind][]):Board{const b:Board=Array(90).fill(null);for(const [i,side,kind]of pieces)b[i]={side,kind,id:String(i)};return b;}
const b=initialBoard();
test('初始棋盘有 32 枚棋子',()=>assert.equal(b.filter(Boolean).length,32));
test('开局红方恰有 44 种合法走法',()=>assert.equal(b.reduce((n,p,i)=>n+(p?.side==='red'?legalTargets(b,i).length:0),0),44));
function perft(b:Board,side:Side,depth:number):number{if(!depth)return 1;let total=0;for(let i=0;i<90;i++)if(b[i]?.side===side)for(const j of legalTargets(b,i))total+=perft(moveBoard(b,i,j),opposite(side),depth-1);return total;}
test('开局第二层走法总数为 1920',()=>assert.equal(perft(b,'red',2),1920));
test('开局第三层走法总数为 79666',()=>assert.equal(perft(b,'red',3),79666));
test('马腿被挡不可跳',()=>assert.equal(pseudoLegal(setup([[82,'red','h'],[73,'red','p']]),82,63),false));
test('马可正常跳出',()=>assert(legalMove(b,82,63,'red')));
test('象眼阻挡',()=>assert.equal(pseudoLegal(setup([[83,'red','e'],[75,'red','p']]),83,67),false));
test('象不得过河',()=>assert.equal(pseudoLegal(setup([[47,'red','e']]),47,31),false));
test('象可退回',()=>assert(pseudoLegal(setup([[47,'red','e']]),47,67)));
test('士不得离开九宫',()=>assert.equal(pseudoLegal(setup([[66,'red','a']]),66,56),false));
test('帅不得离开九宫',()=>assert.equal(pseudoLegal(setup([[66,'red','k']]),66,65),false));
test('兵未过河不可横走',()=>assert.equal(pseudoLegal(b,54,55),false));
test('兵过河可横走不可后退',()=>{const x=setup([[36,'red','p']]);assert(pseudoLegal(x,36,37));assert.equal(pseudoLegal(x,36,45),false);});
test('黑卒方向正确',()=>{assert(pseudoLegal(b,27,36));assert.equal(pseudoLegal(b,27,18),false);});
test('炮隔一子吃子',()=>assert(pseudoLegal(b,64,1)));
test('炮不能无架吃子',()=>assert.equal(pseudoLegal(setup([[64,'red','c'],[1,'black','h']]),64,1),false));
test('炮不能隔两子吃子',()=>assert.equal(pseudoLegal(setup([[64,'red','c'],[1,'black','h'],[28,'red','p'],[37,'black','p']]),64,1),false));
test('车不可穿子',()=>assert.equal(pseudoLegal(b,81,0),false));
test('己方棋子不可互吃',()=>assert.equal(pseudoLegal(b,81,82),false));
test('将帅照面会构成将军',()=>assert(inCheck(setup([[4,'black','k'],[85,'red','k']]),'red')));
test('露出将帅照面的走法非法',()=>assert.equal(legalMove(setup([[4,'black','k'],[85,'red','k'],[49,'red','r']]),49,48,'red'),false));
test('不得将自己暴露在车口',()=>assert.equal(legalMove(setup([[3,'black','k'],[85,'red','k'],[4,'black','r'],[76,'red','r']]),76,75,'red'),false));
test('异常坐标被拒绝',()=>{for(const p of [NaN,undefined,-1,90,3.5,'4'])assert.equal(legalMove(b,p as number,40,'red'),false);});
test('中文棋谱炮二平五',()=>assert.equal(notation(b,70,67),'炮二平五'));
test('将死正确判负',()=>{const x=setup([[4,'black','k'],[85,'red','k'],[13,'red','r'],[21,'red','r'],[23,'red','r']]);assert(inCheck(x,'black'));assert.equal(hasLegalMove(x,'black'),false);assert.equal(outcome(x,'black',[],0)?.winner,'red');});
test('困毙正确判负',()=>{const x=setup([[4,'black','k'],[86,'red','k'],[12,'red','r'],[14,'red','r']]);assert.equal(inCheck(x,'black'),false);assert.equal(hasLegalMove(x,'black'),false);assert.equal(outcome(x,'black',[],0)?.reason,'困毙');});
const now=100000,red='secret-red',black='secret-black';const fresh=(clock=0)=>{const r=newRoom('test',{id:red,name:'红棋友'},clock,now);applyAction(r,black,{action:'join',name:'黑棋友'},now);return r;};
test('身份正确且旁观者无法操作',()=>{const r=fresh();assert.equal(playerSide(r,red),'red');assert.throws(()=>applyAction(r,'spectator',{action:'resign'},now));});
test('不能抢占已满的座位',()=>assert.throws(()=>applyAction(fresh(),'third',{action:'join'},now)));
test('黑方不能抢先落子',()=>assert.throws(()=>applyAction(fresh(),black,{action:'move',from:27,to:36},now)));
test('随便悔（旧房间、人机）：任意一方可撤回对方上一步且不限次数',()=>{const r=fresh();for(let i=0;i<12;i++){applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,black,{action:'undo'},now);assert.deepEqual(r.board,b);assert.equal(r.turn,'red');assert.equal(r.history.length,0);}});
test('计时落子扣时，悔棋恢复用时',()=>{const r=fresh(10);applyAction(r,red,{action:'move',from:54,to:45},now+15000);assert.equal(r.clocks.red,585000);applyAction(r,black,{action:'undo'},now+30000);assert.equal(r.clocks.red,600000);assert.equal(r.turnAt,now+30000);});
test('吃子后悔棋恢复双方棋子与历史',()=>{const r=fresh();for(const [id,from,to]of [[red,64,1],[black,0,1]] as [string,number,number][])applyAction(r,id,{action:'move',from,to},now);applyAction(r,red,{action:'undo'},now);assert.equal(r.board[1]?.kind,'c');assert.equal(r.board[0]?.kind,'r');applyAction(r,black,{action:'undo'},now);assert.deepEqual(r.board,b);});
test('认输与结束后悔棋继续',()=>{const r=fresh();applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,black,{action:'resign'},now);assert.equal(r.result?.winner,'red');applyAction(r,red,{action:'undo'},now);assert.equal(r.result,null);assert.deepEqual(r.board,b);});
test('零步认输后也可撤回继续',()=>{const r=fresh();applyAction(r,red,{action:'resign'},now);applyAction(r,black,{action:'undo'},now);assert.equal(r.result,null);});
test('不能同意自己提和，对方同意才和棋',()=>{const r=fresh();applyAction(r,red,{action:'offer-draw'},now);assert.throws(()=>applyAction(r,red,{action:'respond',accept:true},now));applyAction(r,black,{action:'respond',accept:true},now);assert.equal(r.result?.winner,'draw');});
test('提和没有答复前谁都不能走子，婉拒或撤回后继续；邀请再来一局不拦，走棋即作废',()=>{const r=fresh();const blocked=(id:string,from:number,to:number)=>{code(()=>applyAction(r,id,{action:'move',from,to},now),'offer-pending');};applyAction(r,red,{action:'offer-draw'},now);blocked(red,54,45);assert.equal(r.history.length,0);applyAction(r,black,{action:'respond',accept:false},now);assert.equal(r.offer,null);applyAction(r,red,{action:'move',from:54,to:45},now+1);applyAction(r,red,{action:'offer-draw'},now+1);blocked(black,27,36);applyAction(r,red,{action:'cancel-offer'},now+2);applyAction(r,black,{action:'move',from:27,to:36},now+2);applyAction(r,black,{action:'offer-rematch'},now+3);applyAction(r,red,{action:'move',from:45,to:36},now+4);assert.equal(r.offer,null);assert.equal(r.history.length,3);});
test('重开需双方同意并交换红黑',()=>{const r=fresh();applyAction(r,red,{action:'offer-rematch'},now);assert.equal(r.round,1);applyAction(r,black,{action:'respond',accept:true},now+1000);assert.equal(r.round,2);assert.equal(r.players.red?.id,black);assert.equal(r.players.black?.id,red);assert.deepEqual(r.board,b);});
test('建房者可执黑：好友入座执红先走，再来一局换边，等人时不计时',()=>{const r=newRoom('b',{id:black,name:'黑棋友'},10,now,'black');assert.equal(r.players.red?.name,undefined);assert.equal(playerSide(r,black),'black');assert.equal(clockDeadline(r),Infinity);assert.throws(()=>applyAction(r,black,{action:'move',from:27,to:36},now));applyAction(r,red,{action:'join',name:'红棋友'},now+5000);assert.equal(playerSide(r,red),'red');assert.equal(r.players.red?.name,'红棋友');assert.equal(clockDeadline(r),now+5000+600000);assert.throws(()=>applyAction(r,'third',{action:'join'},now));assert.throws(()=>applyAction(r,black,{action:'move',from:27,to:36},now));applyAction(r,red,{action:'move',from:54,to:45},now+6000);applyAction(r,black,{action:'offer-rematch'},now);applyAction(r,red,{action:'respond',accept:true},now);assert.equal(r.round,2);assert.equal(playerSide(r,black),'red');assert.equal(playerSide(r,red),'black');assert.equal(newRoom('d',{id:red,name:'红'},0,now).players.red?.id,red);});
test('好友房：双方都点准备才开局、才计时，开局后 ready 字段消失',()=>{const r=newFriendRoom('ready',{id:red,name:'红'},10,now);assert.deepEqual(r.ready,{red:false,black:false});applyAction(r,red,{action:'ready'},now+1000);assert.deepEqual(r.ready,{red:true,black:false});applyAction(r,red,{action:'ready'},now+1500);applyAction(r,black,{action:'join',name:'黑'},now+2000);assert.equal(started(r),false);assert.equal(clockDeadline(r),Infinity);assert.equal(clockView(r,'red',now+9000)?.main,600000);assert.throws(()=>applyAction(r,red,{action:'move',from:54,to:45},now+3000),/准备/);assert.throws(()=>applyAction(r,red,{action:'offer-draw'},now+3000));applyAction(r,black,{action:'chat',text:'来了'},now+3000);assert.throws(()=>applyAction(r,'third',{action:'ready'},now+3000));applyAction(r,black,{action:'ready'},now+4000);assert.equal('ready'in r,false);assert(started(r));assert.deepEqual(r.note,{key:'started'});assert.equal(clockDeadline(r),now+4000+600000);applyAction(r,red,{action:'move',from:54,to:45},now+5000);assert.equal(r.clocks.red,599000);applyAction(r,black,{action:'ready'},now+6000);assert.equal('ready'in r,false);applyAction(r,red,{action:'offer-rematch'},now);applyAction(r,black,{action:'respond',accept:true},now);assert(started(r));assert.equal('ready'in newRoom('ai',{id:red,name:'红'},0,now),false);});
test('好友房局后再来一局回到准备桌：终局留着，两人都准备才换边开新局',()=>{const r=newFriendRoom('again',{id:red,name:'红'},10,now);applyAction(r,black,{action:'join',name:'黑'},now);applyAction(r,red,{action:'ready'},now);applyAction(r,black,{action:'ready'},now);applyAction(r,red,{action:'move',from:54,to:45},now+1000);applyAction(r,black,{action:'resign'},now+2000);applyAction(r,black,{action:'offer-rematch'},now+3000);assert.deepEqual(r.ready,{red:false,black:true});assert.equal(r.offer,null);assert.deepEqual(r.note,{key:'rematch-invited',side:'black'});assert.equal(r.result?.winner,'red');assert.equal(r.history.length,1);assert.equal(started(r),false);assert.throws(()=>applyAction(r,red,{action:'undo'},now+3000),/准备/);applyAction(r,black,{action:'offer-rematch'},now+3000);assert.deepEqual(r.ready,{red:false,black:true});applyAction(r,red,{action:'ready'},now+4000);assert.equal('ready'in r,false);assert.equal(r.result,null);assert.equal(r.round,2);assert.equal(r.players.red?.id,black);assert.deepEqual(r.board,b);assert.deepEqual(r.clocks,{red:600000,black:600000});assert.equal(r.turnAt,now+4000);assert.deepEqual(r.note,{key:'swapped'});});
test('两人同时点再来一局：后到的算准备；对方刚换过玩法就只回到准备桌，不替他同意',()=>{const end=()=>{const r=newFriendRoom('both',{id:red,name:'红'},10,now);applyAction(r,black,{action:'join',name:'黑'},now);applyAction(r,red,{action:'ready'},now);applyAction(r,black,{action:'ready'},now);applyAction(r,red,{action:'move',from:54,to:45},now+1000);applyAction(r,black,{action:'resign'},now+2000);applyAction(r,red,{action:'offer-rematch'},now+3000);return r;};let r=end();applyAction(r,black,{action:'offer-rematch'},now+3000);assert.equal('ready'in r,false);assert.equal(r.round,2);r=end();applyAction(r,red,{action:'settings',mode:'flip',clockMinutes:10,undoRule:'ask'},now+3000);applyAction(r,black,{action:'offer-rematch'},now+3000);assert.deepEqual(r.ready,{red:true,black:false});assert.equal(r.round,1);});
test('准备桌上换下一局的规则：谁改谁算准备，对方的准备撤回；开局才生效，观战者和开局后不能改',()=>{const r=newFriendRoom('terms',{id:red,name:'红'},10,now,'red','ask');applyAction(r,black,{action:'join',name:'黑'},now);applyAction(r,red,{action:'ready'},now);applyAction(r,black,{action:'settings',mode:'xiangqi',clockMinutes:20,clockIncrement:5,undoRule:'free'},now);assert.deepEqual(r.ready,{red:false,black:true});assert.deepEqual(r.next,{mode:'xiangqi',clockMinutes:20,clockIncrement:5,undoRule:'free',by:'black'});assert.equal(r.clockMinutes,10);assert.throws(()=>applyAction(r,'third',{action:'settings',mode:'xiangqi'},now));assert.throws(()=>applyAction(r,red,{action:'settings',mode:'xiangqi',clockMinutes:0,clockMoveLimit:60},now));applyAction(r,red,{action:'settings',mode:'xiangqi',undoRule:'never'},now);assert.deepEqual(r.next,{mode:'xiangqi',clockMinutes:0,undoRule:'never',by:'red'});applyAction(r,black,{action:'ready'},now+1000);assert.equal('next'in r,false);assert.equal(r.clockMinutes,0);assert.equal(r.undoRule,'never');assert.deepEqual(r.note,{key:'started'});assert.equal(r.round,1);assert.throws(()=>applyAction(r,red,{action:'settings',mode:'xiangqi'},now+2000));});
test('准备桌上换成揭棋：象棋房开局时去掉计时，悔棋改为需同意',()=>{const r=newFriendRoom('to-leisure',{id:red,name:'红'},10,now,'red','free');applyAction(r,black,{action:'join',name:'黑'},now);applyAction(r,red,{action:'settings',mode:'hidden',clockMinutes:10},now);applyAction(r,black,{action:'ready'},now);assert.equal(r.clockMinutes,0);assert.equal(r.undoRule,'ask');assert.equal(clockDeadline(r),Infinity);});
// 让子：好友房开局先拿掉几个子，跟着人走。
const gone=(r:Room)=>initialBoard().flatMap((p,i)=>p&&!r.board[i]?[i]:[]);
test('建房时让子：开局少子，悔棋不变，换边后子跟着人走',()=>{const r=newFriendRoom('off',{id:red,name:'红'},0,now,'red','free',[82,88]);assert.deepEqual(gone(r),[82,88]);applyAction(r,black,{action:'join',name:'黑'},now);applyAction(r,red,{action:'ready'},now);applyAction(r,black,{action:'ready'},now);assert.deepEqual(r.off,[82,88]);assert.deepEqual(gone(r),[82,88]);
 applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,red,{action:'undo'},now);assert.deepEqual(gone(r),[82,88]);assert.deepEqual(unpack(pack(r)),r);
 applyAction(r,black,{action:'resign'},now);applyAction(r,black,{action:'offer-rematch'},now);assert.deepEqual(gone(r),[82,88]);applyAction(r,red,{action:'ready'},now);assert.equal(r.players.black?.id,red);assert.deepEqual(r.off,[1,7]);assert.deepEqual(gone(r),[1,7]);assert.equal(r.turn,'red');});
test('准备桌上改让子：开局才生效；不带 off 的旧页面保留原样，空的是不让，换成揭棋就没有了',()=>{const r=newFriendRoom('table',{id:red,name:'红'},0,now);applyAction(r,black,{action:'join',name:'黑'},now);const set=(id:string,a:Record<string,unknown>)=>applyAction(r,id,{action:'settings',mode:'xiangqi',...a},now);
 set(black,{off:[1]});assert.deepEqual(r.next?.off,[1]);assert.deepEqual(r.ready,{red:false,black:true});assert.deepEqual(gone(r),[]);set(red,{clockMinutes:10});assert.deepEqual(r.next?.off,[1]);applyAction(r,black,{action:'ready'},now);assert.deepEqual(gone(r),[1]);assert.deepEqual(r.off,[1]);
 applyAction(r,red,{action:'resign'},now);applyAction(r,red,{action:'offer-rematch'},now);set(red,{off:[]});assert.equal('off'in r.next!,false);applyAction(r,black,{action:'ready'},now);assert.equal('off'in r,false);assert.deepEqual(r.board,b);
 applyAction(r,red,{action:'resign'},now);applyAction(r,red,{action:'offer-rematch'},now);set(red,{off:[81]});assert.deepEqual(gone(r),[]);applyAction(r,black,{action:'ready'},now);assert.deepEqual(gone(r),[8]);
 applyAction(r,red,{action:'resign'},now);applyAction(r,red,{action:'offer-rematch'},now);set(red,{mode:'hidden'});applyAction(r,black,{action:'ready'},now);assert.equal('off'in r,false);assert.deepEqual(r.board,b);});
test('让子只收开局上的子：将帅、空格、重复、不是数的都不行，双方中兵都拿掉会照面',()=>{const r=newFriendRoom('bad',{id:red,name:'红'},0,now);for(const off of [[4],[85],[40],[82,82],['82'],[-1],[1.5],'82',{length:1},Array.from({length:91},(_,i)=>i)])assert.throws(()=>applyAction(r,red,{action:'settings',mode:'xiangqi',off},now),(e:{code?:string})=>e.code==='bad-request');assert.throws(()=>applyAction(r,red,{action:'settings',mode:'xiangqi',off:[31,58]},now),(e:{code?:string})=>e.code==='handicap-facing');assert.equal('next'in r,false);});
// 悔棋规则：建房时选。好友房默认需对方同意。
const ruled=(undo:UndoRule,clock=0)=>{const r=newFriendRoom('undo',{id:red,name:'红'},clock,now,'red',undo);applyAction(r,black,{action:'join',name:'黑'},now);applyAction(r,red,{action:'ready'},now);applyAction(r,black,{action:'ready'},now);return r;};
test('好友房默认需对方同意悔棋，旧房间、人机局没有这一项，按随便悔',()=>{assert.equal(newFriendRoom('d',{id:red,name:'红'},0,now).undoRule,'ask');assert.equal(newRoom('d',{id:red,name:'红'},0,now).undoRule,undefined);});
test('需同意：悔棋只是请求，棋盘不动；对方同意才撤回',()=>{const r=ruled('ask');applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,red,{action:'undo'},now+1);assert.deepEqual(r.offer,{kind:'undo',side:'red'});assert.equal(r.history.length,1);assert.equal(r.turn,'black');
 code(()=>applyAction(r,red,{action:'respond',accept:true},now+2),'no-offer-to-answer');
 applyAction(r,black,{action:'respond',accept:true},now+3);assert.equal(r.history.length,0);assert.equal(r.turn,'red');assert.deepEqual(r.board,b);assert.equal(r.offer,null);assert.deepEqual(r.note,{key:'undone',side:'red',from:54,to:45,text:'兵九进一'});});
test('需同意：对方已应着时撤回自己那步和对方的应着，轮回自己走',()=>{const r=ruled('ask');applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,black,{action:'move',from:27,to:36},now);applyAction(r,red,{action:'undo'},now);applyAction(r,black,{action:'respond',accept:true},now);assert.equal(r.history.length,0);assert.equal(r.turn,'red');assert.deepEqual(r.board,b);});
test('需同意：不能撤对方的棋；自己还没走过就没有可悔的',()=>{const r=ruled('ask');applyAction(r,red,{action:'move',from:54,to:45},now);assert.equal(canUndo(r,'black'),false);code(()=>applyAction(r,black,{action:'undo'},now),'nothing-to-undo');assert.equal(r.offer,null);assert.equal(r.history.length,1);});
test('需同意：对方婉拒则棋局不变并留下婉拒记录；请求可撤回；没答复前不能走棋',()=>{const r=ruled('ask');applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,red,{action:'undo'},now);applyAction(r,black,{action:'respond',accept:false},now+5);assert.equal(r.offer,null);assert.equal(r.history.length,1);assert.deepEqual(r.note,{key:'declined',side:'black',offer:'undo',at:now+5});
 applyAction(r,black,{action:'move',from:27,to:36},now+6);applyAction(r,red,{action:'undo'},now+7);applyAction(r,red,{action:'cancel-offer'},now+8);assert.equal(r.offer,null);
 applyAction(r,red,{action:'move',from:45,to:36},now+9);applyAction(r,red,{action:'undo'},now+10);code(()=>applyAction(r,black,{action:'move',from:29,to:38},now+11),'offer-pending');assert.equal(r.history.length,3);applyAction(r,black,{action:'respond',accept:false},now+12);applyAction(r,black,{action:'move',from:29,to:38},now+13);assert.equal(r.history.length,4);});
test('提和、悔棋同一个局面各只能问一次，婉拒或撤回都算；走棋、悔回、终局之后可以再问',()=>{const r=ruled('ask');let at=now;const act=(id:string,action:string,more:Record<string,unknown>={})=>applyAction(r,id,{action,...more},++at);const no=()=>act(black,'respond',{accept:false});
 act(red,'offer-draw');no();code(()=>act(red,'offer-draw'),'already-asked');assert.equal(canAsk(r,'red','draw'),false);assert.equal(r.offer,null);act(black,'offer-draw');act(red,'respond',{accept:false});
 act(red,'move',{from:54,to:45});assert(canAsk(r,'red','draw'));act(red,'undo');act(red,'cancel-offer');assert.equal(canUndo(r,'red'),false);code(()=>act(red,'undo'),'already-asked');act(red,'offer-draw');no();code(()=>act(red,'undo'),'already-asked');act(black,'chat',{text:'别急'});code(()=>act(red,'offer-draw'),'already-asked');assert.deepEqual(unpack(pack(r)).asked,r.asked);
 act(black,'move',{from:27,to:36});act(red,'undo');act(black,'respond',{accept:true});act(red,'move',{from:54,to:45});assert(canUndo(r,'red'));act(red,'undo');no();
 act(black,'resign');assert(canUndo(r,'red'));act(red,'undo');no();code(()=>act(red,'undo'),'already-asked');act(black,'offer-rematch');act(red,'ready');assert(canAsk(r,'red','draw')&&canAsk(r,'black','draw'));});
test('需同意：请求未回应时不能再提和、不能重复请求，提和未回应时也不能请求悔棋',()=>{const r=ruled('ask');applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,red,{action:'undo'},now);assert.equal(canUndo(r,'red'),false);code(()=>applyAction(r,red,{action:'undo'},now),'offer-pending');code(()=>applyAction(r,black,{action:'offer-draw'},now),'offer-pending');applyAction(r,red,{action:'cancel-offer'},now);applyAction(r,black,{action:'offer-draw'},now);code(()=>applyAction(r,red,{action:'undo'},now),'offer-pending');});
test('需同意：终局后（含超时）也可请求，对方同意才恢复；请求未回应时不能邀再战',()=>{const r=ruled('ask',10);applyAction(r,red,{action:'move',from:54,to:45},now+1000);applyAction(r,black,{action:'move',from:27,to:36},now+2000);assert(expireClock(r,now+2000+600000));assert.equal(r.result?.winner,'black');
 applyAction(r,red,{action:'undo'},now+700000);assert.notEqual(r.result,null);code(()=>applyAction(r,black,{action:'offer-rematch'},now+700001),'offer-pending');
 applyAction(r,black,{action:'respond',accept:false},now+700002);assert.equal(r.result?.winner,'black');
 applyAction(r,black,{action:'undo'},now+700003);applyAction(r,red,{action:'respond',accept:true},now+700004);assert.equal(r.result,null);assert.equal(r.turn,'black');assert.equal(r.history.length,1);assert.deepEqual(r.clocks,{red:599000,black:600000});});
test('需同意：一步没走就认输，请求后对方同意即重开这局',()=>{const r=ruled('ask');applyAction(r,red,{action:'resign'},now);assert(canUndo(r,'black'));applyAction(r,black,{action:'undo'},now);applyAction(r,red,{action:'respond',accept:true},now);assert.equal(r.result,null);assert.equal(r.round,1);});
test('不许悔棋：任何时候悔棋都被拒绝，终局后也不行',()=>{const r=ruled('never');applyAction(r,red,{action:'move',from:54,to:45},now);assert.equal(canUndo(r,'red'),false);code(()=>applyAction(r,red,{action:'undo'},now),'undo-not-allowed');applyAction(r,black,{action:'resign'},now);code(()=>applyAction(r,red,{action:'undo'},now),'undo-not-allowed');assert.equal(r.history.length,1);assert.equal(r.result?.winner,'red');});
test('随便悔：和以前一样直接撤回最近一步，谁走的都行，终局后也行',()=>{const r=ruled('free');applyAction(r,red,{action:'move',from:54,to:45},now);assert(canUndo(r,'black'));applyAction(r,black,{action:'undo'},now);assert.equal(r.history.length,0);assert.equal(r.offer,null);applyAction(r,red,{action:'move',from:54,to:45},now);applyAction(r,black,{action:'resign'},now);applyAction(r,black,{action:'undo'},now);assert.equal(r.result,null);assert.equal(r.history.length,0);});
test('时钟超时仅判当前方负，未入座不计时',()=>{const r=fresh(10);assert(expireClock(r,now+600000));assert.equal(r.result?.winner,'black');assert.equal(expireClock(newRoom('x',{id:red,name:'红'},10,now),now+900000),false);});
test('加秒：每走一步给走子方加秒，超时按加过的用时判，悔棋退回加秒前',()=>{const r=newRoom('inc',{id:red,name:'红棋友'},{minutes:10,increment:5},now,'red');applyAction(r,black,{action:'join',name:'黑棋友'},now);assert.equal(r.clockIncrement,5);applyAction(r,red,{action:'move',from:54,to:45},now+15000);assert.equal(r.clocks.red,590000);assert.equal(r.clocks.black,600000);applyAction(r,black,{action:'move',from:27,to:36},now+16000);assert.equal(r.clocks.black,604000);assert.equal(clockDeadline(r),now+16000+590000);assert.equal(expireClock(r,now+16000+589999),false);applyAction(r,red,{action:'undo'},now+17000);assert.equal(r.clocks.black,600000);assert.equal(r.clocks.red,590000);applyAction(r,red,{action:'offer-rematch'},now);applyAction(r,black,{action:'respond',accept:true},now+18000);assert.deepEqual(r.clocks,{red:600000,black:600000});assert.equal(r.clockIncrement,5);const end=clockDeadline(r);assert(expireClock(r,end));assert.equal(r.result?.reason,'超时');});
test('不限时或不加秒的棋室不带 clockIncrement、clockMoveLimit、clockByoyomi 字段',()=>{assert.deepEqual(Object.keys(newRoom('a',{id:red,name:'红'},{minutes:0,increment:5,moveLimit:60,byoyomi:30},now,'red')).filter(k=>k.startsWith('clock')),['clockMinutes','clocks']);assert.equal('clockIncrement'in newRoom('b',{id:red,name:'红'},10,now),false);const r=fresh();applyAction(r,red,{action:'move',from:54,to:45},now+5000);assert.equal(r.clocks.red,0);});
test('步时：局时内每步不得超过步时，超过即判负；剩余局时少于步时则按局时',()=>{const r=newRoom('step',{id:red,name:'红棋友'},{minutes:10,moveLimit:60},now,'red');applyAction(r,black,{action:'join',name:'黑棋友'},now);assert.equal(clockDeadline(r),now+60000);assert.equal(expireClock(r,now+59999),false);applyAction(r,red,{action:'move',from:54,to:45},now+59000);assert.equal(r.clocks.red,541000);assert.equal(clockDeadline(r),now+59000+60000);assert(expireClock(r,now+119000));assert.equal(r.result?.winner,'red');assert.equal(r.clocks.black,540000);const short=newRoom('s',{id:red,name:'红'},{minutes:10,moveLimit:60},now);applyAction(short,black,{action:'join'},now);short.clocks.red=20000;assert.equal(clockDeadline(short),now+20000);});
test('读秒：局时用完后每步有读秒时间，走子后重新计，超时判负',()=>{const r=newRoom('byo',{id:red,name:'红棋友'},{minutes:10,byoyomi:30},now,'red');applyAction(r,black,{action:'join',name:'黑棋友'},now);assert.equal(clockDeadline(r),now+600000+30000);applyAction(r,red,{action:'move',from:54,to:45},now+620000);assert.equal(r.clocks.red,0);applyAction(r,black,{action:'move',from:27,to:36},now+621000);assert.equal(clockDeadline(r),now+621000+30000);assert.deepEqual(clockView(r,'red',now+631000),{main:0,left:20000,extra:{kind:'byoyomi',ms:20000}});assert.deepEqual(clockView(r,'black',now+631000),{main:599000,left:629000,extra:{kind:'byoyomi',ms:30000}});assert(expireClock(r,now+651000));assert.equal(r.result?.winner,'black');});
test('步时与读秒同用：局时内按步时，局时用完后按读秒',()=>{const r=newRoom('both',{id:red,name:'红'},{minutes:10,moveLimit:60,byoyomi:20},now);applyAction(r,black,{action:'join'},now);assert.deepEqual(clockView(r,'red',now+10000),{main:590000,left:50000,extra:{kind:'step',ms:50000}});r.clocks.red=5000;assert.equal(clockDeadline(r),now+25000);assert.deepEqual(clockView(r,'red',now+10000)?.extra,{kind:'byoyomi',ms:15000});assert.equal(clockView(fresh(),'red',now),null);});
test('不限时对局不会超时',()=>assert.equal(expireClock(fresh(),now+999999999),false));
test('计时截止点与超时判定一致，停表时为无穷',()=>{const r=fresh(10);const end=clockDeadline(r);assert.equal(end,r.turnAt+600000);assert.equal(expireClock(r,end-1),false);assert(expireClock(r,end));assert.equal(clockDeadline(r),Infinity);assert.equal(clockDeadline(fresh()),Infinity);assert.equal(clockDeadline(newRoom('x',{id:red,name:'红'},10,now)),Infinity);});
test('三次重复局面判和',()=>{const r=fresh();for(let i=0;i<2;i++)for(const [id,from,to]of [[red,82,63],[black,1,18],[red,63,82],[black,18,1]] as [string,number,number][])applyAction(r,id,{action:'move',from,to},now);assert.equal(r.result?.reason,'三次重复局面');});
test('单方循环长将判负',()=>{const x=setup([[4,'black','k'],[85,'red','k'],[49,'red','p'],[12,'red','r']]);const history=Array.from({length:4},(_,i)=>({before:x,side:(i%2?'black':'red') as Side,check:i%2===0,from:12,to:13,text:'测试',captured:null,clocks:{red:0,black:0},quietBefore:0}));assert.equal(outcome(x,'red',history,4)?.winner,'black');});
// ---- 循环着法：长捉、长杀与交替"打"（《象棋竞赛规则》2011，第 24–26 条） ----
const at=(row:number,col:number)=>row*9+col;
/** 从 board 起、side 先走，按顺序走完 moves，得到终局面、轮到谁和着法记录。 */
function line(board:Board,side:Side,moves:[number,number][]){const history:Move[]=[];for(const [from,to]of moves){assert(legalMove(board,from,to,side),`非法着法 ${from}→${to}`);const next=moveBoard(board,from,to);history.push({from,to,text:'测试',side,captured:board[to],check:inCheck(next,opposite(side)),before:board,clocks:{red:0,black:0},quietBefore:0});board=next;side=opposite(side);}return {board,side,history};}
const ruling=(board:Board,side:Side,moves:[number,number][])=>{const end=line(board,side,moves);return outcome(end.board,end.side,end.history,0);};
const twice=<T,>(moves:T[])=>[...moves,...moves];
const threat=(board:Board,from:number,to:number)=>{const side=board[from]!.side;return moveThreat({before:board,from,to,side,check:inCheck(moveBoard(board,from,to),opposite(side))});};
// 黑将 (0,3)、红帅 (9,5)，中路空着，将有路可走；黑马在 (2,2) 与 (4,3) 之间来回，红车在边线上下追。
const kings:[number,Side,Kind][]=[[at(0,3),'black','k'],[at(9,5),'red','k']];
const horseA=at(2,2),horseB=at(4,3),rookA=at(2,8),rookB=at(4,8);
const chaseCycle:[number,number][]=[[rookB,rookA],[horseA,horseB],[rookA,rookB],[horseB,horseA]];
test('长捉无根子：第三次出现同一局面时，追捉的一方判负',()=>{
  const x=setup([...kings,[rookB,'red','r'],[horseA,'black','h']]);
  assert.equal(ruling(x,'red',chaseCycle),null);
  assert.deepEqual(ruling(x,'red',twice(chaseCycle)),{winner:'black',reason:'长捉判负'});
  // 在真实房间里走出来也一样：最后一步落下就判。
  const r=fresh();r.board=x;
  for(const [i,[from,to]]of twice(chaseCycle).entries()){assert.equal(r.result,null);applyAction(r,i%2?black:red,{action:'move',from,to},now);}
  assert.deepEqual(r.result,{winner:'black',reason:'长捉判负'});
});
test('一捉一闲是允许着法，双方不变作和',()=>{
  const idle=at(3,8),x=setup([...kings,[idle,'red','r'],[horseA,'black','h']]);
  assert.deepEqual(ruling(x,'red',twice([[idle,rookA],[horseA,horseB],[rookA,idle],[horseB,horseA]])),{winner:'draw',reason:'三次重复局面'});
});
test('双方都是长捉，不变作和',()=>{
  // 黑马每跳一步也在捉红方一只无根炮。
  const x=setup([...kings,[rookB,'red','r'],[horseA,'black','h'],[at(1,4),'red','c'],[at(6,2),'red','c']]);
  assert.equal(threat(line(x,'red',chaseCycle.slice(0,1)).board,horseA,horseB),'chase');
  assert.deepEqual(ruling(x,'red',twice(chaseCycle)),{winner:'draw',reason:'三次重复局面'});
});
test('一将一捉也是禁止着法；长将比它重，仍判长将一方负',()=>{
  const x=setup([...kings,[rookB,'red','r'],[horseA,'black','h']]);
  const move=(side:Side,from:number,to:number,check:boolean):Move=>({before:x,side,from,to,check,text:'测试',captured:null,clocks:{red:0,black:0},quietBefore:0});
  const chase=move('red',rookB,rookA,false),check=move('red',rookB,at(0,8),true),step=move('black',at(0,3),at(1,3),false);
  assert.deepEqual(outcome(x,'red',[chase,step,check,step,chase,step,check,step],0),{winner:'black',reason:'长捉判负'});
  assert.deepEqual(outcome(x,'red',[check,step,check,step,check,step,check,step],0),{winner:'black',reason:'长将判负'});
});
test('长杀：步步要杀而循环，不变判负',()=>{
  // 红车守住 2 线，另一只车在 6 线上来回，每一步都威胁沉底将死。
  const x=setup([...kings,[at(1,8),'red','r'],[at(5,7),'red','r'],[at(0,2),'black','e']]);
  const cycle:[number,number][]=[[at(5,7),at(5,6)],[at(0,2),at(2,0)],[at(5,6),at(5,7)],[at(2,0),at(0,2)]];
  assert.equal(threat(x,at(5,7),at(5,6)),'kill');
  assert.deepEqual(ruling(x,'red',twice(cycle)),{winner:'black',reason:'长杀判负'});
});
test('什么算"捉"：有根子、兑、兵卒、未过河的卒都不算；车被马捉、假根、闪开的捉都算',()=>{
  const horse:[number,Side,Kind]=[horseA,'black','h'];
  // 车捉无根马是捉；马有车看着（真根）就不是。
  assert.equal(threat(setup([...kings,[rookB,'red','r'],horse]),rookB,rookA),'chase');
  assert.equal(threat(setup([...kings,[rookB,'red','r'],horse,[at(0,2),'black','r']]),rookB,rookA),'idle');
  // 假根：象一离开中路，将帅就照面，它吃不回来。
  assert.equal(threat(setup([[at(0,4),'black','k'],[at(9,4),'red','k'],[at(2,4),'black','e'],[at(4,2),'black','h'],[at(6,8),'red','r']]),at(6,8),at(4,8)),'chase');
  // 马捉车：车有根也算捉。车对车是邀兑，不算。
  const rooks:[number,Side,Kind][]=[...kings,[at(4,2),'black','r'],[at(0,2),'black','r']];
  assert.equal(threat(setup([...rooks,[at(8,2),'red','h']]),at(8,2),at(6,1)),'chase');
  assert.equal(threat(setup([...rooks,[at(6,8),'red','r']]),at(6,8),at(6,2)),'idle');
  // 兵可以长捉。
  assert.equal(threat(setup([...kings,horse,[at(3,3),'red','p']]),at(3,3),at(3,2)),'idle');
  // 捉未过河的卒不算，过了河的无根卒算。
  assert.equal(threat(setup([...kings,[at(3,0),'black','p'],[at(5,8),'red','r']]),at(5,8),at(3,8)),'idle');
  assert.equal(threat(setup([...kings,[at(5,0),'black','p'],[at(4,8),'red','r']]),at(4,8),at(5,8)),'chase');
  // 兵让开车路，车新捉到马：算捉。原来就捉着的，走别的子不算。
  assert.equal(threat(setup([...kings,horse,[rookA,'red','r'],[at(2,5),'red','p']]),at(2,5),at(1,5)),'chase');
  assert.equal(threat(setup([...kings,horse,[rookA,'red','r']]),at(9,5),at(8,5)),'idle');
  // 帅走开后车捉到马算捉；但若是在应将，就按闲处理。
  const uncover:[number,Side,Kind][]=[[at(0,3),'black','k'],[at(8,4),'red','k'],[at(9,4),'red','r'],[at(5,4),'black','h']];
  assert.equal(threat(setup(uncover),at(8,4),at(8,5)),'chase');
  assert.equal(threat(setup([...uncover,[at(6,3),'black','h']]),at(8,4),at(8,5)),'idle');
  assert.equal(threat(setup([...kings,[rookB,'red','r']]),rookB,at(0,8)),'check');
});
test('连续 60 回合不吃子自动和棋',()=>assert.equal(outcome(b,'red',[],120)?.reason,'连续 60 回合未吃子'));
test('双方都没有车马炮兵时立即判和；还剩一个兵就继续',()=>{
  const bare=setup([[at(0,4),'black','k'],[at(0,3),'black','a'],[at(0,2),'black','e'],[at(9,3),'red','k'],[at(9,4),'red','a'],[at(9,6),'red','e']]);
  assert.deepEqual(outcome(bare,'red',[],0),{winner:'draw',reason:'双方均无进攻子力'});
  assert.equal(outcome(setup([[at(0,4),'black','k'],[at(9,3),'red','k'],[at(6,0),'red','p']]),'black',[],0),null);
});
test('吃掉最后一个进攻子的那一步即判和，悔棋后继续',()=>{
  const r=fresh();r.board=setup([[at(1,4),'black','k'],[at(9,5),'red','k'],[at(1,3),'red','p']]);r.turn='black';
  applyAction(r,black,{action:'move',from:at(1,4),to:at(1,3)},now);
  assert.deepEqual(r.result,{winner:'draw',reason:'双方均无进攻子力'});
  applyAction(r,red,{action:'undo'},now);assert.equal(r.result,null);assert.equal(r.board[at(1,3)]?.kind,'p');
});
test('推演不修改正式棋盘',()=>{const r=fresh();const copy=moveBoard(r.board,54,45);assert.notDeepEqual(copy,r.board);assert.deepEqual(r.board,b);});
test('称呼：去掉控制字符、最多 16 个字，不是文字时用默认称呼',()=>{assert.equal(cleanName(' 小\u0000明\u0085 '),'小明');assert.equal(cleanName(7),'7');assert.equal(cleanName({}),'棋友');assert.equal(cleanName(['a']),'棋友');assert.equal(cleanName(null),'棋友');assert.equal(cleanName('a'.repeat(20)),'a'.repeat(16));});
console.log(`\n${count} checks passed`);
