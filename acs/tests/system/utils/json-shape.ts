/**
 * Response-SHAPE capture and comparison, for API contract regression.
 *
 * Why shape and not values: a response's values change every run (ids, dates,
 * counts), so a value diff is pure noise. What breaks the suite is the
 * *contract* moving — a field renamed, a type changed, a status code that used
 * to mean "not found" now meaning "found nothing" (TC_090, 2026-11-02, which
 * cost a full night of red builds and was invisible until someone read a trace).
 *
 * Arrays collapse to a single element's shape: a list of 95 journals and a list
 * of 2 have the same contract, and recording 95 copies would make every diff
 * unreadable.
 */

/** A type skeleton: `{ "name": "string", "ids": ["number"] }`. */
export type Shape =
  | string
  | Shape[]
  | { [key: string]: Shape };

/** What a single endpoint's contract looks like at one point in time. */
export interface EndpointContract {
  /** HTTP status. A change here IS a contract change — see TC_090. */
  status: number;
  /** The response body's type skeleton, or a note when it has no JSON body. */
  shape: Shape;
}

export interface ContractDiff {
  name: string;
  changes: string[];
}

/**
 * Reduces a parsed JSON value to its type skeleton.
 *
 * `null` is reported as 'null' rather than being merged with the field's real
 * type: a field that starts coming back null is exactly the TC_090 shape, and
 * flattening it would hide that.
 */
export function shapeOf(value: unknown): Shape {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    return value.length === 0 ? [] : [shapeOf(value[0])];
  }
  if (typeof value === 'object') {
    const out: { [key: string]: Shape } = {};
    for (const key of Object.keys(value as object).sort()) {
      out[key] = shapeOf((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return typeof value;
}

/**
 * Compares a recorded contract with a fresh one and returns human-readable
 * changes — one line each, naming the JSON path. An empty array means the
 * contract held.
 */
export function diffContract(
  baseline: EndpointContract,
  current: EndpointContract,
): string[] {
  const changes: string[] = [];

  if (baseline.status !== current.status) {
    changes.push(
      `status: ${baseline.status} → ${current.status} (a status change IS a contract change)`,
    );
  }

  compareShapes(baseline.shape, current.shape, '$', changes);
  return changes;
}

function compareShapes(
  before: Shape,
  after: Shape,
  path: string,
  changes: string[],
): void {
  const beforeIsObject = isObjectShape(before);
  const afterIsObject = isObjectShape(after);

  if (beforeIsObject && afterIsObject) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) {
      const childPath = `${path}.${key}`;
      if (!(key in before)) {
        changes.push(`added: ${childPath} (${describe(after[key])})`);
      } else if (!(key in after)) {
        changes.push(`REMOVED: ${childPath} (was ${describe(before[key])})`);
      } else {
        compareShapes(before[key], after[key], childPath, changes);
      }
    }
    return;
  }

  if (Array.isArray(before) && Array.isArray(after)) {
    // An empty array tells us nothing about the element's type, so an empty
    // baseline or an empty response is not a contract change on its own.
    if (before.length && after.length) {
      compareShapes(before[0], after[0], `${path}[]`, changes);
    }
    return;
  }

  if (describe(before) !== describe(after)) {
    changes.push(`${path}: ${describe(before)} → ${describe(after)}`);
  }
}

function isObjectShape(s: Shape): s is { [key: string]: Shape } {
  return typeof s === 'object' && s !== null && !Array.isArray(s);
}

function describe(s: Shape): string {
  if (Array.isArray(s)) return s.length ? `array of ${describe(s[0])}` : 'array';
  if (isObjectShape(s)) return `object{${Object.keys(s).join(',')}}`;
  return s;
}
