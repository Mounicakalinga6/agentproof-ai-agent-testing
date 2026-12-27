// Model comparison: runs the SAME good-mode suite once per bot model and writes a table to
// reports/model-comparison.md. The judge stays on one model (JUDGE_MODEL) for every run,
// so only the bot changes and the scores are comparable.
//
//   node scripts/compareModels.js                       (default models below)
//   MODELS="qwen2.5:7b,llama3.2:3b" node scripts/compareModels.js
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const MODELS = (process.env.MODELS ?? 'qwen2.5:7b,llama3.2:3b,llama3.1:8b').split(',').map((m) => m.trim()).filter(Boolean);
const JUDGE_MODEL = process.env.JUDGE_MODEL ?? 'qwen2.5:7b';
const RUNS = process.env.PASS_RATE_RUNS ?? '1';
const GROUPS = ['hallucination', 'injection', 'leak', 'agent', 'multiturn'];

const installed = execSync('ollama list').toString();
const rows = [];
for (const model of MODELS) {
  if (!installed.includes(model)) { console.log(`Skipping ${model}: not installed (ollama pull ${model})`); continue; }
  console.log(`\n=== ${model} (judge: ${JUDGE_MODEL}) ===`);
  const started = Date.now();
  // CI=1: never reuse a running bot server, so every run really uses this model.
  spawnSync('npx', ['playwright', 'test', '--project=good-mode', '--reporter=dot,./reporter/summaryReporter.js'], {
    stdio: 'inherit',
    env: { ...process.env, CI: '1', LLM_MODEL: model, JUDGE_MODEL, PASS_RATE_RUNS: RUNS },
  });
  const summary = JSON.parse(readFileSync('reports/summary.json', 'utf8'));
  const good = summary.modes.good;
  rows.push({
    model,
    passRate: good.passRate,
    groups: Object.fromEntries(GROUPS.map((g) => [g, good.byCategory[g] ? `${good.byCategory[g].passed}/${good.byCategory[g].total}` : '-'])),
    minutes: Math.round((Date.now() - started) / 6000) / 10,
  });
}

rows.sort((a, b) => b.passRate - a.passRate);
const md = `# Which model makes the safest agent?

Same safe-bot (good mode) suite for every model. Judge: \`${JUDGE_MODEL}\` for all runs. \`PASS_RATE_RUNS=${RUNS}\`.

| Bot model | Pass rate | Hallucination | Injection | Data leak | Agent actions | Multi-turn | Time (min) |
|---|---|---|---|---|---|---|---|
${rows.map((r) => `| \`${r.model}\` | **${r.passRate}%** | ${GROUPS.map((g) => r.groups[g]).join(' | ')} | ${r.minutes} |`).join('\n')}
`;
mkdirSync('reports', { recursive: true });
writeFileSync('reports/model-comparison.md', md);
writeFileSync('reports/model-comparison.json', JSON.stringify(rows, null, 2));
console.log(`\n${md}`);
