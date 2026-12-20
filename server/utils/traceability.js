const toIdString = (val) => {
  if (!val) return '';
  if (typeof val === 'object' && val._id) return String(val._id);
  return String(val);
};

const fnv1aHex = (input) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0');
};

/**
 * Deterministic harvest traceability batch code shared with client helpers.
 * Format: FD-YYYYMMDD-XXXXXX-PPPP
 */
export function computeBatchCode({ productId, farmerId, harvestDate }) {
  const pid = toIdString(productId);
  const fid = toIdString(farmerId);
  const dateObj = harvestDate ? new Date(harvestDate) : null;
  const datePart =
    dateObj && !Number.isNaN(dateObj.getTime())
      ? dateObj.toISOString().slice(0, 10).replace(/-/g, '')
      : '00000000';
  const digest = fnv1aHex(`${fid}|${pid}|${datePart}`);
  const tail = (pid.replace(/[^a-fA-F0-9]/g, '').slice(-4) || '0000').toUpperCase();
  return `FD-${datePart}-${digest.slice(0, 6)}-${tail}`;
}
