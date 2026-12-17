#!/usr/bin/env python3
"""Check a trivia question bank (JSONL) or its fact plan (TSV) for the problems a reviewer would catch.

Usage (from the repo root; quote paths, globs are expanded by this script):
  python "docs/Question Bank/validate_bank.py" FILE [FILE ...]              full bank: levels 1-50, 30 each
  python "docs/Question Bank/validate_bank.py" --partial FILE [FILE ...]    work in progress: only the levels present
  python "docs/Question Bank/validate_bank.py" --plan [--partial] FILE ...   plan lines: level<TAB>subtopic<TAB>answer<TAB>fact

Several files are checked together as one bank, so duplicates across files are found.

The bank is also compared with every other category's bank (*.jsonl) in the same folder: the same
fact in two categories is an error (cross_check.py's rules). Facts asked the other way round in
another category ("Which amphitheatre is in Rome?" / "Where is the Colosseum?") are only counted
(listed with --reversed): matches never put such a pair together, so they need no rewrite. For work
files outside v2/, name the folder of finished banks:
  python "docs/Question Bank/validate_bank.py" --partial --against "docs/Question Bank/v2" FILE ...
  --no-cross skips the comparison.

Exit code 0 = no errors (warnings may remain), 1 = errors.
"""
import argparse
import collections
import glob
import json
import os
import re
import sys

import cross_check  # beside this script

TIERS = ['Novice', 'Beginner', 'Apprentice', 'Intermediate', 'Skilled',
         'Advanced', 'Expert', 'Master', 'Grandmaster', 'Legend']
CATEGORY_BY_PREFIX = {'SCI': 'Science', 'HIS': 'History', 'SPT': 'Sports', 'MTV': 'Movies & TV',
                      'GEO': 'Geography', 'LIT': 'Literature', 'MUS': 'Music',
                      'FOD': 'Food & Drink', 'ART': 'Art & Architecture'}
LEVELS = 50
PER_LEVEL = 30
LETTERS = ['A', 'B', 'C', 'D']

# Template phrasing from the first version of the bank. Any of these means a question was padded, not written.
BANNED = [
    r'which historical subject is associated',
    r'^identify the correct answer',
    r'^choose the (correct|historical) answer',
    r'which value or term',
    r'what is the accepted answer',
    r'a player or official in',
    r'in the rules or terminology of',
    r'^test your .{0,30}knowledge',
    r'select the correct value or term',
    r'^which option (matches|completes)',
    r'^what would you call',
    r'^what is known as',
    r'^which term describes this',
    r'^in science,',
    r'which rule, term, value, or item',
    r'answer corresponds to this description',
    r'(released|premiere)\?',
    r'name of the feature for which',
    r'primarily found or what is it associated with',
    r'body structure or function',
    r'name of the process or material in which',
    r'name for the effect or principle in which',
    r'(principle or phenomenon|term or object|chemistry term) is described as',
    r'what is the correct .{0,30} term or value for',
]
BANNED_RE = [re.compile(p, re.I) for p in BANNED]

STOP = set('''a an the of in on at to for from by with as and or is was are were be been it its this that these those
which what who whom whose where when why how many much did does do has have had into than then not no
name called known term word one first'''.split())


def norm(s):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9]+', ' ', s.lower())).strip()


def tokens(s):
    return {t for t in norm(s).split() if t not in STOP and len(t) > 1}


def jaccard(a, b):
    return len(a & b) / len(a | b) if a and b else 0.0


def has_phrase(text, phrase):
    return bool(phrase) and f' {phrase} ' in f' {text} '


def is_numeric(s):
    return bool(re.match(r'^\d', norm(s)))


def expand(paths):
    out = []
    for p in paths:
        hits = sorted(glob.glob(p)) if any(c in p for c in '*?[') else [p]
        if not hits:
            sys.exit(f'No files match: {p}')
        out.extend(hits)
    return out


