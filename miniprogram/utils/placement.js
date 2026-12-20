'use strict';

const api = require('./api');
const { median } = require('./signalCheck');

function reference(history) {
  if (!history.length) return null;
  const center = median(history.map(h => h.baselineMv));
  const spread = median(history.map(h => Math.abs(h.baselineMv - center)));
  const noise = median(history.map(h => h.noiseMadMv));
  // 原型复核门槛。历史少时也留出佩戴变化的空间，绝不放宽信号质量门槛。
  return { center, tolerance: Math.max(8, center * 0.5, 4.5 * spread, 6 * noise) };
}

class Placement {
  constructor() {
    this.side = null;
    this.mark = null;
  }

  context(manager, profile = api.getLocalProfile()) {
    const deviceId = manager.deviceId;
    const muscle = profile && profile.muscle;
    const key = JSON.stringify([profile && profile.id, muscle, deviceId,
      manager.processor.sampleRateHz, manager.processor.notch50Hz]);
    if (this.key !== key) {
      this.key = key;
      this.pending = null;
      this.side = this.mark = null;
    }
    const all = api.fitHistory(profile).filter(h => h.deviceId === deviceId &&
      h.rate === manager.processor.sampleRateHz && h.notch === manager.processor.notch50Hz);
    const side = this.side == null ? (all[0] && all[0].side) || 0 : this.side;
    const history = all.filter(h => h.side === side);
    const mark = this.mark == null ? (history[0] && history[0].mark) || '' : this.mark;
    const fit = { muscle, side, mark, deviceId, rate: manager.processor.sampleRateHz, notch: manager.processor.notch50Hz };
    return { profile, fit, history, habit: api.getEffortHabit(profile, fit), ref: reference(history) };
  }

  // 检测到与历史显著不符的静息值，需再次固定、独立采集确认。
  needsRepeat(context, baseline) {
    const { ref, fit } = context;
    if (!ref || Math.abs(baseline - ref.center) <= ref.tolerance) {
      this.pending = null;
      return false;
    }
    const prev = this.pending;
    if (prev && Date.now() - prev.at < 120000 && api.sameFit(prev.fit, fit) &&
        prev.fit.mark === fit.mark && Math.abs(baseline - prev.baseline) <= Math.max(4, baseline * 0.2)) {
      this.pending = null;
      return false;
    }
    this.pending = { fit, baseline, at: Date.now() };
    return true;
  }

  commit(context, event) {
    const { profile, fit } = context;
    if (!profile) return !api.getLocalProfile();
    const habit = api.saveEffortHabit(profile, event, fit);
    if (!habit) return false;
    event.firstRecord = !context.habit;
    return true;
  }
}

// 仅映射游戏操作量。避免放大弱响应，告警、原始读数和报告始终用实际净值。
function gameInput(mv, peak, config) {
  const target = Number(config.targetMinMv || 70);
  const warning = Number(config.warningThresholdMv || 180);
  if (!(peak > 0) || peak < target / 3 || mv >= warning || warning <= target) return mv;
  const gain = Math.max(1, Math.min(1.5, target / peak));
  return Math.min(mv * gain, warning);
}

module.exports = { Placement, gameInput };
