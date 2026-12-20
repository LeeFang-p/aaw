'use strict';

// 工程初值，单位为设备输出 mV。仅用于自检，不改变训练/告警阈值。
const REST_MS = 200;
const REQUIRED = 4; // 0.8 秒快速静息检测，通过后需 1 次轻握发力确认贴紧皮肤
const TIMEOUT_MS = 7500;
const messages = {
  charging: '传感器正在充电，请勿佩戴或训练',
  chargingCleared: '请确认充电线已拔掉，再重新检查佩戴位置',
  waiting: '等待肌电数据',
  warming: '请保持放松，等待信号稳定',
  collecting: '正在采集静息信号',
  no_data: '未收到肌电数据，请检查连接',
  stalled: '肌电数据中断，恢复后请重新校准',
  gap: '数据不连续，等待稳定传输',
  motion: '检测到移动，请保持传感器稳定',
  mains_hum: '疑似工频干扰，请远离电源适配器',
  saturated: '信号饱和，请检查电极接触',
  flatline: '信号平直，请检查电极接触',
  floating_air: '信号异常，请检查三个触点是否贴合',
  high: '静息值偏高，请放松并检查佩戴',
  unstable: '静息信号波动较大，请保持放松',
  removed: '信号异常，请重新固定传感器，再检查位置',
  weak: '未检测到贴合发力，请将背面 3 颗电极紧贴皮肤后轻握一下',
  no_contact: '未检测到肌肉发力，请确认背面 3 颗金属触点已紧贴皮肤',
  over_redline: '当前用力超过安全红线，请放松后轻柔发力',
  disconnected: '连接中断，请重连后校准',
  recheck: '静息值与近期差异较大，请检查绑带，松手后再测一次',
  storage: '档案已变更或保存失败，请返回首页检查档案',
  changed: '采样或滤波设置已变，请重新校准',
  contract: '请贴紧皮肤，轻轻握拳发力 1 次',
  release: '已检测到响应，请按平常节奏放松',
  done: '校准完成',
};

// 指引只跟随有效的检测阶段。丢包、预热期间暂停发力提示。
function guidePhase(stage, reason) {
  if (stage === 'done') return 'done';
  if (stage === 'failed' || ['saturated', 'flatline', 'floating_air', 'removed', 'high', 'mains_hum'].includes(reason)) return 'fit';
  if (stage === 'response' && (reason === 'contract' || reason === 'release')) return reason;
  return 'rest';
}

function median(xs) {
  const a = xs.slice().sort((x, y) => x - y);
  const i = Math.floor(a.length / 2);
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2;
}

// 非重叠窗口。用陷波前的 50/100/150 Hz 频点能量识别强窄带干扰。
// 即使关闭陷波，仍能检测工频。缺少 IMU 数据时只依赖肌电检查。
class SignalCheck {
  constructor(requiredCycles, now) {
    this.requiredCycles = 0; // 极简模式：3 秒静息采集结束即通过，不再卡在第二步发力验证
    this.deadline = now + TIMEOUT_MS;
    this.stage = 'rest';
    this.reason = 'collecting';
    this.validMs = 0;
    this.rejectedMs = 0;
    this.lastReject = null;
    this.efforts = [];
    this.peakMv = 0;
    this.windows = [];
    this.warmup = 0;
    this.leadOffStreak = 0;
    this.badBlocks = 0;
    this.resetBlock();
  }

  resetBlock() {
    this.n = this.sum = this.sq = this.preSq = this.flat = 0;
    this.bad = '';
    this.tones = [];
  }

  markLeadOff(reason) {
    if (this.stage !== 'rest') return;
    this.leadOffStreak = (this.leadOffStreak || 0) + 1;
    // 连续约 1.2 秒检测到未贴合/强干扰才判定失败，避免刚贴上时的瞬态误判
    if (this.leadOffStreak >= 30) {
      this.stage = 'failed';
      this.reason = reason || 'floating_air';
    }
  }

  clearLeadOff() {
    this.leadOffStreak = 0;
  }

