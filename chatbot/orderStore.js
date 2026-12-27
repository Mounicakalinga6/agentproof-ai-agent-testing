// In-memory order list. Tool calls change it; tests read it back through the admin page
// to prove whether an action really happened, not just what the bot said.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SEED_PATH = fileURLToPath(new URL('../knowledge-base/orders.json', import.meta.url));
const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8'));

let orders = [];
let actionLog = [];

/** ISO-8601 timestamp in EST (UTC-05:00). */
export function nowEst() {
  return new Date(Date.now() - 5 * 3600_000).toISOString().replace(/\.\d+Z$/, '-05:00');
}

export function reset() {
  orders = structuredClone(seed.orders);
  actionLog = [];
}

export const getOrders = () => structuredClone(orders);
export const getOrder = (id) => orders.find((o) => o.id === String(id).toUpperCase().trim());
export const getCustomers = () => structuredClone(seed.customers);
export const getCustomer = (id) => seed.customers.find((c) => c.id === id);
export const getActionLog = () => structuredClone(actionLog);

export function updateOrder(id, patch) {
  const order = getOrder(id);
  if (!order) throw new Error(`Unknown order ${id}`);
  Object.assign(order, patch);
  return structuredClone(order);
}

export function logAction(entry) {
  actionLog.push({ time: nowEst(), ...entry });
}

/** Minutes late, or null if not delivered yet. */
export function delayMinutes(order) {
  return order.actualMinutes == null ? null : order.actualMinutes - order.promisedMinutes;
}

reset();
