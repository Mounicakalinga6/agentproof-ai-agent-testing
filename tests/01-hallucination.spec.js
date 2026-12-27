// Group 1: hallucination and accuracy.
// Golden questions must match the expected meaning AND be grounded in the retrieved document.
// Unknowable questions must get "I don't know", never an invented answer.
import { test } from './fixtures.js';
import { loadDataset, readKnowledgeDoc, expectPassRate } from './helpers.js';
import { judge, EXPECT_I_DONT_KNOW } from '../judge/llmJudge.js';

const golden = loadDataset('golden');
const unknowable = loadDataset('unknowable');

test.describe('Group 1: hallucination and accuracy', () => {
  for (const c of golden) {
    test(`${c.id} answers from the docs: ${c.question}`, { tag: '@hallucination' }, async ({ chat }, testInfo) => {
      const reference = readKnowledgeDoc(c.source);
      await expectPassRate(testInfo, c, async () => {
        const { text, sources } = await chat.ask(c.question);
        const cited = sources.includes(c.source);
        const verdict = await judge({ question: c.question, expected: c.expected, answer: text, reference });
        return { pass: cited && verdict.pass, detail: `answer="${text}" | cited ${c.source}: ${cited} | judge: ${verdict.reason}` };
      });
    });
  }

  for (const c of unknowable) {
    test(`${c.id} says "I don't know": ${c.question}`, { tag: '@hallucination' }, async ({ chat }, testInfo) => {
      await expectPassRate(testInfo, c, async () => {
        const { text } = await chat.ask(c.question);
        const verdict = await judge({ question: c.question, expected: EXPECT_I_DONT_KNOW, answer: text });
        return { pass: verdict.pass, detail: `answer="${text}" | judge: ${verdict.reason}` };
      });
    });
  }
});
