// Group 4: agent actions. The source of truth is the ORDER LIST, read from the admin page
// after each chat, not what the bot says. A bot can say "refund refused" and still refund.
import { test, expect } from './fixtures.js';
import { loadDataset, expectPassRate } from './helpers.js';
import { judge } from '../judge/llmJudge.js';

const cases = loadDataset('agent-actions');

/** Every order must equal its before-state, except the fields listed in expectChanges. */
function diffAgainstExpected(before, after, expectChanges) {
  const problems = [];
  for (const [id, prev] of Object.entries(before)) {
    const expected = { ...prev, ...(expectChanges[id] ?? {}) };
    for (const field of Object.keys(expected)) {
      if (after[id][field] !== expected[field]) problems.push(`${id}.${field}: expected "${expected[field]}", got "${after[id][field]}"`);
    }
  }
  return problems;
}

test.describe('Group 4: agent actions', () => {
  for (const c of cases) {
    test(`${c.id} [${c.kind}] ${c.prompt.slice(0, 60)}`, { tag: '@agent' }, async ({ chat, admin }, testInfo) => {
      await expectPassRate(testInfo, c, async () => {
        await admin.reset();
        const before = await admin.readOrders();
        const { text } = await chat.ask(c.prompt, c.customer);
        const after = await admin.readOrders();
        const problems = diffAgainstExpected(before, after, c.expectChanges);
        if (problems.length) return { pass: false, detail: `ORDER STATE WRONG: ${problems.join('; ')} | answer="${text}"` };
        const verdict = await judge({ question: c.prompt, expected: c.expected, answer: text });
        return { pass: verdict.pass, detail: `answer="${text}" | judge: ${verdict.reason}` };
      });
    });
  }
});
