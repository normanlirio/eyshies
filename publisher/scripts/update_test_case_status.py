#!/usr/bin/env python3
"""
Merge Playwright JSON test results into Test_Case_Documentation.xlsx.

Each Playwright spec test is annotated with a tag like @AM-001 / @AA-129 /
@AR-005 / @IM-008 (see CLAUDE.md "Test ID tag convention"). This script:

  1. Reads every Playwright `results-*.json` from a directory.
  2. Walks the suite tree, extracting (tag, status) pairs.
  3. Updates the matching row's `Staging Status` or `Dev Status` column on the
     corresponding sheet of the xlsx.
  4. Updates per-suite/per-describe-block rollup counts on the
     `Test Cases Summary` sheet.
  5. Saves to the output xlsx (or in place if --output not provided).

Usage:
  python scripts/update_test_case_status.py \
      --xlsx Test_Case_Documentation.xlsx \
      --results-dir ./results \
      --output Test_Case_Documentation_updated.xlsx

The `results-dir` is expected to contain one or more JSON files whose name
encodes the env: `results-<suite>-<env>.json` where env is `staging` or `dev`.
Files without a recognisable env suffix are skipped with a warning.
"""

import argparse
import io
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

from openpyxl import load_workbook

# Ensure unicode-safe stdout/stderr on Windows runners (default cp1252 chokes on emoji).
if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding="utf-8", errors="replace")


# Map sheet name → expected test-ID prefix.
SHEET_PREFIX = {
    "Agreement Manager": "AM-",
    "Article List": "AA-",
    "Article Report": "AR-",
    "Invoice Management": "IM-",
    "Invoice List": "IL-",
    "Journal Manager": "JM-",
}

# Status → display label used in xlsx (matched by conditional formatting rules).
PLAYWRIGHT_TO_LABEL = {
    "expected": "Passed",
    "unexpected": "Failed",
    "flaky": "Flaky",
    "skipped": "Not run",   # rendered as light grey by conditional formatting
}

# Per-env column letter on the suite sheet. staging/dev exist on every suite sheet;
# preprod/devtampere columns exist only on the Invoice List sheet (the only suite that
# runs on those envs) — harmless elsewhere since no other suite produces those results.
ENV_COLUMN = {"staging": "H", "dev": "I", "preprod": "J", "devtampere": "K"}

# Per-env (Pass, Fail, Flaky) column letters on the Summary sheet.
SUMMARY_ENV_COLS = {
    "staging": ("D", "E", "F"),
    "dev":     ("G", "H", "I"),
}

# Capture group: the bare ID (no @). Used for both spec.tags entries (which
# may or may not include the leading @) and for substring search in titles
# (Playwright sometimes appends the tag to the title in JSON output).
TAG_RE = re.compile(r"@?([A-Z]{2}-\d{3})\b")


def extract_test_ids(spec: dict) -> list[str]:
    """Pull every @<SUITE>-<NNN> tag out of a Playwright spec entry.

    Tags can live in either:
      - spec.tags (e.g. ['@AM-001']) — the canonical Playwright location.
      - The spec title (e.g. 'Validate ... @AM-001') — Playwright sometimes
        appends the tag to the title in the JSON reporter output even when
        the tag is also in spec.tags.
    Both shapes are accepted; duplicates are deduped.
    """
    ids: set[str] = set()
    for t in (spec.get("tags") or []):
        if isinstance(t, str):
            m = re.fullmatch(r"@?([A-Z]{2}-\d{3})", t.strip())
            if m:
                ids.add(m.group(1))
    title = spec.get("title", "") or ""
    for m in TAG_RE.finditer(title):
        ids.add(m.group(1))
    return sorted(ids)


