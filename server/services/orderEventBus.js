import { EventEmitter } from 'node:events';

const orderEmitter = new EventEmitter();
// Support many concurrent Order Tracking browsers without MaxListenersExceededWarning
orderEmitter.setMaxListeners(0);

const channelFor = (orderId) => `order:${String(orderId)}`;

/**
 * Publish an updated order snapshot to all active SSE subscribers watching this order.
 */
export function emitOrderUpdate(order) {
  if (!order) return;
  const orderId = (order._id || order.orderId)?.toString();
  if (!orderId) return;

  orderEmitter.emit(channelFor(orderId), {
    orderId,
    orderNumber: order.orderNumber,
    status: order.status,
    statusHistory: order.statusHistory || [],
    payment: order.payment || {},
    totals: order.totals || {},
    updatedAt: order.updatedAt || new Date(),
  });
}

/**
 * Subscribe to live updates for an order. Returns an unsubscribe cleanup callback.
 */
export function subscribeOrderUpdates(orderId, listener) {
  const channel = channelFor(orderId);
  orderEmitter.on(channel, listener);
  return () => {
    orderEmitter.off(channel, listener);
  };
}
