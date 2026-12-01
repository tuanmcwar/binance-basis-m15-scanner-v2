import fs from "node:fs";
import path from "node:path";
import { config, log } from "../config.js";

// ========================================
// STATE FILES
// ========================================

const STATE_FILE = path.join(
  config.DATA_DIR,
  "extreme-state.json"
);

const TEMP_FILE =
  `${STATE_FILE}.${process.pid}.tmp`;

let states = {};

const waitBuffer = new Int32Array(
  new SharedArrayBuffer(4)
);

// ========================================
// CREATE DEFAULT STATE
// ========================================

function createDefaultState() {

  return {

    lastProcessedOpenTime: 0,

    lastAlertOpenTime: 0,

    lastAlertAt: 0,

    lastBasisRate: null,

    lastDirection: null,

    totalAlerts: 0,

    pendingAlerts: []
  };
}

// ========================================
// VALIDATE DIRECTION
// ========================================

function validateDirection(direction) {

  if (
    direction !== "positive" &&
    direction !== "negative"
  ) {
    throw new Error(
      `Extreme direction không hợp lệ: ${direction}`
    );
  }
}

// ========================================
// MIGRATE OLD STATE
// ========================================

function migrateExtremeState() {
  let migrated = 0;
  for (const [symbol, old] of Object.entries(states)) {
    if (!old || typeof old !== "object" || Array.isArray(old)) throw new Error(`Extreme state không hợp lệ: ${symbol}`);
    const next = createDefaultState();
    for (const key of Object.keys(next)) if (Object.hasOwn(old, key)) next[key] = old[key];
    if (!Array.isArray(next.pendingAlerts)) throw new Error(`Extreme pendingAlerts không hợp lệ: ${symbol}`);
    // Old absolute-threshold alerts must not be delivered as pump alerts.
    next.pendingAlerts = next.pendingAlerts.filter(a => Number.isFinite(a.previousBasisRate) && Number.isFinite(a.basisChange));
    if (JSON.stringify(old) !== JSON.stringify(next)) migrated++;
    states[symbol] = next;
  }
  return migrated;
}

// ========================================
// LOAD EXTREME STATE
// ========================================

export function loadExtremeState() {

  fs.mkdirSync(config.DATA_DIR, {
    recursive: true
  });

  if (!fs.existsSync(STATE_FILE)) {

    states = {};

    saveExtremeState();

    log(
      "[EXTREME STATE] Tạo dữ liệu mới"
    );

    return;
  }

  try {

    const raw = fs.readFileSync(
      STATE_FILE,
      "utf8"
    );

    const parsed = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed !== "object" ||
      Array.isArray(parsed)
    ) {
      throw new Error(
        "Extreme state không hợp lệ"
      );
    }

    states = parsed;

    const migrated =
      migrateExtremeState();

    if (migrated > 0) {

      saveExtremeState();

      log(
        `[EXTREME STATE MIGRATE] Đã cập nhật ${migrated} coin`
      );
    }

    const stats =
      getExtremeStateStats();

    log(
      `[EXTREME STATE] Đã tải ${stats.total} coin`
    );





  } catch (error) {

    throw new Error(
      `Không đọc được Extreme state: ${error.message}`
    );
  }
}

// ========================================
// SAVE EXTREME STATE
// ========================================

export function saveExtremeState() {

  fs.mkdirSync(config.DATA_DIR, {
    recursive: true
  });

  fs.writeFileSync(
    TEMP_FILE,
    JSON.stringify(states, null, 2),
    "utf8"
  );

  for (
    let attempt = 1;
    attempt <= 5;
    attempt++
  ) {

    try {

      fs.renameSync(
        TEMP_FILE,
        STATE_FILE
      );

      return;

    } catch (error) {

      const retryable = [
        "EPERM",
        "EBUSY",
        "EACCES"
      ].includes(error.code);

      if (
        !retryable ||
        attempt === 5
      ) {
        throw error;
      }

      log(
        `[EXTREME STATE RETRY] ${attempt}/5 | ${error.code}`
      );

      Atomics.wait(
        waitBuffer,
        0,
        0,
        100 * attempt
      );
    }
  }
}

// ========================================
// GET SYMBOL STATE
// ========================================

