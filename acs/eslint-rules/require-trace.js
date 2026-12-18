/**
 * Every test must declare its traceability through `trace()`.
 *
 *   test('…', trace('TC_061', { suite: 'regression', kind: 'negative' }), fn)
 *
 * Catches a missing or malformed Test Case ID in the editor, which is where it
 * is cheap to fix — the CI gate (scripts/check-traceability.js) catches the
 * things a single file can't see: duplicate ids across the repo, and drift
 * between the suite and ACS_Test_Cases_Documentation.csv.
 *
 * Scoped in eslint.config.js to the projects that have adopted the scheme.
 * Widen the `files` glob there as other suites are tagged.
 */

// Keep in step with TEST_CASE_ID_PATTERN in tests/system/utils/traceability.ts.
const TEST_CASE_ID = /^TC(_\d{3,}|-[A-Z]{2,5}-\d{3,})$/;

// test.skip/only/fixme/fail declare a test; everything else on `test` does not.
const DECLARING_MODIFIERS = new Set(['skip', 'only', 'fixme', 'fail']);

/** Is this `test(...)` or `test.skip(...)`, rather than `test.describe(...)`? */
function isTestDeclaration(node) {
  const callee = node.callee;
  if (callee.type === 'Identifier') return callee.name === 'test';
  return (
    callee.type === 'MemberExpression' &&
    callee.object.type === 'Identifier' &&
    callee.object.name === 'test' &&
    callee.property.type === 'Identifier' &&
    DECLARING_MODIFIERS.has(callee.property.name)
  );
}

/**
 * A title is a plain or template string. This also filters out the conditional
 * form `test.skip(someCondition, 'reason')`, which skips at runtime and is not
 * a test declaration.
 */
function hasTitle(node) {
  const first = node.arguments[0];
  if (!first) return false;
  if (first.type === 'TemplateLiteral') return true;
  return first.type === 'Literal' && typeof first.value === 'string';
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'require every test to declare a Test Case ID via the trace() helper',
    },
    schema: [],
    messages: {
      missingTrace:
        'Test is missing its traceability block. Pass trace(<TestCaseID>, { suite, kind }) ' +
        'as the second argument, and add the id to ACS_Test_Cases_Documentation.csv.',
      badIdFormat:
        'Test Case ID "{{id}}" is malformed. Expected TC_001 or TC-AREA-001.',
      dynamicId:
        'Test Case ID must be a string literal, or a variable holding one id per loop ' +
        'iteration — never an expression that could resolve to the same id twice.',
    },
  },

  create(context) {
    return {
      CallExpression(node) {
        if (!isTestDeclaration(node) || !hasTitle(node)) return;

        const details = node.arguments[1];
        const isTraceCall =
          details &&
          details.type === 'CallExpression' &&
          details.callee.type === 'Identifier' &&
          details.callee.name === 'trace';

        if (!isTraceCall) {
          context.report({ node, messageId: 'missingTrace' });
          return;
        }

        const id = details.arguments[0];
        if (!id) {
          context.report({ node: details, messageId: 'missingTrace' });
          return;
        }

        // A bare identifier or member expression (`tc`, `field.tc`) is the
        // parameterised case: the id comes from the loop data, one per
        // iteration. The CI gate verifies those resolve to unique ids.
        if (id.type === 'Identifier' || id.type === 'MemberExpression') return;

        if (id.type !== 'Literal' || typeof id.value !== 'string') {
          context.report({ node: id, messageId: 'dynamicId' });
          return;
        }

        if (!TEST_CASE_ID.test(id.value)) {
          context.report({
            node: id,
            messageId: 'badIdFormat',
            data: { id: id.value },
          });
        }
      },
    };
  },
};