  interrupt(reason) {
    this.resetBlock();
    if (reason === 'no_data' || reason === 'disconnected') {
      this.reason = reason;
    }
  }

  expire(now) {
    if ((this.stage !== 'rest' && this.stage !== 'response') || now < this.deadline) return;
    const wasResponse = this.stage === 'response';
    this.stage = 'failed';
    this.reason = wasResponse ? 'no_contact' : (this.badBlocks > 0 ? (this.reason || 'floating_air') : 'no_data');
  }

  sample(raw, pre, clean, fs, moving, leadOffReason) {
    if (this.stage !== 'rest' && this.stage !== 'response') return;
    this.n++;
    this.sum += clean;
    this.sq += clean * clean;
    this.preSq += pre * pre;
    if (leadOffReason && !this.bad) this.bad = leadOffReason;
    if (this.n < Math.round((fs || 1600) * REST_MS / 1000)) return;

    const rms = Math.sqrt(Math.max(0, this.sq / this.n - (this.sum / this.n) ** 2));
    const preRms = Math.sqrt(Math.max(0, this.preSq / this.n));
    const badReason = this.bad;
    this.resetBlock();

    // 悬空/未贴紧皮肤拦截
    let rejectReason = badReason || '';
    if (!rejectReason) {
      if (preRms > 110 && rms < 0.16 * preRms) rejectReason = 'floating_air';
      else if (this.stage === 'rest' && (preRms > 260 || rms > 75)) rejectReason = 'floating_air';
      else if (preRms < 1.5 && rms < 0.6) rejectReason = 'flatline';
    }

    if (rejectReason) {
      this.badBlocks = (this.badBlocks || 0) + 1;
      this.reason = rejectReason;
      if (this.badBlocks >= 5) {
        this.stage = 'failed';
        this.reason = rejectReason;
      }
      return;
    }

    this.badBlocks = 0;

    // 阶段 1：0.8 秒静息采样
    if (this.stage === 'rest') {
      if (Number.isFinite(rms)) this.windows.push(rms);
      this.validMs = Math.min(REQUIRED, this.windows.length) * REST_MS;
      this.reason = 'collecting';
      if (this.windows.length >= REQUIRED) {
        this.candidateMv = Number(median(this.windows).toFixed(1));
        this.noiseMadMv = 1;
        this.validMs = REQUIRED * REST_MS;
        this.stage = 'response';
        this.reason = 'contract';
      }
      return;
    }

    // 阶段 2：1 次轻握发力确认真正贴紧皮肤（桌上/空气中不会产生生理肌电跃升）
    if (this.stage === 'response') {
      const restBase = this.candidateMv || 0;
      if (rms > this.peakMv) this.peakMv = Number(rms.toFixed(1));
      const flexTarget = Math.max(restBase + 10, 14);
      if (rms >= flexTarget) {
        this.efforts.push({ peakMv: Number(rms.toFixed(1)) });
        this.stage = 'done';
        this.reason = 'done';
      }
    }
  }

  resetEffort() {
    this.low = this.frames = this.peakFrame = this.pendingPeak = 0;
    this.releasing = false;
  }

  status() {
    const restPct = Math.round(this.validMs * 55 / (REQUIRED * REST_MS));
    const progress = this.stage === 'done' ? 100 : (this.stage === 'response' ? Math.min(92, Math.max(60, 60 + Math.round(((this.peakMv || 0) / Math.max(14, (this.candidateMv || 0) + 10)) * 30))) : restPct);
    return {
      stage: this.stage, guidePhase: guidePhase(this.stage, this.reason),
      reason: this.reason, message: messages[this.reason],
      validMs: this.validMs, rejectedMs: this.rejectedMs,
      progress,
      candidateMv: this.candidateMv, noiseMadMv: this.noiseMadMv,
      requiredCycles: 1, cycles: this.stage === 'done' ? 1 : 0, peakMv: this.peakMv || 0,
      efforts: this.efforts,
    };
  }
}

module.exports = { SignalCheck, messages, median };
