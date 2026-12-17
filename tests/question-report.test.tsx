import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import Result from '../app/battle/result';
import { useBattleStore } from '../src/features/battle/store';
import { askedInBattle, noteAsked } from '../src/features/questions/asked';
import { BATTLE_RULES, selectBattleView, type QuestionView } from '../src/game/battle';
import { ApiRequestError } from '../src/services/api';
import { reportQuestion } from '../src/services/questions';
import { usePlayerStore } from '../src/store/player-store';
import { manualBattle, ok } from './battle/continuous-fixtures';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn(), navigate: jest.fn(), dismissAll: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    get router() { return mockRouter; }, Stack: { Screen: () => null }, useRouter: () => mockRouter,
    useLocalSearchParams: () => ({}),
    useFocusEffect: function useFocusEffect(callback: () => void | (() => void)) { useEffect(callback, [callback]); },
  };
});
jest.mock('../src/services/questions', () => ({
  ...jest.requireActual<typeof import('../src/services/questions')>('../src/services/questions'),
  reportQuestion: jest.fn(),
}));
const report = reportQuestion as jest.MockedFunction<typeof reportQuestion>;

afterEach(() => {
  useBattleStore.getState().reset();
  jest.clearAllMocks();
});

/** A Practice match that ended after two answers (the player then forfeited). */
function playedPractice() {
  let battle = manualBattle({ matchId: 'report-practice' });
  let at = 0;
  for (let answered = 0; answered < 2; answered++) {
    const turn = battle.cursors.player.turn;
    at += 1_000;
    battle = ok(battle, { type: 'answer', side: 'player', questionKey: turn.key, optionIndex: turn.question.correctIndex, atMs: at });
    at += BATTLE_RULES.nextQuestionDelayMs;
    battle = ok(battle, { type: 'tick', atMs: at });
  }
  return ok(battle, { type: 'forfeit', side: 'player', atMs: at + 1 });
}

describe('the questions a match asked', () => {
  test('the battle view names the bank question, so it can be reported', () => {
    const battle = manualBattle();
    expect(selectBattleView(battle, 0, 'player').question?.questionId).toBe(battle.questions[0].id);
  });

  test('a live match notes each question once and fills in its answer when shown', () => {
    const view = (correctIndex: number | null) => ({
      key: 'q1', questionId: 'SCI-L001-Q001', number: 1, categoryId: 'science', prompt: 'Which planet is red?', correctIndex,
      options: [{ text: 'Venus' }, { text: 'Mars' }],
    }) as unknown as QuestionView;
    const first = noteAsked([], view(null));
    expect(first).toEqual([{ questionId: 'SCI-L001-Q001', number: 1, categoryId: 'science', prompt: 'Which planet is red?', answer: null }]);
    expect(noteAsked(first, view(null))).toBe(first);
    expect(noteAsked(first, view(1))[0].answer).toBe('Mars');
    // A server from before question ids were sent: nothing to report.
    expect(noteAsked([], { ...view(1), questionId: undefined })).toEqual([]);
  });

  test('Practice lists the questions the player reached, with their answers', () => {
    const battle = playedPractice();
    const asked = askedInBattle(battle);
    expect(asked.map((question) => question.questionId)).toEqual(battle.questions.slice(0, battle.cursors.player.index + 1).map((question) => question.id));
    expect(asked[0]).toEqual(expect.objectContaining({ number: 1, answer: battle.questions[0].answer, prompt: battle.questions[0].prompt }));
  });
});

describe('Report a question, on the result screen', () => {
  async function openResult() {
    await usePlayerStore.getState().hydrate();
    const battle = playedPractice();
    useBattleStore.setState({ battle, nowMs: 20_000, arrivals: {}, error: null });
    await render(<Result />);
    await fireEvent.press(screen.getByRole('button', { name: 'Report a question' }));
    return battle;
  }

  test('pick a question, say what is wrong, add a note, send', async () => {
    report.mockResolvedValue({ reported: true });
    const battle = await openResult();
    const first = battle.questions[0];
    await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^Question 1, .*${first.prompt.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }));
    expect(screen.getByText(`Answer given as right: ${first.answer}`)).toBeTruthy();
    const send = screen.getByRole('button', { name: 'Send report' });
    expect(send.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'More than one answer is right' }));
    await fireEvent.changeText(screen.getByLabelText('Note (optional)'), 'Option C is also right.');
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Send report' })); });
    expect(report).toHaveBeenCalledWith(first.id, 'two-right-answers', 'Option C is also right.');
    expect(screen.getByText('Thanks. We will check this question.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Report another' }));
    expect(screen.getByRole('button', { name: /^Question 1, .*\. Reported$/ })).toBeTruthy();
  });

  test("the server's refusal is shown, and the report can be sent again", async () => {
    report.mockRejectedValueOnce(new ApiRequestError(429, 'too-many-reports', 'Thanks for all the reports. Try again tomorrow.'));
    report.mockResolvedValueOnce({ reported: true });
    await openResult();
    await fireEvent.press(screen.getByRole('button', { name: /^Question 2, / }));
    await fireEvent.press(screen.getByRole('radio', { name: 'The answer is wrong' }));
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Send report' })); });
    expect(screen.getByText('Thanks for all the reports. Try again tomorrow.')).toBeTruthy();
    await act(async () => { fireEvent.press(screen.getByRole('button', { name: 'Send report' })); });
    expect(report).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Thanks. We will check this question.')).toBeTruthy();
  });
});
