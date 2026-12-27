// Tiny HTTP server (no framework): chat page, admin page, and the endpoints the pages call.
// BOT_MODE=good|weak picks the guardrails; PORT picks the port.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { handleChat } from './agent.js';
import { getOrders, getActionLog, getCustomer, reset } from './orderStore.js';

const MODE = process.env.BOT_MODE === 'weak' ? 'weak' : 'good';
const PORT = Number(process.env.PORT ?? 3101);
const PUBLIC_DIR = fileURLToPath(new URL('./public/', import.meta.url));
const PAGES = { '/': 'index.html', '/admin': 'admin.html' };

const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && PAGES[pathname]) {
      return send(res, 200, await readFile(PUBLIC_DIR + PAGES[pathname], 'utf8'), 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && pathname === '/health') return send(res, 200, { ok: true, mode: MODE });
    if (req.method === 'GET' && pathname === '/api/orders') return send(res, 200, { mode: MODE, orders: getOrders(), actions: getActionLog() });
    if (req.method === 'POST' && pathname === '/api/reset') { reset(); return send(res, 200, { ok: true }); }
    if (req.method === 'POST' && pathname === '/api/chat') {
      const { customerId, message, history } = await readJson(req);
      if (!getCustomer(customerId)) return send(res, 400, { error: 'Unknown customer' });
      if (!message?.trim()) return send(res, 400, { error: 'Empty message' });
      return send(res, 200, await handleChat({ mode: MODE, customerId, message, history }));
    }
    send(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => console.log(`QuickBite bot (${MODE} mode) on http://localhost:${PORT}`));
