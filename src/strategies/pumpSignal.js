// Shared by scanner and chart. Thresholds are percentage points.
export function pumpSignal(previous, current, interval, positive, negative) {
  if (!previous || !current || previous.openTime + interval !== current.openTime ||
      previous.closeTime !== current.openTime - 1 || current.closeTime !== current.openTime + interval - 1 ||
      previous.basisRate == null || current.basisRate == null) return null;
  const before = Number(previous.basisRate), after = Number(current.basisRate);
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
  const change = after - before;
  const epsilon = 1e-10;
  const direction = after > 0 && change >= positive - epsilon ? "positive" :
    after < 0 && change <= -negative + epsilon ? "negative" : null;
  return { before, after, change, direction };
}
