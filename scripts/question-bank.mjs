#!/usr/bin/env node
/**
 * Turns the question banks (docs/Question Bank/v2/*.jsonl) into what the app and server use.
 * Rules: docs/GAME_SCORING_AND_LEVELLING.md.
 *
 *   node scripts/question-bank.mjs practice   -> src/data/questions/practice.json (ships in the app)
 *   node scripts/question-bank.mjs sql        -> server/.generated/questions.sql (online bank, for D1)
 *
 * Practice takes PRACTICE_PER_LEVEL questions from every level the ramp uses, per category, chosen by
 * a hash of the id (stable, no subtopic bias). Those questions are never asked online, so the app
 * bundle holds no answers to online questions. Everything else, plus the Space and Technology
 * samples, goes into the SQL import as online questions; the practice questions go in too, switched
 * off (`active = 0`, source `practice`), only so a player can report one. Re-importing is safe: rows
 * are upserted by id, and rows the new import no longer contains are deactivated (never deleted:
 * seen-question history and reports point at them).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BANK_DIR = path.join(root, 'docs', 'Question Bank', 'v2');
const PRACTICE_FILE = path.join(root, 'src', 'data', 'questions', 'practice.json');
const SAMPLES_FILE = path.join(root, 'src', 'data', 'questions', 'samples.json');
const SQL_FILE = path.join(root, 'server', '.generated', 'questions.sql');

/** Bank files and the app's category ids. Space and Technology have no bank yet (samples only). */
const BANKS = [
  { file: 'science.jsonl', category: 'Science', id: 'science' },
  { file: 'sports.jsonl', category: 'Sports', id: 'sports' },
  { file: 'history.jsonl', category: 'History', id: 'history' },
  { file: 'movies_tv.jsonl', category: 'Movies & TV', id: 'movies-tv' },
  { file: 'geography.jsonl', category: 'Geography', id: 'geography' },
  { file: 'music.jsonl', category: 'Music', id: 'music' },
  { file: 'literature.jsonl', category: 'Literature', id: 'literature' },
  { file: 'art.jsonl', category: 'Art & Architecture', id: 'art' },
];
/** Practice covers the levels normal matches use (QUESTION_RAMP in src/game/battle/questions.ts). */
const PRACTICE_LEVELS = { from: 1, to: 40 };
const PRACTICE_PER_LEVEL = 2;
const ROWS_PER_INSERT = 50;

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Every bank question in the app's shape: { id, categoryId, level, prompt, answer, incorrect }. */
function loadBank() {
  const questions = [];
  const ids = new Set();
  for (const bank of BANKS) {
    const file = path.join(BANK_DIR, bank.file);
    if (!fs.existsSync(file)) fail(`Missing bank file: ${file}`);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.trim());
    lines.forEach((line, index) => {
      const where = `${bank.file}:${index + 1}`;
      let row;
      try { row = JSON.parse(line); } catch { fail(`${where}: not valid JSON`); }
      if (row.category !== bank.category) fail(`${where}: category "${row.category}", expected "${bank.category}"`);
      if (!Number.isInteger(row.level) || row.level < 1 || row.level > 50) fail(`${where}: level must be 1-50`);
      if (!Array.isArray(row.options) || row.options.length !== 4) fail(`${where}: needs 4 options`);
      const correct = row.options.find((option) => option.id === row.correct_option);
      if (!correct) fail(`${where}: correct_option "${row.correct_option}" is not an option`);
      const incorrect = row.options.filter((option) => option !== correct).map((option) => option.text);
      if (new Set([correct.text, ...incorrect]).size !== 4) fail(`${where}: options must be distinct`);
      if (ids.has(row.id)) fail(`${where}: duplicate id ${row.id}`);
      ids.add(row.id);
      questions.push({ id: row.id, categoryId: bank.id, level: row.level, prompt: row.question, answer: correct.text, incorrect });
    });
  }
  return questions;
}

