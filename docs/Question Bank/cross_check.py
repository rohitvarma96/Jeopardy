#!/usr/bin/env python3
"""Cross-category overlap check for the question banks.

Finds questions in DIFFERENT categories that test the same fact: the same correct answer with at
least --min share of key words in common (default 0.3), or identical wording. validate_bank.py only
checks inside one file; run this over the whole folder after any bank changes.

    python cross_check.py v2
    python cross_check.py v2 --min 0.4

Every *.jsonl directly in the folder is included, so new categories are checked automatically.
Pairs checked by hand and kept (NOT_DUPLICATES) are left out. Exit code 1 if any other pair is found.
validate_bank.py runs the same check for the files it validates, against the other banks.
"""
import argparse, collections, glob, itertools, json, os, re, sys

STOP = set("""a an the of in on at to for by with from and or is was were are which what who whom whose
when where how many much did does do this that these those it its as be been first called name named
known give given film films series one two after before into than most famous""".split())


# Same answer, different fact: checked by hand, both copies stay (OVERLAP_CHECKLIST.md, "Checked, not duplicates").
NOT_DUPLICATES = {frozenset(pair) for pair in [
    ("ART-L002-Q013", "GEO-L002-Q020"),  # St Basil's Cathedral / the Kremlin -> Moscow
    ("GEO-L019-Q017", "HIS-L002-Q025"),  # Ishtar Gate / Hanging Gardens -> Babylon
    ("ART-L041-Q013", "LIT-L040-Q027"),  # the Coatlicue statue / mother of Huitzilopochtli -> Coatlicue
]}


DEFAULT_MIN = 0.3


def words(text):
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 2}


def norm(text):
    return re.sub(r"[^a-z0-9]", "", text.lower())


def banks(folder):
    return sorted(glob.glob(os.path.join(folder, "*.jsonl")))


def load(folder):
    return load_files(banks(folder))


def load_files(paths):
    rows = []
    for path in paths:
        for line in open(path, encoding="utf-8-sig"):
            if not line.strip():
                continue
            try:
                q = json.loads(line)
                answer = next(o["text"] for o in q["options"] if o["id"] == q["correct_option"])
            except (ValueError, KeyError, TypeError, StopIteration):
                continue  # malformed: validate_bank.py reports it
            rows.append(dict(id=q["id"], cat=q["category"], level=q["level"], q=q["question"], a=answer,
                             w=words(q["question"]), na=norm(answer), nq=norm(q["question"])))
    return rows


def pairs(rows, minimum, only=None):
    """Cross-category pairs among `rows`; with `only` (a set of ids), just the pairs touching one of them."""
    seen, found = set(), []

    def add(a, b, sim):
        key = tuple(sorted((a["id"], b["id"])))
        if only is not None and a["id"] not in only and b["id"] not in only:
            return
        if frozenset(key) in NOT_DUPLICATES:
            return
        if key not in seen:
            seen.add(key)
            found.append((sim, a, b))

    by_text, by_answer = collections.defaultdict(list), collections.defaultdict(list)
    for r in rows:
        by_text[r["nq"]].append(r)
        by_answer[r["na"]].append(r)
    for items in by_text.values():
        for a, b in itertools.combinations(items, 2):
            if a["cat"] != b["cat"]:
                add(a, b, 1.0)
    for items in by_answer.values():
        for a, b in itertools.combinations(items, 2):
            if a["cat"] != b["cat"]:
                union = a["w"] | b["w"]
                sim = len(a["w"] & b["w"]) / len(union) if union else 0
                if sim >= minimum:
                    add(a, b, round(sim, 2))
    return sorted(found, key=lambda f: (sorted((f[1]["cat"], f[2]["cat"])), -f[0]))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder")
    ap.add_argument("--min", type=float, default=DEFAULT_MIN, help="key-word overlap needed when answers match")
    args = ap.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")  # the Windows console otherwise fails on letters such as "ō"
    rows = load(args.folder)
    found = pairs(rows, args.min)
    for sim, a, b in found:
        print(f"{sim:.2f}  {a['id']} ({a['cat']}) {a['q']} -> {a['a']}")
        print(f"      {b['id']} ({b['cat']}) {b['q']} -> {b['a']}")
    counts = collections.Counter(" + ".join(sorted((a["cat"], b["cat"]))) for _, a, b in found)
    print(f"\n{len(rows)} questions, {len(found)} cross-category pairs ({len(NOT_DUPLICATES)} checked by hand not counted)")
    for combo, n in counts.most_common():
        print(f"  {combo}: {n}")
    sys.exit(1 if found else 0)


if __name__ == "__main__":
    main()
