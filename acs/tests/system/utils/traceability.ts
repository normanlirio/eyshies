/**
 * Traceability tags for test cases.
 *
 * Every test declares its identity through `trace()` rather than a hand-written
 * tag array, so the vocabulary lives in one place and cannot be typo'd:
 *
 *   test(
 *     'should reject an invalid file extension for Manuscript File',
 *     trace('TC_061', { suite: 'regression', kind: 'negative' }),
 *     async ({ pageManager }) => { ... },
 *   );
 *
 * Tags are for filtering (`--grep '@TC_061'`, `--grep '@negative'`,
 * `--grep '@priority-high'`), annotations are for links — only tags are greppable, only annotations render as clickable
 * links in the HTML report. Keep ticket keys out of the tags: `--grep` matches
 * substrings against title + tags, and this repo already greps for bare words
 * (`test:workflows:reject` is `--grep reject`).
 *
 * These tags are the SOURCE OF TRUTH for ACS_Test_Cases_Documentation.csv, which
 * is generated from them by `npm run test-cases:generate` — never edit that file
 * by hand. `npm run check:traceability` fails the build when it is stale, and the
 * `local/require-trace` ESLint rule enforces that every test calls this helper.
 */

/**
 * Accepted Test Case ID shapes:
 *   TC_056        - the sequential ids in ACS_Test_Cases_Documentation.csv today
 *   TC-FU-006     - area-prefixed ids, for when the suite outgrows a global counter
 * Both are accepted so the scheme can migrate without touching the rule.
 */
export const TEST_CASE_ID_PATTERN = /^TC(_\d{3,}|-[A-Z]{2,5}-\d{3,})$/;

/** Whether the test walks a happy path, a rejection path, or is a smoke check. */
export type TraceKind = 'positive' | 'negative' | 'smoke';

/**
 * How much it matters that this case passes. The only piece of test-case
 * metadata that cannot be derived from the code itself, which is why it lives
 * here: ACS_Test_Cases_Documentation.csv is generated from these tags.
 */
export type TracePriority = 'high' | 'medium' | 'low';

export interface TraceOptions {
  /** The Playwright project the test runs under, e.g. 'regression'. */
  suite: string;
  kind: TraceKind;
  /** Defaults to 'medium'. */
  priority?: TracePriority;
  /** Jira key(s) this test covers, e.g. 'ACS-1234' or ['ACS-1234', 'ACS-1290']. */
  story?: string | string[];
  /** Open bug this test is blocked by. Implies the '@known-defect' tag. */
  defect?: string;
}

interface TestAnnotation {
  type: string;
  description: string;
}

/** What `test()` accepts as its second argument. */
export interface TraceDetails {
  tag: string[];
  annotation: TestAnnotation[];
}

// Set JIRA_BASE_URL (e.g. https://your-org.atlassian.net) to turn ticket keys
// into clickable links in the report. Without it the bare key is shown, which
// is still searchable — better than a link that goes nowhere.
const issueLink = (key: string): string => {
  const base = process.env.JIRA_BASE_URL?.replace(/\/$/, '');
  return base ? `${base}/browse/${key}` : key;
};

/**
 * Build the tag + annotation block for one test case.
 *
 * @param id - Test Case ID from ACS_Test_Cases_Documentation.csv, without the '@'.
 *             One per test INSTANCE: a parameterised loop must carry an id per
 *             iteration in its loop data, never one id shared across the loop.
 */
export function trace(id: string, options: TraceOptions): TraceDetails {
  if (!TEST_CASE_ID_PATTERN.test(id)) {
    throw new Error(
      `Invalid Test Case ID "${id}". Expected TC_001 or TC-AREA-001. ` +
        'Add the id to ACS_Test_Cases_Documentation.csv as well.',
    );
  }

  const stories = options.story
    ? [options.story].flat()
    : ([] as readonly string[]);

  return {
    tag: [
      `@${id}`,
      `@${options.suite}`,
      `@${options.kind}`,
      // Always emitted, even at the default, so the generator reads the value
      // instead of re-implementing the default.
      `@priority-${options.priority ?? 'medium'}`,
      ...(options.defect ? ['@known-defect'] : []),
    ],
    annotation: [
      ...stories.map((key) => ({
        type: 'story',
        description: issueLink(key),
      })),
      ...(options.defect
        ? [{ type: 'defect', description: issueLink(options.defect) }]
        : []),
    ],
  };
}
