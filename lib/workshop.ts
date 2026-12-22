import {
  createAiMatch,
  parseAiLaunch,
  type AiLevel,
  type AiMatch,
  type AiSetup,
} from './ai-game';
import {
  changeSides,
  createOpeningMatch,
  planQuery,
  recordPlan,
  type OpeningPlan,
} from './opening-practice';
import { boardFen, isOpening, type Position } from './position';
import { parseRecordLink } from './record';
import type { Result, Side } from './xiangqi';

// 棋局工坊: what a player makes to practise from and to send. An opening is played out or
// starts a handicap game; an endgame is a set-up position, with a goal for the side to move.
// Pure, like the rules.
export type Goal = 'win' | 'draw' | 'free';
export type OwnEndgame = {
  kind: 'endgame';
  name: string;
  goal: Goal;
  position: Position;
};
export type Work =
  /** `side`: whom the plan was set for, so 我让 and AI 让 stay right for whoever plays it. */
  { kind: 'opening'; side: Side; plan: OpeningPlan } | OwnEndgame;
export type WorkType = 'opening' | 'handicap' | 'endgame';

export const NAME_LIMIT = 20;
export const GOAL_LEVEL = 'grandmaster' satisfies AiLevel;
/** A name as it is kept and shown. It can come in a link from anyone: no line breaks or
 * characters that turn the text around it. */
export const cleanName = (name: string) =>
  Array.from(
    name
      .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
      .replace(/\p{Bidi_Control}/gu, '')
      .trim(),
  )
    .slice(0, NAME_LIMIT)
    .join('')
    .trim();
export const isGoal = (value: unknown): value is Goal =>
  value === 'win' || value === 'draw' || value === 'free';

export const workName = (work: Work) =>
  work.kind === 'opening' ? (work.plan.name ?? '') : work.name;
export const workType = (work: Work): WorkType =>
  work.kind === 'endgame'
    ? 'endgame'
    : work.plan.moves.length
      ? 'opening'
      : 'handicap';
/** An endgame with a goal is played as the side to move, against the strongest AI. */
export const hasGoal = (
  work: Work,
): work is OwnEndgame & { goal: 'win' | 'draw' } =>
  work.kind === 'endgame' && work.goal !== 'free';

/** What makes two works the same: everything but the name. */
export function workKey(work: Work): string {
  if (work.kind === 'opening')
    return `share=opening&side=${work.side}&${planQuery(work.plan)}`;
  const { board, turn } = work.position;
  const fen = boardFen(board, turn).split(' - ')[0];
  return `share=${work.goal}&${new URLSearchParams({ fen }).toString()}`;
}
/** The query of a link to a work. It carries a shared game's `fen` and `moves`, so a page
 * from before the workshop still opens the position. */
export const workQuery = (work: Work) =>
  `${workKey(work)}&${new URLSearchParams({ name: workName(work) }).toString()}`;

/** The work a link holds, or null when it is another link or cannot be played. */
export function parseWork(query: URLSearchParams): Work | null {
  const share = query.get('share');
  const name = cleanName(query.get('name') ?? '');
  if (!name || (share !== 'opening' && !isGoal(share))) return null;
  try {
    const record = parseRecordLink('?' + query.toString());
    if (!record) return null;
    if (share !== 'opening')
      return record.moves.length || isOpening(record.start)
        ? null
        : { kind: 'endgame', name, goal: share, position: record.start };
    const plan = { ...recordPlan(record), name };
    if (!plan.moves.length && !plan.off.length) return null;
    return {
      kind: 'opening',
      side: query.get('side') === 'black' ? 'black' : 'red',
      plan,
    };
  } catch {
    return null;
  }
}

/** An opening's plan for someone playing `human`: a handicap keeps its giver. */
export const planFor = (
  { plan, side }: { plan: OpeningPlan; side: Side },
  human: Side,
) => (side === human ? plan : changeSides(plan));
/** The first position of a game from `work`. */
export const workMatch = (
  work: Work,
  { human, level }: AiSetup,
  round = 1,
): AiMatch =>
  work.kind === 'opening'
    ? createOpeningMatch({ ...planFor(work, human), human }, level, round)
    : createAiMatch(human, level, round, work.position);
/** Who plays a work when nobody has chosen: the side to move, and in a goal that is fixed. */
export const workSetup = (work: Work, setup: AiSetup): AiSetup =>
  work.kind === 'opening'
    ? setup
    : {
        human: work.position.turn,
        level: hasGoal(work) ? GOAL_LEVEL : setup.level,
      };
/** The query of the page that plays a work at once and leads back to 棋局工坊. */
export const playQuery = (work: Work, { human, level }: AiSetup) =>
  `${workQuery(work)}&play=${human}.${level}&back=workshop`;
export function parsePlay(
  query: URLSearchParams,
  work: Work | null,
): AiSetup | null {
  const play = parseAiLaunch('#play=' + (query.get('play') ?? ''));
  return play && work && (hasGoal(work) ? workSetup(work, play) : play);
}

/** Whether a finished game reached the goal: to hold a draw, a win is as good. */
export const goalReached = (
  { goal, position }: OwnEndgame,
  result: Result | null,
) =>
  !!result &&
  (result.winner === position.turn ||
    (goal === 'draw' && result.winner === 'draw'));
