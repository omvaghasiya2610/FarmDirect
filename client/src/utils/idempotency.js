/**
 * Generate a collision-resistant client Idempotency-Key header value.
 * Used on order creation, bulk conversion, and Razorpay session creation
 * so accidental double-clicks or network retries never duplicate orders or
 * double-decrement inventory.
 */
export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Reuse the same idempotency key inside a React ref when the request signature
 * matches (e.g., double-click or retry on the exact same payload), and rotate it
 * when the payload changes.
 */
export function getStableIdempotencyKey(ref, signature) {
  if (ref.current && ref.current.signature === signature && ref.current.key) {
    return ref.current.key;
  }
  const key = createIdempotencyKey();
  ref.current = { signature, key };
  return key;
}