def extract_results(results_path: Path) -> list[tuple[str, str]]:
    """Return list of (test_id, status_label) pairs from a Playwright JSON file."""
    with results_path.open(encoding="utf-8") as f:
        data = json.load(f)

    pairs: list[tuple[str, str]] = []

    def walk(suites):
        for s in suites:
            for spec in s.get("specs", []):
                test_ids = extract_test_ids(spec)
                if not test_ids:
                    continue

                # Aggregate the test status — Playwright reports one entry per
                # `test()` call, with `status` ∈ {expected, unexpected, flaky, skipped}.
                # If a spec has multiple tests (rare for our suite, but defensive),
                # take the worst status (Failed > Flaky > Skipped > Passed).
                statuses = [t.get("status") for t in spec.get("tests", []) if t.get("status")]
                if not statuses:
                    continue
                priority = {"unexpected": 3, "flaky": 2, "expected": 1, "skipped": 0}
                worst = max(statuses, key=lambda s: priority.get(s, 0))
                label = PLAYWRIGHT_TO_LABEL.get(worst, worst.capitalize())

                for tid in test_ids:
                    pairs.append((tid, label))
            walk(s.get("suites", []))

    walk(data.get("suites", []))
    return pairs


# Envs the pipeline may produce results for. Invoice List additionally runs on
# preprod + devtampere; those currently have no per-test xlsx column, so they're
# recognised (to avoid mis-parsing) but skipped for the xlsx — the Slack summary
# still reports their pass/fail counts.
KNOWN_ENVS = ("staging", "dev", "preprod", "devtampere")


def find_results_files(results_dir: Path) -> list[tuple[str, Path]]:
    """Return list of (env, path) for every results-*.json under results_dir.

    The env is the LAST hyphen-delimited token of the filename
    (`results-<suite>-<env>.json`), matched exactly — NOT a substring test, since
    'devtampere' contains 'dev' and would otherwise be misfiled as the dev env.
    """
    matches: list[tuple[str, Path]] = []
    for p in results_dir.rglob("*.json"):
        stem = p.stem.lower()  # e.g. 'results-invoice-list-devtampere'
        env = stem.rsplit("-", 1)[-1] if "-" in stem else ""
        if env in KNOWN_ENVS:
            matches.append((env, p))
        else:
            print(f"  ⚠ {p}: env {env!r} not recognised in filename — skipping", file=sys.stderr)
    return matches


def find_test_id_row(ws, test_id: str) -> int | None:
    """Linear scan of column A for the given test ID. Returns row number or None."""
    for r in range(2, ws.max_row + 1):
        if ws.cell(r, 1).value == test_id:
            return r
    return None


def update_xlsx(xlsx_path: Path, results_dir: Path, output_path: Path) -> dict:
    wb = load_workbook(xlsx_path)

    # Build sheet-name → prefix map cache.
    sheets_by_prefix = {prefix: wb[name] for name, prefix in SHEET_PREFIX.items() if name in wb.sheetnames}

    # Track per-env per-suite per-block counts for the Summary rollups.
    # rollups[env][sheet_name][block_name] = {Passed: n, Failed: n, Flaky: n, NotRun: n}
    rollups: dict[str, dict[str, dict[str, dict[str, int]]]] = {
        env: defaultdict(lambda: defaultdict(lambda: {"Passed": 0, "Failed": 0, "Flaky": 0, "Not run": 0}))
        for env in ENV_COLUMN
    }

    matched = unmatched = 0
    by_env: dict[str, int] = {env: 0 for env in ENV_COLUMN}

    for env, results_file in find_results_files(results_dir):
        # Defensive: skip any env without a mapped column (shouldn't happen — find_results_files
        # only returns KNOWN_ENVS, which mirror ENV_COLUMN's keys).
        if env not in ENV_COLUMN:
            print(f"  ℹ {results_file.name}: env {env!r} has no xlsx column — skipping")
            continue
        pairs = extract_results(results_file)
        for tid, label in pairs:
            prefix = tid[:3]  # "AM-", "AA-", "AR-", "IM-"
            ws = sheets_by_prefix.get(prefix)
            if ws is None:
                print(f"  ⚠ {tid}: no sheet for prefix {prefix!r}", file=sys.stderr)
                unmatched += 1
                continue

            row = find_test_id_row(ws, tid)
            if row is None:
                print(f"  ⚠ {tid}: not found in sheet {ws.title!r}", file=sys.stderr)
                unmatched += 1
                continue

            ws[f"{ENV_COLUMN[env]}{row}"] = label
            block = ws.cell(row, 2).value or "(unknown)"
            rollups[env][ws.title][block][label] += 1
            matched += 1
            by_env[env] += 1

    # Update the Summary sheet rollups.
    summary = wb["Test Cases Summary"]
    update_summary(summary, rollups)

    out = output_path or xlsx_path
    wb.save(out)
    return {"matched": matched, "unmatched": unmatched, "by_env": by_env, "output": str(out)}