class Report:
    def __init__(self):
        self.errors, self.warnings, self.info = [], [], []

    def show(self, limit_err=250, limit_warn=150):
        print(f'ERRORS: {len(self.errors)}')
        for e in self.errors[:limit_err]:
            print('  ' + e)
        if len(self.errors) > limit_err:
            print(f'  ... and {len(self.errors) - limit_err} more')
        print(f'WARNINGS: {len(self.warnings)}')
        for w in self.warnings[:limit_warn]:
            print('  ' + w)
        if len(self.warnings) > limit_warn:
            print(f'  ... and {len(self.warnings) - limit_warn} more')
        print('SUMMARY:')
        for i in self.info:
            print('  ' + i)


def check_counts(levels_seen, partial, rep, what):
    expected = set(range(1, LEVELS + 1))
    if not partial:
        missing = sorted(expected - set(levels_seen))
        if missing:
            rep.errors.append(f'missing levels: {missing}')
    for lv, n in sorted(levels_seen.items()):
        if n != PER_LEVEL:
            rep.errors.append(f'level {lv}: {n} {what}, expected {PER_LEVEL}')


# ----------------------------------------------------------------------------------------------- bank
def check_bank(paths, partial, rep):
    rows = []
    for p in paths:
        with open(p, encoding='utf-8-sig') as fh:
            for n, line in enumerate(fh, 1):
                if not line.strip():
                    continue
                where = f'{os.path.basename(p)}:{n}'
                try:
                    r = json.loads(line)
                except json.JSONDecodeError as e:
                    rep.errors.append(f'{where}: invalid JSON ({e.msg})')
                    continue
                if not isinstance(r, dict):
                    rep.errors.append(f'{where}: line is not a JSON object')
                    continue
                r['_where'] = where
                rows.append(r)

    schema = {'id': str, 'category': str, 'level': int, 'difficulty': str, 'question': str,
              'options': list, 'correct_option': str, 'points': int}
    good = []
    for r in rows:
        tag = f"{r.get('id', r['_where'])}"
        bad = False
        for k, t in schema.items():
            if k not in r or not isinstance(r[k], t) or isinstance(r[k], bool):
                rep.errors.append(f'{tag}: field "{k}" missing or not {t.__name__}')
                bad = True
        extra = set(r) - set(schema) - {'_where'}
        if extra:
            rep.warnings.append(f'{tag}: unexpected fields {sorted(extra)}')
        if bad:
            continue
        m = re.fullmatch(r'(' + '|'.join(CATEGORY_BY_PREFIX) + r')-L(\d{3})-Q(\d{3})', r['id'])
        if not m:
            rep.errors.append(f'{tag}: id must look like SCI-L001-Q001')
            continue
        prefix, lv, qn = m.group(1), int(m.group(2)), int(m.group(3))
        if lv != r['level']:
            rep.errors.append(f'{tag}: id says level {lv} but "level" is {r["level"]}')
        if not 1 <= qn <= PER_LEVEL:
            rep.errors.append(f'{tag}: question number must be 001-030')
        if r['category'] != CATEGORY_BY_PREFIX[prefix]:
            rep.errors.append(f'{tag}: category must be "{CATEGORY_BY_PREFIX[prefix]}" for prefix {prefix}')
        if not 1 <= r['level'] <= LEVELS:
            rep.errors.append(f'{tag}: level must be 1-{LEVELS}')
            continue
        tier = TIERS[(r['level'] - 1) // 5]
        if r['difficulty'] != tier:
            rep.errors.append(f'{tag}: level {r["level"]} must have difficulty "{tier}"')
        if r['points'] != r['level'] * 100:
            rep.errors.append(f'{tag}: points must be {r["level"] * 100}')
        opts = r['options']
        if len(opts) != 4 or not all(isinstance(o, dict) for o in opts) \
                or [o.get('id') for o in opts] != LETTERS \
                or not all(isinstance(o.get('text'), str) and o['text'].strip() for o in opts):
            rep.errors.append(f'{tag}: options must be exactly 4 objects with ids A-D and non-empty text')
            continue
        if r['correct_option'] not in LETTERS:
            rep.errors.append(f'{tag}: correct_option must be A, B, C or D')
            continue
        texts = [o['text'] for o in opts]
        if len({norm(t) for t in texts}) != 4:
            rep.errors.append(f'{tag}: two options are the same: {texts}')
        q = r['question'].strip()
        if '??' in q or not q.endswith('?'):
            rep.errors.append(f'{tag}: question must end with a single "?": {q[:90]}')
        for rx in BANNED_RE:
            if rx.search(q):
                rep.errors.append(f'{tag}: template phrasing "{rx.pattern}": {q[:90]}')
                break
        if any(norm(t) in ('all of the above', 'none of the above', 'both a and b') for t in texts):
            rep.errors.append(f'{tag}: "all/none of the above" style options are not allowed')
        ans = texts[LETTERS.index(r['correct_option'])]
        if len(norm(ans)) > 3 and has_phrase(norm(q), norm(ans)):
            rep.errors.append(f'{tag}: the answer "{ans}" appears in the question')
        if len(q) > 200:
            rep.warnings.append(f'{tag}: question is {len(q)} characters (aim for under 200 on a phone)')
        for t in texts:
            if len(t) > 60:
                rep.warnings.append(f'{tag}: option is {len(t)} characters (aim for under 60): {t[:60]}')
        r['_ans'] = ans
        r['_texts'] = texts
        good.append(r)

    # ids and counts
    ids = collections.Counter(r['id'] for r in good)
    for i, c in ids.items():
        if c > 1:
            rep.errors.append(f'{i}: id used {c} times')
    cats = collections.Counter(r['category'] for r in good)
    if len(cats) > 1:
        rep.errors.append(f'more than one category in this bank: {dict(cats)}')
    check_counts(collections.Counter(r['level'] for r in good), partial, rep, 'questions')

    # answer-letter balance per level
    by_level = collections.defaultdict(list)
    for r in good:
        by_level[r['level']].append(r)
    for lv, rs in sorted(by_level.items()):
        c = collections.Counter(r['correct_option'] for r in rs)
        if len(rs) == PER_LEVEL and any(not 5 <= c.get(L, 0) <= 10 for L in LETTERS):
            rep.errors.append(f'level {lv}: correct letters unbalanced {dict(sorted(c.items()))} (aim for 7-8 each)')

    # exact duplicates
    seen = collections.defaultdict(list)
    for r in good:
        seen[norm(r['question'])].append(r['id'])
    for q, idl in seen.items():
        if len(idl) > 1:
            rep.errors.append(f'same question text: {", ".join(idl)}')

    # same fact asked again: same answer and similar wording
    by_ans = collections.defaultdict(list)
    for r in good:
        by_ans[norm(r['_ans'])].append(r)
    tok = {r['id']: tokens(r['question']) for r in good}
    for a, rs in by_ans.items():
        for i in range(len(rs)):
            for j in range(i + 1, len(rs)):
                x, y = rs[i], rs[j]
                if norm(x['question']) != norm(y['question']) and jaccard(tok[x['id']], tok[y['id']]) >= 0.6:
                    rep.warnings.append(f'possible same fact: {x["id"]} / {y["id"]} -> "{x["_ans"]}" | {x["question"][:70]} | {y["question"][:70]}')

    # same fact reversed: each question's answer appears in the other's question
    index = collections.defaultdict(list)
    for r in good:
        index[norm(r['_ans'])].append(r)
    reported = set()
    for r in good:
        words = norm(r['question']).split()
        grams = {' '.join(words[i:i + n]) for n in range(1, 9) for i in range(len(words) - n + 1)}
        for g in grams:
            for other in index.get(g, ()):
                if other['id'] == r['id']:
                    continue
                if has_phrase(norm(other['question']), norm(r['_ans'])):
                    pair = tuple(sorted((r['id'], other['id'])))
                    if pair not in reported:
                        reported.add(pair)
                        rep.warnings.append(f'possible reversed fact: {pair[0]} / {pair[1]} | {r["question"][:60]} -> {r["_ans"]} | {other["question"][:60]} -> {other["_ans"]}')

    # one answer used too often
    ac = collections.Counter(norm(r['_ans']) for r in good if not is_numeric(r['_ans']))
    for a, c in ac.most_common():
        if c <= 3:
            break
        rep.warnings.append(f'answer "{a}" is correct {c} times (max 3, and only for clearly different facts)')

    # giveaway: correct option is the single longest
    n = len(good) or 1
    longest = sum(1 for r in good if len(r['_ans']) == max(len(t) for t in r['_texts'])
                  and sum(1 for t in r['_texts'] if len(t) == len(r['_ans'])) == 1)
    share = longest / n
    if share > 0.40:
        rep.errors.append(f'correct option is the longest in {share:.0%} of questions (keep under 35%)')
    elif share > 0.35:
        rep.warnings.append(f'correct option is the longest in {share:.0%} of questions (keep under 35%)')

    # year answers and repeated openings
    years = sum(1 for r in good if re.fullmatch(r'\d{4}', r['_ans'].strip()))
    if years / n > 0.15:
        rep.warnings.append(f'{years / n:.0%} of answers are years (keep under 15%)')
    openings = collections.Counter(' '.join(norm(r['question']).split()[:4]) for r in good)
    for o, c in openings.most_common(10):
        if c / n > 0.05 and c >= 10:
            rep.warnings.append(f'{c} questions ({c / n:.0%}) start with "{o}" - vary the phrasing')

    letters = collections.Counter(r['correct_option'] for r in good)
    rep.info += [
        f'files: {len(paths)}, questions read: {len(rows)}, valid: {len(good)}',
        f'levels present: {len(by_level)}  ({min(by_level) if by_level else "-"}-{max(by_level) if by_level else "-"})',
        f'distinct correct answers: {len(by_ans)}',
        f'correct letters: {dict(sorted(letters.items()))}',
        f'correct option is the single longest: {share:.0%}',
        f'year answers: {years / n:.0%}',
        'most common openings: ' + '; '.join(f'"{o}" x{c}' for o, c in openings.most_common(5)),
    ]


# ------------------------------------------------------------------------------------ other categories
def check_other_banks(paths, against, rep, list_reversed=False):
    """The same fact in another category's bank. Pairs checked by hand (cross_check.NOT_DUPLICATES) pass."""
    mine = {os.path.realpath(p) for p in paths}
    folders = against or sorted({os.path.dirname(os.path.abspath(p)) for p in paths})
    others = sorted({p for f in folders for p in cross_check.banks(f) if os.path.realpath(p) not in mine})
    own = cross_check.load_files(paths)
    theirs = cross_check.load_files(others)
    own_ids = {r['id'] for r in own}
    for _, a, b in cross_check.pairs(own + theirs, cross_check.DEFAULT_MIN, only=own_ids):
        x, y = (a, b) if a['id'] in own_ids else (b, a)
        if y['id'] in own_ids:
            continue  # two of this bank's own files: the checks above cover it
        rep.errors.append(f'same fact in {y["cat"]}: {x["id"]} / {y["id"]} -> "{x["a"]}" | {x["q"][:60]} | {y["q"][:60]}')

    # asked the other way round: each question's answer appears in the other's question
    by_answer = collections.defaultdict(list)
    for r in theirs:
        by_answer[norm(r['a'])].append(r)
    reported = set()
    for r in own:
        words = norm(r['q']).split()
        grams = {' '.join(words[i:i + n]) for n in range(1, 9) for i in range(len(words) - n + 1)}
        for g in grams:
            for o in by_answer.get(g, ()):
                pair = frozenset((r['id'], o['id']))
                if o['cat'] == r['cat'] or pair in reported or pair in cross_check.NOT_DUPLICATES:
                    continue
                if len(norm(r['a'])) > 3 and has_phrase(norm(o['q']), norm(r['a'])):
                    reported.add(pair)
                    if list_reversed:
                        print(f'reversed in {o["cat"]}: {r["id"]} / {o["id"]} | {r["q"][:60]} -> {r["a"]} | {o["q"][:60]} -> {o["a"]}')
    rep.info.append(f'other banks compared: {len(others)} files, {len(theirs)} questions'
                    + ('' if others else ' (none found: use --against FOLDER)'))
    rep.info.append(f'facts asked the other way round in another category: {len(reported)} (kept apart in a match; --reversed lists them)')


# ----------------------------------------------------------------------------------------------- plan
def check_plan(paths, partial, rep):
    items = []
    for p in paths:
        with open(p, encoding='utf-8-sig') as fh:
            for n, line in enumerate(fh, 1):
                line = line.rstrip('\r\n')
                if not line.strip() or line.lstrip().startswith('#'):
                    continue
                where = f'{os.path.basename(p)}:{n}'
                parts = line.split('\t')
                if len(parts) < 4:
                    rep.errors.append(f'{where}: need 4 tab-separated fields (level, subtopic, answer, fact)')
                    continue
                lv, sub, ans, fact = parts[0].strip(), parts[1].strip(), parts[2].strip(), '\t'.join(parts[3:]).strip()
                if not lv.isdigit() or not 1 <= int(lv) <= LEVELS:
                    rep.errors.append(f'{where}: level must be 1-{LEVELS}')
                    continue
                if not (sub and ans and fact):
                    rep.errors.append(f'{where}: empty field')
                    continue
                items.append({'where': where, 'level': int(lv), 'sub': sub, 'ans': ans, 'fact': fact})

    check_counts(collections.Counter(i['level'] for i in items), partial, rep, 'plan lines')
    seen = collections.defaultdict(list)
    for i in items:
        seen[norm(i['fact'])].append(i['where'])
    for f, w in seen.items():
        if len(w) > 1:
            rep.errors.append(f'same fact planned twice: {", ".join(w)}')
    by_ans = collections.defaultdict(list)
    for i in items:
        by_ans[norm(i['ans'])].append(i)
    for a, its in by_ans.items():
        for x in range(len(its)):
            for y in range(x + 1, len(its)):
                if jaccard(tokens(its[x]['fact']), tokens(its[y]['fact'])) >= 0.6:
                    rep.warnings.append(f'possible same fact: {its[x]["where"]} / {its[y]["where"]} -> {its[x]["ans"]}')
        if len(its) > 3 and not is_numeric(its[0]['ans']):
            rep.warnings.append(f'answer "{its[0]["ans"]}" planned {len(its)} times (max 3)')

    subs = collections.Counter(i['sub'] for i in items)
    n = len(items) or 1
    rep.info.append(f'plan lines: {len(items)}, distinct answers: {len(by_ans)}')
    rep.info.append('subtopics: ' + '; '.join(f'{s} {c / n:.0%}' for s, c in subs.most_common()))
    by_level = collections.defaultdict(collections.Counter)
    for i in items:
        by_level[i['level']][i['sub']] += 1
    for lv, c in sorted(by_level.items()):
        top, cnt = c.most_common(1)[0]
        if cnt > 8:
            rep.warnings.append(f'level {lv}: {cnt} lines on "{top}" (max 8 per level)')
        if len(c) < 5 and sum(c.values()) == PER_LEVEL:
            rep.warnings.append(f'level {lv}: only {len(c)} subtopics (use at least 5)')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('files', nargs='+')
    ap.add_argument('--partial', action='store_true', help='only check the levels present')
    ap.add_argument('--plan', action='store_true', help='check plan TSV files instead of question JSONL')
    ap.add_argument('--against', action='append', metavar='FOLDER',
                    help='folder of other categories\' banks to compare with (default: the files\' own folder)')
    ap.add_argument('--no-cross', action='store_true', help='skip the comparison with other categories')
    ap.add_argument('--reversed', action='store_true', help='list facts asked the other way round in another category')
    a = ap.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    rep = Report()
    paths = expand(a.files)
    (check_plan if a.plan else check_bank)(paths, a.partial, rep)
    if not a.plan and not a.no_cross:
        check_other_banks(paths, a.against, rep, a.reversed)
    rep.show()
    print('RESULT:', 'FAIL' if rep.errors else 'PASS')
    sys.exit(1 if rep.errors else 0)


if __name__ == '__main__':
    main()
