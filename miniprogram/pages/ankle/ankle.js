'use strict';

const api = require('../../utils/api');
const bleManager = require('../../utils/bleManager');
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

// 去尖峰稳态平台均值：剔除前 25% 爬升段与顶 15% 瞬时肌电尖峰，取真实舒适稳态肌力
function calcSteadyPlateau(arr) {
  const c = arr.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (!c.length) return 0;
  if (c.length < 4) return calcMedian(c);
  const lo = Math.floor(c.length * 0.25);
  const hi = Math.max(lo + 1, Math.ceil(c.length * 0.85));
  const slice = c.slice(lo, hi);
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return sum / slice.length;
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
    action: 'plantar', // 'plantar' 脚尖下压 | 'dorsi' 向上勾脚 | 'both' 上下往复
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
    rmSpeed: 0.8,
    rmStars: 0,
    rmStarProgPct: 0,
    rmAccPct: 100,
    rmFullCombo: false,
    rmIsNewRecord: false,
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
        navRightPx = Math.max(104, (win.windowWidth || 375) - menu.left + 12);
      }
    } catch (e) {}

    const mode = options && options.mode === 'beat' ? 'beat' : 'keep';
    const foot = options && options.foot === 'right' ? 'right' : 'left';
    const posture = options && options.posture === 'standing' ? 'standing' : 'lying';
    const cfg = api.getCachedConfig() || {};
    const rawAction = (options && options.action) || cfg.defaultAction || 'plantar';
    const action = ['plantar', 'dorsi', 'both'].includes(rawAction) ? rawAction : 'plantar';
    if (options && options.voice !== undefined) {
      sound.setVoiceEnabled(options.voice !== '0');
    } else if (cfg.alertAudio === false) {
      sound.setVoiceEnabled(false);
    }
    const targetSets = Math.max(5, Math.min(50, Number((options && options.sets) || cfg.targetReps || 20)));
    const holdSec = Math.max(3, Math.min(8, Number((options && options.hold) || cfg.holdSec || 6)));
    const relaxSec = Math.max(3, Math.min(8, Number((options && options.relax) || cfg.relaxSec || 5)));
    const bp = (cfg && cfg.beatParams) || {};
    const rawSp = Number((options && options.speed) || bp.defaultSpeed || 0.8);
    const rmSpeed = [0.8, 1, 1.25].includes(rawSp) ? rawSp : 0.8;
    this._rmPerfectSec = Math.max(0.12, Math.min(0.5, Number(bp.perfectWindowMs || 250) / 1000));
    this._rmGreatSec = Math.max(this._rmPerfectSec + 0.1, Math.min(0.9, Number(bp.greatWindowMs || 500) / 1000));
    this._rmStar1Pct = Math.max(10, Math.min(60, Number(bp.star1Pct || 30)));
    this._rmStar2Pct = Math.max(this._rmStar1Pct + 10, Math.min(85, Number(bp.star2Pct || 62)));
    this._rmStar3Pct = Math.max(this._rmStar2Pct + 10, Math.min(100, Number(bp.star3Pct || 88)));
    this._rmFeverCombo = Math.max(5, Math.min(100, Number(bp.feverCombo || 30)));

    const ble = bleManager;
    this._cfg = cfg;
    this._ble = ble;
    if (ble && typeof ble.setNotch50Hz === 'function') {
      ble.setNotch50Hz(cfg.notch50Hz !== false);
    }
    this._lowerPct = Math.max(40, Math.min(95, Number(cfg.lowerBoundPct || 70)));
    this._upperPct = Math.max(105, Math.min(200, Number(cfg.upperBoundPct || 130)));
    this._calReps = Math.max(2, Math.min(5, Number(cfg.calibrationReps || 3)));
    this._minInRangeRatio = Math.max(0.3, Math.min(0.9, Number(cfg.minInRangeRatio || 60) / 100));
    this._relaxBoundPct = Math.max(15, Math.min(60, Number(cfg.relaxBoundPct || 30)));
    this._rampGraceSec = Math.max(0, Math.min(1.5, Number(cfg.rampGraceMs !== undefined ? cfg.rampGraceMs : 500) / 1000));

    this._personalRestMv = 8;
    this._personalBaseMv = 0;
    this._rangeMinMv = 35;
    this._rangeMaxMv = 110;
    const baseState = this._loadFootBaseline(foot, options && options.recal === '1', action);
    const hasOldBase = baseState.hasOldBase;
    const calibratedToday = baseState.calibratedToday;

    this._stage = calibratedToday ? 'training' : 'calibrating';
    this._calRestSamples = [];
    this._calHoldSamples = [];
    this._calPeaks = [];
    this._curCalPeak = 0;
    this._calStep = 'rest';
    this._calStepSec = 0;
    this._calAutoSec = 0;
    this._calProg = 0;
    this._calTitle = '保持完全放松';
    this._calHint = '步骤 1/2 · 正在检测静息底噪';
    this._calRemSec = 1.8;
    this._calTargetGuideDeg = 0;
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
    this._curveInterval = 0.5;
    this._redSustainSec = 0;
    this._smoothRms = 0;
    this._footAngleDeg = 0;   // 实时肌电驱动的 3D 裸足角度（+25° 勾脚 ～ -45° 下压）
    this._guideAngleDeg = 0;  // 慢节拍示范虚影角度
    this._combo = 0;
    this._rmMaxCombo = 0;
    this._rmPerfectCnt = 0;
    this._rmGreatCnt = 0;
    this._rmMissCnt = 0;
    this._rmScore = 0;
    this._rmDisplayScore = 0;
    this._rmStars = 0;
    this._rmMilestoneText = '';
    this._rmMilestoneTimer = 0;
    this._rmLastMilestone = 0;
    this._rmLastCdStep = '';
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

    const defBgm = ['calm', 'city', 'edm', 'arcade'].includes(bp.defaultBgm) ? bp.defaultBgm : 'calm';
    this._selectedBgm = (options && options.bgm) || defBgm;
    this._bgmKey = mode === 'beat' ? this._selectedBgm : 'keep';
    this._footSheets = { shin: null, foot: null, guide: null };
    this.setData({
      statusBarHeight: win.statusBarHeight || 24,
      navTopPx,
      menuHeightPx,
      navRightPx,
      mode,
      foot,
      action,
      posture,
      targetSets,
      holdSec,
      relaxSec,
      rmSpeed,
      voiceOn: sound.isVoiceEnabled(),
      showSkipCal: hasOldBase && !calibratedToday,
      statusCounterText: calibratedToday ? `00 / ${targetSets} 次` : `校准 0 / ${this._calReps} 次`,
      phaseLabel: calibratedToday ? '准备开始 · 舒缓节拍' : '保持完全放松',
      bleConnected: Boolean(ble && ble.connected && ble.mode === 'ble'),
    });

    if (calibratedToday) {
      this._buildFormalTimeline();
      sound.playVoice('ready');
    } else {
      this._initCalibrationState();
      sound.playVoice(this._isDorsiPrimary(action) ? 'cal_dorsi' : 'cal_start');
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

  _isDorsiPrimary(act) {
    const a = act || (this.data && this.data.action) || 'plantar';
    return a === 'dorsi' || a === 'both';
  },

  _loadFootBaseline(foot, forceRecal, action) {
    const pid = api.getPatientId();
    const fKey = foot === 'right' ? 'right' : 'left';
    const isDorsi = this._isDorsiPrimary(action);
    const storeKey = isDorsi ? `aaw_ank_base_${pid}_${fKey}_dorsi` : `aaw_ank_base_${pid}_${fKey}`;
    let hasOldBase = false;
    let calibratedToday = false;
    try {
      const perFoot = wx.getStorageSync(storeKey);
      const legacy = (!isDorsi && !perFoot) ? wx.getStorageSync(`aaw_ank_base_${pid}`) : null;
      const saved = (perFoot && perFoot.baseMv > 0)
        ? perFoot
        : (legacy && legacy.baseMv > 0 && (!legacy.foot || legacy.foot === fKey) ? legacy : null);
      if (saved && saved.baseMv > 0 && saved.restMv !== undefined) {
        this._personalRestMv = Math.max(2, Number(saved.restMv || 8));
        this._personalBaseMv = Math.max(this._personalRestMv + 12, Number(saved.baseMv));
        this._rangeMinMv = Math.max(this._personalRestMv + 6, Math.round((this._personalBaseMv * this._lowerPct) / 100));
        this._rangeMaxMv = Math.max(this._rangeMinMv + 12, Math.round((this._personalBaseMv * this._upperPct) / 100));
        hasOldBase = true;
        const toCnDateKey = (ts) => new Date((ts || Date.now()) + 8 * 3600000).toISOString().slice(0, 10);
        const todayStr = toCnDateKey(Date.now());
        const savedStr = saved.updatedAt ? toCnDateKey(saved.updatedAt) : '';
        calibratedToday = Boolean(perFoot && savedStr === todayStr && !forceRecal);
      } else {
        this._personalRestMv = 8;
        this._personalBaseMv = 0;
        this._rangeMinMv = 35;
        this._rangeMaxMv = 110;
      }
    } catch (e) {}
    return { hasOldBase, calibratedToday };
  },

  _saveFootBaseline(foot, restMv, baseMv, ts, action) {
    const pid = api.getPatientId();
    const fKey = foot === 'right' ? 'right' : 'left';
    const isDorsi = this._isDorsiPrimary(action);
    const storeKey = isDorsi ? `aaw_ank_base_${pid}_${fKey}_dorsi` : `aaw_ank_base_${pid}_${fKey}`;
    const nowTs = ts || Date.now();
    this._personalRestMv = restMv;
    this._personalBaseMv = baseMv;
    this._rangeMinMv = Math.max(restMv + 6, Math.round((baseMv * this._lowerPct) / 100));
    this._rangeMaxMv = Math.max(this._rangeMinMv + 12, Math.round((baseMv * this._upperPct) / 100));
    const rec = { foot: fKey, action: isDorsi ? 'dorsi' : 'plantar', restMv, baseMv, updatedAt: nowTs };
    try {
      wx.setStorageSync(storeKey, rec);
      if (!isDorsi) wx.setStorageSync(`aaw_ank_base_${pid}`, rec);
    } catch (e) {}
  },

  _initCalibrationState() {
    this._calStep = 'rest';
    this._calStepSec = 0;
    this._calAutoSec = 0;
    this._calRestSamples = [];
    this._calHoldSamples = [];
    this._calPeaks = [];
    this._curCalPeak = 0;
    this._calProg = 0;
    this._calTitle = '保持完全放松';
    this._calHint = '步骤 1/2 · 正在采集个人静息底噪';
    this._calRemSec = 1.8;
    this._calTargetGuideDeg = 0;
    this._timeline = [
      { type: 'cal_event', repIdx: 0, start: 0, end: 12, dur: 12, label: '保持完全放松', sub: this._calHint, active: false, fromDeg: 0, toDeg: 0 },
    ];
    this._totalDurSec = 12;
  },

  _buildCalTimeline() {
    // 兼容旧调用入口：统一走 12 秒事件驱动稳态校准状态机
    this._initCalibrationState();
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
      rampDur = Math.min(1.0, barSec);
      holdDur = Math.max(barSec * 2, activeTotal - rampDur);
      const relaxTotal = Math.max(2, Math.round((p.back + p.rest) / barSec)) * barSec;
      backDur = Math.min(1.6, barSec * 0.8);
      restDur = Math.max(barSec, relaxTotal - backDur);
    }
    const act = this.data.action || 'plantar';
    const isDorsi = act === 'dorsi';
    const isBoth = act === 'both';
    const targetDeg = (isDorsi || isBoth) ? 30 : -42;
    const list = [];
    let t = readyDur;
    list.push({ type: 'ready', repIdx: 0, start: 0, end: t, dur: t, label: '准备开始 · 轻松呼吸', sub: `合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV · 舒缓跟练`, color: '#10b981', active: false, fromDeg: 0, toDeg: 0 });
    for (let r = 1; r <= targetSets; r++) {
      list.push({
        type: 'press_in', repIdx: r, start: t, end: t + rampDur, dur: rampDur,
        label: (isDorsi || isBoth) ? '缓慢向上勾脚' : '缓慢下压脚尖',
        sub: `第 ${r} 次 · 跟随青色示范慢慢${(isDorsi || isBoth) ? '向上勾脚' : '下压'}`,
        color: '#0ea5e9', active: true, fromDeg: 0, toDeg: targetDeg,
      });
      t += rampDur;
      list.push({
        type: 'plantar', repIdx: r, start: t, end: t + holdDur, dur: holdDur,
        label: (isDorsi || isBoth) ? '稳稳勾住' : '稳稳保持',
        sub: `第 ${r} 次 · 保持在绿色合格区`,
        color: '#10b981', active: true, fromDeg: targetDeg, toDeg: targetDeg,
      });
      t += holdDur;
      list.push({
        type: 'release_out', repIdx: r, start: t, end: t + backDur, dur: backDur,
        label: (isDorsi || isBoth) ? '缓慢放平' : '缓慢回位',
        sub: (isDorsi || isBoth) ? '脚尖慢慢放回中立位' : '脚尖慢慢抬回中立位',
        color: '#38bdf8', active: false, fromDeg: targetDeg, toDeg: 0,
      });
      t += backDur;
      if (isBoth) {
        const stretchIn = Math.round(restDur * 0.42 * 100) / 100;
        const stretchOut = Math.round(restDur * 0.30 * 100) / 100;
        const tailRest = Math.max(0.4, Math.round((restDur - stretchIn - stretchOut) * 100) / 100);
        list.push({
          type: 'stretch_down', repIdx: r, start: t, end: t + stretchIn, dur: stretchIn,
          label: '顺势下压舒展', sub: '轻轻下压脚尖舒展小腿（引导不扣分）',
          color: '#6366f1', active: false, guidedStretch: true, fromDeg: 0, toDeg: -42,
        });
        t += stretchIn;
        list.push({
          type: 'stretch_back', repIdx: r, start: t, end: t + stretchOut, dur: stretchOut,
          label: '缓慢回正', sub: '脚尖轻柔回到中立位',
          color: '#38bdf8', active: false, guidedStretch: true, fromDeg: -42, toDeg: 0,
        });
        t += stretchOut;
        list.push({
          type: 'rest', repIdx: r, start: t, end: t + tailRest, dur: tailRest,
          label: '放松休息', sub: '小腿彻底放松，准备下一次勾脚',
          color: '#94a3b8', active: false, fromDeg: 0, toDeg: 0,
        });
        t += tailRest;
      } else {
        list.push({
          type: 'rest', repIdx: r, start: t, end: t + restDur, dur: restDur,
          label: '放松休息', sub: '小腿彻底放松，自然呼吸',
          color: '#94a3b8', active: false, fromDeg: 0, toDeg: 0,
        });
        t += restDur;
      }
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
    if (this._stage === 'calibrating' && this._personalBaseMv > 0) {
      this.setData({ simHolding: false });
      this._enterFormal();
    }
  },
  noop() {},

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
        const dpr = Math.min(win.pixelRatio || 2, 3);
        this._cw = res[0].width;
        this._ch = res[0].height;
        canvas.width = Math.round(this._cw * dpr);
        canvas.height = Math.round(this._ch * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        this._stopLoop();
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
      shin: '/assets/images/bare_foot_shin.png',
      foot: '/assets/images/bare_foot_part.png',
      guide: '/assets/images/bare_foot_guide_part.png',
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
      good: '/assets/images/rm/rm_judge_good.png',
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

  _stepCalibration(dt, now, isBleNow, isLeadOff) {
    const isDorsi = this._isDorsiPrimary();
    const actShort = isDorsi ? '勾脚' : '下压';
    const actBtn = isDorsi ? '按住向上勾脚' : '按住下压脚尖';
    const restMv = this._personalRestMv || 8;
    const pressThresh = Math.max(restMv + 10, restMv * 1.8);
    const keepThresh = Math.max(restMv + 7, pressThresh * 0.80);
    const finalizeRep = () => {
      const plateau = Math.max(restMv + 12, Math.round(calcSteadyPlateau(this._calHoldSamples) * 10) / 10);
      this._calPeaks.push(plateau);
      this._calHoldSamples = [];
      wx.vibrateShort({ type: 'medium', fail() {} });
      sound.playSfx('star');
      this.setData({ statusCounterText: `校准 ${this._calPeaks.length} / ${this._calReps} 次` });
      if (this._calPeaks.length >= this._calReps) {
        const baseFinal = Math.max(restMv + 14, Math.round(calcMedian(this._calPeaks) * 10) / 10);
        this._saveFootBaseline(this.data.foot, restMv, baseFinal, now, this.data.action);
        this._judgeText = `✓ 个人合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`;
        this._judgeColor = '#10b981';
        this._judgeAlpha = 1.3;
        sound.playVoice('cal_done', { priority: true });
        wx.showToast({
          title: `${this.data.foot === 'right' ? '右脚' : '左脚'}·${actShort}已标定 · ${this._rangeMinMv}–${this._rangeMaxMv} mV`,
          icon: 'none',
          duration: 2400,
        });
        this._enterFormal();
        return true;
      }
      this._calStep = 'wait_release';
      this._calStepSec = 0;
      this._calAutoSec = 0;
      this._calProg = 1;
      return false;
    };

    if (this._calStep === 'rest') {
      this._calTargetGuideDeg = 0;
      if (isLeadOff) {
        this._calTitle = '请贴稳电极片';
        this._calHint = '检测到电极松动，请轻压贴片贴合皮肤';
      } else if (this._smoothRms >= 42) {
        this._calStepSec = Math.max(0, this._calStepSec - dt * 0.5);
        this._calProg = Math.min(1, this._calStepSec / 1.8);
        this._calRemSec = Math.max(0, 1.8 - this._calStepSec);
        this._calTitle = '请先完全放松';
        this._calHint = '当前小腿有发力，请平放彻底松弛';
      } else {
        this._calStepSec += dt;
        if (this._calStepSec >= 0.25) {
          this._calRestSamples.push(Math.max(2, this._smoothRms));
        }
        this._calProg = Math.min(1, this._calStepSec / 1.8);
        this._calRemSec = Math.max(0, 1.8 - this._calStepSec);
        this._calTitle = '保持完全放松';
        this._calHint = '步骤 1/2 · 正在采集个人静息底噪';
        if (this._calStepSec >= 1.8) {
          this._personalRestMv = this._calRestSamples.length
            ? Math.max(2, Math.round(calcMedian(this._calRestSamples) * 10) / 10)
            : 8;
          this._calStep = 'wait_press';
          this._calStepSec = 0;
          this._calAutoSec = 0;
          this._calProg = 0;
          sound.playSfx('tap');
          sound.playVoice(isDorsi ? 'dorsi' : 'press');
        }
      }
    } else if (this._calStep === 'wait_press') {
      const repNo = this._calPeaks.length + 1;
      this._calTargetGuideDeg = isDorsi ? 28 : -40;
      this._calRemSec = 1.5;
      this._calProg = Math.max(0, Math.min(0.22, ((this._smoothRms - restMv) / Math.max(8, pressThresh - restMv)) * 0.22));
      this._calTitle = `第 ${repNo}/${this._calReps} 次 · 舒适${actShort}`;
      this._calHint = isLeadOff
        ? '电极贴片松动，请轻压检查贴合'
        : (isBleNow ? `按平时舒服的力度${isDorsi ? '向上勾脚' : '下压脚尖'}并稳住` : `长按下方「${actBtn}」或点「演示」体验`);
      if (!isLeadOff && this._smoothRms >= pressThresh) {
        this._calStep = 'holding';
        this._calStepSec = 0;
        this._calHoldSamples = [this._smoothRms];
      }
    } else if (this._calStep === 'holding') {
      const repNo = this._calPeaks.length + 1;
      this._calTargetGuideDeg = isDorsi ? 30 : -42;
      if (!isLeadOff && this._smoothRms >= keepThresh) {
        this._calStepSec += dt;
        this._calHoldSamples.push(this._smoothRms);
        this._calProg = Math.min(1, this._calStepSec / 1.5);
        this._calRemSec = Math.max(0, 1.5 - this._calStepSec);
        this._calTitle = `稳住保持 · 第 ${repNo}/${this._calReps} 次`;
        this._calHint = '很好，保持舒适力度 1.5 秒…';
        if (this._calStepSec >= 1.5) {
          finalizeRep();
        }
      } else if (this._calStepSec >= 1.15 && this._calHoldSamples.length >= 12) {
        finalizeRep();
      } else {
        this._calStep = 'wait_press';
        this._calStepSec = 0;
        this._calHoldSamples = [];
        this._calProg = 0;
        this._judgeText = '保持满 1.5 秒再松开';
        this._judgeColor = '#0ea5e9';
        this._judgeAlpha = 0.95;
      }
    } else if (this._calStep === 'wait_release') {
      const lastPeak = this._calPeaks[this._calPeaks.length - 1] || 55;
      const relThresh = restMv + Math.max(6, (lastPeak - restMv) * 0.38);
      this._calTargetGuideDeg = 0;
      this._calTitle = '好，松开回位';
      this._calHint = `已完成 ${this._calPeaks.length}/${this._calReps} 次 · 放松脚尖准备下一次`;
      this._calRemSec = 0.3;
      this._calProg = Math.max(0, 1 - this._calStepSec / 0.22);
      if (this._smoothRms <= relThresh) {
        this._calStepSec += dt;
        if (this._calStepSec >= 0.22) {
          this._calStep = 'wait_press';
          this._calStepSec = 0;
          this._calAutoSec = 0;
          this._calProg = 0;
        }
      } else {
        this._calStepSec = 0;
      }
    }
  },

  _loop() {
    if (!this._active || !this._canvas) return;
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - this._lastTickMs) / 1000));
    this._lastTickMs = now;

    if (!this.data.paused && this._stage === 'training') {
      this._elapsedSec += dt;
      if (this._elapsedSec >= this._totalDurSec) {
        this._finish(false);
        return;
      }
    }

    const phaseInfo = this._stage === 'training'
      ? this._findPhase(this._elapsedSec)
      : {
          idx: 0,
          phase: {
            type: `cal_${this._calStep}`,
            repIdx: this._calPeaks.length + 1,
            start: 0,
            end: 1.5,
            dur: 1.5,
            label: this._calTitle,
            sub: this._calHint,
            active: this._calStep === 'wait_press' || this._calStep === 'holding',
            fromDeg: this._guideAngleDeg,
            toDeg: this._calTargetGuideDeg,
          },
          next: null,
        };
    const { idx, phase } = phaseInfo;
    const cfg = this._cfg || {};
    const redlineOn = cfg.redlineEnabled !== false;
    const dangerMv = Math.max(120, Number(cfg.dangerThresholdMv || 260));
    const demoBase = this._personalBaseMv > 0 ? this._personalBaseMv : 75;

    let liveRms = 7;
    const ble = this._ble;
    const isBleNow = Boolean(ble && ble.connected && ble.mode === 'ble');
    const isLeadOff = isBleNow && Boolean(ble.stats && ble.stats.leadOff);
    if (isBleNow) {
      liveRms = isLeadOff ? 0 : Number((ble.stats && ble.stats.rmsMv) || 0);
    } else if (this.data.simHolding) {
      liveRms = this._stage === 'training' ? ((this._rangeMinMv + this._rangeMaxMv) * 0.5) : Math.max(32, demoBase * 1.0);
    } else if (this.data.autoDemo) {
      const restBase = Math.min(8, demoBase * 0.22);
      if (this._stage === 'calibrating') {
        if (!this.data.paused) this._calAutoSec += dt;
        if (this._calStep === 'rest') {
          liveRms = restBase;
        } else if (this._calStep === 'wait_press' || this._calStep === 'holding') {
          const rampK = Math.min(1, this._calAutoSec / 0.32);
          liveRms = restBase + (demoBase - restBase) * rampK * (1 + Math.sin(now * 0.005) * 0.02);
        } else {
          const relK = Math.max(0, 1 - this._calAutoSec / 0.22);
          liveRms = restBase + (demoBase - restBase) * relK;
        }
      } else {
        const pFrac = Math.max(0, Math.min(1, (this._elapsedSec - phase.start) / Math.max(0.1, phase.dur)));
        const pEase = 0.5 - 0.5 * Math.cos(Math.PI * pFrac);
        if (phase.type === 'press_in') {
          const k = this.data.mode === 'beat' ? Math.min(1, (this._elapsedSec - phase.start) / 0.35) : pEase;
          liveRms = restBase + (demoBase - restBase) * k;
        } else if (phase.type === 'plantar') {
          liveRms = demoBase * (1.0 + Math.sin(now * 0.004) * 0.02);
        } else if (phase.type === 'release_out') {
          liveRms = restBase + (demoBase - restBase) * (1 - pEase);
        } else {
          liveRms = restBase;
        }
      }
    }
    const smoothAlpha = isBleNow ? 0.62 : (this.data.simHolding ? 0.55 : 0.32);
    this._smoothRms += (liveRms - this._smoothRms) * smoothAlpha;

    if (!this.data.paused && this._stage === 'calibrating') {
      this._stepCalibration(dt, now, isBleNow, isLeadOff);
    }

    const inRange = this._stage === 'training'
      ? (!isLeadOff && this._smoothRms >= this._rangeMinMv && this._smoothRms <= this._rangeMaxMv)
      : (!isLeadOff && this._smoothRms >= Math.max((this._personalRestMv || 8) + 10, (this._personalRestMv || 8) * 1.8));
    const rawOverRed = redlineOn && !isLeadOff && this._smoothRms >= dangerMv;
    this._redSustainSec = rawOverRed ? ((this._redSustainSec || 0) + dt) : 0;
    const sustainNeedSec = Math.max(0.15, Number(cfg.sustainDurationMs || 300) / 1000);
    const overRed = this._redSustainSec >= sustainNeedSec;
    if (overRed && now - this._lastRedAt > 1800) {
      this._lastRedAt = now;
      this._alertCount += 1;
      if (cfg.alertVibrate !== false) wx.vibrateLong({ fail() {} });
      sound.playSfx('warn');
      if (cfg.alertAudio !== false) sound.playVoice('redline', { priority: true });
      api.reportAlert({
        deviceId: (ble && ble.deviceId) || 'AAW-ANKLE',
        deviceName: (ble && ble.deviceName) || '足踝肌电训练',
        level: 'danger',
        rmsMv: Math.round(this._smoothRms * 10) / 10,
        peakMv: Math.round(this._smoothRms * 10) / 10,
        thresholdMv: dangerMv,
        sustainMs: Math.round(this._redSustainSec * 1000),
        source: isBleNow ? 'ble' : 'simulator',
      });
    }

    if (this._stage === 'training' && idx !== this._lastPhaseIdx) {
      const prev = this._lastPhaseIdx >= 0 ? this._timeline[this._lastPhaseIdx] : null;
      if (prev && prev.type === 'plantar') {
        this._completedReps += 1;
        const ratio = this._curRepFrames > 0 ? (this._curRepInRange / this._curRepFrames) : 0;
        const mean = this._curRepFrames > 0 ? (this._curRepSum / this._curRepFrames) : 0;
        if (ratio >= this._minInRangeRatio) {
          this._qualifiedReps += 1;
          const qPct = this.data.targetSets > 0 ? Math.min(100, Math.round((this._qualifiedReps / this.data.targetSets) * 100)) : 0;
          const newStars = qPct >= this._rmStar3Pct ? 3 : (qPct >= this._rmStar2Pct ? 2 : (qPct >= this._rmStar1Pct ? 1 : 0));
          if (newStars > (this._rmStars || 0) && this.data.mode === 'beat') {
            this._rmStars = newStars;
            this._rmMilestoneText = newStars === 3 ? '★★★ 三星通关达成！' : (newStars === 2 ? '★★ 点亮第 2 颗星！' : '★ 点亮第 1 颗星！');
            this._rmMilestoneTimer = 1.8;
            this._rmEdgeFlash = 0.85;
            sound.playSfx('star');
          }
          const isPerf = ratio >= 0.78;
          const mult = this._combo >= this._rmFeverCombo ? 2 : 1;
          const pts = (1000 + Math.min(200, this._combo) * 10) * mult;
          this._rmScore += pts;
          this._rmPopups.push({ text: `+${pts}`, y: 0, life: 1.0, color: isPerf ? '#fde047' : '#38bdf8' });
          this._rmHp = Math.min(100, this._rmHp + 6);
          this._rmShockwaves.push({ r: 16, maxR: 135, alpha: 1.0, color: isPerf ? '#fde047' : '#38bdf8', width: 5 });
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
          } else if (this._qualifiedReps % 4 === 0) {
            sound.playVoice(this._qualifiedReps >= 8 ? 'great' : 'good');
          }
        } else {
          this._rmHp = Math.max(25, this._rmHp - 10);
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

      // Rhythm-game head/tail judgment windows (beat mode, formal training only)
      if (this.data.mode === 'beat' && this._stage === 'training') {
        if (phase.type === 'press_in') {
          this._rmHeadJudged = false;
          this._rmHeadTarget = phase.start + phase.dur * 0.5;
          this._rmOffSec = 0;
          this._rmOffBroken = false;
        } else if (phase.type === 'release_out') {
          if (!this._rmHeadJudged) { this._rmHeadJudged = true; this._rmJudge('miss'); }
          this._rmTailJudged = false;
          this._rmTailTarget = phase.start + phase.dur * 0.5;
          this._rmTailDeadline = phase.end + 0.8;
        }
      }

      // Natural coach cues at key phase transitions (in beat mode, avoid repetitive keep voice interrupting BGM!)
      const isDorsiCue = this._isDorsiPrimary();
      if (phase.type === 'ready') {
        if (this.data.mode !== 'beat') sound.playVoice('countdown', { priority: true });
      } else if (phase.type === 'press_in') {
        if (this.data.mode !== 'beat') {
          sound.playSfx('tap');
          if (phase.repIdx <= 3 || phase.repIdx % 2 === 1) {
            sound.playVoice(isDorsiCue
              ? (phase.repIdx % 4 === 1 ? 'dorsi_hold' : 'dorsi')
              : (phase.repIdx % 4 === 1 ? 'press_hold' : 'press'));
          }
        }
      } else if (phase.type === 'stretch_down') {
        if (this.data.mode !== 'beat' && phase.repIdx <= 2) {
          sound.playVoice('press');
        }
      } else if (phase.type === 'release_out') {
        if (this.data.mode !== 'beat' && (phase.repIdx <= 3 || phase.repIdx % 3 === 0)) {
          sound.playVoice(phase.repIdx % 2 === 0 ? 'relax_soft' : 'relax');
        }
      } else if (phase.type === 'cal_ramp' && phase.repIdx === 1) {
        sound.playVoice(isDorsiCue ? 'dorsi' : 'press');
      }
      this._lastPhaseIdx = idx;
      this.setData({ phaseLabel: phase.label });
    }

    if (!this.data.paused && this._stage === 'training') {
      if (!isLeadOff) {
        this._curveTick += dt;
        const cInt = this._curveInterval || 0.5;
        if (this._curveTick >= cInt) {
          this._curveTick -= cInt;
          this._curveSamples.push(Math.round(this._smoothRms * 10) / 10);
          if (this._curveSamples.length >= 120) {
            const half = [];
            for (let i = 0; i < this._curveSamples.length; i += 2) {
              const a = this._curveSamples[i];
              const b = i + 1 < this._curveSamples.length ? this._curveSamples[i + 1] : a;
              half.push(Math.round(((a + b) * 0.5) * 10) / 10);
            }
            this._curveSamples = half;
            this._curveInterval = cInt * 2;
          }
        }
      }
      if (phase.active && phase.type === 'plantar') {
        const inPhaseElapsed = this._elapsedSec - phase.start;
        if (!isLeadOff) {
          this._rmsSum += this._smoothRms;
          this._rmsCnt += 1;
          if (this._smoothRms > this._maxRms) this._maxRms = this._smoothRms;
        }
        if (inPhaseElapsed >= this._rampGraceSec) {
          this._curRepFrames += 1;
          if (!isLeadOff) this._curRepSum += this._smoothRms;
          if (inRange && !overRed) this._curRepInRange += 1;
        }
      } else if (phase.type === 'rest') {
        const inRestElapsed = this._elapsedSec - phase.start;
        const restGrace = this.data.action === 'both' ? 0.25 : 0.8;
        if (inRestElapsed >= restGrace && !isLeadOff) {
          const rMv = this._personalRestMv || 8;
          const bMv = this._personalBaseMv || 60;
          const relaxLimit = Math.max(rMv + 8, rMv + (bMv - rMv) * (this._relaxBoundPct / 100));
          this._restFrames += 1;
          if (this._smoothRms > relaxLimit) this._restHighFrames += 1;
        }
      }
    }

    // 1. Guide ghost foot angle: event-driven smooth target during calibration; musical ease during training!
    if (this._stage === 'calibrating') {
      this._guideAngleDeg += ((this._calTargetGuideDeg || 0) - this._guideAngleDeg) * Math.min(1, dt * 8);
    } else {
      const pFrac = Math.max(0, Math.min(1, (this._elapsedSec - phase.start) / Math.max(0.05, phase.dur)));
      const ease = 0.5 - 0.5 * Math.cos(Math.PI * pFrac);
      const fromD = phase.fromDeg !== undefined ? phase.fromDeg : 0;
      const toD = phase.toDeg !== undefined ? phase.toDeg : 0;
      this._guideAngleDeg = fromD + (toD - fromD) * ease;
    }

    // 2. Real-time user bare-foot angle driven DIRECTLY by live sEMG RMS (mapped from patient's own restMv -> baseMv!)
    const isDorsiAct = this._isDorsiPrimary();
    const restFloor = this._personalRestMv > 0 ? this._personalRestMv : Math.min(8, demoBase * 0.25);
    const spanMv = Math.max(10, demoBase - restFloor);
    const effortNorm = Math.max(0, Math.min(1.06, (this._smoothRms - restFloor) / spanMv));
    const liveFootDeg = phase.guidedStretch
      ? this._guideAngleDeg
      : ((isDorsiAct ? 30 : -42) * effortNorm);
    this._footAngleDeg += (liveFootDeg - this._footAngleDeg) * Math.min(1, dt * 10);
    this._judgeAlpha = Math.max(0, this._judgeAlpha - dt * 0.55);
    this._rmHitFlash = Math.max(0, this._rmHitFlash - dt * 3.2);
    this._rmShake = Math.max(0, this._rmShake - dt * 5.8);
    this._rmRecoil = Math.max(0, this._rmRecoil - dt * 8.5);
    this._rmJudgeTimer = Math.max(0, this._rmJudgeTimer - dt * 1.15);
    this._rmComboPop = Math.max(0, this._rmComboPop - dt * 4.0);
    this._rmEdgeFlash = Math.max(0, (this._rmEdgeFlash || 0) - dt * 3.0);
    this._rmMilestoneTimer = Math.max(0, (this._rmMilestoneTimer || 0) - dt * 0.9);
    // Smooth high-speed arcade score rolling
    if (this._rmDisplayScore < this._rmScore) {
      const gap = this._rmScore - this._rmDisplayScore;
      this._rmDisplayScore += Math.max(gap * Math.min(1, dt * 14), Math.min(gap, 240 * dt));
      if (this._rmScore - this._rmDisplayScore < 2) this._rmDisplayScore = this._rmScore;
    } else if (this._rmScore === 0) {
      this._rmDisplayScore = 0;
    }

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
      this._rmBeatSec = beatSec;
      const okZone = inRange && !overRed;
      if (this._stage === 'training') {
        const pt = phase.type;
        const judgeByDelta = (d) => (d <= this._rmPerfectSec ? 'perfect' : (d <= this._rmGreatSec ? 'great' : 'good'));
        // Head: first time patient's sEMG enters the green zone for this note
        if ((pt === 'press_in' || pt === 'plantar') && !this._rmHeadJudged && okZone) {
          this._rmHeadJudged = true;
          this._rmJudge(judgeByDelta(Math.abs(this._elapsedSec - (this._rmHeadTarget || phase.start))));
          this._rmLastBeatNode = Math.floor(this._elapsedSec / beatSec);
        }
        // Hold: +1 combo on every musical beat while staying in zone; drop out > 1 beat breaks combo
        if (pt === 'plantar' && this._rmHeadJudged) {
          if (okZone) {
            this._rmOffSec = 0;
            this._rmOffBroken = false;
            const beatNodeIdx = Math.floor(this._elapsedSec / beatSec);
            if (beatNodeIdx !== this._rmLastBeatNode) {
              this._rmLastBeatNode = beatNodeIdx;
              this._combo += 1;
              if (this._combo > this._rmMaxCombo) this._rmMaxCombo = this._combo;
              this._checkRmMilestone();
              this._rmComboPop = 0.7;
              const mult = this._combo >= this._rmFeverCombo ? 2 : 1;
              this._rmScore += (50 + Math.min(100, this._combo)) * mult;
              this._rmHitFlash = Math.max(this._rmHitFlash, 0.6);
              this._rmRecoil = Math.max(this._rmRecoil, 0.5);
              sound.playSfx('tap');
              wx.vibrateShort({ type: 'light', fail() {} });
            }
          } else if (this._elapsedSec - phase.start > this._rampGraceSec) {
            this._rmOffSec = (this._rmOffSec || 0) + dt;
            if (this._rmOffSec >= beatSec && !this._rmOffBroken) {
              this._rmOffBroken = true;
              this._rmJudge('miss');
            }
          }
        }
        // Tail: release back below the green zone around the release cue
        if (!phase.active && this._rmTailJudged === false) {
          if (this._smoothRms < this._rangeMinMv) {
            this._rmTailJudged = true;
            this._rmJudge(judgeByDelta(Math.abs(this._elapsedSec - (this._rmTailTarget || phase.start))));
          } else if (this._elapsedSec > (this._rmTailDeadline || 0)) {
            this._rmTailJudged = true;
            this._rmJudge('miss');
          }
        }
      }
      this._rmWasPressing = okZone && phase.active;
    }

    this._uiTick += dt;
    if (this._uiTick >= 0.10) {
      this._uiTick = 0;
      const isCal = this._stage === 'calibrating';
      const progPct = isCal
        ? Math.round(Math.max(0, Math.min(100, (this._calProg || 0) * 100)))
        : Math.round(Math.max(0, Math.min(100, ((this._elapsedSec - phase.start) / Math.max(0.1, phase.dur)) * 100)));
      const remTxt = isCal
        ? Math.max(0, Number(this._calRemSec || 0)).toFixed(1)
        : Math.max(0, phase.end - this._elapsedSec).toFixed(1);
      const okNow = isCal ? (this._calStep === 'holding') : (phase.active && inRange && !overRed);
      const gDeg = Math.max(0, Math.round(Math.abs(this._guideAngleDeg)));
      const uDeg = Math.max(0, Math.round(Math.abs(this._footAngleDeg)));
      const syncNow = phase.active && Math.abs(gDeg - uDeg) <= 12;
      const maxS = Math.max(this._rangeMaxMv * 1.4, dangerMv * 1.1, 200);
      const zLeft = Math.round(Math.min(90, (this._rangeMinMv / maxS) * 100));
      const zWidth = Math.max(6, Math.round(Math.min(100 - zLeft, ((this._rangeMaxMv - this._rangeMinMv) / maxS) * 100)));
      const rPct = Math.round(Math.min(98, (dangerMv / maxS) * 100));
      const oPct = Math.round(Math.max(3, Math.min(97, (this._smoothRms / maxS) * 100)));
      const acc = this._completedReps > 0 ? (this._qualifiedReps / this._completedReps) : 1;
      const rmGrade = acc >= 0.92 ? 'SSS' : (acc >= 0.8 ? 'SS' : (acc >= 0.65 ? 'S' : 'A'));
      const rmGradeClass = acc >= 0.8 ? 'sss' : (acc >= 0.65 ? 's' : 'a');
      const calTotalProg = isCal
        ? Math.round(((this._calStep === 'rest' ? (this._calProg * 0.25) : (0.25 + ((this._calPeaks.length + (this._calStep === 'holding' ? this._calProg : 0)) / this._calReps) * 0.75))) * 100)
        : 0;
      const songProg = isCal
        ? calTotalProg
        : (this._totalDurSec > 0 ? Math.min(100, Math.round((this._elapsedSec / this._totalDurSec) * 100)) : 0);
      const starProgPct = this.data.targetSets > 0 ? Math.min(100, Math.round((this._qualifiedReps / this.data.targetSets) * 100)) : 0;
      const updatePayload = {
        bleConnected: isBleNow,
        liveRmsText: String(Math.round(this._smoothRms)),
        overRedline: overRed,
        rmScoreText: String(Math.floor(this._rmDisplayScore || 0)).padStart(8, '0'),
        rmGrade,
        rmGradeClass,
        rmHpPct: Math.round(this._rmHp),
        rmSongProgPct: songProg,
        rmStars: this._rmStars || 0,
        rmStarProgPct: starProgPct,
        rmFeverOn: this._combo >= this._rmFeverCombo,
        remSecText: remTxt,
        phaseProgPct: progPct,
        phaseSub: isLeadOff ? '电极贴片松动，请轻压检查贴合' : (overRed ? '超过安全红线，请立即放松' : (isCal ? this._calHint : (phase.sub || ''))),
        inRangeNow: okNow,
        syncedNow: syncNow,
        guideDeg: gDeg,
        userDeg: uDeg,
        judgeText: this._judgeAlpha > 0.12 ? this._judgeText : '',
        judgeColor: this._judgeColor,
        showZone: this._stage === 'training',
        meterRangeText: isCal
          ? (this._calStep === 'rest'
            ? '基线测试 1/2 · 正在采集静息底噪'
            : `基线测试 2/2 · 稳态发力 (${this._calPeaks.length}/${this._calReps})`)
          : `个人合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV（静息 ${Math.round(this._personalRestMv || 8)}）`,
        meterHintText: isLeadOff
          ? '电极贴片松动 · 请轻压贴合皮肤'
          : (overRed
            ? '用力过猛 · 请立即放松'
            : (isCal
              ? this._calHint
              : (okNow
                ? '✓ 力度正好落在绿色合格区间'
                : (phase.active
                  ? (isDorsiAct ? '慢慢加大向上勾脚力度进入绿区' : '慢慢加大脚尖下压力度进入绿区')
                  : (phase.guidedStretch ? '顺势轻轻下压脚尖舒展小腿，不计发力扣分' : '保持小腿松弛，等待下一次'))))),
        zoneLeftPct: zLeft,
        zoneWidthPct: zWidth,
        redlinePct: rPct,
        orbPct: oPct,
      };
      if (isCal) updatePayload.phaseLabel = this._calTitle;
      this.setData(updatePayload);
    }

    if (this.data.mode === 'keep') {
      this._drawKeep(phaseInfo, inRange, overRed, dangerMv);
    } else {
      this._drawBeat(phaseInfo, inRange, overRed, dangerMv);
    }

    this._rafId = this._canvas.requestAnimationFrame(() => this._loop());
  },

  _drawBareFootPose(ctx, kind, deg, x, y, size, flipRight, alpha) {
    const sheets = this._footSheets;
    if (!sheets) return;
    // 3x Retina 2-part skeletal rig (720x720 true 32-bit RGBA):
    // Stationary shin + hardware-accelerated continuous ctx.rotate() foot around exact talocrural pivot!
    // Zero sprite-sheet frame stepping, zero crossfade double-exposure ghosting, locked 60 FPS!
    const clamped = Math.max(-45, Math.min(32, Number(deg || 0)));
    const rad = (clamped * Math.PI) / 180;
    const px = 0.5342 * size;
    const py = 0.5672 * size;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (flipRight) {
      ctx.translate(x + size, y);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(x, y);
    }

    if (kind === 'guide') {
      if (sheets.guide) {
        ctx.translate(px, py);
        ctx.rotate(rad);
        ctx.drawImage(sheets.guide, -px, -py, size, size);
      }
    } else {
      if (sheets.shin) {
        ctx.drawImage(sheets.shin, 0, 0, size, size);
      }
      if (sheets.foot) {
        ctx.translate(px, py);
        ctx.rotate(rad);
        ctx.drawImage(sheets.foot, -px, -py, size, size);
      }
    }
    ctx.restore();
  },

  _drawFootDiagram(ctx, w, yTop, h, phase, isDark) {
    const isRight = this.data.foot === 'right';
    const isDorsi = this._isDorsiPrimary();
    const baseMv = this._personalBaseMv > 0 ? this._personalBaseMv : 75;
    const actRatio = Math.max(0, Math.min(1, this._smoothRms / Math.max(25, baseMv)));
    const guideDeg = Math.max(0, Math.round(Math.abs(this._guideAngleDeg)));
    const userDeg = Math.max(0, Math.round(Math.abs(this._footAngleDeg)));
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
    this._drawBareFootPose(ctx, 'guide', this._guideAngleDeg, imgX, imgY, boxSize, isRight, 0.38);
    // Layer 2: Solid realistic 3D USER bare foot (follows live sEMG RMS every frame!)
    this._drawBareFootPose(ctx, 'skin', this._footAngleDeg, imgX, imgY, boxSize, isRight, 1.0);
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
      ? (isDorsi ? '↑ 缓慢向上勾脚' : '↓ 缓慢下压脚尖')
      : (phase.type === 'plantar' || phase.type === 'cal_press'
        ? (synced ? '✓ 同步贴合示范足' : (isDorsi ? '↑ 勾脚保持对齐虚影' : '↓ 下压保持对齐虚影'))
        : (phase.type === 'stretch_down'
          ? '↓ 顺势下压舒展小腿'
          : (phase.type === 'release_out' || phase.type === 'cal_back' || phase.type === 'stretch_back'
            ? (isDorsi ? '↓ 缓慢放回中立位' : '↑ 缓慢抬回中立位')
            : '○ 小腿彻底放松')));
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

  _checkRmMilestone() {
    const fc = this._rmFeverCombo || 30;
    const milestones = [
      { n: 200, txt: '200 COMBO · LEGEND' },
      { n: 100, txt: '100 COMBO · GODLIKE' },
      { n: 50,  txt: '50 COMBO · ON FIRE' },
      { n: fc,  txt: `${fc} COMBO · FEVER ×2` },
    ].sort((a, b) => b.n - a.n);
    for (const m of milestones) {
      if (this._combo >= m.n && (this._rmLastMilestone || 0) < m.n) {
        this._rmLastMilestone = m.n;
        this._rmMilestoneText = m.txt;
        this._rmMilestoneTimer = 1.6;
        this._rmEdgeFlash = 1.0;
        sound.playSfx('star');
        break;
      }
    }
  },

  _rmJudge(kind) {
    this._rmJudgeKind = kind;
    this._rmJudgeTimer = 1.0;
    if (kind === 'miss') {
      this._combo = 0;
      this._rmLastMilestone = 0;
      this._rmMissCnt += 1;
      this._rmHp = Math.max(25, this._rmHp - 6);
      sound.playSfx('error');
      return;
    }
    this._combo += 1;
    if (this._combo > this._rmMaxCombo) this._rmMaxCombo = this._combo;
    this._checkRmMilestone();
    this._rmComboPop = 1.0;
    if (kind === 'perfect') { this._rmPerfectCnt += 1; this._rmEdgeFlash = 1.0; } else { this._rmGreatCnt += 1; }
    const base = kind === 'perfect' ? 300 : (kind === 'great' ? 200 : 100);
    const pts = base * (this._combo >= this._rmFeverCombo ? 2 : 1);
    this._rmScore += pts;
    this._rmPopups.push({ text: `+${pts}`, y: 0, life: 1.0, color: kind === 'perfect' ? '#fde047' : '#38bdf8' });
    this._rmHitFlash = 1.0;
    this._rmRecoil = 1.0;
    this._rmShake = kind === 'perfect' ? 1.0 : 0.6;
    this._rmShockwaves.push({ r: 14, maxR: 125, alpha: 1.0, color: kind === 'perfect' ? '#fde047' : '#38bdf8', width: 4.5 });
    // Note shatter shards
    const cx = (this._cw || 320) / 2;
    const jy = this._rmJudgeY || (this._ch || 480) * 0.7;
    const cols = ['#fde047', '#ffffff', '#22d3ee', '#f59e0b'];
    for (let k = 0; k < 14; k++) {
      const ang = -Math.PI * (0.05 + Math.random() * 0.9);
      const spd = 140 + Math.random() * 180;
      this._rmParticles.push({
        x: cx + (Math.random() - 0.5) * 50, y: jy,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
        life: 1.0, size: 4 + Math.random() * 5, color: cols[k % 4],
        shard: true, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14,
      });
    }
    sound.playSfx('hit');
    wx.vibrateShort({ type: kind === 'perfect' ? 'heavy' : 'medium', fail() {} });
  },

  _drawBeat(phaseInfo, inRange, overRed, dangerMv) {
    const ctx = this._ctx;
    const w = this._cw;
    const h = this._ch;
    const { phase } = phaseInfo;
    const imgs = this._rmImgs || {};
    const nowSec = this._elapsedSec;

    // 1. Soothing Calm Stage Backdrop: gentle breathing glow with real FFT audio (never harsh strobe!)
    const themeMap = {
      calm:   { bpm: 129.8, c1: '#5eead4', c2: '#7dd3fc', c3: '#fde68a', rgb1: '94,234,212',  rgb2: '125,211,252' },
      city:   { bpm: 144.2, c1: '#34d399', c2: '#67e8f9', c3: '#fde68a', rgb1: '52,211,153',  rgb2: '103,232,249' },
      edm:    { bpm: 141.4, c1: '#38bdf8', c2: '#818cf8', c3: '#fde68a', rgb1: '56,189,248',  rgb2: '129,140,248' },
      arcade: { bpm: 140.9, c1: '#fb923c', c2: '#38bdf8', c3: '#fde68a', rgb1: '251,146,60',  rgb2: '56,189,248' },
    };
    const th = themeMap[this._bgmKey] || themeMap.calm;
    const bpm = th.bpm;
    const musicSec = this._audioClockSec || nowSec;
    const isFever = this._combo >= this._rmFeverCombo;
    const bassPulse = (this._rmBassSmooth || 0) * 0.62; // Soft soothing breath instead of harsh strobe
    const pressingNow = (phase.active && inRange && !overRed) || this.data.simHolding || this._rmHitFlash > 0.15;

    ctx.fillStyle = '#0c121e';
    ctx.fillRect(0, 0, w, h);

    // Layer 1 (Background ONLY): gentle breathing depth on real drums
    if (imgs.bg) {
      const bgScale = 1 + bassPulse * 0.018;
      const bw = w * bgScale;
      const bh = h * bgScale;
      ctx.save();
      ctx.globalAlpha = 0.56 + bassPulse * 0.14;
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

    // Live FFT Twin Side Equalizer Towers on the dark arena flanks (replaces static baked bars!)
    const sideBands = this._rmBandsSmooth || [0, 0, 0, 0, 0, 0, 0, 0];
    const segRows = 14;
    const segH = Math.max(5, Math.floor((h * 0.42) / segRows));
    const towerYBot = h - 108;
    const towerW = Math.max(10, Math.min(18, w * 0.042));
    for (let col = 0; col < 2; col++) {
      const ampL = sideBands[col * 2] || 0;
      const ampR = sideBands[col * 2 + 1] || 0;
      const litL = Math.round(ampL * segRows);
      const litR = Math.round(ampR * segRows);
      const lx = 8 + col * (towerW + 4);
      const rx = w - 8 - towerW - col * (towerW + 4);
      for (let s = 0; s < segRows; s++) {
        const sy = towerYBot - s * (segH + 3);
        ctx.fillStyle = s < litL ? (s > 10 ? th.c3 : th.c1) : 'rgba(148,163,184,0.08)';
        ctx.globalAlpha = s < litL ? (0.45 + 0.55 * (s / segRows)) : 1;
        ctx.fillRect(lx, sy, towerW, segH);
        ctx.fillStyle = s < litR ? (s > 10 ? th.c3 : th.c2) : 'rgba(148,163,184,0.08)';
        ctx.globalAlpha = s < litR ? (0.45 + 0.55 * (s / segRows)) : 1;
        ctx.fillRect(rx, sy, towerW, segH);
      }
    }
    ctx.globalAlpha = 1;

    // 2. Rock-Steady Single-Foot 3D Perspective Highway + Real 16-Bar FFT Equalizer
    const dockH = Math.min(96, Math.max(76, h * 0.17));
    const topY = 26;
    const judgeY = h - dockH - 22;
    this._rmJudgeY = judgeY;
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

    // BPM Scrolling Horizontal Beat Grid Lines (soothing gentle scroll speed!)
    const beatSec = 60 / bpm;
    const lookAhead = 2.4 / (this.data.rmSpeed || 0.8);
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

    // Rest-period beat dots: keep the track flowing with the music during formal gameplay
    if (this._stage === 'training') {
      for (let bt = firstBeat; bt <= musicSec + lookAhead; bt += beatSec) {
        const tAbs = nowSec + (bt - musicSec);
        if (mergedNotes.some((n) => tAbs >= n.start - 0.15 && tAbs <= n.end + 0.15)) continue;
        const u = 1 - (bt - musicSec) / lookAhead;
        if (u <= 0.05 || u > 1.0) continue;
        const dy = projY(u);
        const dr = Math.max(1.5, 4.5 * u);
        ctx.beginPath();
        ctx.arc(cx, dy, dr, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${th.rgb1}, ${0.25 + 0.5 * u})`;
        ctx.fill();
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

        // Luminous stardust orbs flowing down the hold lane on every beat (collecting feel!)
        const nodeStep = Math.max(0.45, beatSec);
        for (let nt = it.start + nodeStep; nt < it.end - 0.25; nt += nodeStep) {
          const nu = 1 - (nt - nowSec) / lookAhead;
          if (nu <= 0.04 || nu >= 0.99) continue;
          const ny = projY(nu);
          const nr = Math.max(3.5, 8.5 * nu);
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, ny, nr * 1.45, 0, Math.PI * 2);
          ctx.fillStyle = lit ? 'rgba(253, 224, 71, 0.35)' : 'rgba(94, 234, 212, 0.26)';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx, ny, nr * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = lit ? '#ffffff' : '#fef08a';
          ctx.fill();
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

      // Retina Crystal Note Head Sprite (dissolves cleanly into the burning hit ring while actively held!)
      if (uHead <= 1.0 && uTail < 0.99 && !lit) {
        const noteW = Math.max(28, hwH * 2.25);
        const noteH = Math.max(14, noteW * 0.35);
        const noteSprite = it.isCal ? imgs.noteCyan : imgs.noteGold;
        if (noteSprite) {
          ctx.drawImage(noteSprite, cx - noteW / 2, yH - noteH / 2, noteW, noteH);
        } else {
          drawRoundedRect(ctx, cx - hwH, yH - noteH / 2, hwH * 2, noteH, 8);
          ctx.fillStyle = th.c1;
          ctx.fill();
        }
      }
    }
    ctx.restore();

    // Fire column rising from the judgment line while holding in zone
    if (phase.active && inRange && !overRed && this._stage === 'training') {
      const colH = Math.min(trackH * 0.55, 160);
      const colW = botW * (0.32 + Math.random() * 0.04);
      const fg = ctx.createLinearGradient(0, judgeY, 0, judgeY - colH);
      fg.addColorStop(0, isFever ? 'rgba(253,224,71,0.75)' : `rgba(${th.rgb1},0.65)`);
      fg.addColorStop(0.4, isFever ? 'rgba(244,63,94,0.35)' : `rgba(${th.rgb2},0.30)`);
      fg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(cx - colW / 2, judgeY);
      ctx.lineTo(cx - colW * 0.18, judgeY - colH);
      ctx.lineTo(cx + colW * 0.18, judgeY - colH);
      ctx.lineTo(cx + colW / 2, judgeY);
      ctx.closePath();
      ctx.fill();
    }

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

    // 4-3-2-1 countdown lights on the receptor before the next note arrives
    if (!phase.active) {
      const nextNote = mergedNotes.find((n) => n.start > nowSec);
      const beatsLeft = nextNote ? (nextNote.start - nowSec) / beatSec : 99;
      if (beatsLeft <= 4) {
        const lit = 4 - Math.floor(beatsLeft);
        for (let k = 0; k < 4; k++) {
          const lx = cx + (k - 1.5) * 22;
          ctx.beginPath();
          ctx.arc(lx, judgeY + recoilY, 5, 0, Math.PI * 2);
          ctx.fillStyle = k < lit ? (k === 3 ? '#fde047' : th.c1) : 'rgba(148,163,184,0.3)';
          ctx.fill();
        }
      }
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
      if (p.shard) {
        p.rot += p.vr * 0.016;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const s = p.size * (0.5 + p.life * 0.5);
        ctx.fillRect(-s / 2, -s * 0.25, s, s * 0.5);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
      }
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

    // 6. Calibration Sensor Ring OR Opening 3-2-1-GO! Arcade Countdown OR Classic Judgment Sprite + COMBO!
    const jCenterY = topY + trackH * 0.42;
    if (this._stage === 'calibrating') {
      this._drawCalSensorHud(ctx, cx, jCenterY + 6, 56, true);
    } else if (phase.type === 'ready') {
      const remReady = Math.max(0, phase.end - nowSec);
      const stepNum = remReady > 3.0 ? '3' : (remReady > 2.0 ? '2' : (remReady > 1.0 ? '1' : 'GO!'));
      if (stepNum !== this._rmLastCdStep && !this.data.paused) {
        this._rmLastCdStep = stepNum;
        sound.playSfx(stepNum === 'GO!' ? 'hit' : 'tap');
      }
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
      const jy = judgeY - 58 - (1 - this._rmJudgeTimer) * 10;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (jImg) {
        const jw = 150 * pop;
        const jh = 44 * pop;
        ctx.drawImage(jImg, cx - jw / 2, jy - jh / 2, jw, jh);
      } else {
        ctx.textAlign = 'center';
        ctx.font = `bold ${Math.round(26 * pop)}px sans-serif`;
        ctx.fillStyle = '#86efac';
        ctx.shadowColor = 'rgba(34,197,94,0.8)';
        ctx.shadowBlur = 10;
        ctx.fillText('GOOD', cx, jy + 9);
      }
      ctx.restore();
    }
    // Live Effort Correction Micro-Tag right near judgment line (eyes never leave the highway!)
    if (this._stage === 'training' && phase.active && !inRange && !this.data.paused) {
      const isLow = this._smoothRms < this._rangeMinMv;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = isLow ? '#38bdf8' : '#f87171';
      ctx.fillText(isLow ? '发力偏轻 ↑' : '用力偏猛 ↓', cx, judgeY - 26);
      ctx.restore();
    }
    // Combo Milestone Sleek Banner (30 / 50 / 100 / 200 COMBO)
    if (this._rmMilestoneTimer > 0.04 && this._rmMilestoneText) {
      const mAlpha = Math.min(1, this._rmMilestoneTimer * 1.5);
      const mSlide = this._rmMilestoneTimer > 1.3 ? (1.6 - this._rmMilestoneTimer) / 0.3 : 1;
      ctx.save();
      ctx.globalAlpha = mAlpha;
      const bw = w * 0.78 * mSlide;
      const by = topY + 42;
      const mg = ctx.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0);
      mg.addColorStop(0, 'rgba(251,191,36,0)');
      mg.addColorStop(0.25, 'rgba(251,191,36,0.28)');
      mg.addColorStop(0.5, 'rgba(244,63,94,0.42)');
      mg.addColorStop(0.75, 'rgba(251,191,36,0.28)');
      mg.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(cx - bw / 2, by - 14, bw, 28);
      ctx.font = 'italic bold 13px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'center';
      ctx.fillText(this._rmMilestoneText, cx, by + 5);
      ctx.restore();
    }
    // Soft soothing mint-teal edge breath on PERFECT (never harsh yellow strobe)
    if (this._rmEdgeFlash > 0.02) {
      ctx.save();
      ctx.globalAlpha = this._rmEdgeFlash * 0.34;
      ctx.strokeStyle = th.c1;
      ctx.lineWidth = 6;
      ctx.strokeRect(0, 0, w, h);
      ctx.restore();
    }
    if (this._combo >= 2) {
      const cPop = 1 + this._rmComboPop * 0.28;
      ctx.save();
      ctx.translate(cx, jCenterY + 46);
      ctx.scale(cPop, cPop);
      ctx.textAlign = 'center';
      ctx.font = `bold ${this._combo >= 100 ? 42 : 36}px sans-serif`;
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
    this._drawBareFootPose(ctx, 'guide', this._guideAngleDeg, miniX, miniY, miniSize, isRight, 0.38);
    this._drawBareFootPose(ctx, 'skin', this._footAngleDeg, miniX, miniY, miniSize, isRight, 1.0);

    const mx = miniX + miniSize + 12;
    const mw = Math.max(80, w - 28 - mx);
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = overRed ? '#ff3b30' : (pressingNow ? '#fde047' : '#e2e8f0');
    const isDorsiCue = this._isDorsiPrimary();
    const cueTxt = overRed
      ? '超安全红线 · 请轻放'
      : (this._stage === 'calibrating'
        ? this._calTitle
        : (phase.active
          ? (inRange ? '★ PERFECT 稳住保持！' : (isDorsiCue ? '↑ 向上勾脚接住音符' : '↓ 脚尖下压踩住音符'))
          : (phase.guidedStretch ? '↓ 顺势下压舒展 · 不扣分' : '○ 放松回位 · 准备下一拍')));
    ctx.fillText(cueTxt, mx, dockY + 26);
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = overRed ? '#ff3b30' : '#67e8f9';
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
    if (this._stage === 'calibrating') {
      ctx.fillText(this._calHint || `校准 ${this._calPeaks.length}/${this._calReps} 次`, mx, dockY + 64);
    } else {
      ctx.fillText(`合格区间 ${this._rangeMinMv}–${this._rangeMaxMv} mV · 红线 ${dangerMv} mV`, mx, dockY + 64);
    }
  },

  _drawCalSensorHud(ctx, cx, cy, radius, isDark) {
    const prog = Math.max(0, Math.min(1, this._calProg || 0));
    const isHold = this._calStep === 'holding';
    const isRest = this._calStep === 'rest';
    const accent = isHold ? '#10b981' : (isRest ? '#38bdf8' : '#2dd4bf');

    ctx.save();
    if (isDark) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 18, 40, 0.90)';
      ctx.fill();
    }
    // Track ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.07)';
    ctx.lineWidth = isDark ? 5.5 : 4.5;
    ctx.stroke();

    // Progress arc
    if (prog > 0.01) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
      ctx.strokeStyle = accent;
      ctx.lineWidth = isDark ? 6 : 5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    if (isDark) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(this._calTitle || '个人基线校准', cx, cy - 2);
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(isRest ? '放松静息 1.8s' : `${this._calPeaks.length}/${this._calReps} 次稳态采样`, cx, cy + 16);
    }

    // Minimalist rep dots below ring (supports 2~5 configurable calibration reps)
    const dotY = isDark ? (cy + radius + 24) : (cy + radius + 16);
    const mid = (this._calReps - 1) / 2;
    const dotGap = Math.min(18, 120 / Math.max(1, this._calReps - 1));
    for (let i = 0; i < this._calReps; i++) {
      const dx = cx + (i - mid) * dotGap;
      const done = i < this._calPeaks.length;
      const active = !isRest && i === this._calPeaks.length;
      ctx.beginPath();
      ctx.arc(dx, dotY, active ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = done
        ? '#10b981'
        : (active ? accent : (isDark ? 'rgba(148,163,184,0.32)' : 'rgba(15,23,42,0.14)'));
      ctx.fill();
    }
    ctx.restore();
  },

  _drawKeep() {
    // Pure Apple minimalism: optically dead-center 3D bare foot (matching HD 360x360 sprite centroid at 0.452)
    const ctx = this._ctx;
    const w = this._cw;
    const h = this._ch;
    const isRight = this.data.foot === 'right';
    const isCal = this._stage === 'calibrating';
    ctx.clearRect(0, 0, w, h);

    if (isCal) {
      const ringR = Math.min(w * 0.40, h * 0.39, 142);
      this._drawCalSensorHud(ctx, w / 2, h / 2 - 6, ringR, false);
    }

    const footScale = isCal ? 0.62 : 0.78;
    const footSize = Math.min(w * footScale, h * (isCal ? 0.64 : 0.82), isCal ? 224 : 308);
    const opticalShift = (isRight ? -0.048 : 0.048) * footSize;
    const footX = (w - footSize) / 2 + opticalShift;
    const footY = (h - footSize) / 2 - (isCal ? 8 : 0);

    // Subtle Apple ground shadow optically centered right under the foot
    ctx.fillStyle = 'rgba(0, 0, 0, 0.06)';
    ctx.beginPath();
    ctx.ellipse(w / 2, footY + footSize * 0.88, footSize * 0.27, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Translucent guide foot + live sEMG bare foot (100% optically centered, 3x Retina crisp, zero ghosting!)
    this._drawBareFootPose(ctx, 'guide', this._guideAngleDeg, footX, footY, footSize, isRight, 0.36);
    this._drawBareFootPose(ctx, 'skin', this._footAngleDeg, footX, footY, footSize, isRight, 1.0);
  },

  switchMode(e) {
    const raw = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.mode;
    const next = raw ? (raw === 'beat' ? 'beat' : 'keep') : (this.data.mode === 'beat' ? 'keep' : 'beat');
    if (next === this.data.mode) return;
    this._stopLoop();
    this._wasPausedBeforeSheet = false;
    this._bgmKey = next === 'beat' ? (this._selectedBgm || 'calm') : 'keep';
    this.setData({ mode: next, showMore: false, paused: false, simHolding: false, judgeText: '' }, () => {
      this.restartSession(false);
      setTimeout(() => this._initCanvas(), 60);
    });
  },
  cycleRmSpeed() {
    const speeds = [0.8, 1, 1.25];
    const labels = { 0.8: '0.8x 舒缓流速', 1: '1.0x 标准流速', 1.25: '1.25x 轻快流速' };
    const idx = speeds.indexOf(Number(this.data.rmSpeed || 0.8));
    const next = speeds[(idx + 1) % speeds.length];
    sound.playSfx('tap');
    this.setData({ rmSpeed: next });
    wx.showToast({ title: `已切换：${labels[next]}`, icon: 'none' });
  },
  openMore() {
    this._wasPausedBeforeSheet = this.data.paused;
    if (!this.data.paused) {
      this.setData({ paused: true });
      sound.pauseBgm();
    }
    this.setData({ showMore: true });
  },
  closeMore() {
    const resume = !this._wasPausedBeforeSheet;
    this.setData({ showMore: false, paused: !resume });
    if (resume) sound.startBgm(this._bgmKey);
  },
  recalibrateFromMore() {
    this._wasPausedBeforeSheet = false;
    this.setData({ showMore: false });
    this._calRestSamples = [];
    this.restartSession(true);
    wx.showToast({ title: '开始重新测试个人基线', icon: 'none' });
  },
  openTableFromMore() {
    // 继承进入设置抽屉前的暂停态，关闭打卡表后自动恢复
    this._loadCheckin();
    this.setData({ showMore: false, showTable: true });
  },
  toggleFoot() {
    const nextFoot = this.data.foot === 'right' ? 'left' : 'right';
    const footLabel = nextFoot === 'right' ? '右脚' : '左脚';
    const baseState = this._loadFootBaseline(nextFoot, false, this.data.action);
    this._wasPausedBeforeSheet = false;
    this.setData({ foot: nextFoot, showMore: false });
    api.saveAnkleCheckin({ foot: nextFoot, action: this.data.action || 'plantar', setsCompleted: 0 });
    if (baseState.calibratedToday) {
      this.restartSession(false);
      wx.showToast({ title: `已切至${footLabel} · 合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`, icon: 'none' });
    } else {
      this.restartSession(true);
      this.setData({ showSkipCal: baseState.hasOldBase });
      wx.showToast({
        title: baseState.hasOldBase ? `已切至${footLabel} · 可重测或跳过校准` : `已切至${footLabel} · 请先标定该脚基线`,
        icon: 'none',
      });
    }
  },
  cycleAction() {
    const order = ['plantar', 'dorsi', 'both'];
    const labels = { plantar: '脚尖下压', dorsi: '向上勾脚', both: '上下往复' };
    const idx = order.indexOf(this.data.action || 'plantar');
    const nextAct = order[(idx + 1) % order.length];
    const baseState = this._loadFootBaseline(this.data.foot, false, nextAct);
    this._wasPausedBeforeSheet = false;
    this.setData({ action: nextAct, showMore: false });
    api.saveAnkleCheckin({ foot: this.data.foot, action: nextAct, setsCompleted: 0 });
    if (baseState.calibratedToday) {
      this.restartSession(false);
      wx.showToast({ title: `已切至${labels[nextAct]} · 合格区 ${this._rangeMinMv}–${this._rangeMaxMv} mV`, icon: 'none' });
    } else {
      this.restartSession(true);
      this.setData({ showSkipCal: baseState.hasOldBase });
      wx.showToast({
        title: baseState.hasOldBase
          ? `已切至${labels[nextAct]} · 可重测或跳过校准`
          : `已切至${labels[nextAct]} · 请先标定该动作基线`,
        icon: 'none',
      });
    }
  },
  togglePace() {
    const next = this.data.pace === 'gentle' ? 'standard' : 'gentle';
    const doneReps = this._stage === 'training' ? (this._completedReps || 0) : 0;
    this.setData({ pace: next });
    this._lastPhaseIdx = -1;
    this._curRepFrames = 0;
    this._curRepInRange = 0;
    this._curRepSum = 0;
    if (this._stage === 'calibrating') {
      this._buildCalTimeline();
      this._elapsedSec = 0;
    } else {
      this._buildFormalTimeline();
      const nextPhase = this._timeline.find((p) => p.type === 'press_in' && p.repIdx === doneReps + 1);
      this._elapsedSec = nextPhase ? nextPhase.start : 0;
    }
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
  openTable() {
    this._wasPausedBeforeSheet = this.data.paused;
    if (!this.data.paused) {
      this.setData({ paused: true });
      sound.pauseBgm();
    }
    this._loadCheckin();
    this.setData({ showTable: true });
  },
  closeTable() {
    const resume = !this._wasPausedBeforeSheet;
    this.setData({ showTable: false, paused: !resume });
    if (resume) sound.startBgm(this._bgmKey);
  },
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
    this.restartSession(false);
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
  onFinishTap() {
    const done = this._stage === 'training' ? (this._completedReps || 0) : 0;
    if (done === 0) {
      this.onBack();
      return;
    }
    this._finish(true);
  },
  goHome() { wx.navigateBack({ fail() { wx.reLaunch({ url: '/pages/index/index' }); } }); },
  playNextSong() {
    const order = ['calm', 'city', 'edm', 'arcade'];
    const cur = order.indexOf(this._selectedBgm || 'calm');
    const nextId = order[(cur + 1) % order.length];
    this._selectedBgm = nextId;
    this._bgmKey = nextId;
    this.restartSession(false);
  },
  restartSession(forceRecal) {
    this._stopLoop();
    const shouldCal = forceRecal === true || !(this._personalBaseMv > 0);
    this._calRestSamples = [];
    this._calPeaks = [];
    this._curCalPeak = 0;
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
    this._curveInterval = 0.5;
    this._redSustainSec = 0;
    this._rmsSum = 0;
    this._rmsCnt = 0;
    this._maxRms = 0;
    this._alertCount = 0;
    this._combo = 0;
    this._rmMaxCombo = 0;
    this._rmPerfectCnt = 0;
    this._rmGreatCnt = 0;
    this._rmMissCnt = 0;
    this._rmScore = 0;
    this._rmDisplayScore = 0;
    this._rmStars = 0;
    this._rmMilestoneText = '';
    this._rmMilestoneTimer = 0;
    this._rmLastMilestone = 0;
    this._rmLastCdStep = '';
    this._rmHp = 100;
    this._rmParticles = [];
    this._rmShockwaves = [];
    this._rmPopups = [];
    this._rmJudgeKind = '';
    this._rmJudgeTimer = 0;
    this._rmEdgeFlash = 0;
    this._rmHeadJudged = false;
    this._rmTailJudged = undefined;
    this._rmOffSec = 0;
    this._rmOffBroken = false;
    this._rmLastBeatNode = -1;
    this._startedAt = Date.now();
    if (shouldCal) {
      this._stage = 'calibrating';
      this._initCalibrationState();
      this.setData({
        showDone: false,
        showSkipCal: this._personalBaseMv > 0,
        statusCounterText: `校准 0 / ${this._calReps} 次`,
        phaseLabel: '保持完全放松',
        paused: false,
        simHolding: false,
        overRedline: false,
        judgeText: '',
        rmSongProgPct: 0,
        rmStars: 0,
        rmStarProgPct: 0,
        rmScoreText: '00000000',
        rmFeverOn: false,
        rmHpPct: 100,
      });
    } else {
      this.setData({
        showDone: false,
        paused: false,
        simHolding: false,
        overRedline: false,
        judgeText: '',
        rmSongProgPct: 0,
        rmScoreText: '00000000',
        rmStars: 0,
        rmStarProgPct: 0,
        rmFeverOn: false,
        rmHpPct: 100,
      });
      this._enterFormal();
    }
    this._active = true;
    this._lastTickMs = Date.now();
    sound.startBgm(this._bgmKey);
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
    const dangerMv = Math.max(120, Number((this._cfg && this._cfg.dangerThresholdMv) || 260));
    const sessionScore = this.data.mode === 'beat'
      ? Math.max(Math.floor(this._rmScore || 0), Math.round(qual * 10 + rate))
      : Math.round(qual * 10 + rate);
    const res = await api.saveAnkleCheckin({
      foot: this.data.foot,
      action: this.data.action || 'plantar',
      posture: this.data.posture || 'lying',
      mode: this.data.mode,
      deviceId: (this._ble && this._ble.deviceId) || (this.data.bleConnected ? 'AAW-BLE' : 'SIMULATOR'),
      score: sessionScore,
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
      dangerThresholdMv: dangerMv,
      avgRmsMv: avgRms,
      maxRmsMv: Math.round(this._maxRms * 10) / 10,
      alertCount: this._alertCount,
      envelopeCurve: this._curveSamples || [],
      durationSec: dur,
      source: this.data.bleConnected ? 'ble' : 'simulator',
      sourceMode: this.data.bleConnected ? 'ble' : 'simulator',
    });
    const totalJudges = (this._rmPerfectCnt || 0) + (this._rmGreatCnt || 0) + (this._rmMissCnt || 0);
    const rmAccPct = totalJudges > 0
      ? Math.min(100, Math.round((((this._rmPerfectCnt || 0) * 100 + (this._rmGreatCnt || 0) * 75) / totalJudges)))
      : rate;
    const rmFullCombo = this.data.mode === 'beat' && (this._rmMissCnt || 0) === 0 && (this._rmMaxCombo || 0) >= 10;
    const finalScore = Math.floor(this._rmScore || 0);
    const finalGrade = rate >= 92 ? 'SSS' : (rate >= 80 ? 'SS' : (rate >= 65 ? 'S' : 'A'));
    const finalStars = rate >= this._rmStar3Pct ? 3 : (rate >= this._rmStar2Pct ? 2 : (rate >= this._rmStar1Pct ? 1 : 0));
    let rmIsNewRecord = false;
    if (this.data.mode === 'beat' && finalScore > 0) {
      try {
        const songKey = this._selectedBgm || 'calm';
        const rec = wx.getStorageSync('aaw_rm_records') || {};
        const prev = rec[songKey];
        const prevStars = prev ? Number(prev.bestStars || 0) : 0;
        if (!prev || finalScore > Number(prev.bestScore || 0)) {
          rmIsNewRecord = true;
          rec[songKey] = {
            bestScore: finalScore,
            bestGrade: finalGrade,
            bestStars: Math.max(prevStars, finalStars),
            bestAcc: rmAccPct,
            updatedAt: Date.now(),
          };
          wx.setStorageSync('aaw_rm_records', rec);
        } else if (finalStars > prevStars) {
          rec[songKey] = { ...prev, bestStars: finalStars };
          wx.setStorageSync('aaw_rm_records', rec);
        }
      } catch (e) {}
    }
    this.setData({
      showDone: true,
      finalSets: qual,
      finalRate: rate,
      finalDur: dur,
      rmScoreText: String(finalScore).padStart(8, '0'),
      rmGrade: finalGrade,
      rmGradeClass: rate >= 80 ? 'sss' : (rate >= 65 ? 's' : 'a'),
      rmStars: finalStars,
      rmStarProgPct: rate,
      rmAccPct,
      rmFullCombo,
      rmIsNewRecord,
      rmPerfectCnt: this._rmPerfectCnt || 0,
      rmGreatCnt: this._rmGreatCnt || 0,
      rmMissCnt: this._rmMissCnt || 0,
      rmMaxCombo: this._rmMaxCombo || 0,
      days: (res && res.days) || this.data.days,
    });
  },
});
