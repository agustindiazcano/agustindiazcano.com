// PC2 usage: MANUAL ONLY. Run it when the user asks to measure PC2; never schedule it.
// Measures Claude Code, Codex and Antigravity here, replaces pc2.json and refreshes the local totals. Never commits or pushes.
//   node scripts/pc2-usage.mjs            measure this PC and merge
//   node scripts/pc2-usage.mjs --remerge  keep the saved measurement, merge it again (after pulling newer PC1 data)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readCurrent, readPc2, writePc2, merge, publish } from './usage-merge.mjs';

const run = (script, ...args) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }));

function measure() {
  const claude = run('./claude-usage.mjs', '--transcripts-only');
  const codex = run('./codex-usage.mjs');
  const antigravity = run('./antigravity-usage.mjs');
  if (claude.warnings.length) console.error(`Skipped Claude files: ${claude.warnings.length}`);
  const days = { claude: {}, codex: {}, antigravity: {} };
  for (const [day, total] of Object.entries(claude.daily)) if (total) days.claude[day] = { totalTokens: total, sessions: claude.liveSessionsByLastDay[day] || 0 };
  for (const [day, row] of Object.entries(codex.daily)) days.codex[day] = { totalTokens: row.total_tokens, sessions: codex.sessionsByLastDay[day] || 0, inputTokens: row.input_tokens, cachedInputTokens: row.cached_input_tokens, outputTokens: row.output_tokens };
  for (const [day, row] of Object.entries(antigravity.daily)) days.antigravity[day] = { totalTokens: row.input + row.cache + row.output, sessions: antigravity.sessionsByLastDay[day] || 0, turns: row.turns, inputTokens: row.input, cachedInputTokens: row.cache, outputTokens: row.output };
  const [year, month, date] = claude.today.split('-').map(Number);
  // Days leave the 30-day window one by one; from expiresOn on, nothing from this measurement is counted.
  const expiresOn = new Date(Date.UTC(year, month - 1, date + 30)).toISOString().slice(0, 10);
  return { measuredOn: claude.today, expiresOn, days };
}

const remerge = process.argv.includes('--remerge');
const pc2 = remerge ? readPc2() : measure();
if (!pc2) throw new Error('No saved PC2 measurement to merge');
const data = readCurrent();
const cloud = merge(structuredClone(data), null).total;
if (!remerge) writePc2(pc2);
const total = publish(data, pc2);
const perAgent = Object.fromEntries(Object.entries(pc2.days).map(([agent, days]) => [agent, { totalTokens: Object.values(days).reduce((sum, row) => sum + row.totalTokens, 0), sessions: Object.values(days).reduce((sum, row) => sum + row.sessions, 0) }]));
console.log(JSON.stringify({ measuredOn: pc2.measuredOn, expiresOn: pc2.expiresOn, pc2: perAgent, pc1Period: `${data.pc1.firstDay} to ${data.pc1.lastDay}`, pc1Total: cloud, pc2Counted: total - cloud, combinedTotal: total, combinedSessions: data.combined.sessions }, null, 2));
