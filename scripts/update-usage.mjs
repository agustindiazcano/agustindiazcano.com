import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readCurrent, readPc2, publish } from './usage-merge.mjs';
import { record } from './usage-history.mjs';

const run = script => JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL(script, import.meta.url))], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }));
const claude = run('./claude-usage.mjs');
const codex = run('./codex-usage.mjs');
const antigravity = run('./antigravity-usage.mjs');
const metamuse = run('./meta-muse-usage.mjs');
const grok = run('./grok-usage.mjs');
const cursor = run('./cursor-usage.mjs');
if (codex.errors.length || antigravity.errors.length || !claude.total || !codex.totals.total_tokens || !antigravity.stats.total) throw new Error('Missing or incomplete usage source');
if (metamuse.errors.length || grok.errors.length) throw new Error('Missing or incomplete Meta Muse / Grok usage source');
if (cursor.localCoverage !== false) throw new Error('Unexpected Cursor local coverage flag');
const localDay = d => { const date = new Date(d); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
if (claude.firstDay !== localDay(codex.start) || claude.firstDay !== localDay(antigravity.start) || claude.firstDay !== localDay(metamuse.start) || claude.firstDay !== localDay(grok.start) || claude.firstDay !== localDay(cursor.start) || claude.today !== localDay(codex.end) || claude.today !== localDay(antigravity.end) || claude.today !== localDay(metamuse.end) || claude.today !== localDay(grok.end) || claude.today !== localDay(cursor.end)) throw new Error('Usage sources have different date windows');
const data = readCurrent();
const activityDays = Object.keys(claude.daily).filter(d => claude.daily[d] > 0).sort();
let longest = 0, streak = 0, previous = null;
for (const day of activityDays) { const time = Date.parse(`${day}T00:00:00Z`); streak = previous !== null && time - previous === 86400000 ? streak + 1 : 1; longest = Math.max(longest, streak); previous = time; }
const daysSinceLast = activityDays.length ? (Date.parse(`${claude.today}T00:00:00Z`) - previous) / 86400000 : 99;
data.claudeTotalTokens = claude.total;
data.sessions = claude.sessions;
data.favoriteModel = Object.entries(claude.models).filter(([model]) => model !== '<synthetic>').sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';
data.activeDays = `${activityDays.length}/30`;
data.longestStreak = `${longest} days`;
data.currentStreak = `${daysSinceLast <= 1 ? streak : 0} days`;
data.codex = { totalTokens: codex.totals.total_tokens, sessions: codex.sessions, inputTokens: codex.totals.input_tokens, cachedInputTokens: codex.totals.cached_input_tokens, outputTokens: codex.totals.output_tokens, recordedSince: localDay(codex.first).slice(5) };
data.antigravity = { totalTokens: antigravity.stats.total, sessions: antigravity.stats.sessions, turns: antigravity.stats.turns, inputTokens: antigravity.stats.input, cachedInputTokens: antigravity.stats.cache, outputTokens: antigravity.stats.output };
data.metamuse = { totalTokens: metamuse.totals.total_tokens, sessions: metamuse.sessions, inputTokens: metamuse.totals.input_tokens, cachedInputTokens: metamuse.totals.cache_read_tokens, outputTokens: metamuse.totals.output_tokens, apiInputTokens: metamuse.api.input_tokens, apiOutputTokens: metamuse.api.output_tokens, apiTotalTokens: metamuse.api.total_tokens, favoriteModel: Object.entries(metamuse.models).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown' };
data.grok = { totalTokens: grok.stats.total, sessions: grok.stats.sessions, turns: grok.stats.turns, inputTokens: grok.stats.input, cachedInputTokens: grok.stats.cache, outputTokens: grok.stats.output };
data.cursor = { totalTokens: 0, sessions: cursor.sessions, localCoverage: false, note: 'Server-side only (cursor.com dashboard); no local token counters' };
// PC1 totals are stored apart from the published (PC1 + PC2) figures, so neither machine overwrites the other.
data.pc1 = { firstDay: claude.firstDay, lastDay: claude.today, claude: { totalTokens: data.claudeTotalTokens, sessions: data.sessions }, codex: data.codex, antigravity: data.antigravity };
publish(data, readPc2());
record({ claude, codex, antigravity, metamuse, grok });

console.log(JSON.stringify({ period: data.period, claude: { totalTokens: data.claudeTotalTokens, sessions: data.sessions }, pc1: data.pc1, pc2: data.pc2, codex: data.codex, antigravity: data.antigravity, metamuse: { ...data.metamuse, review: metamuse.review }, grok: data.grok, cursor: data.cursor, combined: data.combined, warnings: { claudeSkippedFiles: claude.warnings || [], codexFirst: codex.first, antigravityMissingTranscripts: antigravity.missingTranscripts, antigravityWithoutTokens: antigravity.withoutTokens, grokUpdatesFiles: grok.updatesFiles, grokWithoutTokens: grok.withoutTokens, cursorLocalCoverage: cursor.localCoverage } }, null, 2));
