import {
  config,
  log
} from "../config.js";

import {
  getBasisCandles
} from "../binance.js";

import {
  getExtremeState,
  isExtremeProcessed,
  isExtremeAlertSent,
  markExtremeProcessed,
  addExtremePendingAlert,
  getExtremePendingAlerts,
  markExtremeAlertSent
} from "../states/extremeState.js";

import {
  createExtremeChart
} from "../charts/extremeChart.js";

import {
  sendPhoto
} from "../telegram.js";

// ========================================
// FORMAT PERCENT
// ========================================

function percent(value) {

  return `${value > 0 ? "+" : ""}${value.toFixed(4)}%`;
}

import { pumpSignal } from "./pumpSignal.js";

export function processExtreme(instrument, recentCandles, endTime) {
  if (!config.BASIS_EXTREME_ENABLED) return { enabled: false, missing: false, pending: false, triggered: false };
  const symbol = instrument.symbol;
  const state = getExtremeState(symbol);
  const result = (missing, triggered = false) => ({ enabled: true, missing, triggered, pending: state.pendingAlerts.length > 0 });
  const latest = recentCandles?.at(-1);
  if (!latest || latest.closeTime !== endTime || latest.openTime !== endTime + 1 - config.INTERVAL_MS) return result(true);
  if (isExtremeProcessed(state, latest.openTime)) return result(false);
  const signal = pumpSignal(recentCandles.at(-2), latest, config.INTERVAL_MS, config.BASIS_PUMP_POSITIVE_PERCENT, config.BASIS_PUMP_NEGATIVE_PERCENT);
  if (!signal) return result(true);
  let triggered = false;
  if (signal.direction) {
    triggered = addExtremePendingAlert(state, {
      symbol, direction: signal.direction, basisRate: signal.after,
      previousBasisRate: signal.before, basisChange: signal.change,
      futuresPrice: Number(latest.futuresPrice), indexPrice: Number(latest.indexPrice),
      candleOpenTime: latest.openTime, candleCloseTime: latest.closeTime, detectedAt: Date.now()
    });
    if (triggered) log(`[BASIS PUMP ${signal.direction.toUpperCase()}] ${symbol} | ${percent(signal.before)} → ${percent(signal.after)} | Delta: ${signal.change.toFixed(4)} pp`);
  }
  markExtremeProcessed(state, latest.openTime);
  return result(false, triggered);
}

// ========================================
// CHECK PENDING EXTREME ALERT
// ========================================

export function hasExtremePending(symbol) {

  if (!config.BASIS_EXTREME_ENABLED) {

    return false;
  }

  const state =
    getExtremeState(symbol);

  return (
    state.pendingAlerts.length > 0
  );
}

// ========================================
// SEND PENDING EXTREME ALERTS
// ========================================

export async function deliverExtremePending(
  instrument,
  recentCandles = []
) {

  if (!config.BASIS_EXTREME_ENABLED) {

    return 0;
  }

  const symbol =
    instrument.symbol;

  const state =
    getExtremeState(symbol);

  const pendingAlerts =
    getExtremePendingAlerts(state);

  if (!pendingAlerts.length) {

    return 0;
  }

  // Gửi cảnh báo từ nến cũ đến nến mới.

  pendingAlerts.sort(
    (a, b) =>
      a.candleOpenTime -
      b.candleOpenTime
  );

  let sentCount = 0;

  for (const pending of pendingAlerts) {

    // ========================================
    // CHECK DUPLICATE ALERT
    // ========================================

    if (
      isExtremeAlertSent(
        state,
        pending.candleOpenTime
      )
    ) {
      continue;
    }

    // ========================================
    // CREATE CHART DATA
    // ========================================

    log(
      `[EXTREME CHART] ${symbol} | ` +
      `${pending.direction.toUpperCase()} | ` +
      `Basis: ${percent(pending.basisRate)}`
    );

    let chartCandles =
      recentCandles.filter(

        candle =>
          candle.closeTime <=
          pending.candleCloseTime
      );

    // ========================================
    // FETCH MISSING CHART DATA
    // ========================================

    if (
      chartCandles.length <
        config.CHART_CANDLE_COUNT ||

      chartCandles.at(-1)?.openTime !==
        pending.candleOpenTime
    ) {

      chartCandles = await getBasisCandles(

        instrument,

        pending.candleCloseTime,

        config.CHART_CANDLE_COUNT
      );
    }

    // ========================================
    // VALIDATE CHART DATA
    // ========================================

    if (
      chartCandles.length < 2 ||

      chartCandles.at(-1)?.openTime !==
        pending.candleOpenTime
    ) {

      throw new Error(
        "Chưa có đủ dữ liệu biểu đồ Extreme"
      );
    }

    // ========================================
    // CREATE EXTREME CHART
    // ========================================

    const chartStarted = Date.now();
    const image = createExtremeChart(

      symbol,

      chartCandles
    );
    log(`[CHART TIME] ${symbol} | ${Date.now()-chartStarted}ms`);

    // ========================================
    // SEND TELEGRAM - EXTREME CAPTION
    // ========================================

    log(
      `[EXTREME TELEGRAM SEND] ${symbol}`
    );

    await sendPhoto(

      symbol,

      image,

      "EXTREME"
    );

    // ========================================
    // SAVE ALERT SUCCESS
    // ========================================

    markExtremeAlertSent(

      state,

      pending
    );

    sentCount++;

    log(
      `[EXTREME TELEGRAM SENT] ${symbol}`
    );
  }

  return sentCount;
}