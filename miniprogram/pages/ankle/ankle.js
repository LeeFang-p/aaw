'use strict';

const api = require('../../utils/api');

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function calcMedian(arr) {
  const c = arr.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!c.length) return 65;
  const m = Math.floor(c.length / 2);
  return c.length % 2 ? c[m] : (c[m - 1] + c[m]) / 2;
}

Page({
  data: {
    statusBarHeight: 24,
    mode: 'keep',
    foot: 'left',
    targetSets: 20,
    holdSec: 4,
    paused: false,
    autoDemo: false,
    simHolding: false,
    bleConnected: false,
    showSkipCal: false,
    statusCounterText: '校准 0 / 5 次',
    phaseLabel: '前 5 次自动校准',
    liveRmsText: '0',
    overRedline: false,
    showTable: false,
    showDone: false,
    days: [],
    finalSets: 0,
    finalRate: 0,
    finalDur: 0,
  },

  onLoad(options) {
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const mode = options && options.mode === 'beat' ? 'beat' : 'keep';
    const foot = options && options.foot === 'right' ? 'right' : 'left';
    const cfg = api.getCachedConfig() || {};
    const targetSets = Math.max(5, Math.min(50, Number((options && options.sets) || cfg.targetReps || 20)));
    const holdSec = Math.max(3, Math.min(5, Number((options && options.hold) || cfg.holdSec || 4)));

    const app = getApp();
    const ble = app && app.globalData && app.globalData.bleManager;
    this._cfg = cfg;
    this._ble = ble;
    this._lowerPct = Math.max(40, Math.min(95, Number(cfg.lowerBoundPct || 70)));
    this._upperPct = Math.max(105, Math.min(200, Number(cfg.upperBoundPct || 130)));
    this._calReps = Math.max(3, Math.min(10, Number(cfg.calibrationReps || 5)));

    this._personalBaseMv = 0;
    this._rangeMinMv = 35;
    this._rangeMaxMv = 110;
    let hasOldBase = false;
    try {
      const saved = wx.getStorageSync(`aaw_ank_base_${api.getPatientId()}`);
      if (saved && saved.baseMv > 0) {
        this._personalBaseMv = Number(saved.baseMv);
        this._rangeMinMv = Math.max(10, Math.round((this._personalBaseMv * this._lowerPct) / 100));
        this._rangeMaxMv = Math.max(this._rangeMinMv + 12, Math.round((this._personalBaseMv * this._upperPct) / 100));
        hasOldBase = true;
      }
    } catch (e) {}

    this._stage = 'calibrating';
    this._calPeaks = [];
    this._curCalPeak = 0;
    this._active = false;
    this._timeline = [];
    this._elapsedSec = 0;
    this._lastPhaseIdx = -1;
    this._completedReps = 0;
    this._qualifiedReps = 0;
    this._curRepFrames = 0;
    this._curRepInRange = 0;
    this._curRepSum = 0;
    this._smoothRms = 0;
    this._footAngleDeg = 0;
    this._combo = 0;
    this._judgeText = '';
    this._judgeColor = '#4ade80';
    this._judgeAlpha = 0;
    this._rmsSum = 0;
    this._rmsCnt = 0;
    this._maxRms = 0;
    this._alertCount = 0;
    this._lastRedAt = 0;
    this._startedAt = Date.now();
    this._uiTick = 0;

    this.setData({
      statusBarHeight: win.statusBarHeight || 24,
      mode,
      foot,
      targetSets,
      holdSec,
      showSkipCal: hasOldBase,
      statusCounterText: `校准 0 / ${this._calReps} 次`,
      phaseLabel: `前 ${this._calReps} 次自动校准`,
      bleConnected: Boolean(ble && ble.connected && ble.mode === 'ble'),
    });

    this._buildCalTimeline();
    this._loadCheckin();
  },

  onReady() { this._initCanvas(); },
  onUnload() { this._stopLoop(); },

  async _loadCheckin() {
    const res = await api.fetchAnkleCheckin();
    if (res && res.days) this.setData({ days: res.days });
  },

  _buildCalTimeline() {
    const list = [];
    let t = 1.6;
    list.push({ type: 'ready', repIdx: 0, start: 0, end: t, dur: t, label: `前 ${this._calReps} 次校准`, sub: '舒适力度踩油门', color: '#0284c7', active: false, targetDeg: 0 });
    for (let i = 1; i <= this._calReps; i++) {
      list.push({ type: 'cal_press', repIdx: i, start: t, end: t + 2.5, dur: 2.5, label: `校准 ${i}/${this._calReps} · 踩油门`, sub: '平稳下踩采样', color: '#0ea5e9', active: true, targetDeg: -48 });
      t += 2.5;
      list.push({ type: 'cal_rest', repIdx: i, start: t, end: t + 1.5, dur: 1.5, label: '缓慢放松', sub: '准备下一次', color: '#94a3b8', active: false, targetDeg: 0 });
      t += 1.5;
    }
    this._timeline = list;
    this._totalDurSec = t;
  },

  _buildFormalTimeline() {
    const { targetSets, holdSec } = this.data;
    const list = [];
    let t = 1.6;
    list.push({ type: 'ready', repIdx: 0, start: 0, end: t, dur: t, label: '正式训练开始', sub: `合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`, color: '#14b8a6', active: false, targetDeg: 0 });
    for (let r = 1; r <= targetSets; r++) {
      list.push({ type: 'plantar', repIdx: r, start: t, end: t + holdSec, dur: holdSec, label: `第 ${r} 次 · 踩油门`, sub: `保持在 ${this._rangeMinMv}–${this._rangeMaxMv} mV`, color: '#f97316', active: true, targetDeg: -50 });
      t += holdSec;
      list.push({ type: 'rest', repIdx: r, start: t, end: t + 2, dur: 2, label: '缓慢放松', sub: '回中立位', color: '#94a3b8', active: false, targetDeg: 0 });
      t += 2;
    }
    this._timeline = list;
    this._totalDurSec = t;
  },

  _enterFormal() {
    this._stage = 'training';
    this._elapsedSec = 0;
    this._lastPhaseIdx = -1;
    this._completedReps = 0;
    this._qualifiedReps = 0;
    this._curRepFrames = 0;
    this._curRepInRange = 0;
    this._curRepSum = 0;
    this._startedAt = Date.now();
    this._buildFormalTimeline();
    this.setData({
      showSkipCal: false,
      statusCounterText: `00/${this.data.targetSets} · 合格 0`,
      phaseLabel: `合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`,
    });
  },

  skipCalibration() {
    if (this._stage === 'calibrating' && this._personalBaseMv > 0) this._enterFormal();
  },

  _findPhase(sec) {
    for (let i = 0; i < this._timeline.length; i++) {
      const p = this._timeline[i];
      if (sec >= p.start && sec < p.end) return { idx: i, phase: p, next: this._timeline[i + 1] || null };
    }
    const last = this._timeline[this._timeline.length - 1];
    return { idx: this._timeline.length - 1, phase: last, next: null };
  },

  _initCanvas() {
    wx.createSelectorQuery()
      .select('#ankleCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
        const dpr = Math.min(win.pixelRatio || 2, 2);
        this._cw = res[0].width;
        this._ch = res[0].height;
        canvas.width = Math.round(this._cw * dpr);
        canvas.height = Math.round(this._ch * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        this._canvas = canvas;
        this._ctx = ctx;
        this._active = true;
        this._lastTickMs = Date.now();
        this._loop();
      });
  },

  _stopLoop() {
    this._active = false;
    if (this._rafId && this._canvas && this._canvas.cancelAnimationFrame) {
      this._canvas.cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
  },

  _loop() {
    if (!this._active || !this._canvas) return;
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - this._lastTickMs) / 1000));
    this._lastTickMs = now;

    if (!this.data.paused) this._elapsedSec += dt;
    if (this._elapsedSec >= this._totalDurSec) {
      if (this._stage === 'calibrating') {
        const base = Math.max(18, Math.round(calcMedian(this._calPeaks) * 10) / 10);
        this._personalBaseMv = base;
        this._rangeMinMv = Math.max(10, Math.round((base * this._lowerPct) / 100));
        this._rangeMaxMv = Math.max(this._rangeMinMv + 12, Math.round((base * this._upperPct) / 100));
        try { wx.setStorageSync(`aaw_ank_base_${api.getPatientId()}`, { baseMv: base, updatedAt: now }); } catch (e) {}
        this._enterFormal();
      } else {
        this._finish(false);
        return;
      }
    }

    const phaseInfo = this._findPhase(this._elapsedSec);
    const { idx, phase } = phaseInfo;
    const cfg = this._cfg || {};
    const redlineOn = cfg.redlineEnabled !== false;
    const dangerMv = Math.max(120, Number(cfg.dangerThresholdMv || 260));
    const demoBase = this._personalBaseMv > 0 ? this._personalBaseMv : 75;

    let liveRms = 7;
    const ble = this._ble;
    if (ble && ble.connected && ble.mode === 'ble') {
      liveRms = ble.stats && ble.stats.leadOff ? 0 : Number((ble.stats && ble.stats.rmsMv) || 0);
    } else if (this.data.simHolding) {
      liveRms = demoBase * 1.02;
    } else if (this.data.autoDemo) {
      liveRms = phase.active ? demoBase * 0.98 : 8;
    }
    this._smoothRms += (liveRms - this._smoothRms) * 0.25;

    const inRange = this._stage === 'training'
      ? (this._smoothRms >= this._rangeMinMv && this._smoothRms <= this._rangeMaxMv)
      : (this._smoothRms >= 15);
    const overRed = redlineOn && this._smoothRms >= dangerMv;
    if (overRed && now - this._lastRedAt > 1800) {
      this._lastRedAt = now;
      this._alertCount += 1;
      wx.vibrateLong({ fail() {} });
    }

    if (idx !== this._lastPhaseIdx) {
      const prev = this._lastPhaseIdx >= 0 ? this._timeline[this._lastPhaseIdx] : null;
      if (prev && prev.type === 'cal_press') {
        this._calPeaks.push(Math.max(20, Math.round(this._curCalPeak || 60)));
        this._curCalPeak = 0;
        this.setData({ statusCounterText: `校准 ${this._calPeaks.length} / ${this._calReps} 次` });
      } else if (prev && prev.type === 'plantar') {
        this._completedReps += 1;
        const ratio = this._curRepFrames > 0 ? (this._curRepInRange / this._curRepFrames) : 0;
        const mean = this._curRepFrames > 0 ? (this._curRepSum / this._curRepFrames) : 0;
        if (ratio >= 0.45) {
          this._qualifiedReps += 1;
          this._combo += 1;
          this._judgeText = `✓ 第 ${this._completedReps} 次合格`;
          this._judgeColor = '#4ade80';
          wx.vibrateShort({ type: 'light', fail() {} });
        } else {
          this._combo = 0;
          this._judgeText = mean < this._rangeMinMv ? '偏低' : '超上限';
          this._judgeColor = mean < this._rangeMinMv ? '#f59e0b' : '#ef4444';
        }
        this._judgeAlpha = 1;
        this._curRepFrames = 0;
        this._curRepInRange = 0;
        this._curRepSum = 0;
        this.setData({
          statusCounterText: `${String(this._completedReps).padStart(2, '0')}/${this.data.targetSets} · 合格 ${this._qualifiedReps}`,
        });
      }
      this._lastPhaseIdx = idx;
      this.setData({ phaseLabel: phase.label });
    }

    if (!this.data.paused && phase.active) {
      if (phase.type === 'cal_press') {
        if (this._smoothRms > this._curCalPeak) this._curCalPeak = this._smoothRms;
      } else if (phase.type === 'plantar') {
        this._curRepFrames += 1;
        this._curRepSum += this._smoothRms;
        this._rmsSum += this._smoothRms;
        this._rmsCnt += 1;
        if (this._smoothRms > this._maxRms) this._maxRms = this._smoothRms;
        if (inRange && !overRed) this._curRepInRange += 1;
      }
    }

    const tgtDeg = phase.active ? (this._smoothRms >= 15 || this.data.autoDemo ? phase.targetDeg : phase.targetDeg * 0.35) : 0;
    this._footAngleDeg += (tgtDeg - this._footAngleDeg) * Math.min(1, dt * 6);
    this._judgeAlpha = Math.max(0, this._judgeAlpha - dt * 0.65);

    this._uiTick += dt;
    if (this._uiTick >= 0.14) {
      this._uiTick = 0;
      this.setData({ liveRmsText: String(Math.round(this._smoothRms)), overRedline: overRed });
    }

    if (this.data.mode === 'keep') {
      this._drawKeep(phaseInfo, inRange, overRed, dangerMv);
    } else {
      this._drawBeat(phaseInfo, inRange, overRed, dangerMv);
    }

    this._rafId = this._canvas.requestAnimationFrame(() => this._loop());
  },

  _drawFootDiagram(ctx, w, yTop, h, phase, isDark) {
    const cx = w * 0.42;
    const ankleY = yTop + h * 0.62;
    const isRight = this.data.foot === 'right';
    const dir = isRight ? 1 : -1;

    drawRoundedRect(ctx, 12, yTop, w - 24, h - 8, 14);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText(isRight ? '右脚 R · 踩油门示意' : '左脚 L · 踩油门示意', 22, yTop + 18);

    ctx.save();
    ctx.translate(cx, ankleY);
    ctx.beginPath();
    ctx.moveTo(-13 * dir, -h * 0.42);
    ctx.quadraticCurveTo(-22 * dir, -h * 0.2, -12 * dir, -4);
    ctx.lineTo(12 * dir, -4);
    ctx.quadraticCurveTo(16 * dir, -h * 0.2, 11 * dir, -h * 0.42);
    ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    if (phase.active) {
      ctx.beginPath();
      ctx.arc(-12 * dir, -h * 0.22, 11, 0, Math.PI * 2);
      ctx.fillStyle = this._stage === 'calibrating' ? 'rgba(14,165,233,0.45)' : 'rgba(249,115,22,0.45)';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = phase.color;
    ctx.fill();

    ctx.save();
    ctx.rotate((-this._footAngleDeg * Math.PI) / 180 * dir);
    ctx.beginPath();
    ctx.moveTo(-11 * dir, -4);
    ctx.quadraticCurveTo(-16 * dir, 13, -4 * dir, 15);
    ctx.lineTo(44 * dir, 14);
    ctx.quadraticCurveTo(54 * dir, 12, 52 * dir, 3);
    ctx.quadraticCurveTo(40 * dir, -4, 12 * dir, -5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(249,115,22,0.14)';
    ctx.fill();
    ctx.strokeStyle = phase.active ? phase.color : (isDark ? '#e2e8f0' : '#334155');
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    ctx.textAlign = 'right';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillStyle = phase.active ? phase.color : (isDark ? '#e2e8f0' : '#0f172a');
    ctx.fillText(phase.active ? `↓ 踩油门 ${Math.max(0, Math.round(-this._footAngleDeg))}°` : '中立位放松', w - 22, yTop + h * 0.45);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.fillText(this._stage === 'calibrating' ? `采样 ${this._calPeaks.length}/${this._calReps}` : `合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`, w - 22, yTop + h * 0.72);
  },

  _drawBeat(phaseInfo, inRange, overRed, dangerMv) {
    const ctx = this._ctx;
    const w = this._cw;
    const h = this._ch;
    const { phase } = phaseInfo;
    ctx.fillStyle = '#0b1024';
    ctx.fillRect(0, 0, w, h);

    const footH = Math.min(130, h * 0.26);
    const judgeY = h - footH - 32;
    const laneW = Math.min(180, w * 0.50);
    const laneX = (w - laneW) / 2;

    drawRoundedRect(ctx, laneX, 10, laneW, judgeY + 6, 14);
    ctx.fillStyle = 'rgba(15,23,42,0.85)';
    ctx.fill();
    ctx.strokeStyle = overRed ? '#ff3b30' : 'rgba(45,212,191,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const pxPerSec = Math.max(46, (judgeY - 26) / 5.5);
    ctx.save();
    drawRoundedRect(ctx, laneX + 3, 13, laneW - 6, judgeY, 12);
    ctx.clip();
    for (let i = 0; i < this._timeline.length; i++) {
      const it = this._timeline[i];
      if (!it.active) continue;
      const yB = judgeY - (it.start - this._elapsedSec) * pxPerSec;
      const yT = judgeY - (it.end - this._elapsedSec) * pxPerSec;
      if (yB < -20 || yT > judgeY + 30) continue;
      const isNow = this._elapsedSec >= it.start && this._elapsedSec <= it.end;
      const lit = isNow && inRange && !overRed;
      drawRoundedRect(ctx, laneX + 14, yT, laneW - 28, Math.max(18, yB - yT), 10);
      ctx.fillStyle = lit ? it.color : (it.type === 'cal_press' ? 'rgba(14,165,233,0.34)' : 'rgba(249,115,22,0.34)');
      ctx.fill();
      ctx.strokeStyle = it.color;
      ctx.lineWidth = lit ? 3 : 1.5;
      ctx.stroke();

      const midY = Math.max(yT + 18, Math.min(judgeY - 10, (yT + yB) / 2));
      ctx.textAlign = 'center';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(it.type === 'cal_press' ? `校准 ${it.repIdx}/${this._calReps}` : `↓ 踩油门 #${it.repIdx}`, w / 2, midY);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(laneX - 14, judgeY);
    ctx.lineTo(laneX + laneW + 14, judgeY);
    ctx.strokeStyle = overRed ? '#ff3b30' : '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();

    const mX = Math.max(14, (laneX - 20) / 2);
    const mH = judgeY - 40;
    const maxS = Math.max(this._rangeMaxMv * 1.4, dangerMv * 1.15, 220);
    drawRoundedRect(ctx, mX, 26, 16, mH, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    if (this._stage === 'training') {
      const yL = 26 + mH - Math.min(1, this._rangeMinMv / maxS) * mH;
      const yH = 26 + mH - Math.min(1, this._rangeMaxMv / maxS) * mH;
      ctx.fillStyle = 'rgba(34,197,94,0.32)';
      ctx.fillRect(mX, yH, 16, Math.max(4, yL - yH));
    }
    const fH = Math.max(0, Math.min(mH, (this._smoothRms / maxS) * mH));
    if (fH > 1) {
      drawRoundedRect(ctx, mX, 26 + mH - fH, 16, fH, 8);
      ctx.fillStyle = overRed ? '#ff3b30' : (inRange ? '#22c55e' : '#38bdf8');
      ctx.fill();
    }

    if (this._judgeAlpha > 0.05) {
      ctx.save();
      ctx.globalAlpha = this._judgeAlpha;
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = this._judgeColor;
      ctx.textAlign = 'center';
      ctx.fillText(this._judgeText, laneX + laneW + (w - laneX - laneW) / 2, judgeY - 16);
      ctx.restore();
    }

    this._drawFootDiagram(ctx, w, h - footH, footH, phase, true);
  },

  _drawKeep(phaseInfo, inRange, overRed, dangerMv) {
    const ctx = this._ctx;
    const w = this._cw;
    const h = this._ch;
    const { phase } = phaseInfo;
    ctx.fillStyle = '#f3f6fb';
    ctx.fillRect(0, 0, w, h);

    const footH = Math.min(134, h * 0.27);
    const areaH = h - footH - 10;
    const cx = w / 2;
    const cy = Math.max(112, areaH * 0.43);
    const r = Math.min(92, areaH * 0.31, w * 0.27);
    const prog = Math.max(0, Math.min(1, (this._elapsedSec - phase.start) / Math.max(0.1, phase.dur)));
    const rem = Math.max(0, phase.end - this._elapsedSec);
    const ok = phase.active && inRange && !overRed;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 11;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
    ctx.strokeStyle = overRed ? '#ff3b30' : (ok ? '#22c55e' : phase.color);
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = 'bold 36px sans-serif';
    ctx.fillStyle = overRed ? '#dc2626' : '#0f172a';
    ctx.fillText(rem.toFixed(1) + 's', cx, cy + 8);
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = phase.active ? phase.color : '#64748b';
    ctx.fillText(phase.label, cx, cy - 30);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = ok ? '#16a34a' : (phase.active ? '#d97706' : '#64748b');
    const cue = overRed ? '超上限 · 轻一点' : (phase.active ? (ok ? '✓ 落在合格区间' : '请踩油门达标') : '自然放松呼吸');
    ctx.fillText(cue, cx, cy + 30);

    const barY = cy + r + 22;
    if (barY + 24 < h - footH) {
      const bw = Math.min(260, w - 48);
      const bx = (w - bw) / 2;
      const maxS = Math.max(this._rangeMaxMv * 1.4, dangerMv * 1.1, 200);
      drawRoundedRect(ctx, bx, barY, bw, 10, 5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();
      if (this._stage === 'training') {
        const x1 = bx + Math.min(1, this._rangeMinMv / maxS) * bw;
        const x2 = bx + Math.min(1, this._rangeMaxMv / maxS) * bw;
        ctx.fillStyle = 'rgba(34,197,94,0.35)';
        ctx.fillRect(x1, barY, Math.max(5, x2 - x1), 10);
      }
      const curX = bx + Math.max(0, Math.min(1, this._smoothRms / maxS)) * bw;
      ctx.beginPath();
      ctx.arc(curX, barY + 5, 7, 0, Math.PI * 2);
      ctx.fillStyle = overRed ? '#dc2626' : (inRange ? '#16a34a' : '#0284c7');
      ctx.fill();
    }

    this._drawFootDiagram(ctx, w, h - footH, footH, phase, false);
  },

  switchMode(e) { this.setData({ mode: e.currentTarget.dataset.mode === 'beat' ? 'beat' : 'keep' }); },
  toggleFoot() { this.setData({ foot: this.data.foot === 'right' ? 'left' : 'right' }); },
  togglePause() { this.setData({ paused: !this.data.paused }); },
  toggleAuto() { this.setData({ autoDemo: !this.data.autoDemo }); },
  onHoldStart() { this.setData({ simHolding: true }); },
  onHoldEnd() { this.setData({ simHolding: false }); },
  openTable() { this._loadCheckin(); this.setData({ showTable: true }); },
  closeTable() { this.setData({ showTable: false }); },
  closeDone() { this.setData({ showDone: false }); },
  onBack() { this._finish(true); },
  onFinishTap() { this._finish(false); },
  goHome() { wx.navigateBack({ fail() { wx.reLaunch({ url: '/pages/index/index' }); } }); },
  restartSession() {
    this._stage = 'calibrating';
    this._calPeaks = [];
    this._curCalPeak = 0;
    this._elapsedSec = 0;
    this._lastPhaseIdx = -1;
    this._completedReps = 0;
    this._qualifiedReps = 0;
    this._startedAt = Date.now();
    this._buildCalTimeline();
    this.setData({ showDone: false, statusCounterText: `校准 0 / ${this._calReps} 次`, phaseLabel: `前 ${this._calReps} 次自动校准`, paused: false });
    this._active = true;
    this._lastTickMs = Date.now();
    this._loop();
  },

  async _finish(aborted) {
    this._stopLoop();
    const done = this._stage === 'training' ? this._completedReps : 0;
    const qual = this._stage === 'training' ? this._qualifiedReps : 0;
    if (aborted && done === 0) {
      this.goHome();
      return;
    }
    const finalDone = Math.max(done, aborted ? 0 : this.data.targetSets);
    const dur = Math.max(1, Math.round((Date.now() - this._startedAt) / 1000));
    const rate = this.data.targetSets > 0 ? Math.min(100, Math.round((qual / this.data.targetSets) * 100)) : 0;
    const avgRms = this._rmsCnt > 0 ? Math.round((this._rmsSum / this._rmsCnt) * 10) / 10 : 0;
    const res = await api.saveAnkleCheckin({
      foot: this.data.foot,
      mode: this.data.mode,
      targetReps: this.data.targetSets,
      targetSets: this.data.targetSets,
      holdSec: this.data.holdSec,
      completedReps: finalDone,
      setsCompleted: finalDone,
      qualifiedReps: qual,
      complianceRate: rate,
      baselineMv: this._personalBaseMv,
      rangeMinMv: this._rangeMinMv,
      rangeMaxMv: this._rangeMaxMv,
      avgRmsMv: avgRms,
      maxRmsMv: Math.round(this._maxRms * 10) / 10,
      alertCount: this._alertCount,
      durationSec: dur,
      sourceMode: this.data.bleConnected ? 'ble' : 'simulator',
    });
    this.setData({
      showDone: true,
      finalSets: qual,
      finalRate: rate,
      finalDur: dur,
      days: (res && res.days) || this.data.days,
    });
  },
});
