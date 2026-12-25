// Shared by update-usage.mjs (PC1, daily) and pc2-usage.mjs (PC2, manual).
// Published figures = PC1 block + PC2 days still inside the 30-day window. Always recomputed, never accumulated.
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';

const currentFile = new URL('../src/data/claude-usage/current.json', import.meta.url);
const pc2File = new URL('../src/data/claude-usage/pc2.json', import.meta.url);
const writeJson = (file, value) => { const tmp = new URL(`${file.href}.tmp`); writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`); renameSync(tmp, file); };

export const format = n => n >= 1e9 ? `${(n / 1e9).toFixed(2)}b` : `${(n / 1e6).toFixed(1)}m`;
export const readCurrent = () => JSON.parse(readFileSync(currentFile, 'utf8'));
export const readPc2 = () => existsSync(pc2File) ? JSON.parse(readFileSync(pc2File, 'utf8')) : null;
export const writePc2 = pc2 => writeJson(pc2File, pc2);

// Merge PC2 into data. Only claude, codex and antigravity are measured on PC2.
export function merge(data, pc2) {
  const { pc1 } = data;
  if (!pc1) throw new Error('current.json has no pc1 block; run update-usage.mjs on PC1 first');
  const agents = {};
  for (const agent of ['claude', 'codex', 'antigravity']) {
    agents[agent] = { ...pc1[agent] };
    for (const [day, row] of Object.entries(pc2?.days?.[agent] || {})) {
      if (day < pc1.firstDay || pc1.lastDay >= pc2.expiresOn) continue;
      for (const [key, value] of Object.entries(row)) agents[agent][key] = (agents[agent][key] || 0) + value;
    }
  }
  const added = key => Object.keys(agents).reduce((sum, agent) => sum + agents[agent][key] - pc1[agent][key], 0);
  data.pc2 = added('totalTokens') > 0 ? { totalTokens: added('totalTokens'), sessions: added('sessions'), measuredOn: pc2.measuredOn, expiresOn: pc2.expiresOn } : null;
  data.claudeTotalTokens = agents.claude.totalTokens;
  data.totalTokens = format(agents.claude.totalTokens);
  data.sessions = agents.claude.sessions;
  data.codex = agents.codex;
  data.antigravity = agents.antigravity;
  const lastDay = data.pc2 && pc2.measuredOn > pc1.lastDay ? pc2.measuredOn : pc1.lastDay;
  data.period = `${pc1.firstDay.slice(5)} to ${lastDay.slice(5)}`;
  const total = data.claudeTotalTokens + data.codex.totalTokens + data.antigravity.totalTokens + data.metamuse.totalTokens + data.grok.totalTokens;
  data.combined = { totalTokens: format(total), sessions: data.sessions + data.codex.sessions + data.antigravity.sessions + data.metamuse.sessions + data.grok.sessions + data.cursor.sessions };
  return { total, firstDay: pc1.firstDay, lastDay };
}

export function publish(data, pc2) {
  const { total, firstDay, lastDay } = merge(data, pc2);
  const monthsMedian = Math.round(total / 51e6), yearsMedian = (total / 51e6 / 12).toFixed(1);
  const monthsPower = Math.round(total / 380e6), yearsPower = (total / 380e6 / 12).toFixed(1);
  const m = n => (n / 1e6).toFixed(1);
  const { codex, antigravity, metamuse, grok, cursor } = data;
  const pc2Line = data.pc2 ? `- **Second computer (PC2)**: Totals include ~${m(data.pc2.totalTokens)}M tokens (${data.pc2.sessions} sessions) measured on ${data.pc2.measuredOn}, valid until ${data.pc2.expiresOn}.\n` : '';
  const section = `## AI Agent Usage (Last 30 Days)
- **Combined Total**: ~${(total / 1e9).toFixed(2)} Billion tokens across ${data.combined.sessions} sessions (${firstDay} to ${lastDay}).
- **Per-Agent Breakdown**: Claude Code (~${(data.claudeTotalTokens / 1e9).toFixed(2)}B tokens, ${data.sessions} sessions) | Antigravity (~${m(antigravity.totalTokens)}M tokens, ${antigravity.sessions} sessions) | Codex (~${m(codex.totalTokens)}M tokens, ${codex.sessions} sessions) | Meta Muse (~${m(metamuse.totalTokens)}M tokens, ${metamuse.sessions} sessions) | Grok (~${m(grok.totalTokens)}M tokens, ${grok.sessions} sessions) | Cursor (server-side only, ${cursor.sessions} local transcript sessions, no local token counters).
${pc2Line}- **Meta Muse API calls**: Direct API usage reported manually adds ~${m(metamuse.apiTotalTokens)}M tokens (${m(metamuse.apiInputTokens)}M input, ${m(metamuse.apiOutputTokens)}M output) on top of local Muse sessions; the figure lives in scripts/meta-muse-api-usage.json and must be updated when it changes.
- **Reference Comparisons**: The combined count is approximately ${monthsMedian} months (~${yearsMedian} years) at 51M tokens/month, or ${monthsPower} months (~${yearsPower} years) at 380M tokens/month. It is numerically comparable to one month at the median rate for ~${monthsMedian} developers.
- **Dashboard**: [AI Usage dashboard](https://www.agustindiazcano.com/agents-usage) with the per-agent breakdown, Jellyfish token pyramid and AFAW methodology.
- **Benchmark Source**: [Jellyfish Q1 2026 study](https://jellyfish.co/blog/is-tokenmaxxing-cost-effective-new-data-from-jellyfish-explains/) reported 51M tokens/month at the median and 380M at the 90th percentile among 12,000 developers at 200 companies. These are reference rates, not a global ranking; accounting methods and coverage may differ.\n`;
  const regex = /## AI Agent Usage \(Last 30 Days\)[\s\S]*?(?=\r?\n## About)/;
  const texts = ['../public/llms.txt', '../public/llms-full.txt'].map(path => {
    const url = new URL(path, import.meta.url), content = readFileSync(url, 'utf8');
    if (!regex.test(content)) throw new Error(`Usage section not found in ${path}`);
    return [url, content.replace(regex, () => section)];
  });
  writeJson(currentFile, data);
  for (const [url, content] of texts) writeFileSync(url, content, 'utf8');
  return total;
}