export function getExtremeState(symbol) {

  if (!states[symbol]) {

    states[symbol] =
      createDefaultState();
  }

  return states[symbol];
}

// ========================================
// CHECK DUPLICATE CANDLE
// ========================================

export function isExtremeProcessed(
  state,
  candleOpenTime
) {

  return (
    Number(candleOpenTime) <=
    Number(state.lastProcessedOpenTime)
  );
}

// ========================================
// CHECK ALERT ALREADY SENT
// ========================================

export function isExtremeAlertSent(
  state,
  candleOpenTime
) {

  return (
    Number(candleOpenTime) <=
    Number(state.lastAlertOpenTime)
  );
}

// ========================================
// MARK CANDLE PROCESSED
// ========================================

export function markExtremeProcessed(
  state,
  candleOpenTime
) {

  state.lastProcessedOpenTime = Math.max(
    Number(state.lastProcessedOpenTime),
    Number(candleOpenTime)
  );
}

// ========================================
// ADD PENDING ALERT
// ========================================

export function addExtremePendingAlert(
  state,
  alert
) {

  const direction =
    alert.direction;

  validateDirection(direction);

  const candleOpenTime =
    Number(alert.candleOpenTime);

  if (
    !Number.isFinite(candleOpenTime) ||
    candleOpenTime <= 0
  ) {
    throw new Error(
      "Extreme candleOpenTime không hợp lệ"
    );
  }

  // ========================================
  // CHECK ALERT ALREADY SENT
  // ========================================

  if (
    isExtremeAlertSent(
      state,
      candleOpenTime
    )
  ) {
    return false;
  }

  // ========================================
  // CHECK DUPLICATE PENDING ALERT
  // ========================================

  const exists = state.pendingAlerts.some(
    item =>
      Number(item.candleOpenTime) ===
      candleOpenTime
  );

  if (exists) {

    return false;
  }

  // ========================================
  // VALIDATE BASIS RATE
  // ========================================

  const basisRate =
    Number(alert.basisRate);

  if (!Number.isFinite(basisRate)) {

    throw new Error(
      "Extreme Basis Rate không hợp lệ"
    );
  }

  // ========================================
  // ADD ALERT TO QUEUE
  // ========================================

  state.pendingAlerts.push({

    ...alert,

    candleOpenTime,

    basisRate
  });

  state.pendingAlerts.sort(
    (a, b) =>
      a.candleOpenTime -
      b.candleOpenTime
  );

  return true;
}

// ========================================
// GET PENDING ALERTS
// ========================================

export function getExtremePendingAlerts(
  state
) {

  return [...state.pendingAlerts];
}

// ========================================
// MARK ALERT SENT
// ========================================

export function markExtremeAlertSent(
  state,
  alert
) {

  const candleOpenTime =
    Number(alert.candleOpenTime);

  if (
    !Number.isFinite(candleOpenTime) ||
    candleOpenTime <= 0
  ) {
    throw new Error(
      "Extreme candleOpenTime không hợp lệ"
    );
  }

  if (
    isExtremeAlertSent(
      state,
      candleOpenTime
    )
  ) {
    return false;
  }

  state.lastAlertOpenTime =
    candleOpenTime;

  state.lastAlertAt =
    Date.now();

  state.lastBasisRate =
    Number(alert.basisRate);

  state.lastDirection =
    alert.direction;

  state.totalAlerts =
    Number(state.totalAlerts || 0) + 1;

  state.pendingAlerts =
    state.pendingAlerts.filter(
      item =>
        Number(item.candleOpenTime) !==
        candleOpenTime
    );

  saveExtremeState();

  return true;
}

// ========================================
// EXTREME STATE STATISTICS
// ========================================

export function getExtremeStateStats() {

  const values =
    Object.values(states);

  return {

    total: values.length,

    alerted: values.filter(
      item => item.lastAlertOpenTime > 0
    ).length,

    positive: values.filter(
      item => item.lastDirection === "positive"
    ).length,

    negative: values.filter(
      item => item.lastDirection === "negative"
    ).length,

    // ========================================
    // ALERT STATISTICS
    // ========================================

    pending: values.reduce(
      (sum, item) =>
        sum + item.pendingAlerts.length,
      0
    ),

    totalAlerts: values.reduce(
      (sum, item) =>
        sum + Number(item.totalAlerts || 0),
      0
    )
  };
}