function practiceSet(bank) {
  const groups = new Map();
  for (const question of bank) {
    if (question.level < PRACTICE_LEVELS.from || question.level > PRACTICE_LEVELS.to) continue;
    const key = `${question.categoryId}|${question.level}`;
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  const chosen = [];
  for (const group of groups.values()) {
    chosen.push(...[...group].sort((a, b) => fnv1a(a.id) - fnv1a(b.id) || a.id.localeCompare(b.id)).slice(0, PRACTICE_PER_LEVEL));
  }
  return chosen.sort((a, b) => a.categoryId.localeCompare(b.categoryId) || a.level - b.level || a.id.localeCompare(b.id));
}

const sql = (value) => (typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`);

function writePractice() {
  const practice = practiceSet(loadBank());
  fs.mkdirSync(path.dirname(PRACTICE_FILE), { recursive: true });
  fs.writeFileSync(PRACTICE_FILE, `[\n${practice.map((question) => `  ${JSON.stringify(question)}`).join(',\n')}\n]\n`);
  const perCategory = {};
  for (const question of practice) perCategory[question.categoryId] = (perCategory[question.categoryId] ?? 0) + 1;
  console.log(`Wrote ${practice.length} practice questions to ${path.relative(root, PRACTICE_FILE)}`, perCategory);
}

function writeSql() {
  const bank = loadBank();
  const practice = new Set(practiceSet(bank).map((question) => question.id));
  const committed = JSON.parse(fs.existsSync(PRACTICE_FILE) ? fs.readFileSync(PRACTICE_FILE, 'utf8') : '[]').map((question) => question.id);
  if (committed.length !== practice.size || committed.some((id) => !practice.has(id))) {
    fail('src/data/questions/practice.json is out of date: run `node scripts/question-bank.mjs practice` first.');
  }
  const samples = JSON.parse(fs.readFileSync(SAMPLES_FILE, 'utf8'));
  const online = [
    ...bank.filter((question) => !practice.has(question.id)).map((question) => ({ ...question, source: 'bank-v2', active: 1 })),
    ...samples.map((question) => ({ ...question, source: 'sample', active: 1 })),
  ];
  // Practice questions go in switched off: online matches never ask them, but a player can report one.
  const offline = bank.filter((question) => practice.has(question.id)).map((question) => ({ ...question, source: 'practice', active: 0 }));
  const rowsToWrite = [...online, ...offline];
  const batch = `import-${new Date().toISOString()}`;
  const now = Date.now();
  const lines = [
    `-- Generated by scripts/question-bank.mjs on ${new Date().toISOString()}. Do not edit.`,
    `-- ${online.length} online questions, plus ${offline.length} practice questions kept switched off (for reports).`,
  ];
  for (let from = 0; from < rowsToWrite.length; from += ROWS_PER_INSERT) {
    const rows = rowsToWrite.slice(from, from + ROWS_PER_INSERT).map((question) => `(${[
      question.id, question.categoryId, question.level, question.prompt, question.answer, JSON.stringify(question.incorrect),
      question.source, batch, question.active, now,
    ].map(sql).join(', ')})`);
    lines.push(`INSERT INTO questions (id, category_id, level, prompt, answer, incorrect, source, batch, active, created_at) VALUES\n${rows.join(',\n')}\n`
      + 'ON CONFLICT(id) DO UPDATE SET category_id = excluded.category_id, level = excluded.level, prompt = excluded.prompt, '
      + 'answer = excluded.answer, incorrect = excluded.incorrect, source = excluded.source, batch = excluded.batch, active = excluded.active, '
      + 'version = questions.version + (questions.prompt <> excluded.prompt OR questions.answer <> excluded.answer OR questions.incorrect <> excluded.incorrect);');
  }
  lines.push(`UPDATE questions SET active = 0 WHERE batch <> ${sql(batch)};`);
  fs.mkdirSync(path.dirname(SQL_FILE), { recursive: true });
  fs.writeFileSync(SQL_FILE, `${lines.join('\n')}\n`);
  const perCategory = {};
  for (const question of online) perCategory[question.categoryId] = (perCategory[question.categoryId] ?? 0) + 1;
  console.log(`Wrote ${online.length} online questions and ${offline.length} switched-off practice questions to ${path.relative(root, SQL_FILE)}`, perCategory);
}

const command = process.argv[2];
if (command === 'practice') writePractice();
else if (command === 'sql') writeSql();
else fail('Usage: node scripts/question-bank.mjs practice|sql');