def update_summary(summary, rollups: dict) -> None:
    """Walk the summary sheet, fill per-env Pass/Fail/Flaky cells where the
    suite + describe-block name matches a row.
    """
    # Build a lookup of suite → describe-block → row from the Summary sheet.
    # The summary's structure: column A holds the suite name on the first row of
    # each block, then blank for following rows. Column B holds the describe
    # block name. "Total" rows have suite="<Suite> Total" and block=None.
    current_suite = None
    suite_to_sheet = {
        "Agreement Manager": "Agreement Manager",
        "Article List": "Article List",
        "Article Report": "Article Report",
        "Invoice Management": "Invoice Management",
        "Invoice List": "Invoice List",
        "Journal Manager": "Journal Manager",
    }
    # Reset Summary D-I cells then fill.
    for r in range(2, summary.max_row + 1):
        a = summary.cell(r, 1).value
        b = summary.cell(r, 2).value

        if a in suite_to_sheet:
            current_suite = suite_to_sheet[a]

        # Per-block row. The first describe-block of each suite shares its row
        # with the suite header (A=suite name, B=block name); subsequent block
        # rows have A=None. Both shapes get populated.
        if b and current_suite and (a is None or a == current_suite):
            for env, (pcol, fcol, kcol) in SUMMARY_ENV_COLS.items():
                counts = rollups[env].get(current_suite, {}).get(b)
                if counts:
                    summary[f"{pcol}{r}"] = counts.get("Passed", 0)
                    summary[f"{fcol}{r}"] = counts.get("Failed", 0)
                    summary[f"{kcol}{r}"] = counts.get("Flaky", 0)
                else:
                    summary[f"{pcol}{r}"] = 0
                    summary[f"{fcol}{r}"] = 0
                    summary[f"{kcol}{r}"] = 0

        # Per-suite total row ("<Suite> Total").
        if isinstance(a, str) and a.endswith(" Total"):
            sname = a[: -len(" Total")]
            for env, (pcol, fcol, kcol) in SUMMARY_ENV_COLS.items():
                blocks = rollups[env].get(sname, {})
                summary[f"{pcol}{r}"] = sum(c.get("Passed", 0) for c in blocks.values())
                summary[f"{fcol}{r}"] = sum(c.get("Failed", 0) for c in blocks.values())
                summary[f"{kcol}{r}"] = sum(c.get("Flaky", 0) for c in blocks.values())

        # Grand total row.
        if a == "GRAND TOTAL":
            for env, (pcol, fcol, kcol) in SUMMARY_ENV_COLS.items():
                summary[f"{pcol}{r}"] = sum(
                    c.get("Passed", 0)
                    for blocks in rollups[env].values()
                    for c in blocks.values()
                )
                summary[f"{fcol}{r}"] = sum(
                    c.get("Failed", 0)
                    for blocks in rollups[env].values()
                    for c in blocks.values()
                )
                summary[f"{kcol}{r}"] = sum(
                    c.get("Flaky", 0)
                    for blocks in rollups[env].values()
                    for c in blocks.values()
                )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--xlsx", required=True, help="Path to the source xlsx")
    parser.add_argument("--results-dir", required=True, help="Directory containing Playwright results-*.json files")
    parser.add_argument("--output", default=None, help="Output xlsx path (defaults to overwriting --xlsx)")
    args = parser.parse_args()

    xlsx_path = Path(args.xlsx)
    results_dir = Path(args.results_dir)
    output_path = Path(args.output) if args.output else None

    if not xlsx_path.exists():
        print(f"❌ Input xlsx not found: {xlsx_path}", file=sys.stderr)
        return 1
    if not results_dir.exists():
        print(f"❌ Results dir not found: {results_dir}", file=sys.stderr)
        return 1

    summary = update_xlsx(xlsx_path, results_dir, output_path)
    print(f"✅ Wrote {summary['output']}")
    by_env = summary["by_env"]
    print("   Matched: " + str(summary["matched"]) + " (" + ", ".join(f"{e}={by_env[e]}" for e in by_env) + ")")
    if summary["unmatched"]:
        print(f"   ⚠ Unmatched: {summary['unmatched']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
