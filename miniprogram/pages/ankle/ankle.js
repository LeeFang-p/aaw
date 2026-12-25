'use strict';

const api = require('../../utils/api');
const sound = require('../../utils/soundManager');
const bgmCharts = require('../../utils/bgmCharts');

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
    navTopPx: 48,
    menuHeightPx: 32,
    navRightPx: 106,
    mode: 'keep',
    pace: 'gentle', // 'gentle' (16s/rep 舒缓默认) | 'standard' (12s/rep 标准)
    foot: 'left',
    targetSets: 20,
    holdSec: 6,
    relaxSec: 5,
    paused: false,
    autoDemo: false,
    simHolding: false,
    bleConnected: false,
    voiceOn: true,
    showSkipCal: false,
    statusCounterText: '校准 0 / 3 次',
    phaseLabel: '准备开始 · 轻松呼吸',
    phaseSub: '跟随青色 3D 示范裸足缓慢动作',
    remSecText: '4.0',
    phaseProgPct: 0,
    inRangeNow: false,
    syncedNow: false,
    guideDeg: 0,
    userDeg: 0,
    judgeText: '',
    judgeColor: '#10b981',
    meterRangeText: '慢速校准采样中',
    meterHintText: '保持放松，等待下一次下压',
    showZone: false,
    zoneLeftPct: 20,
    zoneWidthPct: 35,
    redlinePct: 85,
    orbPct: 4,
    liveRmsText: '0',
    overRedline: false,
    rmScoreText: '00000000',
    rmGrade: 'SSS',
    rmGradeClass: 'sss',
    rmHpPct: 100,
    rmSongProgPct: 0,
    rmFeverOn: false,
    rmPerfectCnt: 0,
    rmGreatCnt: 0,
    rmMissCnt: 0,
    rmMaxCombo: 0,
    showMore: false,
    showTable: false,
    showDone: false,
    showExitModal: false,
    exitDoneCount: 0,
    exitQualCount: 0,
    days: [],
    finalSets: 0,
    finalRate: 0,
    finalDur: 0,
  },

  onLoad(options) {
    const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    let navTopPx = (win.statusBarHeight || 24) + 6;
    let menuHeightPx = 32;
    let navRightPx = 108;
    try {
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      if (menu && menu.top) {
        navTopPx = menu.top;
        menuHeightPx = menu.height || 32;
        navRightPx = Math.max(100, (win.windowWidth || 375) - menu.left + 12);
      }
    } catch (e) {}

    const mode = options && options.mode === 'beat' ? 'beat' : 'keep';
    const foot = options && options.foot === 'right' ? 'right' : 'left';
    const posture = options && options.posture === 'standing' ? 'standing' : 'lying';
    if (options && options.voice !== undefined) {
      sound.setVoiceEnabled(options.voice !== '0');
    }
    const cfg = api.getCachedConfig() || {};
    const targetSets = Math.max(5, Math.min(50, Number((options && options.sets) || cfg.targetReps || 20)));
    const holdSec = Math.max(4, Math.min(8, Number((options && options.hold) || cfg.holdSec || 6)));
    const relaxSec = Math.max(4, Math.min(8, Number((options && options.relax) || cfg.relaxSec || 5)));

    const app = getApp();
    const ble = app && app.globalData && app.globalData.bleManager;
    this._cfg = cfg;
    this._ble = ble;
    this._lowerPct = Math.max(40, Math.min(95, Number(cfg.lowerBoundPct || 70)));
    this._upperPct = Math.max(105, Math.min(200, Number(cfg.upperBoundPct || 130)));
    this._calReps = 3; // 极简慢速 3 次校准，不拖沓
    this._minInRangeRatio = Math.max(0.3, Math.min(0.9, Number(cfg.minInRangeRatio || 60) / 100));
    this._relaxBoundPct = Math.max(15, Math.min(60, Number(cfg.relaxBoundPct || 30)));
    this._rampGraceSec = Math.max(0, Math.min(1.5, Number(cfg.rampGraceMs !== undefined ? cfg.rampGraceMs : 500) / 1000));

    this._personalRestMv = 8;
    this._personalBaseMv = 0;
    this._rangeMinMv = 35;
    this._rangeMaxMv = 110;
    let hasOldBase = false;
    let calibratedToday = false;
    try {
      const saved = wx.getStorageSync(`aaw_ank_base_${api.getPatientId()}`);
      if (saved && saved.baseMv > 0 && saved.restMv !== undefined) {
        this._personalRestMv = Math.max(2, Number(saved.restMv || 8));
        this._personalBaseMv = Math.max(this._personalRestMv + 12, Number(saved.baseMv));
        this._rangeMinMv = Math.max(this._personalRestMv + 6, Math.round((this._personalBaseMv * this._lowerPct) / 100));
        this._rangeMaxMv = Math.max(this._rangeMinMv + 12, Math.round((this._personalBaseMv * this._upperPct) / 100));
        hasOldBase = true;
        const toCnDateKey = (ts) => new Date((ts || Date.now()) + 8 * 3600000).toISOString().slice(0, 10);
        const todayStr = toCnDateKey(Date.now());
        const savedStr = saved.updatedAt ? toCnDateKey(saved.updatedAt) : '';
        calibratedToday = savedStr === todayStr && !(options && options.recal === '1');
      }
    } catch (e) {}

    this._stage = calibratedToday ? 'training' : 'calibrating';
    this._calRestSamples = [];
    this._calPeaks = [];
    this._curCalPeak = 0;
    this._active = false;
    this._timeline = [];
    this._elapsedSec = 0;
    this._lastPhaseIdx = -1;
    this._completedReps = 0;
    this._qualifiedReps = 0;
    this._underReps = 0;
    this._overReps = 0;
    this._relaxFailReps = 0;
    this._curRepFrames = 0;
    this._curRepInRange = 0;
    this._curRepSum = 0;
    this._restFrames = 0;
    this._restHighFrames = 0;
    this._curveSamples = [];
    this._curveTick = 0;
    this._smoothRms = 0;
    this._footAngleDeg = 0;   // 实时肌电驱动的 3D 裸足角度（+25° 勾脚 ～ -45° 下压）
    this._guideAngleDeg = 0;  // 慢节拍示范虚影角度
    this._combo = 0;
    this._rmMaxCombo = 0;
    this._rmPerfectCnt = 0;
    this._rmGreatCnt = 0;
    this._rmMissCnt = 0;
    this._rmScore = 0;
    this._rmHp = 100;
    this._rmParticles = [];
    this._rmShockwaves = [];
    this._rmPopups = [];
    this._rmShake = 0;
    this._rmRecoil = 0;
    this._rmWasPressing = false;
    this._rmHitFlash = 0;
    this._rmJudgeKind = '';
    this._rmJudgeTimer = 0;
    this._rmHoldTick = 0;
    this._rmLastBeatNode = -1;
    this._audioClockSec = 0;
    this._lastRawBgmT = -1;
    this._rmBassSmooth = 0;
    this._rmBandsSmooth = [0, 0, 0, 0, 0, 0, 0, 0];
    this._rmComboPop = 0;
    this._rmImgs = {};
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

    this._bgmKey = mode === 'beat' ? ((options && options.bgm) || 'edm') : 'keep';
    this._footSheets = { skin: null, guide: null };
    this.setData({
      statusBarHeight: win.statusBarHeight || 24,
      navTopPx,
      menuHeightPx,
      navRightPx,
      mode,
      foot,
      posture,
      targetSets,
      holdSec,
      relaxSec,
      voiceOn: sound.isVoiceEnabled(),
      showSkipCal: hasOldBase && !calibratedToday,
      statusCounterText: calibratedToday ? `00 / ${targetSets} 次` : `校准 0 / ${this._calReps} 次`,
      phaseLabel: calibratedToday ? '准备开始 · 舒缓节拍' : `先做 ${this._calReps} 次慢速校准`,
      bleConnected: Boolean(ble && ble.connected && ble.mode === 'ble'),
    });

    if (calibratedToday) {
      this._buildFormalTimeline();
      sound.playVoice('ready');
    } else {
      this._buildCalTimeline();
      sound.playVoice('cal_start');
    }
    sound.startBgm(this._bgmKey);
    this._loadCheckin();
  },

  onReady() { this._initCanvas(); },
  onHide() {
    if (!this.data.paused && !this.data.showDone) {
      this.setData({ paused: true });
      sound.pauseBgm();
    }
  },
  onUnload() { this._stopLoop(); sound.stopBgm(); },

  async _loadCheckin() {
    const res = await api.fetchAnkleCheckin();
    if (res && res.days) this.setData({ days: res.days });
  },

  _paceDurations() {
    if (this.data.pace === 'standard') {
      return { ready: 3.0, ramp: 1.5, hold: Math.max(4, Number(this.data.holdSec || 5) - 1), back: 1.5, rest: Math.max(3, Number(this.data.relaxSec || 4) - 1) };
    }
    // 默认舒缓模式（16 秒/次）：2.5s 慢压 -> 6s 保持 -> 2.5s 慢回 -> 5s 放松
    return { ready: 4.0, ramp: 2.5, hold: Math.max(5, Number(this.data.holdSec || 6)), back: 2.5, rest: Math.max(4, Number(this.data.relaxSec || 5)) };
  },

  _buildCalTimeline() {
    const p = this._paceDurations();
    const list = [];
    let t = 3.0;
    // Step 1: 3s Resting Baseline Measurement (just like the mini-games!)
    list.push({ type: 'cal_rest_base', repIdx: 0, start: 0, end: t, dur: t, label: '保持完全放松', sub: '采集静息基线，请勿发力', color: '#0284c7', active: false, fromDeg: 0, toDeg: 0 });
    // Step 2: 3 Comfortable Plantarflexion Reps to measure personal active force peak
    for (let i = 1; i <= this._calReps; i++) {
      list.push({ type: 'cal_ramp', repIdx: i, start: t, end: t + p.ramp, dur: p.ramp, label: '舒适下压脚尖', sub: `基线校准 ${i} / ${this._calReps} · 按舒适力度慢压`, color: '#0ea5e9', active: true, fromDeg: 0, toDeg: -42 });
      t += p.ramp;
      list.push({ type: 'cal_press', repIdx: i, start: t, end: t + 3.5, dur: 3.5, label: '稳稳保持', sub: `基线校准 ${i} / ${this._calReps} · 正在记录发力标准`, color: '#0284c7', active: true, fromDeg: -42, toDeg: -42 });
      t += 3.5;
      list.push({ type: 'cal_back', repIdx: i, start: t, end: t + p.back, dur: p.back, label: '缓慢回位', sub: '脚尖平缓抬回中立位', color: '#38bdf8', active: false, fromDeg: -42, toDeg: 0 });
      t += p.back;
      list.push({ type: 'cal_rest', repIdx: i, start: t, end: t + 3.0, dur: 3.0, label: '放松休息', sub: '小腿完全松弛，准备下一次', color: '#94a3b8', active: false, fromDeg: 0, toDeg: 0 });
      t += 3.0;
    }
    this._timeline = list;
    this._totalDurSec = t;
  },

  _buildFormalTimeline() {
    const { targetSets } = this.data;
    const p = this._paceDurations();
    // In Beat (Rhythm Master) mode, snap every hold & relax duration to exact 4-beat musical bars!
    let readyDur = p.ready;
    let rampDur = p.ramp;
    let holdDur = p.hold;
    let backDur = p.back;
    let restDur = p.rest;
    if (this.data.mode === 'beat') {
      const chart = bgmCharts[this._bgmKey] || bgmCharts.edm;
      const barSec = (4 * 60) / (chart ? chart.bpm : 141.4);
      readyDur = Math.max(2, Math.round(p.ready / barSec)) * barSec;
      const activeTotal = Math.max(3, Math.round((p.ramp + p.hold) / barSec)) * barSec;
      rampDur = Math.min(2.0, barSec);
      holdDur = Math.max(barSec * 2, activeTotal - rampDur);
      const relaxTotal = Math.max(2, Math.round((p.back + p.rest) / barSec)) * barSec;
      backDur = Math.min(1.6, barSec * 0.8);
      restDur = Math.max(barSec, relaxTotal - backDur);
    }
    const list = [];
    let t = readyDur;
    list.push({ type: 'ready', repIdx: 0, start: 0, end: t, dur: t, label: '准备开始 · 轻松呼吸', sub: `合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV · 舒缓跟练`, color: '#10b981', active: false, fromDeg: 0, toDeg: 0 });
    for (let r = 1; r <= targetSets; r++) {
      list.push({ type: 'press_in', repIdx: r, start: t, end: t + rampDur, dur: rampDur, label: '缓慢下压脚尖', sub: `第 ${r} 次 · 跟随青色示范慢慢下压`, color: '#0ea5e9', active: true, fromDeg: 0, toDeg: -42 });
      t += rampDur;
      list.push({ type: 'plantar', repIdx: r, start: t, end: t + holdDur, dur: holdDur, label: '稳稳保持', sub: `第 ${r} 次 · 保持在绿色合格区`, color: '#10b981', active: true, fromDeg: -42, toDeg: -42 });
      t += holdDur;
      list.push({ type: 'release_out', repIdx: r, start: t, end: t + backDur, dur: backDur, label: '缓慢回位', sub: '脚尖慢慢抬回中立位', color: '#38bdf8', active: false, fromDeg: -42, toDeg: 0 });
      t += backDur;
      list.push({ type: 'rest', repIdx: r, start: t, end: t + restDur, dur: restDur, label: '放松休息', sub: '小腿彻底放松，自然呼吸', color: '#94a3b8', active: false, fromDeg: 0, toDeg: 0 });
      t += restDur;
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
        this._load3DLegImages(canvas);
        this._active = true;
        this._lastTickMs = Date.now();
        this._loop();
      });
  },

  _load3DLegImages(canvas) {
    if (!canvas || typeof canvas.createImage !== 'function') return;
    const map = {
      skin: '/assets/images/bare_foot_sheet.png',
      guide: '/assets/images/bare_foot_guide.png',
    };
    Object.keys(map).forEach((k) => {
      try {
        const img = canvas.createImage();
        img.onload = () => { this._footSheets[k] = img; };
        img.src = map[k];
      } catch (e) {}
    });
    const rmMap = {
      bg: '/assets/images/rm/rm_stage_bg.jpg',
      noteCyan: '/assets/images/rm/rm_note_cyan.png',
      noteGold: '/assets/images/rm/rm_note_gold.png',
      perfect: '/assets/images/rm/rm_judge_perfect.png',
      great: '/assets/images/rm/rm_judge_great.png',
      miss: '/assets/images/rm/rm_judge_miss.png',
      ring: '/assets/images/rm/rm_hit_ring.png',
    };
    Object.keys(rmMap).forEach((k) => {
      try {
        const img = canvas.createImage();
        img.onload = () => { this._rmImgs[k] = img; };
        img.src = rmMap[k];
      } catch (e) {}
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
        const restMv = this._calRestSamples.length ? Math.max(2, Math.round(calcMedian(this._calRestSamples) * 10) / 10) : 8;
        const base = Math.max(restMv + 14, Math.round(calcMedian(this._calPeaks) * 10) / 10);
        this._personalRestMv = restMv;
        this._personalBaseMv = base;
        this._rangeMinMv = Math.max(restMv + 6, Math.round((base * this._lowerPct) / 100));
        this._rangeMaxMv = Math.max(this._rangeMinMv + 12, Math.round((base * this._upperPct) / 100));
        try { wx.setStorageSync(`aaw_ank_base_${api.getPatientId()}`, { restMv, baseMv: base, updatedAt: now }); } catch (e) {}
        sound.playSfx('star');
        sound.playVoice('cal_done', { priority: true });
        wx.showToast({ title: `基线已标定 · 合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`, icon: 'none', duration: 2400 });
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
      liveRms = this._stage === 'training' ? ((this._rangeMinMv + this._rangeMaxMv) * 0.5) : Math.max(30, demoBase * 1.02);
    } else if (this.data.autoDemo) {
      const pFrac = Math.max(0, Math.min(1, (this._elapsedSec - phase.start) / Math.max(0.1, phase.dur)));
      const pEase = 0.5 - 0.5 * Math.cos(Math.PI * pFrac);
      const restBase = Math.min(8, demoBase * 0.25);
      if (phase.type === 'press_in' || phase.type === 'cal_ramp') {
        const k = this.data.mode === 'beat' ? Math.min(1, (this._elapsedSec - phase.start) / 0.35) : pEase;
        liveRms = restBase + (demoBase - restBase) * k;
      } else if (phase.type === 'plantar' || phase.type === 'cal_press') {
        liveRms = demoBase * (1.0 + Math.sin(now * 0.004) * 0.02);
      } else if (phase.type === 'release_out' || phase.type === 'cal_back') {
        liveRms = restBase + (demoBase - restBase) * (1 - pEase);
      } else {
        liveRms = restBase;
      }
    }
    this._smoothRms += (liveRms - this._smoothRms) * (this.data.simHolding ? 0.55 : 0.32);

    const inRange = this._stage === 'training'
      ? (this._smoothRms >= this._rangeMinMv && this._smoothRms <= this._rangeMaxMv)
      : (this._smoothRms >= 15);
    const overRed = redlineOn && this._smoothRms >= dangerMv;
    if (overRed && now - this._lastRedAt > 1800) {
      this._lastRedAt = now;
      this._alertCount += 1;
      wx.vibrateLong({ fail() {} });
      sound.playSfx('warn');
      sound.playVoice('redline', { priority: true });
      api.reportAlert({
        deviceId: (ble && ble.deviceId) || 'AAW-ANKLE',
        deviceName: (ble && ble.deviceName) || '足踝肌电训练',
        level: 'danger',
        rmsMv: Math.round(this._smoothRms * 10) / 10,
        peakMv: Math.round(this._smoothRms * 10) / 10,
        thresholdMv: dangerMv,
        sustainMs: 300,
        source: this.data.bleConnected ? 'ble' : 'simulator',
      });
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
        if (ratio >= this._minInRangeRatio) {
          this._qualifiedReps += 1;
          this._combo += 1;
          if (this._combo > this._rmMaxCombo) this._rmMaxCombo = this._combo;
          this._rmComboPop = 1.0;
          const isPerf = ratio >= 0.78;
          if (isPerf) this._rmPerfectCnt += 1; else this._rmGreatCnt += 1;
          const mult = this._combo >= 3 ? 2 : 1;
          const pts = ((isPerf ? 1200 : 800) + this._combo * 150) * mult;
          this._rmScore += pts;
          this._rmPopups.push({ text: `+${pts}`, y: 0, life: 1.0, color: isPerf ? '#fde047' : '#38bdf8' });
          this._rmHp = Math.min(100, this._rmHp + 6);
          this._rmJudgeKind = isPerf ? 'perfect' : 'great';
          this._rmJudgeTimer = 1.0;
          this._rmHitFlash = 1.0;
          this._rmShake = isPerf ? 1.0 : 0.65;
          this._rmRecoil = 1.0;
          this._rmShockwaves.push({ r: 16, maxR: 135, alpha: 1.0, color: isPerf ? '#fde047' : '#38bdf8', width: 5 });
          this._rmShockwaves.push({ r: 8, maxR: 92, alpha: 0.9, color: '#ffffff', width: 3 });
          // Confetti starburst celebration on rep clear!
          for (let k = 0; k < 14; k++) {
            const ang = (Math.PI * 2 * k) / 14;
            const spd = 95 + Math.random() * 130;
            this._rmParticles.push({
              x: (this._cw || 320) / 2,
              y: (this._ch || 480) * 0.72,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd - 40,
              life: 1.0,
              size: 4 + Math.random() * 4,
              color: ['#fde047', '#22d3ee', '#f43f5e', '#a855f7', '#34d399'][k % 5],
            });
          }
          this._judgeText = `✓ 第 ${this._completedReps} 次合格`;
          this._judgeColor = '#4ade80';
          wx.vibrateShort({ type: isPerf ? 'heavy' : 'medium', fail() {} });
          sound.playSfx('star');
          const remain = this.data.targetSets - this._completedReps;
          if (this._completedReps === Math.floor(this.data.targetSets / 2) && this.data.targetSets >= 8) {
            sound.playVoice('half', { priority: true });
          } else if (remain === 3 && this.data.targetSets >= 6) {
            sound.playVoice('last3', { priority: true });
          } else if (this._combo > 0 && this._combo % 4 === 0) {
            sound.playVoice(this._combo >= 8 ? 'great' : 'good');
          }
        } else {
          this._combo = 0;
          this._rmMissCnt += 1;
          this._rmHp = Math.max(25, this._rmHp - 10);
          this._rmJudgeKind = 'miss';
          this._rmJudgeTimer = 1.0;
          if (mean < this._rangeMinMv) {
            this._underReps += 1;
            this._judgeText = '再加一点劲';
            this._judgeColor = '#f59e0b';
            sound.playSfx('error');
            sound.playVoice('under');
          } else {
            this._overReps += 1;
            this._judgeText = '用力偏猛 · 轻一点';
            this._judgeColor = '#ef4444';
            sound.playSfx('error');
            sound.playVoice('over');
          }
        }
        this._judgeAlpha = 1;
        this._curRepFrames = 0;
        this._curRepInRange = 0;
        this._curRepSum = 0;
        this.setData({
          statusCounterText: `${String(this._completedReps).padStart(2, '0')}/${this.data.targetSets} · 合格 ${this._qualifiedReps}`,
        });
      } else if (prev && prev.type === 'rest') {
        if (this._restFrames > 4 && (this._restHighFrames / this._restFrames) >= 0.5) {
          this._relaxFailReps += 1;
          this._judgeText = '记得完全放松哦';
          this._judgeColor = '#f59e0b';
          this._judgeAlpha = 1;
          sound.playVoice('relax_warn');
        }
        this._restFrames = 0;
        this._restHighFrames = 0;
      }

      // Natural coach cues at key phase transitions (slow rhythm, never noisy)
      if (phase.type === 'ready') {
        sound.playVoice('countdown', { priority: true });
      } else if (phase.type === 'press_in') {
        sound.playSfx('tap');
        if (phase.repIdx <= 3 || phase.repIdx % 2 === 1) {
          sound.playVoice(phase.repIdx % 4 === 1 ? 'press_hold' : 'press');
        }
      } else if (phase.type === 'release_out') {
        if (phase.repIdx <= 3 || phase.repIdx % 3 === 0) {
          sound.playVoice(phase.repIdx % 2 === 0 ? 'relax_soft' : 'relax');
        }
      } else if (phase.type === 'cal_ramp' && phase.repIdx === 1) {
        sound.playVoice('press');
      }
      this._lastPhaseIdx = idx;
      this.setData({ phaseLabel: phase.label });
    }

    if (!this.data.paused) {
      if (this._stage === 'training') {
        this._curveTick += dt;
        if (this._curveTick >= 0.5 && this._curveSamples.length < 120) {
          this._curveTick = 0;
          this._curveSamples.push(Math.round(this._smoothRms * 10) / 10);
        }
      }
      if (phase.type === 'cal_rest_base') {
        if (this._elapsedSec - phase.start >= 0.4) {
          this._calRestSamples.push(Math.max(2, this._smoothRms));
        }
      } else if (phase.active) {
        if (phase.type === 'cal_press') {
          if (this._smoothRms > this._curCalPeak) this._curCalPeak = this._smoothRms;
        } else if (phase.type === 'plantar') {
          const inPhaseElapsed = this._elapsedSec - phase.start;
          this._rmsSum += this._smoothRms;
          this._rmsCnt += 1;
          if (this._smoothRms > this._maxRms) this._maxRms = this._smoothRms;
          if (inPhaseElapsed >= this._rampGraceSec) {
            this._curRepFrames += 1;
            this._curRepSum += this._smoothRms;
            if (inRange && !overRed) this._curRepInRange += 1;
          }
        }
      } else if (phase.type === 'rest' && this._stage === 'training') {
        const inRestElapsed = this._elapsedSec - phase.start;
        if (inRestElapsed >= 0.8) {
          const rMv = this._personalRestMv || 8;
          const bMv = this._personalBaseMv || 60;
          const relaxLimit = Math.max(rMv + 8, rMv + (bMv - rMv) * (this._relaxBoundPct / 100));
          this._restFrames += 1;
          if (this._smoothRms > relaxLimit) this._restHighFrames += 1;
        }
      }
    }

    // 1. Guide ghost foot angle: smoothly eases through 1.5s press -> 5s hold -> 1.5s release -> 4s relax!
    const pFrac = Math.max(0, Math.min(1, (this._elapsedSec - phase.start) / Math.max(0.05, phase.dur)));
    const ease = 0.5 - 0.5 * Math.cos(Math.PI * pFrac);
    const fromD = phase.fromDeg !== undefined ? phase.fromDeg : 0;
    const toD = phase.toDeg !== undefined ? phase.toDeg : 0;
    this._guideAngleDeg = fromD + (toD - fromD) * ease;

    // 2. Real-time user bare-foot angle driven DIRECTLY by live sEMG RMS (mapped from patient's own restMv -> baseMv!)
    const restFloor = this._personalRestMv > 0 ? this._personalRestMv : Math.min(8, demoBase * 0.25);
    const spanMv = Math.max(10, demoBase - restFloor);
    const effortNorm = Math.max(0, Math.min(1.06, (this._smoothRms - restFloor) / spanMv));
    const liveFootDeg = -42 * effortNorm;
    this._footAngleDeg += (liveFootDeg - this._footAngleDeg) * Math.min(1, dt * 10);
    this._judgeAlpha = Math.max(0, this._judgeAlpha - dt * 0.55);
    this._rmHitFlash = Math.max(0, this._rmHitFlash - dt * 3.2);
    this._rmShake = Math.max(0, this._rmShake - dt * 5.8);
    this._rmRecoil = Math.max(0, this._rmRecoil - dt * 8.5);
    this._rmJudgeTimer = Math.max(0, this._rmJudgeTimer - dt * 1.15);
    this._rmComboPop = Math.max(0, this._rmComboPop - dt * 4.0);

    // 60fps Smooth Audio Clock PLL + Real FFT Envelope Sampling (eliminates WeChat currentTime 250ms stutter!)
    if (!this.data.paused && this.data.mode === 'beat') {
      const chart = bgmCharts[this._bgmKey] || bgmCharts.edm;
      const loopDur = (chart && chart.dur) || 20.37;
      this._audioClockSec = (this._audioClockSec + dt) % loopDur;
      const rawBgmT = sound.getBgmTime ? sound.getBgmTime() : -1;
      if (rawBgmT >= 0 && Math.abs(rawBgmT - this._lastRawBgmT) > 0.005) {
        this._lastRawBgmT = rawBgmT;
        let diff = rawBgmT - this._audioClockSec;
        if (diff > loopDur * 0.5) diff -= loopDur;
        if (diff < -loopDur * 0.5) diff += loopDur;
        if (Math.abs(diff) > 0.35) {
          this._audioClockSec = rawBgmT % loopDur;
        } else if (Math.abs(diff) > 0.025) {
          this._audioClockSec = (this._audioClockSec + diff * 0.25 + loopDur) % loopDur;
        }
      }
      // Sample pre-extracted 20fps FFT kick + 8-band spectrum with linear interpolation
      if (chart && chart.kick && chart.bands) {
        const fPos = this._audioClockSec * chart.fps;
        const i0 = Math.floor(fPos) % chart.frames;
        const i1 = (i0 + 1) % chart.frames;
        const frac = fPos - Math.floor(fPos);
        const k0 = parseInt(chart.kick[i0], 16) / 15;
        const k1 = parseInt(chart.kick[i1], 16) / 15;
        const kNow = k0 + (k1 - k0) * frac;
        // Fast attack (20ms), smooth exponential decay (~180ms) just like pro rhythm games!
        if (kNow > this._rmBassSmooth) {
          this._rmBassSmooth += (kNow - this._rmBassSmooth) * 0.68;
        } else {
          this._rmBassSmooth *= Math.exp(-dt * 9.5);
        }
        for (let b = 0; b < 8; b++) {
          const v0 = parseInt(chart.bands[i0 * 8 + b], 16) / 15;
          const v1 = parseInt(chart.bands[i1 * 8 + b], 16) / 15;
          const vNow = v0 + (v1 - v0) * frac;
          const prevB = this._rmBandsSmooth[b] || 0;
          this._rmBandsSmooth[b] = vNow > prevB ? (prevB + (vNow - prevB) * 0.62) : (prevB * Math.exp(-dt * 8.0));
        }
      }

      const beatSec = 60 / ((chart && chart.bpm) || 141.4);
      const pressNowLoop = (phase.active && inRange && !overRed) || this.data.simHolding;
      if (pressNowLoop && !this._rmWasPressing) {
        // Fresh hit impact on note head: crisp receptor recoil + shockwave + key-sound + heavy haptic
        this._rmShake = Math.max(this._rmShake, 0.85);
        this._rmRecoil = 1.0;
        this._rmHitFlash = 1.0;
        this._rmShockwaves.push({ r: 14, maxR: 115, alpha: 1.0, color: '#38bdf8', width: 4.2 });
        sound.playSfx('hit');
        wx.vibrateShort({ type: 'heavy', fail() {} });
      }
      this._rmWasPressing = pressNowLoop;
      if (phase.active && inRange && !overRed) {
        // Trigger hold pulse STRICTLY on real 2-beat musical checkpoints (never an off-beat fixed timer!)
        const beatNodeIdx = Math.floor(this._elapsedSec / (beatSec * 2));
        if (beatNodeIdx !== this._rmLastBeatNode) {
          this._rmLastBeatNode = beatNodeIdx;
          const mult = this._combo >= 3 ? 2 : 1;
          const tickPts = (120 + Math.min(200, this._combo * 20)) * mult;
          this._rmScore += tickPts;
          this._rmPopups.push({ text: `+${tickPts}`, y: 0, life: 0.9, color: mult > 1 ? '#fde047' : '#67e8f9' });
          this._rmHitFlash = Math.max(this._rmHitFlash, 0.72);
          this._rmRecoil = Math.max(this._rmRecoil, 0.65);
          this._rmShockwaves.push({ r: 12, maxR: 92, alpha: 0.85, color: '#fde047', width: 3.0 });
          wx.vibrateShort({ type: 'light', fail() {} });
        }
      }
    }

    this._uiTick += dt;
    if (this._uiTick >= 0.10) {
      this._uiTick = 0;
      const progPct = Math.round(Math.max(0, Math.min(100, ((this._elapsedSec - phase.start) / Math.max(0.1, phase.dur)) * 100)));
      const remTxt = Math.max(0, phase.end - this._elapsedSec).toFixed(1);
      const okNow = phase.active && inRange && !overRed;
      const gDeg = Math.max(0, Math.round(-this._guideAngleDeg));
      const uDeg = Math.max(0, Math.round(-this._footAngleDeg));
      const syncNow = phase.active && Math.abs(gDeg - uDeg) <= 12;
      const maxS = Math.max(this._rangeMaxMv * 1.4, dangerMv * 1.1, 200);
      const zLeft = Math.round(Math.min(90, (this._rangeMinMv / maxS) * 100));
      const zWidth = Math.max(6, Math.round(Math.min(100 - zLeft, ((this._rangeMaxMv - this._rangeMinMv) / maxS) * 100)));
      const rPct = Math.round(Math.min(98, (dangerMv / maxS) * 100));
      const oPct = Math.round(Math.max(3, Math.min(97, (this._smoothRms / maxS) * 100)));
      const acc = this._completedReps > 0 ? (this._qualifiedReps / this._completedReps) : 1;
      const rmGrade = acc >= 0.92 ? 'SSS' : (acc >= 0.8 ? 'SS' : (acc >= 0.65 ? 'S' : 'A'));
      const rmGradeClass = acc >= 0.8 ? 'sss' : (acc >= 0.65 ? 's' : 'a');
      const songProg = this._totalDurSec > 0 ? Math.min(100, Math.round((this._elapsedSec / this._totalDurSec) * 100)) : 0;
      this.setData({
        liveRmsText: String(Math.round(this._smoothRms)),
        overRedline: overRed,
        rmScoreText: String(Math.floor(this._rmScore)).padStart(8, '0'),
        rmGrade,
        rmGradeClass,
        rmHpPct: Math.round(this._rmHp),
        rmSongProgPct: songProg,
        rmFeverOn: this._combo >= 3,
        remSecText: remTxt,
        phaseProgPct: progPct,
        phaseSub: overRed ? '超过安全红线，请立即放松' : (phase.sub || ''),
        inRangeNow: okNow,
        syncedNow: syncNow,
        guideDeg: gDeg,
        userDeg: uDeg,
        judgeText: this._judgeAlpha > 0.12 ? this._judgeText : '',
        judgeColor: this._judgeColor,
        showZone: this._stage === 'training',
        meterRangeText: this._stage === 'calibrating'
          ? (phase.type === 'cal_rest_base'
            ? '基线测试 1/2 · 正在采集静息底噪'
            : `基线测试 2/2 · 采样发力 (${this._calPeaks.length}/${this._calReps})`)
          : `个人合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV（静息 ${Math.round(this._personalRestMv || 8)}）`,
        meterHintText: overRed
          ? '用力过猛 · 请立即放松'
          : (okNow ? '✓ 力度正好落在绿色合格区间' : (phase.active ? '慢慢加大脚尖下压力度进入绿区' : '保持小腿松弛，等待下一次')),
        zoneLeftPct: zLeft,
        zoneWidthPct: zWidth,
        redlinePct: rPct,
        orbPct: oPct,
      });
    }

    if (this.data.mode === 'keep') {
      this._drawKeep(phaseInfo, inRange, overRed, dangerMv);
    } else {
      this._drawBeat(phaseInfo, inRange, overRed, dangerMv);
    }

    this._rafId = this._canvas.requestAnimationFrame(() => this._loop());
  },

  _drawBareFootPose(ctx, img, deg, x, y, size, flipRight, alpha) {
    if (!img) return;
    // 48 dense frames: 8 cols x 6 rows, 180x180 cells, +10 deg (idx 0) -> -45 deg (idx 47), ~1.17 deg/frame!
    // Sub-frame linear crossfade between floor(f) & ceil(f) -> TRUE 60 FPS butter-smooth animation!
    const clamped = Math.max(-45, Math.min(10, Number(deg || 0)));
    const f = Math.max(0, Math.min(47, ((10 - clamped) / 55) * 47));
    const i0 = Math.floor(f);
    const i1 = Math.min(47, i0 + 1);
    const frac = f - i0;
    const CELL = 180;

    const drawTile = (idx, a) => {
      if (a <= 0.01) return;
      const col = idx % 8;
      const row = Math.floor(idx / 8);
      ctx.save();
      ctx.globalAlpha = a;
      if (flipRight) {
        ctx.translate(x + size, y);
        ctx.scale(-1, 1);
        ctx.drawImage(img, col * CELL, row * CELL, CELL, CELL, 0, 0, size, size);
      } else {
        ctx.drawImage(img, col * CELL, row * CELL, CELL, CELL, x, y, size, size);
      }
      ctx.restore();
    };

    if (i0 === i1 || frac < 0.02) {
      drawTile(i0, alpha);
    } else if (frac > 0.98) {
      drawTile(i1, alpha);
    } else {
      drawTile(i0, alpha * (1 - frac * 0.55));
      drawTile(i1, alpha * frac);
    }
  },

  _drawFootDiagram(ctx, w, yTop, h, phase, isDark) {
    const isRight = this.data.foot === 'right';
    const baseMv = this._personalBaseMv > 0 ? this._personalBaseMv : 75;
    const actRatio = Math.max(0, Math.min(1, this._smoothRms / Math.max(25, baseMv)));
    const guideDeg = Math.max(0, Math.round(-this._guideAngleDeg));
    const userDeg = Math.max(0, Math.round(-this._footAngleDeg));
    const diffDeg = Math.abs(guideDeg - userDeg);
    const synced = phase.active && diffDeg <= 12;

    drawRoundedRect(ctx, 12, yTop, w - 24, h - 8, 18);
    ctx.fillStyle = isDark ? 'rgba(15,23,42,0.90)' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = synced
      ? 'rgba(16,185,129,0.65)'
      : (isDark ? 'rgba(255,255,255,0.14)' : '#e2e8f0');
    ctx.lineWidth = synced ? 2.0 : 1.2;
    ctx.stroke();

    const boxSize = Math.min(h - 18, 162);
    const imgX = 18;
    const imgY = yTop + Math.max(5, (h - 8 - boxSize) / 2);

    ctx.save();
    drawRoundedRect(ctx, imgX, imgY, boxSize, boxSize, 16);
    const bgGrad = ctx.createLinearGradient(imgX, imgY, imgX, imgY + boxSize);
    if (isDark) {
      bgGrad.addColorStop(0, '#162038');
      bgGrad.addColorStop(1, '#0f172a');
    } else {
      bgGrad.addColorStop(0, '#f8fafc');
      bgGrad.addColorStop(1, '#ecfdf5');
    }
    ctx.fillStyle = bgGrad;
    ctx.fill();
    ctx.clip();

    ctx.fillStyle = isDark ? 'rgba(0,0,0,0.28)' : 'rgba(15,23,42,0.06)';
    ctx.beginPath();
    ctx.ellipse(imgX + boxSize * 0.5, imgY + boxSize * 0.88, boxSize * 0.34, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Layer 1: Semi-transparent mint GUIDE bare foot (follows slow target rhythm!)
    this._drawBareFootPose(ctx, this._footSheets && this._footSheets.guide, this._guideAngleDeg, imgX, imgY, boxSize, isRight, 0.36);
    // Layer 2: Solid realistic 3D USER bare foot (follows live sEMG RMS every frame!)
    this._drawBareFootPose(ctx, this._footSheets && this._footSheets.skin, this._footAngleDeg, imgX, imgY, boxSize, isRight, 1.0);
    ctx.restore();

    drawRoundedRect(ctx, imgX, imgY, boxSize, boxSize, 16);
    ctx.strokeStyle = synced ? 'rgba(16,185,129,0.55)' : (isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0');
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const infoX = imgX + boxSize + 14;
    const infoW = Math.max(80, w - 24 - infoX);

    ctx.textAlign = 'left';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.fillText(isRight ? '右脚 R · 3D 裸足实时同步' : '左脚 L · 3D 裸足实时同步', infoX, yTop + 26);

    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = synced ? (isDark ? '#34d399' : '#059669') : (phase.active ? '#0ea5e9' : (isDark ? '#f1f5f9' : '#0f172a'));
    const actTitle = phase.type === 'press_in' || phase.type === 'cal_ramp'
      ? '↓ 缓慢下压脚尖'
      : (phase.type === 'plantar' || phase.type === 'cal_press'
        ? (synced ? '✓ 同步贴合示范足' : '↓ 下压保持对齐虚影')
        : (phase.type === 'release_out' || phase.type === 'cal_back' ? '↑ 缓慢抬回中立位' : '○ 小腿彻底放松'));
    ctx.fillText(actTitle, infoX, yTop + 52);

    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.fillText(`示范 ${guideDeg}°  ·  你的裸足 ${userDeg}°`, infoX, yTop + 76);

    const barY = yTop + 90;
    drawRoundedRect(ctx, infoX, barY, infoW, 8, 4);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
    ctx.fill();
    const fillW = Math.max(6, Math.round(infoW * Math.min(1, actRatio)));
    drawRoundedRect(ctx, infoX, barY, fillW, 8, 4);
    ctx.fillStyle = synced ? '#10b981' : (phase.active ? '#0ea5e9' : '#94a3b8');
    ctx.fill();

    ctx.font = '11px sans-serif';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.fillText(
      this._stage === 'calibrating'
        ? `基准采样 ${this._calPeaks.length}/${this._calReps} · ${Math.round(this._smoothRms)} mV`
        : `合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV · 青色=示范`,
      infoX,
      yTop + 116
    );
  },

  _drawBeat(phaseInfo, inRange, overRed, dangerMv) {
    const ctx = this._ctx;
    const w = this._cw;
    const h = this._ch;
    const { phase } = phaseInfo;
    const imgs = this._rmImgs || {};
    const nowSec = this._elapsedSec;

    // 1. Layered Concert Stage Backdrop: ONLY background zooms smoothly with REAL FFT Kick (Highway stays 100% rock-steady!)
    const themeMap = {
      edm:    { bpm: 141.4, c1: '#22d3ee', c2: '#a855f7', c3: '#fde047', rgb1: '34,211,238',  rgb2: '168,85,247' },
      arcade: { bpm: 140.9, c1: '#f43f5e', c2: '#38bdf8', c3: '#facc15', rgb1: '244,63,94',   rgb2: '56,189,248' },
      city:   { bpm: 144.2, c1: '#34d399', c2: '#38bdf8', c3: '#fde047', rgb1: '52,211,153',  rgb2: '56,189,248' },
      calm:   { bpm: 129.8, c1: '#60a5fa', c2: '#c084fc', c3: '#67e8f9', rgb1: '96,165,250',  rgb2: '192,132,252' },
    };
    const th = themeMap[this._bgmKey] || themeMap.edm;
    const bpm = th.bpm;
    const musicSec = this._audioClockSec || nowSec;
    const isFever = this._combo >= 3;
    const bassPulse = this._rmBassSmooth || 0; // REAL FFT low-bass kick punch (0..1)!
    const pressingNow = (phase.active && inRange && !overRed) || this.data.simHolding || this._rmHitFlash > 0.15;

    ctx.fillStyle = '#060919';
    ctx.fillRect(0, 0, w, h);

    // Layer 1 (Background ONLY): crisp Rhythm-Master Zoom Punch on real Kick drums (zero jitter!)
    if (imgs.bg) {
      const bgScale = 1 + bassPulse * 0.036 + this._rmShake * 0.012;
      const bw = w * bgScale;
      const bh = h * bgScale;
      ctx.save();
      ctx.globalAlpha = 0.78 + bassPulse * 0.22;
      ctx.drawImage(imgs.bg, (w - bw) / 2, (h - bh) / 2, bw, bh);
      ctx.restore();
    }
    // Smooth FFT Kick-driven side stage spotlights (breathes cleanly with real drums, no harsh strobe)
    if (bassPulse > 0.08 || overRed) {
      const edgeA = Math.min(0.42, bassPulse * 0.34 + (isFever ? 0.08 : 0));
      const lEdge = ctx.createLinearGradient(0, 0, w * 0.25, 0);
      lEdge.addColorStop(0, overRed ? 'rgba(239,68,68,0.45)' : `rgba(${th.rgb1},${edgeA})`);
      lEdge.addColorStop(1, `rgba(${th.rgb1},0)`);
      ctx.fillStyle = lEdge;
      ctx.fillRect(0, 0, w * 0.25, h);
      const rEdge = ctx.createLinearGradient(w, 0, w * 0.75, 0);
      rEdge.addColorStop(0, overRed ? 'rgba(239,68,68,0.45)' : `rgba(${th.rgb2},${edgeA})`);
      rEdge.addColorStop(1, `rgba(${th.rgb2},0)`);
      ctx.fillStyle = rEdge;
      ctx.fillRect(w * 0.75, 0, w * 0.25, h);
    }

    // 2. Rock-Steady Single-Foot 3D Perspective Highway + Real 16-Bar FFT Equalizer
    const dockH = Math.min(96, Math.max(76, h * 0.17));
    const topY = 26;
    const judgeY = h - dockH - 22;
    const trackH = Math.max(120, judgeY - topY);
    const topW = w * 0.24;
    const botW = w * 0.72;
    const cx = w / 2;

    // Real 16-bar FFT audio equalizer (mirrored 8 true frequency bands from bgmCharts.js!)
    const eqBars = 16;
    const eqTotalW = topW * 1.9;
    const eqStartX = cx - eqTotalW / 2;
    const eqStep = eqTotalW / eqBars;
    const bands = this._rmBandsSmooth || [0, 0, 0, 0, 0, 0, 0, 0];
    for (let b = 0; b < eqBars; b++) {
      const bandIdx = b < 8 ? (7 - b) : (b - 8);
      const amp = bands[bandIdx] || 0;
      const bh = Math.max(3, 3 + amp * 24);
      ctx.fillStyle = b < 8 ? th.c1 : th.c2;
      ctx.globalAlpha = 0.45 + amp * 0.55;
      drawRoundedRect(ctx, eqStartX + b * eqStep + 1, topY - bh - 2, Math.max(2, eqStep - 3), bh, 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Perspective projection helper
    const projY = (u) => topY + trackH * Math.pow(Math.max(0, Math.min(1.18, u)), 1.65);
    const projHalfW = (u) => {
      const yy = projY(u);
      const frac = (yy - topY) / trackH;
      return (topW + (botW - topW) * frac) * 0.5;
    };

    // Single-foot highway dark translucent trapezoid base
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, topY);
    ctx.lineTo(cx + topW / 2, topY);
    ctx.lineTo(cx + botW / 2, judgeY + 14);
    ctx.lineTo(cx - botW / 2, judgeY + 14);
    ctx.closePath();
    const roadGrad = ctx.createLinearGradient(0, topY, 0, judgeY);
    roadGrad.addColorStop(0, 'rgba(6, 10, 28, 0.50)');
    roadGrad.addColorStop(0.5, 'rgba(9, 15, 42, 0.82)');
    roadGrad.addColorStop(1, 'rgba(12, 20, 56, 0.92)');
    ctx.fillStyle = roadGrad;
    ctx.fill();
    ctx.clip();

    // Key Beam shooting straight up the single foot track when pressing!
    if (pressingNow) {
      const beamAlpha = inRange ? 0.42 : Math.max(0.20, this._rmHitFlash * 0.45);
      const bGrad = ctx.createLinearGradient(0, judgeY, 0, topY);
      bGrad.addColorStop(0, isFever ? `rgba(253,224,71,${beamAlpha})` : `rgba(${th.rgb1},${beamAlpha})`);
      bGrad.addColorStop(0.5, `rgba(${th.rgb2},${beamAlpha * 0.52})`);
      bGrad.addColorStop(1, 'rgba(34,211,238,0)');
      ctx.fillStyle = bGrad;
      ctx.fillRect(0, topY, w, judgeY - topY);
    }

    // Center subtle guide line
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx, judgeY + 14);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // BPM Scrolling Horizontal Beat Grid Lines (100% locked to REAL musicSec!)
    const beatSec = 60 / bpm;
    const lookAhead = 4.2;
    const firstBeat = Math.floor(musicSec / beatSec) * beatSec;
    for (let bt = firstBeat; bt <= musicSec + lookAhead; bt += beatSec) {
      const u = 1 - (bt - musicSec) / lookAhead;
      if (u <= 0.02 || u > 1.04) continue;
      const y = projY(u);
      const hw = projHalfW(u);
      const isBar = Math.round(bt / beatSec) % 4 === 0;
      ctx.beginPath();
      ctx.moveTo(cx - hw, y);
      ctx.lineTo(cx + hw, y);
      ctx.strokeStyle = isBar ? `rgba(${th.rgb1}, 0.46)` : 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = isBar ? 1.8 : 0.8;
      ctx.stroke();
    }

    // 3. Merge contiguous active phases (press_in+plantar / cal_ramp+cal_press) into ONE unified Hold Note per rep!
    const mergedNotes = [];
    for (let i = 0; i < this._timeline.length; i++) {
      const it = this._timeline[i];
      if (!it.active) continue;
      const last = mergedNotes.length ? mergedNotes[mergedNotes.length - 1] : null;
      if (last && last.repIdx === it.repIdx && Math.abs(it.start - last.end) < 0.08) {
        last.end = it.end;
      } else {
        mergedNotes.push({
          repIdx: it.repIdx,
          start: it.start,
          end: it.end,
          isCal: it.type === 'cal_ramp' || it.type === 'cal_press',
        });
      }
    }

    // Draw each unified Hold Note (ONE gold crystal head at start, ONE white release cap at end!)
    for (let i = 0; i < mergedNotes.length; i++) {
      const it = mergedNotes[i];
      const uHeadRaw = 1 - (it.start - nowSec) / lookAhead;
      const uTailRaw = 1 - (it.end - nowSec) / lookAhead;
      if (uHeadRaw < 0 || uTailRaw > 1.05) continue;

      const isNow = nowSec >= it.start && nowSec <= it.end;
      const lit = isNow && inRange && !overRed;
      const uHead = Math.min(1.0, Math.max(0.02, isNow ? 1.0 : uHeadRaw));
      const uTail = Math.min(1.0, Math.max(0.02, uTailRaw));

      const yH = projY(uHead);
      const yT = projY(uTail);
      const hwH = projHalfW(uHead) * 0.72;
      const hwT = projHalfW(uTail) * 0.72;

      // Glowing Hold Ribbon Trapezoid
      if (yH - yT > 4) {
        ctx.beginPath();
        ctx.moveTo(cx - hwT, yT);
        ctx.lineTo(cx + hwT, yT);
        ctx.lineTo(cx + hwH, yH);
        ctx.lineTo(cx - hwH, yH);
        ctx.closePath();
        const ribGrad = ctx.createLinearGradient(0, yT, 0, yH);
        if (lit && isFever) {
          ribGrad.addColorStop(0, 'rgba(244, 63, 94, 0.72)');
          ribGrad.addColorStop(0.35, 'rgba(253, 224, 71, 0.86)');
          ribGrad.addColorStop(0.7, 'rgba(56, 232, 255, 0.88)');
          ribGrad.addColorStop(1, 'rgba(255, 255, 255, 0.96)');
        } else if (lit) {
          ribGrad.addColorStop(0, `rgba(${th.rgb2}, 0.62)`);
          ribGrad.addColorStop(0.5, `rgba(${th.rgb1}, 0.82)`);
          ribGrad.addColorStop(1, 'rgba(255, 255, 255, 0.94)');
        } else if (it.isCal) {
          ribGrad.addColorStop(0, 'rgba(14, 165, 233, 0.32)');
          ribGrad.addColorStop(1, 'rgba(56, 232, 255, 0.74)');
        } else {
          ribGrad.addColorStop(0, 'rgba(249, 115, 22, 0.34)');
          ribGrad.addColorStop(1, 'rgba(251, 191, 36, 0.78)');
        }
        ctx.fillStyle = ribGrad;
        ctx.fill();
        ctx.strokeStyle = lit ? '#ffffff' : (it.isCal ? '#67e8f9' : th.c3);
        ctx.lineWidth = lit ? 2.8 : 1.6;
        ctx.stroke();

        // Bright center energy spine
        ctx.beginPath();
        ctx.moveTo(cx, yT);
        ctx.lineTo(cx, yH);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
        ctx.lineWidth = Math.max(2, 4.5 * uHead);
        ctx.stroke();

        // Embedded glowing diamond beat checkpoints every ~2 beats along the hold
        const nodeStep = Math.max(0.75, beatSec * 2);
        for (let nt = it.start + nodeStep; nt < it.end - 0.3; nt += nodeStep) {
          const nu = 1 - (nt - nowSec) / lookAhead;
          if (nu <= 0.04 || nu >= 0.99) continue;
          const ny = projY(nu);
          const nr = Math.max(4, 10 * nu);
          ctx.save();
          ctx.translate(cx, ny);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = lit ? '#ffffff' : '#fef08a';
          ctx.fillRect(-nr / 2, -nr / 2, nr, nr);
          ctx.restore();
        }
      }

      // Tail release cap (glowing pill ONLY at the true end of the hold!)
      if (uTail > 0.05 && uTail < 1.0) {
        const capW = Math.max(18, hwT * 2.1);
        const capH = Math.max(6, 12 * uTail);
        drawRoundedRect(ctx, cx - capW / 2, yT - capH / 2, capW, capH, capH / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }

      // Retina Crystal Note Head Sprite ONLY at the true start (locked to judgeY while burning!)
      if (uHead <= 1.0 && uTail < 0.99) {
        const noteW = Math.max(28, hwH * 2.25);
        const noteH = Math.max(14, noteW * 0.34);
        const noteSprite = it.isCal ? imgs.noteCyan : imgs.noteGold;
        if (noteSprite) {
          ctx.drawImage(noteSprite, cx - noteW / 2, yH - noteH / 2, noteW, noteH);
        } else {
          drawRoundedRect(ctx, cx - hwH, yH - noteH / 2, hwH * 2, noteH, 8);
          ctx.fillStyle = lit ? '#fde047' : th.c1;
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Glowing Outer Perspective Rails (pulse thickness with bass thump!)
    ctx.save();
    ctx.lineWidth = 3 + bassPulse * 2.4 + this._rmShake * 1.5;
    ctx.strokeStyle = overRed ? '#ff3b30' : (isFever ? '#fde047' : th.c1);
    ctx.beginPath();
    ctx.moveTo(cx - topW / 2, topY);
    ctx.lineTo(cx - botW / 2, judgeY + 14);
    ctx.stroke();
    ctx.strokeStyle = overRed ? '#ff3b30' : (isFever ? '#f43f5e' : th.c2);
    ctx.beginPath();
    ctx.moveTo(cx + topW / 2, topY);
    ctx.lineTo(cx + botW / 2, judgeY + 14);
    ctx.stroke();
    ctx.restore();

    // FEVER x2 Mode Glowing Top Badge (when combo >= 3!)
    if (isFever) {
      const fPulse = 1 + bassPulse * 0.08;
      ctx.save();
      ctx.translate(cx, topY + 18);
      ctx.scale(fPulse, fPulse);
      drawRoundedRect(ctx, -48, -11, 96, 22, 11);
      const fg = ctx.createLinearGradient(-48, 0, 48, 0);
      fg.addColorStop(0, '#f43f5e');
      fg.addColorStop(0.5, '#f59e0b');
      fg.addColorStop(1, '#fde047');
      ctx.fillStyle = fg;
      ctx.fill();
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#1c1917';
      ctx.textAlign = 'center';
      ctx.fillText('★ FEVER ×2 ★', 0, 4);
      ctx.restore();
    }

    // 4. Single-Foot Glowing Judgment Line & Unified Foot-Pedal Receptor Pad (subtle 3.5px recoil!)
    const recoilY = this._rmRecoil * 3.5;
    const jGrad = ctx.createLinearGradient(cx - botW / 2, 0, cx + botW / 2, 0);
    jGrad.addColorStop(0, `rgba(${th.rgb1}, 0.25)`);
    jGrad.addColorStop(0.25, th.c1);
    jGrad.addColorStop(0.5, overRed ? '#ff3b30' : '#ffffff');
    jGrad.addColorStop(0.75, th.c2);
    jGrad.addColorStop(1, `rgba(${th.rgb2}, 0.25)`);
    ctx.fillStyle = jGrad;
    ctx.fillRect(cx - botW / 2, judgeY - 2 + recoilY * 0.4, botW, 4 + bassPulse * 2);

    // One clear centered foot receptor pad (100% unambiguous for single-foot control!)
    const padW = botW * 0.74;
    drawRoundedRect(ctx, cx - padW / 2, judgeY - 12 + recoilY, padW, 24, 12);
    ctx.fillStyle = pressingNow ? `rgba(${th.rgb1}, 0.46)` : 'rgba(15, 23, 42, 0.76)';
    ctx.fill();
    ctx.strokeStyle = overRed ? '#ff3b30' : (pressingNow ? '#fde047' : th.c1);
    ctx.lineWidth = pressingNow ? 2.8 : 1.6;
    ctx.stroke();

    // When relaxing, show clean subtle countdown cue inside receptor so player knows when next press arrives
    if (!phase.active) {
      const remRelax = Math.max(0, phase.end - nowSec).toFixed(1);
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.textAlign = 'center';
      ctx.fillText(`放松回位 · ${remRelax}s`, cx, judgeY + 4);
    }

    const burstCenters = [cx];

    // Expanding Shockwave Rings radiating from active hit point(s)!
    for (let i = this._rmShockwaves.length - 1; i >= 0; i--) {
      const sw = this._rmShockwaves[i];
      sw.r += (sw.maxR - sw.r) * 0.16 + 2.2;
      sw.alpha -= 0.048;
      if (sw.alpha <= 0.02) {
        this._rmShockwaves.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = sw.alpha;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = Math.max(1, sw.width * sw.alpha);
      burstCenters.forEach((bx) => {
        ctx.beginPath();
        ctx.ellipse(bx, judgeY + recoilY * 0.5, sw.r, sw.r * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
    }

    // 5. Hit Ring Burst + Spark Particles Fountain + Floating +Score Popups!
    if (pressingNow && !this.data.paused && this._rmParticles.length < (isFever ? 64 : 42)) {
      burstCenters.forEach((bx) => {
        for (let k = 0; k < 2; k++) {
          const ang = -Math.PI * (0.15 + Math.random() * 0.7);
          const spd = 75 + Math.random() * 145;
          this._rmParticles.push({
            x: bx + (Math.random() - 0.5) * 44,
            y: judgeY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 1.0,
            size: 2.5 + Math.random() * 3.8,
            color: Math.random() > 0.45 ? th.c3 : th.c1,
          });
        }
      });
    }
    if ((pressingNow || this._rmHitFlash > 0.1) && imgs.ring) {
      const rScale = 0.85 + Math.sin(nowSec * 18) * 0.12 + this._rmHitFlash * 0.28;
      const rSize = (burstCenters.length > 1 ? 86 : 112) * rScale;
      burstCenters.forEach((bx) => {
        ctx.save();
        ctx.translate(bx, judgeY);
        ctx.rotate(nowSec * 2.6);
        ctx.globalAlpha = pressingNow ? 0.92 : this._rmHitFlash;
        ctx.drawImage(imgs.ring, -rSize / 2, -rSize / 2, rSize, rSize);
        ctx.restore();
      });
    }
    for (let i = this._rmParticles.length - 1; i >= 0; i--) {
      const p = this._rmParticles[i];
      p.x += p.vx * 0.016;
      p.y += p.vy * 0.016;
      p.vy += 120 * 0.016;
      p.life -= 0.032;
      if (p.life <= 0) {
        this._rmParticles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Floating +120 / +1200 score popups
    for (let i = this._rmPopups.length - 1; i >= 0; i--) {
      const pop = this._rmPopups[i];
      pop.y += 42 * 0.016;
      pop.life -= 0.026;
      if (pop.life <= 0) {
        this._rmPopups.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = pop.life;
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = pop.color;
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, cx + 68, judgeY - 26 - pop.y);
      ctx.restore();
    }

    // 6. Opening 3-2-1-GO! Arcade Countdown OR Classic Judgment Sprite + COMBO!
    const jCenterY = topY + trackH * 0.42;
    if (phase.type === 'ready') {
      const remReady = Math.max(0, phase.end - nowSec);
      const stepNum = remReady > 3.0 ? '3' : (remReady > 2.0 ? '2' : (remReady > 1.0 ? '1' : 'GO!'));
      const fracIn = remReady % 1;
      const cdPop = 1 + Math.pow(fracIn, 2) * 0.45;
      ctx.save();
      ctx.translate(cx, jCenterY);
      ctx.scale(cdPop, cdPop);
      ctx.textAlign = 'center';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillStyle = stepNum === 'GO!' ? '#fde047' : '#67e8f9';
      ctx.shadowColor = stepNum === 'GO!' ? 'rgba(251,191,36,0.9)' : 'rgba(56,189,248,0.9)';
      ctx.shadowBlur = 22;
      ctx.fillText(stepNum, 0, 18);
      ctx.restore();
    } else if (this._rmJudgeTimer > 0.04 && this._rmJudgeKind) {
      const jImg = imgs[this._rmJudgeKind];
      const pop = this._rmJudgeTimer > 0.78 ? (1 + (this._rmJudgeTimer - 0.78) * 1.6) : 1.0;
      const alpha = Math.min(1, this._rmJudgeTimer * 2.2);
      if (jImg) {
        const jw = 178 * pop;
        const jh = 52 * pop;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(jImg, cx - jw / 2, jCenterY - jh / 2, jw, jh);
        ctx.restore();
      }
    }
    if (this._combo >= 1) {
      const cPop = 1 + this._rmComboPop * 0.28;
      ctx.save();
      ctx.translate(cx, jCenterY + 46);
      ctx.scale(cPop, cPop);
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.75)';
      ctx.shadowBlur = 12;
      ctx.fillText(String(this._combo), 0, 0);
      ctx.shadowBlur = 0;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#67e8f9';
      ctx.fillText('COMBO', 0, 16);
      ctx.restore();
    }

    // 7. Compact Bottom Rehab Dock: Mini 3D Bare Foot + Live sEMG Target Zone Meter
    const dockY = h - dockH;
    drawRoundedRect(ctx, 12, dockY + 2, w - 24, dockH - 8, 16);
    ctx.fillStyle = 'rgba(11, 18, 40, 0.88)';
    ctx.fill();
    ctx.strokeStyle = overRed ? '#ff3b30' : 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const miniSize = Math.min(dockH - 16, 68);
    const miniX = 20;
    const miniY = dockY + (dockH - 6 - miniSize) / 2;
    const isRight = this.data.foot === 'right';
    this._drawBareFootPose(ctx, this._footSheets && this._footSheets.guide, this._guideAngleDeg, miniX, miniY, miniSize, isRight, 0.38);
    this._drawBareFootPose(ctx, this._footSheets && this._footSheets.skin, this._footAngleDeg, miniX, miniY, miniSize, isRight, 1.0);

    const mx = miniX + miniSize + 12;
    const mw = Math.max(80, w - 28 - mx);
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = overRed ? '#ff3b30' : (pressingNow ? '#fde047' : '#e2e8f0');
    const cueTxt = overRed
      ? '超安全红线 · 请轻放'
      : (phase.active ? (inRange ? '★ PERFECT 稳住保持！' : '↓ 脚尖下压踩住音符') : '○ 放松回位 · 准备下一拍');
    ctx.fillText(cueTxt, mx, dockY + 26);

    ctx.textAlign = 'right';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#67e8f9';
    ctx.fillText(`${Math.round(this._smoothRms)} mV`, mx + mw, dockY + 26);

    // Horizontal sEMG Green-Zone Bar
    const barY = dockY + 38;
    const maxS = Math.max(this._rangeMaxMv * 1.4, dangerMv * 1.15, 220);
    drawRoundedRect(ctx, mx, barY, mw, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    if (this._stage === 'training') {
      const zL = (this._rangeMinMv / maxS) * mw;
      const zW = Math.max(8, ((this._rangeMaxMv - this._rangeMinMv) / maxS) * mw);
      drawRoundedRect(ctx, mx + zL, barY, zW, 10, 5);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.42)';
      ctx.fill();
    }
    const fW = Math.max(4, Math.min(mw, (this._smoothRms / maxS) * mw));
    drawRoundedRect(ctx, mx, barY, fW, 10, 5);
    ctx.fillStyle = overRed ? '#ff3b30' : (inRange ? '#22c55e' : '#38bdf8');
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      this._stage === 'calibrating'
        ? `慢速校准 ${this._calPeaks.length}/${this._calReps} 次 · 自动适配个人力度`
        : `合格区间 ${this._rangeMinMv}–${this._rangeMaxMv} mV · 红线 ${dangerMv} mV`,
      mx,
      dockY + 64
    );
  },

  _drawKeep() {
    // Pure Apple minimalism: optically dead-center 3D bare foot (compensating sprite x-centroid at 61.5/180!)
    const ctx = this._ctx;
    const w = this._cw;
    const h = this._ch;
    const isRight = this.data.foot === 'right';
    ctx.clearRect(0, 0, w, h);

    const footSize = Math.min(w * 0.76, h * 0.80, 300);
    const opticalShift = (isRight ? -0.155 : 0.155) * footSize;
    const footX = (w - footSize) / 2 + opticalShift;
    const footY = (h - footSize) / 2;

    // Subtle Apple ground shadow optically centered right under the foot
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.beginPath();
    ctx.ellipse(w / 2, footY + footSize * 0.88, footSize * 0.27, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Translucent guide foot + live sEMG bare foot (100% optically centered!)
    this._drawBareFootPose(ctx, this._footSheets && this._footSheets.guide, this._guideAngleDeg, footX, footY, footSize, isRight, 0.34);
    this._drawBareFootPose(ctx, this._footSheets && this._footSheets.skin, this._footAngleDeg, footX, footY, footSize, isRight, 1.0);
  },

  switchMode(e) {
    const next = e.currentTarget.dataset.mode === 'beat' ? 'beat' : 'keep';
    if (next === this.data.mode) return;
    this._stopLoop();
    this.setData({ mode: next }, () => {
      setTimeout(() => this._initCanvas(), 60);
    });
    sound.startBgm(next === 'beat' ? (this._bgmKey === 'keep' ? 'edm' : this._bgmKey) : 'keep');
  },
  openMore() { this.setData({ showMore: true }); },
  closeMore() { this.setData({ showMore: false }); },
  recalibrateFromMore() {
    this.setData({ showMore: false });
    this._calRestSamples = [];
    this.restartSession();
    wx.showToast({ title: '开始重新测试个人基线', icon: 'none' });
  },
  openTableFromMore() { this.setData({ showMore: false }); this.openTable(); },
  toggleFoot() { this.setData({ foot: this.data.foot === 'right' ? 'left' : 'right' }); },
  togglePace() {
    const next = this.data.pace === 'gentle' ? 'standard' : 'gentle';
    this.setData({ pace: next });
    this._elapsedSec = 0;
    this._lastPhaseIdx = -1;
    if (this._stage === 'calibrating') this._buildCalTimeline();
    else this._buildFormalTimeline();
    wx.showToast({ title: next === 'gentle' ? '已切至舒缓节奏（16秒/次）' : '已切至标准节奏（12秒/次）', icon: 'none' });
  },
  toggleVoice() {
    const next = !this.data.voiceOn;
    sound.setVoiceEnabled(next);
    this.setData({ voiceOn: next });
    wx.showToast({ title: next ? '教练语音已开启' : '教练语音已静音', icon: 'none' });
  },
  togglePause() {
    if (this.data.mode === 'beat' && !this.data.paused) {
      this.onBack();
      return;
    }
    const p = !this.data.paused;
    this.setData({ paused: p });
    if (p) sound.pauseBgm(); else sound.startBgm(this._bgmKey);
  },
  toggleAuto() { this.setData({ autoDemo: !this.data.autoDemo }); },
  onHoldStart() { this.setData({ simHolding: true }); },
  onHoldEnd() { this.setData({ simHolding: false }); },
  openTable() { this._loadCheckin(); this.setData({ showTable: true }); },
  closeTable() { this.setData({ showTable: false }); },
  closeDone() { this.setData({ showDone: false }); },
  onBack() {
    this._wasPausedBeforeExit = this.data.paused;
    if (!this.data.paused) {
      this.setData({ paused: true });
      sound.pauseBgm();
    }
    this.setData({
      showExitModal: true,
      exitDoneCount: this._stage === 'training' ? (this._completedReps || 0) : 0,
      exitQualCount: this._stage === 'training' ? (this._qualifiedReps || 0) : 0,
    });
  },
  onExitContinue() {
    const resume = !this._wasPausedBeforeExit;
    this.setData({ showExitModal: false, paused: !resume });
    if (resume) sound.startBgm(this._bgmKey);
  },
  onExitRestart() {
    this.setData({ showExitModal: false });
    this.restartSession();
    sound.startBgm(this._bgmKey);
  },
  async onExitConfirm() {
    this.setData({ showExitModal: false });
    const done = this._stage === 'training' ? (this._completedReps || 0) : 0;
    if (done === 0) {
      this._stopLoop();
      sound.stopBgm();
      this.goHome();
      return;
    }
    await this._finish(true);
  },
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
    sound.stopBgm();
    const done = this._stage === 'training' ? this._completedReps : 0;
    const qual = this._stage === 'training' ? this._qualifiedReps : 0;
    if (aborted && done === 0) {
      this.goHome();
      return;
    }
    const finalDone = Math.max(done, aborted ? 0 : this.data.targetSets);
    const dur = Math.max(1, Math.round((Date.now() - this._startedAt) / 1000));
    const rate = this.data.targetSets > 0 ? Math.min(100, Math.round((qual / this.data.targetSets) * 100)) : 0;
    sound.playSfx('win');
    sound.playVoice(rate >= 70 ? 'done_great' : 'done_ok', { priority: true });
    const avgRms = this._rmsCnt > 0 ? Math.round((this._rmsSum / this._rmsCnt) * 10) / 10 : 0;
    const res = await api.saveAnkleCheckin({
      foot: this.data.foot,
      posture: this.data.posture || 'lying',
      mode: this.data.mode,
      targetReps: this.data.targetSets,
      targetSets: this.data.targetSets,
      holdSec: this.data.holdSec,
      completedReps: finalDone,
      setsCompleted: finalDone,
      qualifiedReps: qual,
      underReps: this._underReps || 0,
      overReps: this._overReps || 0,
      relaxFailReps: this._relaxFailReps || 0,
      complianceRate: rate,
      baselineMv: this._personalBaseMv,
      rangeMinMv: this._rangeMinMv,
      rangeMaxMv: this._rangeMaxMv,
      avgRmsMv: avgRms,
      maxRmsMv: Math.round(this._maxRms * 10) / 10,
      alertCount: this._alertCount,
      envelopeCurve: this._curveSamples || [],
      durationSec: dur,
      source: this.data.bleConnected ? 'ble' : 'simulator',
      sourceMode: this.data.bleConnected ? 'ble' : 'simulator',
    });
    this.setData({
      showDone: true,
      finalSets: qual,
      finalRate: rate,
      finalDur: dur,
      rmPerfectCnt: this._rmPerfectCnt || 0,
      rmGreatCnt: this._rmGreatCnt || 0,
      rmMissCnt: this._rmMissCnt || 0,
      rmMaxCombo: this._rmMaxCombo || 0,
      days: (res && res.days) || this.data.days,
    });
  },
});
