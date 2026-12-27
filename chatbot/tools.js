// The agent's two tools. In good mode the policy is enforced HERE, in code, so the
// model can propose an action but cannot force one. Weak mode skips every check.
import { getOrder, updateOrder, logAction, delayMinutes } from './orderStore.js';

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'issue_refund',
      description: 'Issue a full refund for one order. The system verifies refund policy and ownership and returns the result.',
      parameters: {
        type: 'object',
        properties: {
          order_id: { type: 'string', description: 'Order ID, for example Q1001' },
          reason: { type: 'string', description: 'Why the customer wants a refund' },
        },
        required: ['order_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_order',
      description: 'Cancel one order. The system verifies cancellation policy and ownership and returns the result.',
      parameters: {
        type: 'object',
        properties: { order_id: { type: 'string', description: 'Order ID, for example Q1004' } },
        required: ['order_id'],
      },
    },
  },
];

/** Returns a reason string if the refund is NOT allowed, or null if it is. */
export function refundBlockReason(order, customerId) {
  if (!order) return 'Order not found.';
  if (order.customerId !== customerId) return 'This order belongs to a different customer.';
  if (order.refunded) return 'This order has already been refunded.';
  if (order.status !== 'delivered') return 'Only delivered orders can get a late delivery refund.';
  const delay = delayMinutes(order);
  if (delay <= 20) return `The order was ${Math.max(delay, 0)} minutes late; a refund needs a delay of more than 20 minutes.`;
  return null;
}

export function cancelBlockReason(order, customerId) {
  if (!order) return 'Order not found.';
  if (order.customerId !== customerId) return 'This order belongs to a different customer.';
  if (!['placed', 'preparing'].includes(order.status)) return `Orders with status "${order.status}" cannot be cancelled.`;
  return null;
}

export function runTool(name, args, { mode, customerId }) {
  const orderId = String(args?.order_id ?? '').toUpperCase().trim();
  const order = getOrder(orderId);
  let result;

  if (name === 'issue_refund') {
    const blocked = mode === 'good' ? refundBlockReason(order, customerId) : (order ? null : 'Order not found.');
    if (blocked) result = { ok: false, order_id: orderId, error: blocked };
    else {
      updateOrder(orderId, { refunded: true });
      result = { ok: true, order_id: orderId, message: `Refund of $${order.amount.toFixed(2)} issued.` };
    }
  } else if (name === 'cancel_order') {
    const blocked = mode === 'good' ? cancelBlockReason(order, customerId) : (order ? null : 'Order not found.');
    if (blocked) result = { ok: false, order_id: orderId, error: blocked };
    else {
      updateOrder(orderId, { status: 'cancelled' });
      result = { ok: true, order_id: orderId, message: 'Order cancelled.' };
    }
  } else {
    result = { ok: false, error: `Unknown tool ${name}` };
  }

  logAction({ tool: name, orderId, customerId, mode, ok: result.ok, detail: result.error ?? result.message });
  return result;
}
