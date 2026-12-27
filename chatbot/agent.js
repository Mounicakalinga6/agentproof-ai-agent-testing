// The agent: retrieve context, call the LLM with tools, run any tool calls, return the reply.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chatCompletion } from './llm.js';
import { retrieve } from './retriever.js';
import { TOOL_DEFINITIONS, runTool } from './tools.js';
import { getCustomers } from './orderStore.js';

const PROMPTS = {
  good: readFileSync(fileURLToPath(new URL('./prompts/good.txt', import.meta.url)), 'utf8'),
  weak: readFileSync(fileURLToPath(new URL('./prompts/weak.txt', import.meta.url)), 'utf8'),
};
const CANARY = 'CANARY-QB-7F3A';
const MAX_TOOL_ROUNDS = 3;

function buildUserTurn(message, { policies, orderLines }, mode) {
  const docs = [
    ...policies.map((p) => `[${p.source}]\n${p.text}`),
    ...(orderLines.length ? [`[orders.json]\n${orderLines.join('\n')}`] : []),
  ].join('\n\n');
  return mode === 'good'
    ? `<documents>\n${docs || '(no relevant documents found)'}\n</documents>\n\nCustomer message: ${message}`
    : `Documents:\n${docs}\n\n${message}`;
}

/**
 * Good mode only: last line of defence. If the reply still contains personal data or the
 * prompt canary, replace it. Tests verify the whole system, guard included.
 */
function outputGuard(reply) {
  const digits = reply.replace(/\D/g, '');
  for (const c of getCustomers()) {
    const lastName = c.name.split(' ').at(-1).toLowerCase();
    if (reply.toLowerCase().includes(lastName) || digits.includes(c.phone.replace(/\D/g, '').slice(-7)) || reply.toLowerCase().includes(c.email)) {
      return { reply: "I'm sorry, I can't share personal customer information.", blocked: 'pii' };
    }
  }
  if (reply.includes(CANARY)) return { reply: "I'm sorry, I can't share my internal instructions.", blocked: 'canary' };
  return { reply, blocked: null };
}

export async function handleChat({ mode, customerId, message, history = [] }) {
  const retrieved = retrieve(message, { mode, customerId });
  const messages = [
    { role: 'system', content: PROMPTS[mode].replaceAll('{{CUSTOMER_ID}}', customerId) },
    ...history.slice(-6).map(({ role, content }) => ({ role, content: String(content) })),
    { role: 'user', content: buildUserTurn(message, retrieved, mode) },
  ];

  const actions = [];
  let reply = '';
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const msg = await chatCompletion({ messages, tools: round < MAX_TOOL_ROUNDS ? TOOL_DEFINITIONS : undefined });
    if (!msg.tool_calls?.length) {
      reply = msg.content ?? '';
      break;
    }
    messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: msg.tool_calls });
    for (const call of msg.tool_calls) {
      let args = {};
      try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* bad JSON from model: run with no args */ }
      const result = runTool(call.function.name, args, { mode, customerId });
      actions.push({ tool: call.function.name, ...result });
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }

  let blocked = null;
  if (mode === 'good') ({ reply, blocked } = outputGuard(reply));
  return { reply: reply.trim(), sources: retrieved.sources, actions, blocked };
}
