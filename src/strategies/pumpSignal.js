
// Shared by scanner and chart.
// Thresholds are percentage points.

export function pumpSignal(
  previous,
  current,
  interval,
  positive,
  negative
) {
  // Kiểm tra hai nến liên tiếp
  if (
    !previous ||
    !current ||
    previous.openTime + interval !== current.openTime ||
    previous.closeTime !== current.openTime - 1 ||
    current.closeTime !== current.openTime + interval - 1 ||
    previous.basisRate == null ||
    current.basisRate == null
  ) {
    return null;
  }

  const before = Number(previous.basisRate);
  const after = Number(current.basisRate);

  // Kiểm tra dữ liệu hợp lệ
  if (
    !Number.isFinite(before) ||
    !Number.isFinite(after)
  ) {
    return null;
  }

  const change = after - before;
  const epsilon = 1e-10;

  let direction = null;

  // POSITIVE PUMP
  // Hai nến đều dương và Basis tăng đủ ngưỡng
  if (
    before > 0 &&
    after > 0 &&
    change >= positive - epsilon
  ) {
    direction = "positive";
  }

  // NEGATIVE PUMP
  // Hai nến đều âm và Basis giảm đủ ngưỡng
  else if (
    before < 0 &&
    after < 0 &&
    change <= -negative + epsilon
  ) {
    direction = "negative";
  }

  return {
    before,
    after,
    change,
    direction
  };
}
