'use strict';

/**
 * Threshold & Anti-Glitch Alert Engine
 * Supports two-tier warning/danger thresholds, sustain debounce, and cooldown.
 */
class AlertEngine {
  constructor(config = {}) {
    this.updateConfig(config);
    this.dangerSinceMs = null;
    this.lastAlertAtMs = null;
    this.peakDuringBreachMv = 0;
    this.alertCount = 0;
  }

  updateConfig(config = {}) {
    this.config = {
      warningThresholdMv: Number(config.warningThresholdMv || 180),
      dangerThresholdMv: Number(config.dangerThresholdMv || 260),
      maxDisplayMv: Number(config.maxDisplayMv || 350),
      sustainDurationMs: Number(config.sustainDurationMs !== undefined ? config.sustainDurationMs : 300),
      cooldownMs: Number(config.cooldownMs || 2500),
      autoPauseOnDanger: Boolean(config.autoPauseOnDanger),
      alertAudio: config.alertAudio !== false,
      alertVibrate: config.alertVibrate !== false,
    };
  }

  resetSession() {
    this.dangerSinceMs = null;
    this.lastAlertAtMs = null;
    this.peakDuringBreachMv = 0;
    this.alertCount = 0;
  }

  /**
   * Evaluate a new RMS reading (in mV).
   * Returns { zone: 'safe'|'warning'|'danger', triggered: boolean, event: object|null }
   */
  evaluate(rmsMv, nowMs = Date.now()) {
    const { warningThresholdMv, dangerThresholdMv, sustainDurationMs, cooldownMs } = this.config;

    if (rmsMv >= dangerThresholdMv) {
      if (this.dangerSinceMs === null) {
        this.dangerSinceMs = nowMs;
        this.peakDuringBreachMv = rmsMv;
      } else if (rmsMv > this.peakDuringBreachMv) {
        this.peakDuringBreachMv = rmsMv;
      }

      const sustainMs = nowMs - this.dangerSinceMs;
      const cooldownPassed = this.lastAlertAtMs === null || nowMs - this.lastAlertAtMs >= cooldownMs;

      if (sustainMs >= sustainDurationMs && cooldownPassed) {
        this.lastAlertAtMs = nowMs;
        this.alertCount += 1;
        const event = {
          level: 'danger',
          rmsMv: Number(rmsMv.toFixed(1)),
          peakMv: Number(this.peakDuringBreachMv.toFixed(1)),
          thresholdMv: dangerThresholdMv,
          sustainMs: Math.round(sustainMs),
          createdAt: new Date(nowMs).toISOString(),
        };
        return { zone: 'danger', triggered: true, sustainMs, event };
      }
      return { zone: 'danger', triggered: false, sustainMs, event: null };
    }

    // Dropped below danger threshold -> reset breach timer
    this.dangerSinceMs = null;
    this.peakDuringBreachMv = 0;

    if (rmsMv >= warningThresholdMv) {
      return { zone: 'warning', triggered: false, sustainMs: 0, event: null };
    }
    return { zone: 'safe', triggered: false, sustainMs: 0, event: null };
  }
}

module.exports = { AlertEngine };
