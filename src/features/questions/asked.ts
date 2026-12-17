import type { BattleState, QuestionView, Side } from '../../game/battle';
import type { CategoryId } from '../../game/types/match';

/** A question the player was asked in the match just played, as "Report a question" lists it. */
export type AskedQuestion = {
  questionId: string;
  /** 1-based position in the match. */
  number: number;
  categoryId: CategoryId;
  prompt: string;
  /** The correct option's text, once the match showed it (online, only after the player answered). */
  answer: string | null;
};

/** Notes the question in a live match's view: added the first time, its answer filled in once shown. */
export function noteAsked(asked: readonly AskedQuestion[], view: QuestionView | null | undefined): readonly AskedQuestion[] {
  if (!view?.questionId) return asked;
  const answer = view.correctIndex === null ? null : view.options[view.correctIndex]?.text ?? null;
  const at = asked.findIndex((question) => question.questionId === view.questionId);
  if (at === -1) return [...asked, { questionId: view.questionId, number: view.number, categoryId: view.categoryId, prompt: view.prompt, answer }];
  if (answer === null || asked[at].answer !== null) return asked;
  return asked.map((question, index) => (index === at ? { ...question, answer } : question));
}

/** The questions a side reached in an on-device battle (Practice), with their answers. */
export function askedInBattle(battle: BattleState | null, side: Side = 'player'): AskedQuestion[] {
  if (!battle) return [];
  const reached = Math.min(battle.cursors[side].index + 1, battle.questions.length);
  return battle.questions.slice(0, reached).map((question, index) => ({
    questionId: question.id, number: index + 1, categoryId: question.categoryId, prompt: question.prompt, answer: question.answer,
  }));
}
