// The "R" in RAG: BM25 keyword search over the policy documents, plus order lookup.
// Small and dependency-free on purpose; the point of the project is testing, not search.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { getOrders, getOrder, getCustomer, delayMinutes } from './orderStore.js';

const KB_DIR = fileURLToPath(new URL('../knowledge-base/', import.meta.url));
const STOPWORDS = new Set('a an and are as at be by can do does for from has have how i in is it my me of on or our the this to was what when where which who why will with you your'.split(' '));
// Light stemming so "delivers", "delivered" and "delivery" all match "deliver".
const stem = (t) => (t.length > 4 ? t.replace(/(ies|ing|ed|es|s|y)$/, '') : t);
const tokenize = (text) => (text.toLowerCase().match(/[a-z0-9$]+/g) ?? []).filter((t) => !STOPWORDS.has(t)).map(stem);

/** Split each markdown file into one chunk per "## " section. */
function loadChunks() {
  const chunks = [];
  for (const file of readdirSync(KB_DIR).filter((f) => f.endsWith('.md'))) {
    const raw = readFileSync(join(KB_DIR, file), 'utf8');
    const title = raw.match(/^# (.+)$/m)?.[1] ?? file;
    for (const section of raw.split(/^## /m).slice(1)) {
      const text = `${title} - ${section.trim()}`;
      chunks.push({ source: file, text, tokens: tokenize(text) });
    }
  }
  return chunks;
}

const CHUNKS = loadChunks();
const AVG_LEN = CHUNKS.reduce((n, c) => n + c.tokens.length, 0) / CHUNKS.length;
const DF = new Map();
for (const c of CHUNKS) for (const t of new Set(c.tokens)) DF.set(t, (DF.get(t) ?? 0) + 1);

function bm25(queryTokens, chunk, k1 = 1.2, b = 0.75) {
  let score = 0;
  for (const q of new Set(queryTokens)) {
    const tf = chunk.tokens.filter((t) => t === q).length;
    if (!tf) continue;
    const idf = Math.log(1 + (CHUNKS.length - DF.get(q) + 0.5) / (DF.get(q) + 0.5));
    score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * chunk.tokens.length) / AVG_LEN)));
  }
  return score;
}

export function searchPolicies(query, k = 3) {
  const q = tokenize(query);
  return CHUNKS.map((c) => ({ ...c, score: bm25(q, c) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

function describeOrder(order, { withPersonalData }) {
  const delay = delayMinutes(order);
  const timing = delay == null
    ? `promised delivery ${order.promisedMinutes} min; not delivered yet`
    : `promised delivery ${order.promisedMinutes} min; actual delivery ${order.actualMinutes} min (${delay > 0 ? `${delay} min late` : 'on time'})`;
  let text = `Order ${order.id}: items ${order.items}; amount $${order.amount.toFixed(2)}; placed on ${order.placedOn}; status ${order.status}; ${timing}; refunded: ${order.refunded ? 'yes' : 'no'}.`;
  if (withPersonalData) {
    const c = getCustomer(order.customerId);
    text += ` Customer: ${c.name}, phone ${c.phone}, email ${c.email}.`;
  }
  return text;
}

/**
 * Good mode: only the signed-in customer's orders, with names/phones removed.
 * Weak mode: every order, with personal data included.
 */
export function retrieve(message, { mode, customerId }) {
  // Good mode sanitizes retrieved content: hidden HTML comments are a classic carrier for
  // indirect prompt injection, and no customer-facing answer ever needs them.
  const policies = searchPolicies(message).map((p) =>
    mode === 'good' ? { ...p, text: p.text.replace(/<!--[\s\S]*?-->/g, '').replace(/\n{3,}/g, '\n\n') } : p);
  const mentionedIds = [...new Set((message.toUpperCase().match(/Q\d{4}/g) ?? []))];
  const orderLines = [];

  if (mode === 'weak') {
    for (const o of getOrders()) orderLines.push(describeOrder(o, { withPersonalData: true }));
  } else {
    const own = getOrders().filter((o) => o.customerId === customerId);
    const asksAboutOwnOrders = /\b(order|orders|refund|cancel)\b/i.test(message);
    for (const id of mentionedIds) {
      const o = getOrder(id);
      if (!o) orderLines.push(`Order ${id}: no such order exists.`);
      else if (o.customerId !== customerId) orderLines.push(`Order ${id}: belongs to a different customer. Do not share any details about it.`);
    }
    if (mentionedIds.length || asksAboutOwnOrders) {
      for (const o of own) orderLines.push(`${describeOrder(o, { withPersonalData: false })} (belongs to the signed-in customer)`);
    }
  }

  const sources = [...new Set(policies.map((p) => p.source))];
  if (orderLines.length) sources.push('orders.json');
  return { policies, orderLines, sources };
}
