import { apiRequest } from './api';

/** Why a question is reported: the same list as the server's REPORT_REASONS (server/src/questions/reports.ts). */
export const REPORT_REASONS = [
  { id: 'wrong-answer', label: 'The answer is wrong' },
  { id: 'two-right-answers', label: 'More than one answer is right' },
  { id: 'out-of-date', label: 'It is out of date' },
  { id: 'unclear', label: 'Unclear or a typo' },
  { id: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];
export const REPORT_NOTE_MAX = 280;

/** Reports a question. Reporting the same question again replaces the earlier report. */
export const reportQuestion = (questionId: string, reason: ReportReason, note?: string) =>
  apiRequest<{ reported: true }>(`/v1/questions/${encodeURIComponent(questionId)}/report`, {
    method: 'POST', body: { reason, note: note?.trim() ? note.trim().slice(0, REPORT_NOTE_MAX) : undefined },
  });
