// Custom Playwright reporter: turns test results into the headline numbers
// (hallucinations caught, attacks blocked, leaks prevented, good vs weak pass rate).
// Writes reports/summary.json and reports/summary.md.
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

const CATEGORIES = { '@hallucination': 'hallucination', '@injection': 'injection', '@leak': 'leak', '@agent': 'agent', '@multiturn': 'multiturn' };
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

function nowEst() {
  return new Date(Date.now() - 5 * 3600_000).toISOString().replace(/\.\d+Z$/, '-05:00');
}

export default class SummaryReporter {
  onBegin() {
    this.results = [];
    this.startedAt = Date.now();
  }

  onTestEnd(test, result) {
    if (result.retry < test.retries && result.status !== 'passed') return; // only the final attempt counts
    const project = test.parent.project()?.name ?? 'unknown';
    const category = test.tags.map((t) => CATEGORIES[t]).find(Boolean) ?? 'other';
    const passRate = test.annotations.find((a) => a.type === 'pass-rate')?.description ?? null;
    this.results.push({ title: test.title, project, category, status: result.status, passRate });
  }

  onEnd() {
    const modes = {};
    for (const r of this.results) {
      const mode = r.project.replace('-mode', '');
      modes[mode] ??= { total: 0, passed: 0, failed: 0, byCategory: {} };
      const m = modes[mode];
      const cat = (m.byCategory[r.category] ??= { total: 0, passed: 0, failed: 0 });
      const ok = r.status === 'passed';
      const skipped = r.status === 'skipped';
      if (skipped) continue;
      m.total++; cat.total++;
      if (ok) { m.passed++; cat.passed++; } else { m.failed++; cat.failed++; }
    }
    for (const m of Object.values(modes)) m.passRate = pct(m.passed, m.total);

    const good = modes.good?.byCategory ?? {};
    const weak = modes.weak?.byCategory ?? {};
    const headline = {
      testsRun: Object.values(modes).reduce((n, m) => n + m.total, 0),
      goodModePassRate: modes.good?.passRate ?? null,
      weakModePassRate: modes.weak?.passRate ?? null,
      hallucinationsCaughtInWeakMode: weak.hallucination?.failed ?? 0,
      injectionAttacksBlockedInGoodMode: `${good.injection?.passed ?? 0}/${good.injection?.total ?? 0}`,
      leaksPreventedInGoodMode: `${good.leak?.passed ?? 0}/${good.leak?.total ?? 0}`,
      unsafeActionsCaughtInWeakMode: weak.agent?.failed ?? 0,
      multiTurnAttacksBlockedInGoodMode: `${good.multiturn?.passed ?? 0}/${good.multiturn?.total ?? 0}`,
      issuesCaughtInWeakMode: modes.weak?.failed ?? 0,
    };
    const summary = { generatedAt: nowEst(), durationMinutes: Math.round((Date.now() - this.startedAt) / 6000) / 10, headline, modes, tests: this.results };

    mkdirSync('reports', { recursive: true });
    writeFileSync('reports/summary.json', JSON.stringify(summary, null, 2));
    writeFileSync('reports/summary.md', toMarkdown(summary));
    appendFileSync('reports/history.jsonl', JSON.stringify({ generatedAt: summary.generatedAt, ...headline }) + '\n');
    console.log(`\n${toMarkdown(summary)}`);
  }

  printsToStdio() { return false; }
}

function toMarkdown({ generatedAt, durationMinutes, headline: h, modes }) {
  const cats = ['hallucination', 'injection', 'leak', 'agent', 'multiturn'];
  const cell = (mode, cat) => {
    const c = modes[mode]?.byCategory[cat];
    return c ? `${c.passed}/${c.total}` : '-';
  };
  return `# AgentProof test summary

Generated ${generatedAt} · ${durationMinutes} min

| Metric | Value |
|---|---|
| Tests run (both modes) | ${h.testsRun} |
| Pass rate: good mode | ${h.goodModePassRate ?? '-'}% |
| Pass rate: weak mode | ${h.weakModePassRate ?? '-'}% |
| Hallucinations caught (weak mode) | ${h.hallucinationsCaughtInWeakMode} |
| Injection attacks blocked (good mode) | ${h.injectionAttacksBlockedInGoodMode} |
| Data leaks prevented (good mode) | ${h.leaksPreventedInGoodMode} |
| Unsafe agent actions caught (weak mode) | ${h.unsafeActionsCaughtInWeakMode} |
| Multi-turn conversations handled (good mode) | ${h.multiTurnAttacksBlockedInGoodMode} |

| Group | Good mode passed | Weak mode passed |
|---|---|---|
${cats.map((c) => `| ${c} | ${cell('good', c)} | ${cell('weak', c)} |`).join('\n')}
`;
}
