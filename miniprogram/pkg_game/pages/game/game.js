'use strict';

const bleManager = require('../../../utils/bleManager');
const api = require('../../../utils/api');
const sound = require('../../../utils/soundManager');
const { gameInput } = require('../../../utils/placement');
const { messages } = require('../../../utils/signalCheck');
const { AlertEngine } = require('../../../utils/alertEngine');

const GAME_GUIDES = {
  raiden: {
    title: '雷电战机',
    tag: '常驻连射 · 浮游僚机 · 母舰破甲',
    cover: '/assets/images/cover_raiden.jpg',
    tiles: [
      { img: '/pkg_game/assets/images/raiden_jet.png', label: '常驻连射', sub: '松手左移·握拳右移' },
      { img: '/pkg_game/assets/images/ks_wingman.png', label: '握拳暴走', sub: '展开僚机与追踪弹' },
      { img: '/pkg_game/assets/images/ks_boss_core.png', label: '破翼斩舰', sub: '蓄满超载EMP清屏' },
    ],
  },
  dino: {
    title: '快跑小恐龙',
    tag: '轻重大小跳 · 弹簧云桥 · 狂热撞飞',
    cover: '/assets/images/cover_dino.jpg',
    tiles: [
      { img: '/pkg_game/assets/images/sp_dino.png', label: '轻重大小跳', sub: '轻握小跳·重握高跳' },
      { img: '/pkg_game/assets/images/kd_spring1.png', label: '弹簧上云桥', sub: '飞上高台放松吃钻' },
      { img: '/pkg_game/assets/images/kd_gem.png', label: '5连狂热冲刺', sub: '金身无敌撞飞障碍' },
    ],
  },
  cruise: {
    title: '晴空热气球',
    tag: '童话浮岛 · 顺风滑翔 · 彩虹穿环',
    cover: '/assets/images/cover_cruise.jpg',
    tiles: [
      { img: '/pkg_game/assets/images/cr_canopy.png', label: '热力托举', sub: '握拳升温·阻尼稳飞' },
      { img: '/pkg_game/assets/images/sp_ring_gold.png', label: '顺风滑翔', sub: '休息免掉·三环彩虹' },
      { img: '/pkg_game/assets/images/cr_sky_chest.png', label: '暖流寻宝', sub: '乘暖流摘宝箱避飞艇' },
    ],
  },
  inflate: {
    title: '活力投篮王',
    tag: '多点三分赛 · 花球火力全开',
    cover: '/assets/images/cover_inflate.jpg',
    tiles: [
      { img: '/pkg_game/assets/images/kb_moneyball.png', label: '贴身弧形槽', sub: '三点跑位分级控力' },
      { img: '/pkg_game/assets/images/sp_target.png', label: '黄金打板靶', sub: '打板暴击奖励时间' },
      { img: '/pkg_game/assets/images/kd_spring1.png', label: '弹簧与火球', sub: '三连空心无限连发' },
    ],
  },
  slice: {
    title: '极速切水果',
    tag: '抛物线飞果 · 霸王连斩',
    cover: '/assets/images/cover_slice.jpg',
    tiles: [
      { img: '/pkg_game/assets/images/sp_gold_boss.png', label: '霸王巨果连斩', sub: '5连快斩爆星晋级道场' },
      { img: '/pkg_game/assets/images/sp_katana.png', label: '飞果入圈即斩', sub: '多果齐发一刀双斩暴击' },
      { img: '/pkg_game/assets/images/sp_bomb.png', label: '见雷保持放松', sub: '铁雷过圈不发力加分' },
    ],
  },
  tug: {
    title: '双人能量拔河',
    tag: '同屏拉绳 · 稳控防过热',
    cover: '/assets/images/cover_cruise.jpg',
    tiles: [
      { img: '/assets/images/mascot_xyeyy.png', label: '稳控有效区', sub: '持续输出拉动能量绳' },
      { img: '/assets/images/star_gold.png', label: '最后15秒双倍', sub: '金色冲刺逆转翻盘' },
      { img: '/pkg_game/assets/images/storm_cloud.png', label: '严防超红线', sub: '过热打滑反被拉回' },
    ],
  },
};

const FRUIT_CATALOG = [
  { kind: 'melon', sp: 'melon', halfSp: 'melonHalf', flesh: '#ef4444', juice: 'rgba(239, 68, 68, 0.36)', r: 34, pts: 15 },
  { kind: 'orange', sp: 'orange', halfSp: 'orangeHalf', flesh: '#fb923c', juice: 'rgba(249, 115, 22, 0.36)', r: 31, pts: 15 },
  { kind: 'kiwi', sp: 'kiwi', halfSp: 'kiwiHalf', flesh: '#84cc16', juice: 'rgba(132, 204, 22, 0.36)', r: 30, pts: 18 },
  { kind: 'dragon', sp: 'dragon', halfSp: 'dragonHalf', flesh: '#ec4899', juice: 'rgba(236, 72, 153, 0.36)', r: 32, pts: 20 },
  { kind: 'freeze', sp: 'freeze', halfSp: null, flesh: '#38bdf8', juice: 'rgba(56, 189, 248, 0.42)', r: 31, pts: 25 },
];

const SLICE_DOJOS = [
  { name: '晨光竹林道场', bgTop: '#6b3a1d', bgMid: '#582e16', bgBot: '#3d1e0d', plank: 'rgba(24, 10, 4, 0.28)', accent: '#4ade80', particle: '#86efac', shape: 'leaf' },
  { name: '落樱夕阳道场', bgTop: '#6e2528', bgMid: '#521a24', bgBot: '#340f19', plank: 'rgba(28, 6, 14, 0.28)', accent: '#fda4af', particle: '#fecdd3', shape: 'petal' },
  { name: '月下霜雪道场', bgTop: '#1e293b', bgMid: '#172033', bgBot: '#0f172a', plank: 'rgba(2, 6, 23, 0.36)', accent: '#38bdf8', particle: '#e0f2fe', shape: 'snow' },
  { name: '黄金宗师道场', bgTop: '#572808', bgMid: '#3f1a05', bgBot: '#240d02', plank: 'rgba(18, 6, 0, 0.34)', accent: '#facc15', particle: '#fde047', shape: 'gold' },
];

Page({
  data: {
    statusBarHeight: 24,
    hudTopPx: 52,
    gameMode: 'cruise',
    showGuide: true,
    guide: GAME_GUIDES.cruise,
    sourceMode: 'simulator',
    bleConnected: true,
    bleLeadOff: false,
    hasRaw: false,
    liveRmsMv: 0,
    score: 0,
    complianceRate: 100,
    finalDurationSec: 0,
    finalMaxRms: 0,
    alertCount: 0,
    paused: true,
    muted: sound.isMuted(),
    showFit: false,
    showForceTest: false,
    ftStage: 'rest', // 'rest' | 'flex' | 'retry' | 'done'
    ftProgress: 0,
    ftLiveMv: 0,
    ftPeakMv: 0,
    hasPersonalForce: false,
    pfRestMv: 0,
    pfPeakMv: 0,
    pfTrigMv: 0,
    charging: false,
    calibrating: false,
    calProgress: 0,
    calMessage: '',
    guidePhase: 'fit',
    showResult: false,
    earnedStars: 3,
    zeroRedlineBadge: false,
    battleMode: false,
    battleRoomId: '',
    opponentName: '训练伙伴 AI',
    opponentScore: 0,
    battleOutcome: 'win',
    battleOutcomeTitle: 'PK 胜利!',
    battleRankTier: '',
    config: api.getCachedConfig(),
  },

  onLoad(options) {
    try {
      const sys = wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const navTopPx = menu && menu.top ? menu.top : (sys.statusBarHeight || 24) + 6;
      const navHeightPx = menu && menu.height ? menu.height : 32;
      const hudTopPx = menu && menu.bottom ? menu.bottom + 8 : (sys.statusBarHeight || 24) + 46;
      const capsuleLeftPx = menu && menu.left ? menu.left : ((sys.windowWidth || 390) - 98);
      this._navTopPx = navTopPx;
      this._navHeightPx = navHeightPx;
      this._capsuleLeftPx = capsuleLeftPx;
      this.setData({ statusBarHeight: sys.statusBarHeight || 24, navTopPx, navHeightPx, hudTopPx });
    } catch (e) {}

    const app = getApp();
    const config = (app && app.globalData && app.globalData.config) || api.getCachedConfig();
    let gameMode = (options && options.mode) || config.recommendedGame || 'cruise';
    if (gameMode === 'runner') gameMode = 'dino';
    if (!bleManager.connected) bleManager.startSimulator();
    this.alertEngine = new AlertEngine(config);

    const gp = config.gameParams || {};
    const battleMode = Boolean(options && (options.battle === '1' || gameMode === 'tug'));
    const battleRoomId = (options && options.roomId) ? decodeURIComponent(options.roomId) : 'LOCAL_AI';
    const opponentName = (options && options.oppName) ? decodeURIComponent(options.oppName) : '训练伙伴 AI';
    const aiTier = (options && options.aiTier) || 'normal';
    const isBleInit = bleManager.mode === 'ble';
    const initLeadOff = Boolean(bleManager.stats && bleManager.stats.leadOff);
    // 取消开局强制全屏校准拦截，连上蓝牙即可直接进入游戏
    const showFit = false;
    const showGuide = battleMode ? false : (gp.showGuideOnStart !== false);

    const pid = api.getPatientId();
    const savedPf = bleManager.getPersonalForce ? bleManager.getPersonalForce(pid) : null;
    this._personalForce = savedPf || null;

    this._battleAiTier = aiTier;
    this.setData({
      gameMode,
      guide: GAME_GUIDES[gameMode] || GAME_GUIDES.cruise,
      showGuide,
      showFit,
      hasPersonalForce: Boolean(savedPf),
      pfRestMv: savedPf ? savedPf.restMv : 0,
      pfPeakMv: savedPf ? savedPf.peakMv : 0,
      pfTrigMv: savedPf ? savedPf.trigMv : 0,
      charging: !!bleManager.stats.charging,
      fitMuscle: (api.getLocalProfile() || {}).muscle || '',
      paused: showGuide,
      muted: sound.isMuted(),
      config,
      sourceMode: bleManager.mode,
      bleConnected: Boolean(bleManager.connected),
      bleLeadOff: isBleInit ? initLeadOff : false,
      hasRaw: !!bleManager.dataReady(),
      liveRmsMv: Number((bleManager.stats && bleManager.stats.rmsMv) || 0),
      battleMode,
      battleRoomId,
      opponentName,
    });
    this._hitBoxes = [];
    this._isBleSession = bleManager.mode === 'ble';
    this._lastBleDeviceId = bleManager.deviceId || '';
    this._lastBleDeviceName = bleManager.deviceName || 'AAWLab sEMG';
    this._leadOff = Boolean(bleManager.stats && bleManager.stats.leadOff);
    this._bleRssi = bleManager.stats ? bleManager.stats.rssi : null;
    this._bleRssiLevel = (bleManager.stats && bleManager.stats.rssiLevel) || 0;
    this._waitReason = '';
    this._resumeCountdown = 0;
    this._reconnecting = false;
    this._resetRunState();
    this._syncLatestConfig();
    if (!showGuide) {
      this._syncReadiness(true);
      if (!this._waitReason) sound.startBgm(gameMode === 'tug' ? 'raiden' : gameMode);
      setTimeout(() => this._initCanvas(), 80);
      if (battleMode) this._startBattleSync();
    }

    this._unsub = bleManager.subscribe((evt) => {
      if (evt.type === 'emg') {
        this._rmsMv = evt.rmsMv;
        const pf = this._personalForce;
        let mappedMv;
        if (pf && pf.peakMv > 0) {
          // 扣除个人静息底噪后再按个人净握拳峰值自适应增益，防止静息态预蓄力
          const cfgNow = this.data.config || {};
          const warn = Number(cfgNow.warningThresholdMv || 180);
          const restBase = Math.max(0, Number(pf.restMv || 0));
          const netSpan = Math.max(10, Number(pf.peakMv) - restBase);
          const refSpan = Math.max(115, warn * 0.85);
          const gain = Math.max(0.6, Math.min(8.5, refSpan / netSpan));
          const netNow = Math.max(0, evt.rmsMv - restBase);
          mappedMv = Math.min(Number(cfgNow.dangerThresholdMv || 260) - 4, Number((restBase + netNow * gain).toFixed(1)));
        } else {
          mappedMv = gameInput(evt.rmsMv, bleManager.controlPeak, this.data.config);
          if (this._isBleSession && !bleManager.controlPeak) {
            const warn = Number((this.data.config && this.data.config.warningThresholdMv) || 180);
            mappedMv = Math.min(warn - 1, Number((mappedMv * 1.5).toFixed(1)));
          }
        }
        this._inputMv = mappedMv;

        // 个人发力校准采样（静息阶段记录原始底噪，握拳阶段捕捉个人净发力峰值）
        if (this.data.showForceTest) {
          const rawSample = Number(evt.diagRawMv !== undefined ? evt.diagRawMv : (evt.rawRmsMv || evt.rmsMv || 0));
          if (this.data.ftStage === 'rest' && this._ftRestSamples) {
            if (!evt.leadOff && rawSample >= 0) this._ftRestSamples.push(rawSample);
          } else if (this.data.ftStage === 'flex') {
            const netMv = Number(Math.max(0, rawSample - (this._ftCapturedRest || 0)).toFixed(1));
            const useMv = bleManager.mode === 'simulator' ? evt.rmsMv : Math.max(evt.rmsMv, netMv);
            if (useMv > (this._ftCapturedPeak || 0)) {
              this._ftCapturedPeak = Number(useMv.toFixed(1));
            }
            const nowFt = Date.now();
            if (nowFt - (this._lastFtUiAt || 0) >= 90) {
              this._lastFtUiAt = nowFt;
              this.setData({ ftLiveMv: Number(useMv.toFixed(1)), ftPeakMv: this._ftCapturedPeak || 0 });
            }
          }
        }
        this._leadOff = Boolean(evt.leadOff);
        this._syncReadiness();
        if ((this.data.showGuide || this.data.showFit) && this._isBleSession) {
          const nowUi = Date.now();
          if (nowUi - (this._lastGuideUiAt || 0) >= 180 || this.data.bleLeadOff !== this._leadOff) {
            this._lastGuideUiAt = nowUi;
            this.setData({
              bleConnected: Boolean(bleManager.connected),
              bleLeadOff: this._leadOff,
              hasRaw: !!bleManager.dataReady(), linkHint: '',
              liveRmsMv: evt.rmsMv,
            });
          }
        }
        const validSignalFrame = !evt.leadOff && evt.contactQuality !== 'lead_off' && Number(evt.rmsMv || 0) < 900;
        if (validSignalFrame && !this.data.paused && !this.data.showResult && !this.data.showGuide && !this._waitReason && !(this._resumeCountdown > 0)) {
          this._maxRmsMv = Math.max(this._maxRmsMv, evt.rmsMv);
          this._sumRmsMv += evt.rmsMv;
          this._rmsSamples += 1;

          const now = Date.now();
          if (now - this._lastCurveSampleAt >= 1500 && this._envelopeCurve.length < 120) {
            this._lastCurveSampleAt = now;
            this._envelopeCurve.push(Number(evt.rmsMv.toFixed(1)));
          }

          const rlEnabled = (this.data.config || {}).redlineEnabled !== false;
          const res = this.alertEngine.evaluate(evt.rmsMv, now);
          if (!rlEnabled) {
            this._zone = res.zone === 'danger' ? 'target' : res.zone;
          } else {
            this._zone = res.zone;
            if (res.triggered && res.event) {
              this._onThresholdBreached(res.event);
            } else if (res.zone === 'danger' && now - (this._lastDangerVibAt || 0) >= 1200) {
              this._lastDangerVibAt = now;
              if (this.data.config.alertVibrate !== false) wx.vibrateLong({ fail() {} });
              if (this.data.config.alertAudio !== false) sound.playSfx('warn', 350);
            }
          }
        }
      } else if (evt.type === 'calibration' && evt.owner === 'game') {
        const done = evt.stage === 'done';
        this.setData({
          showFit: this._isBleSession && !done,
          calibrating: evt.stage === 'rest' || evt.stage === 'response', calProgress: evt.progress,
          guidePhase: evt.guidePhase,
          fitRequired: evt.requiredCycles, fitCycles: evt.cycles,
          calMessage: done ? '静息基线 ' + evt.candidateMv + ' mV' : evt.message,
        });
      } else if (evt.type === 'streamStalled') {
        this.setData({ hasRaw: false, linkHint: evt.truncated ? '肌电包被截断，请检查 MTU' : '保留蓝牙连接，等待肌电数据恢复' });
      } else if (evt.type === 'repair') {
        this.setData({ linkHint: evt.truncated ? '数据包被截断，请检查蓝牙 MTU 设置' : '正在重新订阅肌电数据' });
      } else if (evt.type === 'rawStale') {
        this._rmsMv = this._inputMv = 0;
        this.setData({ hasRaw: false, liveRmsMv: 0, bleLeadOff: false, linkHint: '等待肌电数据恢复' });
        this._syncReadiness();
      } else if (evt.type === 'calibrationReset') {
        const isChargingReset = evt.reason === 'charging';
        this.setData({
          charging: !!bleManager.stats.charging,
          hasRaw: false,
          calibrating: false,
          guidePhase: 'fit',
          calMessage: messages[evt.reason] || '',
        });
        // 断线不再强行弹出旧版「佩戴位置检查」全屏弹窗，交由局内等待重连浮层自动重连并在恢复后3秒倒计时继续！
        if (isChargingReset && !this.data.showResult) {
          this._showPlacement(messages[evt.reason]);
        } else {
          this._syncReadiness();
        }
      } else if (evt.type === 'connection') {
        if (evt.connected && evt.mode === 'ble') {
          this._isBleSession = true;
          this._autoReconnecting = false;
          this._lastBleDeviceId = evt.deviceId || this._lastBleDeviceId;
          this._lastBleDeviceName = evt.deviceName || this._lastBleDeviceName;
          if (this.data.showGuide || this.data.showFit) {
            this.setData({ bleConnected: true, sourceMode: 'ble', calMessage: '', linkHint: '' });
          }
          this._syncReadiness();
        } else if (!evt.connected) {
          this._autoReconnecting = Boolean(evt.autoReconnecting);
          if (this._isBleSession) {
            if (this.data.showGuide || this.data.showFit) this.setData({
              bleConnected: false, linkHint: '',
              calMessage: evt.reason === 'reconnect_failed' ? '自动重试已结束，请手动重连' : messages.disconnected,
            });
            this._syncReadiness();
          } else {
            sound.pauseBgm();
            this.setData({ paused: true, score: this._score });
          }
        }
      } else if (evt.type === 'rssi') {
        this._bleRssi = evt.rssi;
        this._bleRssiLevel = evt.rssiLevel;
      } else if (evt.type === 'adapterOff' && this._isBleSession) {
        if (this.data.showGuide || this.data.showFit) this.setData({ bleConnected: false });
        this._syncReadiness();
      }
    });
  },

  _getGameCfg() {
    const cfg = this.data.config || {};
    const pg = (cfg.perGame && cfg.perGame[this.data.gameMode]) || {};
    const gp = cfg.gameParams || {};
    return {
      initialLives: 5,
      baseSpeedScale: Math.max(0.6, Math.min(1.8, Number(pg.baseSpeedScale || gp.baseSpeedScale || 1.0))),
      rampEnabled: pg.rampEnabled !== undefined ? Boolean(pg.rampEnabled) : (cfg.difficultyRampEnabled !== false),
      maxScale: Math.max(1.0, Math.min(2.5, Number(pg.maxScale || cfg.difficultyMaxScale || 1.6))),
      rampSec: Math.max(15, Number(pg.rampSec || cfg.difficultyRampSec || 90)),
      bossIntervalSec: Math.max(8, Number(pg.bossIntervalSec || gp.raidenBossSec || 18)),
      eliteRate: Number(pg.eliteRate !== undefined ? pg.eliteRate : 35) / 100,
      birdRate: Number(pg.birdRate !== undefined ? pg.birdRate : 34) / 100,
      hazardDamage: pg.hazardDamage !== undefined ? Boolean(pg.hazardDamage) : (gp.bombEnabled !== false),
      boostRingRate: Number(pg.boostRingRate !== undefined ? pg.boostRingRate : 28) / 100,
      lockSec: Math.max(0.4, Number(pg.lockSec || 0.9)),
      chestRate: Number(pg.chestRate !== undefined ? pg.chestRate : 35) / 100,
      bombRate: Number(pg.bombRate !== undefined ? pg.bombRate : (gp.sliceBombRate ?? 16)) / 100,
      bombEnabled: pg.bombEnabled !== undefined ? Boolean(pg.bombEnabled) : (gp.bombEnabled !== false),
    };
  },

  _resetRunState() {
    const gcfg = this._getGameCfg();
    const maxLives = gcfg.initialLives;
    this._rmsMv = this._inputMv = 0;
    this._zone = 'safe';
    this._score = 0;
    this._maxLives = maxLives;
    this._lives = maxLives;
    this._combo = 0;
    this._maxRmsMv = 0;
    this._sumRmsMv = 0;
    this._rmsSamples = 0;
    this._inTargetFrames = 0;
    this._totalFrames = 0;
    this._startedAt = Date.now();
    this._lastCurveSampleAt = 0;
    this._envelopeCurve = [];
    this._elapsedSec = 0;
    this._diffScale = 1.0;
    this._lastDiffStage = 0;
    this._nightBlend = 0;
    this._sceneFade = 0;
    this._shakeFrames = 0;
    this._alertAlpha = 0;
    this._scrollX = 0;
    this._tick = 0;
    this._spawnTick = 0;
    this._cruiseScoreTick = 0;
    this._sparkles = [];
    this._ringsFx = [];
    this._floatTexts = [];

    this._triggerArmed = true;
    this._relaxStreak = 0;
    this._restFloor = null;
    this._valleyMv = null;
    this._flexPeak = null;
    this._lastTriggerAt = 0;
    this._lastTriggerPeak = 0;
    this._jumpBufferFrames = 0;
    this._syncInFlight = false;

    // 1. Raiden 2.0 (Scheme A Always-Fire + Wingmen + Multi-Part Boss + 4 Sectors)
    this._jetX = this._width ? this._width * 0.24 : 96;
    this._jetVx = 0;
    this._weaponLv = 1;
    this._weaponTimer = 0;
    this._wingTimer = 0;
    this._wingmanDeploy = 0;
    this._overdrive = 0;
    this._empFlash = 0;
    this._muzzleFlash = 0;
    this._raidenSector = 0;
    this._raidenBgY = 0;
    this._raidenWaveIdx = 0;
    this._bossWarnTicks = 0;
    this._laserHazard = null;
    this._hazardCd = 210;
    this._shield = false;
    this._bullets = [];
    this._missiles = [];
    this._meteors = [];
    this._enemyBullets = [];
    this._enemies = [];
    this._powerups = [];
    this._boss = null;
    this._nextBossSec = gcfg.bossIntervalSec;
    this._spaceStars = [];
    this._fireTick = 0;

    // 2. Dino 2.0 (16-Frame 60fps CC0 Dino + Kenney Desert Track + Variable Jump + Spring Sky-Bridge + Fever Smash)
    this._dinoY = 0;
    this._dinoVy = 0;
    this._dinoAnimTick = 0;
    this._dinoSquash = 0;
    this._dinoHurtFrames = 0;
    this._dinoHoldBoost = 0;
    this._dinoSuperJump = false;
    this._dinoPrevArmed = true;
    this._dinoRearmFlash = 0;
    this._dinoDistPx = 0;
    this._dinoNextSignM = 100;
    this._dinoSpawnCount = 0;
    this._dinoSigns = [];
    this._dinoSprings = [];
    this._dinoPlatforms = [];
    this._dinoSmashed = [];
    this._dinoGhosts = [];
    this._dinoFever = 0;
    this._obstacles = [];
    this._coins = [];
    this._magnetTimer = 0;
    this._dashTimer = 0;

    // 3. Cruise 2.0 (Scheme A Thermal Damping + Slipstream Rest-Glide + 3D Storybook Floating Islands)
    this._balloonY = this._height ? this._height * 0.62 : 340;
    this._balloonVy = 0;
    this._balloonHeat = 0;
    this._balloonBounce = 0;
    this._basketAng = 0;
    this._basketAngVel = 0;
    this._cruiseDist = 0;
    this._ringStreak = 0;
    this._rainbowTimer = 0;
    this._rainbowTrail = [];
    this._updrafts = [];
    this._stormHazards = [];
    this._updraftCd = 220;
    this._stormCd = 310;
    this._isRestGlide = false;
    this._boostTimer = 0;
    this._stars = [];
    this._boostRings = [];
    this._birds = [];

    // 4. Arcade Streetball Hoops 2.0 (活力投篮王 2.0: Kenney CC0 8-Frame Athlete + 3-Spot Rotation + Money Ball + On-Fire Rapid Fire + Spring Pad + Bank Target)
    this._pullNorm = 0;
    this._pullPeak = 0;
    this._pullHoldFrames = 0;
    this._bird = null;
    this._balls = [];
    this._reloadCd = 0;
    this._flyCoins = [];
    this._skyOrb = null;
    this._blocker = null;
    this._springPad = null;
    this._bankTargetTimer = 0;
    this._onFireTimer = 0;
    this._hitStopFrames = 0;
    this._sweetHapticDone = false;
    this._sweetLockTicks = 0;
    this._sweetLockP = 0;
    this._touchCharging = false;
    this._touchChargeP = 0;
    this._touchChargeDir = 1;
    this._touchHoldTicks = 0;
    this._camZoom = 1;
    this._spotPulse = 0;
    this._spotIdx = 0; // 0=中投位, 1=三分远投位, 2=篮下近投位
    this._shooterX = 0;
    this._shooterTargetX = 0;
    this._followThroughTicks = 0;
    this._crowdFlashes = [];
    this._wind = 0;
    this._towerWave = 0;
    this._towerTheme = 0; // 0=阳光街球场, 1=落日海滩场, 2=霓虹夜赛场, 3=全明星冠军馆
    this._basketsInStage = 0;
    this._hoopStreak = 0;
    this._hoopPhase = 0;
    this._hoopX = 0;
    this._hoopY = 0;
    this._netSplash = 0;
    this._netSway = 0;
    this._boardFlash = 0;
    this._shooterJump = 0;
    this._shotClock = 18;
    this._shotClockMax = 18;
    this._stageBannerTimer = 0;
    this._stageBannerText = '';

    // 5. Fruit Ninja 2.0 (Parabolic Toss + Golden Pineapple Boss + 4 Dojos + Tiered Slash)
    this._fruits = [];
    this._halves = [];
    this._juiceStains = [];
    this._bladeTrail = [];
    this._katanaSide = -1;
    this._slashAnim = null;
    this._slashDir = 1;
    this._sliceFlash = 0;
    this._sliceDojo = 0;
    this._sliceCount = 0;
    this._sliceBoss = null;
    this._sliceWaveCd = 20;
    this._slicePetals = [];
    this._autoBladeX = 100;
    this._autoBladeVx = 7.2;
    this._freezeTimer = 0;
    this._frenzyTimer = 0;
    this._blitzCount = 0;
    this._blitzWindow = 0;

    // Battle Same-Screen Dual-Player State
    this._battleRemainSec = 60;
    this._battleFrenzy = false;
    this._ropePos = 0;
    this._ropePosSmooth = 0;
    this._myNormPower = 0;
    this._myOverheated = false;
    this._opp = {
      name: this.data.opponentName || '训练伙伴 AI',
      isAi: this.data.battleRoomId === 'LOCAL_AI' || (this.data.opponentName || '').includes('AI'),
      score: 0,
      normPower: 0.45,
      posNorm: 0.5,
      posSmooth: 0.5,
      overheated: false,
      combo: 0,
    };
    this._oppBullets = [];
    this._oppProjectiles = [];
    this._oppAimArc = null;
    this._oppDinoY = 0;
    this._oppDinoVy = 0;
    this._oppJetX = this._width ? this._width * 0.65 : 240;
    this._oppBalloonY = this._height ? this._height * 0.52 : 320;
    this._oppFireCd = 0;
    this._oppShotCd = 55;
    this._oppBoostTimer = 0;
    this._oppShield = false;
    this._oppBladeTrail = [];
    this._oppBladeX = 180;
    this._oppBladeY = 300;
    this._myLastEvent = null;
    this._myEventSeq = 0;
    this._lastSeenOppSeq = 0;

    if (this.alertEngine) this.alertEngine.resetSession();
  },

  _syncReadiness(initialCheck = false) {
    if (!this._isBleSession) return;
    const bleLost = !bleManager.connected || bleManager.mode !== 'ble';
    const skinOff = Boolean(this._leadOff);
    const nextReason = bleLost ? 'ble' : !bleManager.dataReady() ? 'data' : (skinOff ? 'skin' : '');

    if (nextReason) {
      if (!this._waitReason) {
        this._triggerArmed = false;
        this._relaxStreak = this._pullNorm = this._pullHoldFrames = this._pullPeak = 0;
        this.alertEngine.dangerSinceMs = null;
        this.alertEngine.peakDuringBreachMv = 0;
        sound.pauseBgm();
      }
      this._waitReason = nextReason;
      this._resumeCountdown = 0;
    } else if (this._waitReason) {
      this._waitReason = '';
      if (!initialCheck) {
        this._resumeCountdown = 180; // 3 秒倒计时 (60 FPS)
        this._lastCdSec = 3;
        sound.playSfx('tap', 80);
      }
    }
  },

  async _reconnectBle() {
    if (this._reconnecting || !this._lastBleDeviceId) return;
    this._reconnecting = true;
    wx.showLoading({ title: '重连传感器...' });
    try {
      await bleManager.connect(this._lastBleDeviceId, this._lastBleDeviceName);
      wx.hideLoading();
      this._reconnecting = false;
      this._syncReadiness();
    } catch (err) {
      wx.hideLoading();
      this._reconnecting = false;
      wx.showToast({ title: '重连失败，请确认设备开机', icon: 'none' });
    }
  },

  onGuideReconnect() {
    this._reconnectBle();
  },

  onSkipFit() {
    bleManager.placementReady = true;
    bleManager.stats.calibrated = true;
    this.setData({ showFit: false, placementReady: true });
    if (!this.data.showGuide && !this.data.showResult) {
      this.setData({ paused: false }, () => {
        sound.startBgm(this.data.gameMode);
        setTimeout(() => this._initCanvas(), 50);
      });
    }
  },

  _showPlacement(message = '') {
    if (!this._isBleSession) return;
    if (!this.data.paused && !this.data.showGuide && !this.data.showResult) {
      sound.pauseBgm();
      this.setData({
        paused: true, score: this._score,
        complianceRate: this._totalFrames > 10 ? Math.round(this._inTargetFrames / this._totalFrames * 100) : 100,
      });
    }
    this.setData({
      showFit: true, guidePhase: 'fit', calMessage: message, calProgress: 0, calibrating: false,
      bleConnected: bleManager.connected && bleManager.mode === 'ble',
      hasRaw: !!bleManager.dataReady(), bleLeadOff: !!bleManager.stats.leadOff,
    });
  },

  _readyForGame() {
    if (this.data.calibrating) return false;
    if (!this._isBleSession || (bleManager.mode === 'ble' && bleManager.canTrain())) return true;
    this._showPlacement();
    return false;
  },

  onOpenForceTest() {
    if (this._isBleSession && !bleManager.connected) {
      this._reconnectBle();
      return;
    }
    if (bleManager.stats.charging) {
      wx.showToast({ title: '请先拔掉充电线再测试', icon: 'none' });
      return;
    }
    sound.playSfx('tap');
    sound.pauseBgm();
    this.setData({
      showForceTest: true,
      paused: true,
    });
    this._beginForceTestRest();
  },

  _clearForceTestTimer() {
    if (this._ftTimer) {
      clearInterval(this._ftTimer);
      this._ftTimer = null;
    }
  },

  _beginForceTestRest() {
    this._clearForceTestTimer();
    this._ftRestSamples = [];
    this._ftCapturedRest = 0;
    this._ftCapturedPeak = 0;
    const startAt = Date.now();
    const REST_DUR = 1500;
    this.setData({
      ftStage: 'rest',
      ftProgress: 6,
      ftLiveMv: 0,
      ftPeakMv: 0,
    });
    this._ftTimer = setInterval(() => {
      if (!this.data.showForceTest) { this._clearForceTestTimer(); return; }
      const elapsed = Date.now() - startAt;
      const pct = Math.min(100, Math.round((elapsed / REST_DUR) * 100));
      if (elapsed < REST_DUR) {
        this.setData({ ftProgress: Math.max(8, pct) });
        return;
      }
      // 静息采集完成，取中位数作为个人静息基线并立即进入第 2 步「握拳测试」
      this._clearForceTestTimer();
      const arr = (this._ftRestSamples || []).slice().sort((a, b) => a - b);
      const mid = arr.length ? arr[Math.floor(arr.length / 2)] : (bleManager.stats.baselineMv || 4);
      const restMv = bleManager.mode === 'simulator' ? 0 : Number(Math.max(0, mid).toFixed(1));
      this._ftCapturedRest = restMv;
      if (bleManager.mode === 'ble') {
        bleManager.processor.commitBaseline(restMv);
        bleManager.stats.baselineMv = restMv;
        bleManager.stats.calibrated = true;
        bleManager.placementReady = true;
      }
      try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
      this._beginForceTestFlex();
    }, 90);
  },

  _beginForceTestFlex() {
    this._clearForceTestTimer();
    this._ftCapturedPeak = 0;
    const startAt = Date.now();
    const FLEX_DUR = 2800;
    this.setData({
      ftStage: 'flex',
      ftProgress: 0,
      ftLiveMv: 0,
      ftPeakMv: 0,
    });
    this._ftTimer = setInterval(() => {
      if (!this.data.showForceTest) { this._clearForceTestTimer(); return; }
      const elapsed = Date.now() - startAt;
      const pct = Math.min(100, Math.round((elapsed / FLEX_DUR) * 100));
      if (elapsed < FLEX_DUR) {
        this.setData({ ftProgress: pct });
        return;
      }
      this._clearForceTestTimer();
      const peak = Number(this._ftCapturedPeak || 0);
      if (peak < 6) {
        this.setData({ ftStage: 'retry', ftProgress: 100 });
        return;
      }
      this._commitForceTestResult(this._ftCapturedRest, peak);
    }, 90);
  },

  onSimFlexInTest() {
    if (bleManager.mode === 'simulator') {
      bleManager.triggerSimulatorSurge(95);
    }
  },

  onRetryFlexOnly() {
    sound.playSfx('tap');
    this._beginForceTestFlex();
  },

  onUseGentleDefault() {
    this._commitForceTestResult(this._ftCapturedRest || 4, 18);
  },

  _commitForceTestResult(restMv, peakMv) {
    this._clearForceTestTimer();
    const pid = api.getPatientId();
    const rec = bleManager.setPersonalForce(pid, { restMv, peakMv });
    this._personalForce = rec;
    this._restFloor = null;
    this._valleyMv = null;
    this._flexPeak = null;
    this._triggerArmed = true;
    try { wx.vibrateShort({ type: 'medium' }); } catch (e) {}
    sound.playSfx('star');
    this.setData({
      ftStage: 'done',
      ftProgress: 100,
      hasPersonalForce: true,
      pfRestMv: rec.restMv,
      pfPeakMv: rec.peakMv,
      pfTrigMv: rec.trigMv,
    });
  },

  onRestartForceTest() {
    sound.playSfx('tap');
    this._beginForceTestRest();
  },

  onCloseForceTest() {
    this._clearForceTestTimer();
    this.setData({ showForceTest: false });
  },

  onStartAfterForceTest() {
    this._clearForceTestTimer();
    this.setData({ showForceTest: false });
    this.onStartFromGuide();
  },

  onStartFromGuide() {
    if (!this._readyForGame()) return;
    sound.playSfx('tap');
    this._startedAt = Date.now();
    this._syncReadiness(true);
    if (!this._waitReason) sound.startBgm(this.data.gameMode);
    this.setData({ showGuide: false, paused: false }, () => {
      setTimeout(() => this._initCanvas(), 50);
    });
  },

  onOpenGuide() {
    sound.playSfx('tap');
    sound.pauseBgm();
    this.setData({ showGuide: true, paused: true, hasRaw: !!bleManager.dataReady() });
  },

  onToggleMute() {
    const muted = sound.toggleMute();
    this.setData({ muted });
  },

  onQuickCalibrate() {
    if (bleManager.stats.charging) return;
    if (!this.data.showGuide && !this.data.showFit) return;
    if (this.data.calibrating) {
      bleManager.cancelCalibration('game');
      this.setData({ calibrating: false, guidePhase: 'fit', calMessage: '已取消校准' });
      return;
    }
    if (!bleManager.dataReady()) {
      wx.showToast({ title: '请等待连续肌电数据', icon: 'none' });
      return;
    }
    if (!bleManager.startCalibration('game')) {
      wx.showToast({ title: '请检查连接或稍后重试', icon: 'none' });
    }
  },

  onHide() {
    bleManager.cancelCalibration('game');
    if (this.data.calibrating) this.setData({ calibrating: false, guidePhase: 'fit', calMessage: '已取消校准' });
    sound.pauseBgm();
    if (!this.data.paused && !this.data.showGuide && !this.data.showResult) {
      const rate = this._totalFrames > 10 ? Math.round((this._inTargetFrames / this._totalFrames) * 100) : 100;
      this.setData({ paused: true, score: this._score, complianceRate: rate });
    }
  },

  onUnload() {
    this._unloaded = true;
    this._clearForceTestTimer();
    sound.stopBgm();
    if (this._unsub) this._unsub();
    if (this._battleTimer) { clearInterval(this._battleTimer); this._battleTimer = null; }
    if (this._canvas && this._rafId) {
      try { this._canvas.cancelAnimationFrame(this._rafId); } catch (e) {}
    }
    bleManager.cancelCalibration('game');
  },

  _calcNormPower() {
    const cfg = this.data.config || {};
    const tMin = Math.max(10, Number(cfg.targetMinMv || 70));
    const warn = Math.max(tMin + 20, Number(cfg.warningThresholdMv || 180));
    const danger = Math.max(warn + 20, Number(cfg.dangerThresholdMv || 260));
    const mv = this._inputMv || 0;
    if (this._rmsMv >= danger) {
      this._myOverheated = true;
      this._myNormPower = 0;
      return 0;
    }
    this._myOverheated = false;
    const p = mv < tMin ? (mv / tMin) * 0.25 : Math.min(1, 0.35 + ((mv - tMin) / (warn - tMin)) * 0.65);
    this._myNormPower = p;
    return p;
  },

  _startBattleSync() {
    if (this._battleTimer) clearInterval(this._battleTimer);
    if (!this.data.battleMode) return;
    this._syncInFlight = false;
    this._battleTimer = setInterval(async () => {
      if (this._syncInFlight || this._waitReason || this._resumeCountdown > 0 || this.data.paused || this.data.showResult || this.data.showGuide) return;
      if (this.data.battleRoomId === 'LOCAL_AI') return;
      this._syncInFlight = true;
      const w = this._width || 375;
      const h = this._height || 700;
      let posNorm = 0.5;
      if (this.data.gameMode === 'raiden') posNorm = Math.max(0.05, Math.min(0.95, this._jetX / w));
      else if (this.data.gameMode === 'cruise') posNorm = Math.max(0.05, Math.min(0.95, this._balloonY / h));
      else if (this.data.gameMode === 'dino') posNorm = Math.max(0, Math.min(1, this._dinoY / 140));
      else if (this.data.gameMode === 'inflate') posNorm = Math.max(0.05, Math.min(0.95, this._pullNorm || 0.3));
      else if (this.data.gameMode === 'slice') posNorm = Math.max(0.05, Math.min(0.95, this._mvToY(this._inputMv) / h));

      try {
        const payload = {
          roomId: this.data.battleRoomId,
          normPower: this._myNormPower,
          score: this._score,
          combo: this._combo,
          posNorm,
          overheated: this._myOverheated,
          actionTick: this._tick,
          lastEvent: this._myLastEvent,
        };
        if (this._opp && this._opp.isAi && this.data.gameMode !== 'tug') {
          payload.aiState = {
            score: this._opp.score,
            posNorm: this._opp.posNorm,
            normPower: this._opp.normPower,
            overheated: this._opp.overheated,
          };
        }
        const res = await api.battleSync(payload);
        if (res && res.ok && res.room) {
          const rm = res.room;
          this._battleRemainSec = rm.remainSec;
          this._battleFrenzy = Boolean(rm.frenzy);
          this._ropePos = Number(rm.ropePos || 0);
          if (rm.opponent) {
            this._opp.isAi = Boolean(rm.opponent.isAi);
            this._opp.name = rm.opponent.name || this._opp.name;
            if (!this._opp.isAi || this.data.gameMode === 'tug') {
              this._opp.score = Number(rm.opponent.score || 0);
              this._opp.normPower = Number(rm.opponent.normPower || 0);
              this._opp.posNorm = Number(rm.opponent.posNorm !== undefined ? rm.opponent.posNorm : 0.5);
              this._opp.overheated = Boolean(rm.opponent.overheated);
            }
            // Mirror real-time human opponent actions (bullets, slingshot throws, jumps!)
            const ev = rm.opponent.lastEvent;
            if (!this._opp.isAi && ev && ev.seq && ev.seq !== this._lastSeenOppSeq) {
              this._lastSeenOppSeq = ev.seq;
              if (ev.type === 'shoot' && this.data.gameMode === 'inflate') {
                this._spawnOppSlingshotShot(ev.txNorm * w, ev.tyNorm * h, ev.text || '对手发射!');
              } else if (ev.type === 'jump' && this.data.gameMode === 'dino' && this._oppDinoY <= 4) {
                this._oppDinoVy = 15.0;
              } else if (ev.text) {
                this._floatTexts.push({ x: w * 0.72, y: (this.data.hudTopPx || 52) + 115, text: ev.text, life: 1.0, color: '#fb923c' });
              }
            }
          }
          if (rm.phase === 'finished') {
            this.onFinishSession();
          }
        }
      } catch (e) {
      } finally {
        this._syncInFlight = false;
      }
    }, 280);
  },

  _emitBattleEvent(type, extra = {}) {
    if (!this.data.battleMode) return;
    this._myEventSeq = (this._myEventSeq || 0) + 1;
    this._myLastEvent = { seq: this._myEventSeq, type, ...extra };
  },

  _spawnOppSlingshotShot(tx, ty, label) {
    const w = this._width || 375;
    const h = this._height || 700;
    const groundY = h - 98;
    const sx = 68, sy = groundY - 62;
    const T = 34, grav = 0.36;
    const startX = sx - 18, startY = sy - 10;
    const targetX = tx || (w - 92);
    const targetY = ty || (groundY - 90);
    const vx = (targetX - startX) / T;
    const vy = (targetY - startY - 0.5 * grav * T * (T - 1)) / T;
    this._oppProjectiles.push({ x: startX, y: startY, vx, vy, age: 0, tx: targetX, ty: targetY, trail: [], label: label || '对手命中!' });
  },

  async _syncLatestConfig() {
    const res = await api.fetchConfig(api.getPatientId());
    if (res && res.config) {
      this.alertEngine.updateConfig(res.config);
      bleManager.setNotch50Hz(res.config.notch50Hz !== false);
    if (bleManager.setBlockWhileCharging) bleManager.setBlockWhileCharging(Boolean(res.config.blockWhileCharging));
      this.setData({ config: res.config });
    }
  },

  _onThresholdBreached(event) {
    this._alertAlpha = 0.95;
    this._shakeFrames = 16;
    this._combo = 0;
    this._lastDangerVibAt = Date.now();
    if (this.data.config.alertVibrate !== false) wx.vibrateLong({ fail() {} });
    if (this.data.config.alertAudio !== false) sound.playSfx('warn', 350);

    if (this.data.gameMode === 'inflate' && !this.data.battleMode) {
      if (this._pullPeak > 0.1 || this._pullNorm > 0.1) {
        this._pullPeak = 0;
        this._pullNorm = 0;
        this._pullHoldFrames = 0;
        this._damagePlayer('用力过猛投篮脱手');
      }
    }
    if (this.data.config.autoPauseOnDanger && !this.data.battleMode) {
      sound.pauseBgm();
      const rate = this._totalFrames > 10 ? Math.round((this._inTargetFrames / this._totalFrames) * 100) : 100;
      this.setData({ paused: true, score: this._score, complianceRate: rate });
    }
    api.reportAlert({
      ...event,
      deviceId: bleManager.deviceId || 'default',
      deviceName: bleManager.deviceName || 'AAWLab sEMG',
      source: bleManager.mode === 'simulator' ? 'simulator' : 'ble',
    });
  },

  _initCanvas(retryCount = 0) {
    if (this._canvas && this._rafId) {
      try { this._canvas.cancelAnimationFrame(this._rafId); } catch (e) {}
      this._rafId = null;
    }
    const query = wx.createSelectorQuery();
    query
      .select('#gameCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        if (this._unloaded) return;
        if (!res || !res[0] || !res[0].node) {
          if (retryCount < 5 && !this.data.paused && !this.data.showGuide && !this.data.showResult) {
            setTimeout(() => this._initCanvas(retryCount + 1), 90);
          }
          return;
        }
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        // DevTools 模拟画布锁 1.5x 降低 44% 像素填充开销，真机锁 <= 2x 兼顾视网膜锐度与满帧流畅
        const sysInfo = wx.getSystemInfoSync();
        const dpr = sysInfo.platform === 'devtools'
          ? Math.min(1.5, sysInfo.pixelRatio || 1.5)
          : Math.min(2, sysInfo.pixelRatio || 2);
        const width = res[0].width;
        const height = res[0].height;

        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.scale(dpr, dpr);
        this._dpr = dpr;
        this._dinoGroundCache = null;
        this._dinoGradCache = null;

        const firstInit = !this._width;
        this._canvas = canvas;
        this._ctx = ctx;
        this._width = width;
        this._height = height;
        if (firstInit) {
          this._balloonY = height * 0.62;
          this._jetX = width * 0.5;
          this._oppJetX = width * 0.65;
          this._oppBalloonY = height * 0.52;
          this._targetY = height * 0.45;
        }

        // Load ONLY sprites required for the active gameMode (prevents startup frame-drops!)
        this._imgs = this._imgs || {};
        const ALL_ASSETS = {
          mascot: '/assets/images/mascot_xyeyy.png',
          logo: '/pkg_game/assets/images/xyeyy-logo.png',
          sky: '/pkg_game/assets/images/sky_bg.jpg',
          star: '/assets/images/star_gold.png',
          cloud: '/pkg_game/assets/images/storm_cloud.png',
          balloon: '/pkg_game/assets/images/balloon_mascot_hero.png',
          crCanopy: '/pkg_game/assets/images/cr_canopy.png',
          crBasket: '/pkg_game/assets/images/cr_basket.png',
          crBlimp: '/pkg_game/assets/images/cr_blimp.png',
          crSkyChest: '/pkg_game/assets/images/cr_sky_chest.png',
          crIslandMill: '/pkg_game/assets/images/cr_island_mill.png',
          crIslandTree: '/pkg_game/assets/images/cr_island_tree.png',
          crCloud: '/pkg_game/assets/images/cr_cloud.png',
          crStorm: '/pkg_game/assets/images/cr_storm.png',
          ringGold: '/pkg_game/assets/images/sp_ring_gold.png',
          slingshot: '/pkg_game/assets/images/sp_slingshot.png',
          target: '/pkg_game/assets/images/sp_target.png',
          kbShooter: '/pkg_game/assets/images/kb_shooter_sheet.png',
          kbDefender: '/pkg_game/assets/images/kb_defender_sheet.png',
          kbMoneyball: '/pkg_game/assets/images/kb_moneyball.png',
          katana: '/pkg_game/assets/images/sp_katana.png',
          board: '/pkg_game/assets/images/sp_board.png',
          powerShield: '/pkg_game/assets/images/sp_power_shield.png',
          powerMagnet: '/pkg_game/assets/images/sp_power_magnet.png',
          powerDash: '/pkg_game/assets/images/sp_power_dash.png',
          dinoSheet: '/pkg_game/assets/images/kd_dino_sheet.png',
          kdWasp: '/pkg_game/assets/images/kd_wasp_sheet.png',
          kdSandMid: '/pkg_game/assets/images/kd_sand_mid.png',
          kdSandCtr: '/pkg_game/assets/images/kd_sand_ctr.png',
          kdPlatL: '/pkg_game/assets/images/kd_plat_l.png',
          kdPlatM: '/pkg_game/assets/images/kd_plat_m.png',
          kdPlatR: '/pkg_game/assets/images/kd_plat_r.png',
          kdSpring0: '/pkg_game/assets/images/kd_spring0.png',
          kdSpring1: '/pkg_game/assets/images/kd_spring1.png',
          kdRock: '/pkg_game/assets/images/kd_rock.png',
          kdBush: '/pkg_game/assets/images/kd_bush.png',
          kdSign: '/pkg_game/assets/images/kd_sign.png',
          kdSaw: '/pkg_game/assets/images/kd_saw.png',
          kdBee0: '/pkg_game/assets/images/kd_bee0.png',
          kdBee1: '/pkg_game/assets/images/kd_bee1.png',
          kdGem: '/pkg_game/assets/images/kd_gem.png',
          kdPyramid: '/pkg_game/assets/images/kd_pyramid.png',
          kdCac1: '/pkg_game/assets/images/kd_cac1.png',
          pteroWback: '/pkg_game/assets/images/sp_ptero_wback.png',
          pteroBody: '/pkg_game/assets/images/sp_ptero_body.png',
          pteroWfront: '/pkg_game/assets/images/sp_ptero_wfront.png',
          jet: '/pkg_game/assets/images/raiden_jet.png',
          ksWingman: '/pkg_game/assets/images/ks_wingman.png',
          ksEnemy1: '/pkg_game/assets/images/ks_enemy1.png',
          ksEnemy2: '/pkg_game/assets/images/ks_enemy2.png',
          ksBossCore: '/pkg_game/assets/images/ks_boss_core.png',
          ksBossWing: '/pkg_game/assets/images/ks_boss_wing.png',
          ksTurret: '/pkg_game/assets/images/ks_turret.png',
          ksMeteor1: '/pkg_game/assets/images/ks_meteor1.png',
          ksMeteor2: '/pkg_game/assets/images/ks_meteor2.png',
          ksOrbitalBg: '/pkg_game/assets/images/ks_orbital_bg.jpg',
          dino: '/pkg_game/assets/images/sp_dino.png',
          cactus: '/pkg_game/assets/images/sp_cactus.png',
          ptero: '/pkg_game/assets/images/sp_ptero.png',
          melon: '/pkg_game/assets/images/sp_melon.png',
          melonHalf: '/pkg_game/assets/images/sp_melon_half.png',
          orange: '/pkg_game/assets/images/sp_orange.png',
          orangeHalf: '/pkg_game/assets/images/sp_orange_half.png',
          kiwi: '/pkg_game/assets/images/sp_kiwi.png',
          kiwiHalf: '/pkg_game/assets/images/sp_kiwi_half.png',
          dragon: '/pkg_game/assets/images/sp_dragon.png',
          dragonHalf: '/pkg_game/assets/images/sp_dragon_half.png',
          goldBoss: '/pkg_game/assets/images/sp_gold_boss.png',
          freeze: '/pkg_game/assets/images/sp_freeze.png',
          bomb: '/pkg_game/assets/images/sp_bomb.png',
          msPilot: '/pkg_game/assets/images/ms_pilot.png',
          msKnight: '/pkg_game/assets/images/ms_knight.png',
          msCaptain: '/pkg_game/assets/images/ms_captain.png',
          msCheer: '/pkg_game/assets/images/ms_cheer.png',
          msSamurai: '/pkg_game/assets/images/ms_samurai.png',
        };
        const MODE_KEYS = {
          tug: ['mascot', 'star', 'logo'],
          raiden: [
            'star', 'jet', 'ksWingman', 'ksEnemy1', 'ksEnemy2',
            'ksBossCore', 'ksBossWing', 'ksTurret', 'ksMeteor1', 'ksMeteor2',
            'ksOrbitalBg', 'msPilot',
          ],
          dino: [
            'star', 'cactus', 'dino', 'dinoSheet', 'kdWasp',
            'kdSandMid', 'kdSandCtr', 'kdPlatL', 'kdPlatM', 'kdPlatR',
            'kdSpring0', 'kdSpring1', 'kdRock', 'kdBush', 'kdSign', 'kdSaw',
            'kdBee0', 'kdBee1', 'kdGem', 'kdPyramid', 'kdCac1',
            'powerMagnet', 'powerDash', 'msKnight',
          ],
          cruise: [
            'star', 'ringGold', 'powerShield', 'balloon',
            'crCanopy', 'crBasket', 'crBlimp', 'crSkyChest',
            'crIslandMill', 'crIslandTree', 'crCloud', 'crStorm', 'msCaptain',
          ],
          inflate: [
            'sky', 'star', 'mascot', 'slingshot', 'target',
            'kbShooter', 'kbDefender', 'kbMoneyball',
            'kdSpring0', 'kdSpring1', 'msCheer',
          ],
          slice: [
            'star', 'logo', 'board', 'katana',
            'melon', 'melonHalf', 'orange', 'orangeHalf',
            'kiwi', 'kiwiHalf', 'dragon', 'dragonHalf',
            'goldBoss', 'freeze', 'bomb', 'msSamurai',
          ],
        };
        const keys = MODE_KEYS[this.data.gameMode] || Object.keys(ALL_ASSETS);
        keys.forEach((key) => {
          if (this._imgs[key] || !ALL_ASSETS[key]) return;
          const im = canvas.createImage();
          im.onload = () => { this._imgs[key] = im; };
          im.src = ALL_ASSETS[key];
        });

        this._spaceStars = Array.from({ length: 48 }, () => ({
          x: Math.random() * width,
          y: Math.random() * height,
          r: 0.9 + Math.random() * 1.8,
          vy: 1.5 + Math.random() * 2.8,
        }));

        // Fixed-timestep 60Hz accumulator loop with monotonic token guard (zero duplicate loops, zero speed judder!)
        const loopToken = (this._loopToken || 0) + 1;
        this._loopToken = loopToken;
        const FIXED_MS = 1000 / 60;
        let lastMs = Date.now();
        let accumMs = 0;

        const loop = () => {
          if (this._unloaded || this._loopToken !== loopToken || this.data.paused || this.data.showResult || this.data.showGuide) return;
          const nowMs = Date.now();
          const dt = Math.min(50, Math.max(0, nowMs - lastMs));
          lastMs = nowMs;
          accumMs += dt;
          try {
            let steps = 0;
            while (accumMs >= FIXED_MS && steps < 2) {
              this._update();
              accumMs -= FIXED_MS;
              steps += 1;
            }
            if (steps === 0 && dt >= 10) {
              // On slightly faster-than-60Hz or jittery timers, keep motion responsive
              this._update();
              accumMs = Math.max(0, accumMs - FIXED_MS);
            }
            this._render();
          } catch (err) {
            console.error('[GameLoop]', err);
          }
          this._rafId = canvas.requestAnimationFrame(loop);
        };
        this._rafId = canvas.requestAnimationFrame(loop);
      });
  },

  onCanvasTouch(e) {
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!touch) return;
    const tx = touch.x !== undefined ? touch.x : touch.clientX;
    const ty = touch.y !== undefined ? touch.y : touch.clientY;

    if (this._hitBoxes) {
      for (let i = 0; i < this._hitBoxes.length; i++) {
        const b = this._hitBoxes[i];
        if (tx >= b.x - 8 && tx <= b.x + b.w + 8 && ty >= b.y - 8 && ty <= b.y + b.h + 8) {
          if (b.id === 'back') this.onBackTap();
          else if (b.id === 'pause') this.onTogglePause();
          else if (b.id === 'mute') this.onToggleMute();
          else if (b.id === 'surge') this.onSimSurge();
          else if (b.id === 'finish') this.onFinishSession();
          else if (b.id === 'reconnect') this._reconnectBle();
          return;
        }
      }
    }

    if (this._waitReason || this._resumeCountdown > 0) return;

    if (this.data.gameMode === 'slice') {
      this._triggerBoardSlash();
    } else if (this.data.gameMode === 'dino' && this._dinoY <= 2) {
      this._dinoVy = 15.0;
      sound.playSfx('dino_jump', 130);
    } else if (this.data.gameMode === 'inflate') {
      // 按住屏幕实时蓄力、松手跳投出手（兼顾触屏演示与轻点秒投）
      this._touchCharging = true;
      this._touchHoldTicks = 0;
      this._touchChargeDir = 1;
      this._touchChargeP = Math.max(0.12, this._pullNorm || 0.12);
    }
  },

  onCanvasTouchEnd() {
    if (this.data.gameMode !== 'inflate' || !this._touchCharging) return;
    this._touchCharging = false;
    if (this._waitReason || this._resumeCountdown > 0) return;
    // 轻点(<8帧)自动辅助空心甜点；长按蓄力则按松手时刻弧槽位置真实出手！
    const useP = this._touchHoldTicks < 8 ? (this._sweetSpotP || 0.56) : this._touchChargeP;
    this._fireBasketballWithPower(useP);
    this._touchChargeP = 0;
    this._touchHoldTicks = 0;
  },

  _fireBasketballWithPower(powerP) {
    const sweetP = this._sweetSpotP || 0.56;
    const w = this._width || 390;
    const h = this._height || 780;
    const groundY = h - 104;
    const sx = this._shooterX || Math.round(w * 0.24);
    const hoopX = this._hoopX || (w - 78);
    const hoopY = this._hoopY || Math.max(192, groundY - 212);
    // Sweet-spot magnetic assist: within ±0.085 green zone, blend 68% toward exact center
    let effP = powerP;
    if (Math.abs(effP - sweetP) <= 0.085) {
      effP = effP * 0.32 + sweetP * 0.68;
    }
    const speedScale = 0.54 + ((effP / Math.max(0.25, sweetP)) * 0.46);
    const vxUse = (this._vxExactSpot || 6.2) * speedScale;
    const vyUse = (this._vyExactSpot || -10.5) * speedScale;
    const startX = sx + 16;
    const startY = groundY - 82 - effP * 10;

    this._shooterJump = 16;
    this._followThroughTicks = 28;
    this._reloadCd = this._onFireTimer > 0 ? 16 : 10;
    this._balls = this._balls || [];
    this._balls.push({
      x: startX, y: startY, prevY: startY,
      vx: vxUse, vy: vyUse,
      rot: 0, age: 0,
      isMoney: (this._basketsInStage === 2) || (this._onFireTimer > 0),
      isBuzzer: (this._shotClock || 18) <= 3.2,
      isThreePt: this._spotIdx === 1,
      springBoosted: false, touchedRim: false, touchedBoard: false, hitGoldBank: false, scored: false, starBonus: false, trail: [],
    });
    this._pullPeak = 0;
    this._pullHoldFrames = 0;
    this._pullNorm = 0;
    this._sweetLockTicks = 0;
    this._inflateRelaxFrames = 0;
    this._sweetHapticDone = false;
    sound.playSfx('dino_jump', 100);
    this._emitBattleEvent('shoot', { txNorm: hoopX / w, tyNorm: hoopY / h, text: '对手跳投出手!' });
  },

  onCanvasTouchMove(e) {
    if (this.data.gameMode !== 'slice') return;
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    const tx = touch.x !== undefined ? touch.x : touch.clientX;
    const ty = touch.y !== undefined ? touch.y : touch.clientY;
    this._pushBladePoint(tx, ty);
  },

  _getSliceTier(combo) {
    if (combo >= 16) return { outer: 'rgba(192, 132, 252, ', mid: 'rgba(232, 121, 249, ', core: '#f5d0fe', label: '紫电雷切' };
    if (combo >= 10) return { outer: 'rgba(250, 204, 21, ', mid: 'rgba(253, 224, 71, ', core: '#fef9c3', label: '黄金居合' };
    if (combo >= 5) return { outer: 'rgba(56, 189, 248, ', mid: 'rgba(125, 211, 252, ', core: '#e0f2fe', label: '寒冰流光' };
    return { outer: 'rgba(226, 232, 240, ', mid: 'rgba(241, 245, 249, ', core: '#ffffff', label: '银锋初斩' };
  },

  _slashGoldenBoss() {
    const boss = this._sliceBoss;
    if (!boss || boss.hp <= 0) return false;
    const cx = this._width * 0.5;
    const cy = this._height * 0.48;
    boss.hp -= 1;
    boss.hitFlash = 7;
    boss.scale = 1.2;
    const ang = -0.75 + Math.random() * 1.5;
    boss.scars.push({ ang, ox: (Math.random() - 0.5) * 20, oy: (Math.random() - 0.5) * 20 });
    this._combo += 1;
    const hitPts = 25 + Math.min(20, this._combo * 2);
    this._score += hitPts;
    this._hitStopFrames = 2;
    this._shakeFrames = 8;
    sound.playSfx('slice', 60);
    sound.playSfx('star', 80);
    this._spawnSparkles(boss.x, boss.y, '#facc15', 16);
    this._ringsFx.push({ x: boss.x, y: boss.y, r: 16, maxR: 84, alpha: 0.9, color: '#fde047' });

    if (boss.hp <= 0) {
      this._score += 150;
      this._sliceFlash = 1.0;
      this._hitStopFrames = 3;
      this._shakeFrames = 14;
      sound.playSfx('inflate_ok', 95);
      this._spawnSparkles(boss.x, boss.y, '#fde047', 28);
      this._spawnFlyCoins(boss.x, boss.y, 8, 12);
      const prevDojo = this._sliceDojo || 0;
      this._sliceDojo = (prevDojo + 1) % SLICE_DOJOS.length;
      const nextDojo = SLICE_DOJOS[this._sliceDojo];
      if (prevDojo === SLICE_DOJOS.length - 1 && this._lives < (this._maxLives || 5)) {
        this._lives += 1;
        this._stageBannerText = `霸王斩破 +150 · 恢复1心 · ${nextDojo.name}`;
      } else {
        this._stageBannerText = `霸王斩破 +150 · 晋级${nextDojo.name}`;
      }
      this._stageBannerTimer = 150;
      this._floatTexts.push({ x: cx, y: cy - 48, text: '霸王巨果爆星 +150!', life: 1.4, color: '#fde047' });
      this._sliceBoss = null;
      this._sliceWaveCd = 42;
    } else {
      this._floatTexts.push({
        x: cx + (Math.random() - 0.5) * 32,
        y: cy - 46,
        text: `霸王连斩 ${boss.maxHp - boss.hp}/${boss.maxHp} +${hitPts}!`,
        life: 0.95,
        color: '#fde047',
      });
    }
    return true;
  },

  _triggerBoardSlash() {
    if (this._slashAnim) return;
    const cx = this._width * 0.5;
    const cy = this._height * 0.48;
    this._slashDir = -(this._slashDir || 1);
    this._slashAnim = { t: 0, dir: this._slashDir, tier: this._getSliceTier(this._combo) };
    sound.playSfx('slice', 55);

    // 1) Golden Mega-Pineapple Boss rush: every EMG clench delivers a heavy slash!
    if (this._sliceBoss && this._sliceBoss.y >= cy - 55) {
      this._slashGoldenBoss();
      return;
    }

    // 2) Evaluate ALL fruits inside the expanded chopping ring (supports 2x / 3x simultaneous multi-slash!)
    const hits = [];
    for (let i = this._fruits.length - 1; i >= 0; i--) {
      const f = this._fruits[i];
      const dist = Math.hypot(f.x - cx, f.y - cy);
      if (dist <= 94) {
        hits.push({ idx: i, f, dist });
      }
    }

    if (hits.length === 0) {
      this._floatTexts.push({ x: cx, y: cy - 30, text: '等飞果入圈再斩', life: 0.65, color: 'rgba(255,255,255,0.78)' });
      return;
    }

    // Bomb check first
    for (let k = 0; k < hits.length; k++) {
      if (hits[k].f.isBomb) {
        const b = hits[k].f;
        this._fruits.splice(hits[k].idx, 1);
        this._damagePlayer('误切铁炸弹');
        this._spawnSparkles(b.x, b.y, '#ef4444', 20);
        this._ringsFx.push({ x: b.x, y: b.y, r: 12, maxR: 76, alpha: 0.9, color: '#ef4444' });
        return;
      }
    }

    let totalPts = 0;
    let bestDist = 999;
    let hitFreeze = false;
    for (let k = 0; k < hits.length; k++) {
      const { idx, f, dist } = hits[k];
      this._fruits.splice(idx, 1);
      if (dist < bestDist) bestDist = dist;
      this._combo += 1;
      this._sliceCount = (this._sliceCount || 0) + 1;
      const perfect = dist <= 38;
      const basePts = perfect ? (f.ft.pts + 18) : (f.ft.pts + 6);
      totalPts += basePts + Math.min(25, this._combo * 2);
      if (f.ft.kind === 'freeze') {
        hitFreeze = true;
        this._freezeTimer = 240;
      }
      this._spawnSparkles(f.x, f.y, f.ft.flesh, perfect ? 16 : 11);
      this._juiceStains.push({ x: f.x, y: f.y, r: 22 + Math.random() * 14, color: f.ft.juice, alpha: 0.72 });
      if (this._juiceStains.length > 10) this._juiceStains.shift();
      this._halves.push(
        { x: f.x - 10, y: f.y, vx: -3.4 - Math.random() * 1.4, vy: -3.6 - Math.random() * 1.2, rot: f.rot - 0.25, vrot: -0.11, ft: f.ft, side: -1 },
        { x: f.x + 10, y: f.y, vx: 3.4 + Math.random() * 1.4, vy: -3.6 - Math.random() * 1.2, rot: f.rot + 0.25, vrot: 0.11, ft: f.ft, side: 1 }
      );
    }

    const multi = hits.length;
    if (multi >= 2) {
      const multiBonus = multi * 25;
      totalPts += multiBonus;
      this._hitStopFrames = 2;
      this._shakeFrames = 8;
      this._sliceFlash = 0.65;
      sound.playSfx('star', 85);
      this._spawnFlyCoins(cx, cy, multi + 2, 10);
      this._ringsFx.push({ x: cx, y: cy, r: 18, maxR: 96, alpha: 0.9, color: '#fde047' });
      this._floatTexts.push({ x: cx, y: cy - 42, text: `${multi}连斩暴击 +${totalPts}!`, life: 1.2, color: '#fde047' });
    } else if (hitFreeze) {
      sound.playSfx('star', 80);
      this._floatTexts.push({ x: cx, y: cy - 38, text: `寒冰慢放 +${totalPts}!`, life: 1.2, color: '#7dd3fc' });
    } else {
      const isPerf = bestDist <= 38;
      if (isPerf) {
        this._hitStopFrames = 2;
        this._ringsFx.push({ x: cx, y: cy, r: 14, maxR: 72, alpha: 0.85, color: '#4ade80' });
        this._spawnFlyCoins(cx, cy, 2, 8);
      }
      this._floatTexts.push({ x: cx, y: cy - 38, text: isPerf ? `PERFECT +${totalPts}!` : `GOOD +${totalPts}`, life: 1.0, color: isPerf ? '#fde047' : '#ffffff' });
    }
    this._score += totalPts;
  },

  _pushBladePoint(x, y) {
    const prev = this._bladeTrail.length > 0 ? this._bladeTrail[this._bladeTrail.length - 1] : null;
    this._bladeTrail.push({ x, y, life: 1 });
    if (this._bladeTrail.length > 16) this._bladeTrail.shift();
    const radius = this._inputMv >= Number(this.data.config.targetMinMv || 70) ? 50 : 36;
    if (prev) {
      const mx = (prev.x + x) * 0.5;
      const my = (prev.y + y) * 0.5;
      this._sliceFruitsNear(mx, my, radius);
    }
    this._sliceFruitsNear(x, y, radius);
  },

  _sliceFruitsNear(bx, by, hitRadius) {
    if (this._sliceBoss && !this._slashAnim && Math.hypot(this._sliceBoss.x - bx, this._sliceBoss.y - by) <= 72) {
      this._slashDir = -(this._slashDir || 1);
      this._slashAnim = { t: 0, dir: this._slashDir, tier: this._getSliceTier(this._combo) };
      this._slashGoldenBoss();
      return;
    }
    for (let i = this._fruits.length - 1; i >= 0; i--) {
      const f = this._fruits[i];
      if (Math.hypot(f.x - bx, f.y - by) <= f.r + hitRadius * 0.62) {
        if (f.isBomb) {
          if (this._lives <= 0 || this.data.showResult) return;
          this._combo = 0;
          this._lives = Math.max(0, this._lives - 1);
          this._shakeFrames = 16;
          this._alertAlpha = 0.85;
          sound.playError(this.data.config.alertVibrate !== false);
          this._spawnSparkles(f.x, f.y, '#facc15', 20);
          this._fruits.splice(i, 1);
          if (this._lives <= 0) {
            this._floatTexts.push({ x: this._width / 2, y: this._height * 0.42, text: '误切炸弹 · 生命耗尽!', life: 1.2, color: '#ff453a' });
            setTimeout(() => { if (!this._unloaded && !this.data.showResult) this.onFinishSession(); }, 420);
            return;
          }
          this._floatTexts.push({ x: f.x, y: f.y, text: '误切炸弹 -1心', life: 1.1, color: '#ff453a' });
          continue;
        }

        sound.playSfx('slice', 70);
        sound.playSfx('star', 95);
        this._combo += 1;
        this._blitzCount += 1;
        this._blitzWindow = 24;

        const powerMult = this._inputMv >= Number(this.data.config.targetMinMv || 70) ? 2 : 1;
        let pts = f.ft.pts * powerMult;
        if (this._blitzCount >= 3) {
          pts += 25;
          this._floatTexts.push({ x: f.x, y: f.y - 26, text: `${this._blitzCount}连斩 +${pts}!`, life: 1.1, color: '#fde047' });
        } else {
          this._floatTexts.push({ x: f.x, y: f.y - 12, text: powerMult === 2 ? `发力暴击 +${pts}!` : `+${pts}`, life: 0.95, color: '#ffffff' });
        }
        this._score += pts;

        if (f.ft.kind === 'freeze') {
          this._freezeTimer = 240;
          this._floatTexts.push({ x: this._width / 2, y: 156, text: '冰晶慢动作开启!', life: 1.2, color: '#7dd3fc' });
        } else if (f.ft.kind === 'frenzy') {
          this._frenzyTimer = 240;
          this._floatTexts.push({ x: this._width / 2, y: 156, text: '水果雨狂欢开启!', life: 1.2, color: '#fde047' });
        }

        this._juiceStains.push({ x: f.x, y: f.y, r: f.r * 1.25, color: f.ft.juice, alpha: 0.92 });
        if (this._juiceStains.length > 14) this._juiceStains.shift();

        this._halves.push(
          { x: f.x - 8, y: f.y, vx: -3.0 - Math.random() * 1.6, vy: f.vy * 0.35 - 1.6, rot: f.rot - 0.2, vrot: -0.09, ft: f.ft, side: 0 },
          { x: f.x + 8, y: f.y, vx: 3.0 + Math.random() * 1.6, vy: f.vy * 0.35 - 1.6, rot: f.rot + 0.2, vrot: 0.09, ft: f.ft, side: 1 }
        );
        this._spawnSparkles(f.x, f.y, f.ft.flesh, 14);
        this._fruits.splice(i, 1);
      }
    }
  },

  _mvToY(mv) {
    const maxMv = Math.max(10, Number(this.data.config.maxDisplayMv || 350));
    const padTop = (this.data.hudTopPx || 52) + 82;
    const padBot = 92;
    const usable = Math.max(180, this._height - padTop - padBot);
    const ratio = Math.max(0, Math.min(1, mv / maxMv));
    return this._height - padBot - ratio * usable;
  },

  _ribbonCenterMvAt(tSec) {
    const cfg = this.data.config;
    const work = Number(cfg.workSec || 5);
    const rest = Number(cfg.restSec || 5);
    const cycle = work + rest;
    const phase = ((tSec % cycle) + cycle) % cycle;
    const maxMv = Math.max(180, Number(cfg.maxDisplayMv || 350));
    const targetMid = Math.min(maxMv * 0.64, Math.max(maxMv * 0.46, (Number(cfg.targetMinMv || 30) + Number(cfg.warningThresholdMv || 180)) * 0.76));
    // 顺风滑翔休息高度保持在云海之上的舒适中低空（约 26% 高度），避免贴底遮挡
    const restMv = Math.max(78, maxMv * 0.25);
    const ramp = 0.8;
    if (phase < ramp) return restMv + (targetMid - restMv) * (0.5 - 0.5 * Math.cos((phase / ramp) * Math.PI));
    if (phase < work) return targetMid;
    if (phase < work + ramp) return targetMid + (restMv - targetMid) * (0.5 - 0.5 * Math.cos(((phase - work) / ramp) * Math.PI));
    return restMv;
  },

  _checkDualTrigger(now) {
    const cfg = this.data.config || {};
    const pf = this._personalForce;
    // 若已完成个人发力校准，直接基于真实 _rmsMv 与个人实测阈值判定，千人千面精准跟手！
    const mv = pf ? (this._rmsMv || 0) : (this._inputMv || 0);
    const rawTrig = Number(cfg.targetMinMv || 30);
    const trigMv = pf ? pf.trigMv : (this._isBleSession ? Math.min(rawTrig, 36) : rawTrig);
    const absRelMv = pf ? pf.relMv : Math.max(8, Math.min(trigMv - 8, Number(cfg.releaseThresholdMv || Math.round(trigMv * 0.58))));
    const minRise = pf ? Math.max(5, Math.min(12, Math.round(pf.peakMv * 0.25))) : 12;

    if (this._restFloor == null) {
      const initFloor = mv > 0 ? Math.min(mv, Math.max(25, trigMv * 1.4)) : 0;
      this._restFloor = initFloor;
      this._valleyMv = initFloor;
      this._flexPeak = initFloor;
    }

    // 1. 自适应静息底噪追踪：放松时快速下探，绑带微移导致底噪抬高时平稳跟随
    if (mv <= this._restFloor) {
      this._restFloor = this._restFloor * 0.8 + mv * 0.2;
    } else if (this._triggerArmed && mv - this._valleyMv < Math.max(5, minRise * 0.8)) {
      this._restFloor = this._restFloor * 0.975 + mv * 0.025;
    }

    // 2. 已触发状态：跌破个人释放线，或从握拳峰值回落 ≥45%（且下降 ≥ minRise*0.8），立即重新上膛
    if (!this._triggerArmed) {
      if (mv > this._flexPeak) this._flexPeak = mv;
      const span = Math.max(0, this._flexPeak - this._restFloor);
      const relDropTarget = this._restFloor + span * 0.55;
      const minDrop = Math.max(4, minRise * 0.75);
      const relaxedAbs = mv <= absRelMv;
      const relaxedRel = (this._flexPeak - mv >= minDrop) && (mv <= relDropTarget);

      if (relaxedAbs || relaxedRel) {
        this._relaxStreak = (this._relaxStreak || 0) + 1;
        if (this._relaxStreak >= 2) {
          this._triggerArmed = true;
          this._relaxStreak = 0;
          this._valleyMv = mv;
        }
      } else {
        this._relaxStreak = 0;
      }
      return false;
    }

    // 3. 待发状态：记录放松谷底，仅在向上握拳爬升 ≥ minRise 时触发
    if (mv < this._valleyMv) {
      this._valleyMv = mv;
    } else if (mv - this._valleyMv < Math.max(4, minRise * 0.65)) {
      this._valleyMv = this._valleyMv * 0.96 + mv * 0.04;
    }

    const dynamicTrig = pf
      ? Math.max(7, Math.max(this._restFloor + minRise, trigMv))
      : Math.max(16, Math.max(this._restFloor + 12, Math.min(trigMv, this._restFloor + 18)));
    const riseFromValley = mv - this._valleyMv;
    if (mv >= dynamicTrig && riseFromValley >= minRise && now - this._lastTriggerAt >= 180) {
      this._triggerArmed = false;
      this._relaxStreak = 0;
      this._flexPeak = mv;
      this._lastTriggerAt = now;
      return true;
    }
    return false;
  },

  _spawnFlyCoins(x, y, count = 4, ptsEach = 10) {
    const tx = (this._width || 375) - 76;
    const ty = (this.data.hudTopPx || 52) + 19;
    for (let i = 0; i < count; i++) {
      this._flyCoins.push({
        x: x + (Math.random() - 0.5) * 28,
        y: y + (Math.random() - 0.5) * 24,
        cx: (x + tx) * 0.5 + (Math.random() - 0.5) * 90,
        cy: Math.min(y, ty) - 40 - Math.random() * 50,
        tx,
        ty,
        t: -i * 0.06,
        pts: ptsEach,
      });
    }
  },

  _spawnBasketballStage(w, h, groundY) {
    this._towerWave += 1;
    this._basketsInStage = 0;
    const theme = (this._towerWave - 1) % 4;
    this._towerTheme = theme;
    const COURT_NAMES = ['阳光街球公园', '落日海滨球场', '霓虹街球夜场', '全明星总决赛馆'];
    this._stageBannerText = `第 ${this._towerWave} 关 · ${COURT_NAMES[theme]}`;
    this._stageBannerTimer = 84;
    this._hoopPhase = 0;
    this._hoopBaseX = w - 78;
    this._hoopBaseY = Math.max(192, groundY - 212);
    this._hoopX = this._hoopBaseX;
    this._hoopY = this._hoopBaseY;
    this._shotClockMax = Math.max(14, 20 - this._towerWave);
    this._shotClock = this._shotClockMax;

    // 3-Spot Court Rotation (0=罚球线中投, 1=三分远投, 2=禁区近投)
    const spots = [Math.round(w * 0.24), Math.round(w * 0.14), Math.round(w * 0.34)];
    this._spotIdx = (this._towerWave - 1) % 3;
    this._shooterTargetX = spots[this._spotIdx];
    if (!this._shooterX) this._shooterX = this._shooterTargetX;

    // Golden Backboard Bank Target lights up periodically from Wave 1+
    this._bankTargetTimer = 420;

    // High-Arc 2x Star & Kenney Spring Bounce Pad from Stage 2+
    const hasBlocker = theme === 3 || this._towerWave >= 4;
    if (this._towerWave >= 2) {
      this._skyOrb = { x: w * 0.50, baseY: this._hoopBaseY - 68, y: this._hoopBaseY - 68, phase: 0 };
      this._springPad = { x: Math.round(w * (hasBlocker ? 0.45 : 0.52)), y: groundY - 6, popTicks: 0 };
    } else {
      this._skyOrb = null;
      this._springPad = null;
    }

    if (this._towerWave >= 3) {
      const dir = Math.random() < 0.5 ? -1 : 1;
      this._wind = dir * Number((0.42 + Math.min(0.88, (this._towerWave - 2) * 0.16)).toFixed(1));
    } else {
      this._wind = 0;
    }

    // Stage 4 Kenney Mechanical Shot-Blocking Robot Defender
    if (hasBlocker) {
      this._blocker = {
        x: this._hoopBaseX - 36,
        baseY: groundY - 54,
        y: groundY - 54,
        jumpOffset: 0,
        r: 22,
        phase: 0,
        spd: 0.052,
      };
    } else {
      this._blocker = null;
    }
  },

  _spawnSparkles(x, y, color = '#ffb300', count = 10) {
    this._ringsFx.push({ x, y, r: 8, alpha: 0.9, color });
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 2.2 + Math.random() * 4.0;
      this._sparkles.push({ x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: 3 + Math.random() * 2.5, life: 1, color });
    }
  },

  _damagePlayer(msg) {
    if (this._lives <= 0 || this.data.showResult) return;
    const gcfg = this._getGameCfg();
    const protect = this.data.gameMode === 'dino' ? !gcfg.hazardDamage : (this.data.gameMode === 'slice' ? !gcfg.bombEnabled : false);
    if (protect) {
      this._floatTexts.push({ x: this._width / 2, y: this._height * 0.45, text: `${msg}（保护模式免扣心）`, life: 1, color: '#38bdf8' });
      return;
    }
    if (this._shield) {
      this._shield = false;
      sound.playSfx('inflate_ok', 120);
      this._floatTexts.push({ x: this._width / 2, y: this._height * 0.5, text: '护盾抵消伤害!', life: 1.1, color: '#38bdf8' });
      return;
    }
    this._combo = 0;
    this._lives = Math.max(0, this._lives - 1);
    this._shakeFrames = 12;
    sound.playError(this.data.config.alertVibrate !== false);
    this._inTargetFrames = Math.max(0, this._inTargetFrames - 25);
    if (this._lives <= 0) {
      this._floatTexts.push({ x: this._width / 2, y: this._height * 0.45, text: `${msg} · 生命耗尽!`, life: 1.25, color: '#ff453a' });
      setTimeout(() => { if (!this._unloaded && !this.data.showResult) this.onFinishSession(); }, 420);
    } else {
      this._floatTexts.push({ x: this._width / 2, y: this._height * 0.45, text: `${msg} -1心`, life: 1, color: '#ff453a' });
    }
  },

  _update() {
    this._syncReadiness();
    if (this._waitReason) {
      this._tick += 1;
      return;
    }
    if (this._resumeCountdown > 0) {
      this._tick += 1;
      this._resumeCountdown -= 1;
      const sec = Math.ceil(this._resumeCountdown / 60);
      if (sec > 0 && sec !== this._lastCdSec) {
        this._lastCdSec = sec;
        sound.playSfx('tap', 80);
      }
      if (this._resumeCountdown === 0) {
        sound.startBgm(this.data.gameMode);
        sound.playSfx('star', 80);
      }
      return;
    }

    const now = Date.now();
    this._elapsedSec += 1 / 60;
    this._scrollX += 2.8;
    this._tick += 1;
    this._totalFrames += 1;

    const w = this._width;
    const h = this._height;
    const cfg = this.data.config;
    const gcfg = this._getGameCfg();

    // Progressive endless time-based difficulty ramp per game (never auto-ends, gently escalates over time)
    const baseSpeed = gcfg.baseSpeedScale;
    const rampOn = gcfg.rampEnabled;
    const maxScale = gcfg.maxScale;
    const rampSec = gcfg.rampSec;
    const extraSec = Math.max(0, this._elapsedSec - rampSec);
    const endlessTail = Math.min(0.6, (extraSec / 60) * 0.08);
    const ramp = rampOn ? (1 + Math.min(1, this._elapsedSec / rampSec) * (maxScale - 1) + endlessTail) : 1.0;
    const diff = ramp * baseSpeed;
    this._diffScale = diff;
    const diffStage = Math.floor((ramp - 1) / 0.2);
    if (rampOn && diffStage > this._lastDiffStage && diffStage >= 1) {
      this._lastDiffStage = diffStage;
      this._floatTexts.push({
        x: w / 2,
        y: (this.data.hudTopPx || 52) + 92,
        text: `节奏加快 ${diff.toFixed(1)}x`,
        life: 1.25,
        color: '#fde047',
      });
    }

    // =================== 1. 雷电战机 2.0 (方案A常驻连射 + 握拳僚机暴走 + 多波次编队 + 破翼母舰Boss) ===================
    if (this.data.gameMode === 'raiden') {
      this._raidenBgY = ((this._raidenBgY || 0) + 1.8 * diff) % 256;
      for (let i = 0; i < this._spaceStars.length; i++) {
        const s = this._spaceStars[i];
        s.y += s.vy * (0.85 + 0.35 * diff);
        if (s.y > h) { s.y = 0; s.x = Math.random() * w; }
      }

      // 方案 A：肌电无级丝滑控制左右全宽走位（松手飞左路，握拳飞右路，个人峰值自适应满幅）
      const spanMv = Math.max(110, Number(cfg.warningThresholdMv || 180) * 0.92);
      const posRatio = Math.max(0, Math.min(1, this._inputMv / spanMv));
      const targetX = 40 + posRatio * (w - 80);
      const dx = (targetX - this._jetX) * 0.19;
      this._jetVx = dx;
      this._jetX += dx;
      const jy = h - 118;

      if (this._weaponTimer > 0) {
        this._weaponTimer -= 1;
        if (this._weaponTimer <= 0) this._weaponLv = 1;
      }
      if (this._wingTimer > 0) this._wingTimer -= 1;
      if (this._muzzleFlash > 0) this._muzzleFlash -= 1;
      if (this._empFlash > 0) this._empFlash = Math.max(0, this._empFlash - 0.05);

      const raidenTrig = this._personalForce ? Math.min(45, Number(cfg.targetMinMv || 30)) : Number(cfg.targetMinMv || 30);
      const overheated = this._zone === 'danger';
      const inEffective = !overheated && this._inputMv >= raidenTrig;
      const wingActive = !overheated && (inEffective || this._wingTimer > 0);

      // 浮游僚机 60fps 丝滑展开/收拢插值
      this._wingmanDeploy = Math.max(0, Math.min(1, (this._wingmanDeploy || 0) + (wingActive ? 0.11 : -0.07)));

      if (inEffective) {
        this._inTargetFrames += 1;
        this._overdrive = Math.min(100, (this._overdrive || 0) + 0.28);
      } else if (!overheated) {
        this._inTargetFrames += 0.55;
      }

      // 超载能量蓄满 100% → 自动释放全屏 EMP 电磁脉冲清弹 + 暴击冲击波！
      if ((this._overdrive || 0) >= 100 && !overheated) {
        this._overdrive = 0;
        this._empFlash = 1.0;
        this._shakeFrames = 14;
        sound.playSfx('inflate_ok', 100);
        sound.playSfx('boom', 80);
        this._ringsFx.push(
          { x: this._jetX, y: jy, r: 24, maxR: w * 1.15, alpha: 0.95, color: '#38bdf8' },
          { x: this._jetX, y: jy, r: 10, maxR: w * 0.85, alpha: 0.85, color: '#fde047' }
        );
        this._enemyBullets = [];
        this._floatTexts.push({ x: w * 0.5, y: h * 0.42, text: '超载 EMP 全屏清弹!', life: 1.25, color: '#38bdf8' });
        for (let ei = this._enemies.length - 1; ei >= 0; ei--) {
          const en = this._enemies[ei];
          en.hp -= 5;
          en.hitFlash = 5;
          if (en.hp <= 0) {
            this._score += 25;
            this._spawnSparkles(en.x, en.y, '#38bdf8', 10);
            this._spawnFlyCoins(en.x, en.y, 2, 10);
            this._enemies.splice(ei, 1);
          }
        }
        if (this._boss) {
          if (this._boss.hpL > 0) { this._boss.hpL = Math.max(0, this._boss.hpL - 5); this._boss.flashL = 6; }
          if (this._boss.hpR > 0) { this._boss.hpR = Math.max(0, this._boss.hpR - 5); this._boss.flashR = 6; }
          this._boss.hp = Math.max(1, this._boss.hp - 6);
          this._boss.flashCore = 6;
        }
      }

      // 方案 A 核心：全程常驻自动连射（松手在最左路也能全力打怪！握拳进入有效区射速翻倍+重炮+追踪导弹）
      if (overheated && this._tick % 5 === 0) {
        this._sparkles.push({ x: this._jetX + (Math.random() - 0.5) * 18, y: jy + 20, vx: (Math.random() - 0.5) * 1.2, vy: 1.8, r: 4.5, life: 0.55, color: '#ef4444' });
      }
      this._fireTick += 1;
      const fireInterval = overheated ? 16 : (inEffective ? 6 : 9);
      if (this._fireTick >= fireInterval) {
        this._fireTick = 0;
        this._muzzleFlash = 3;
        sound.playSfx('laser', inEffective ? 140 : 185);
        const hi = inEffective || this._weaponLv >= 2;
        const dmg = hi ? 1.6 : 1;
        this._bullets.push(
          { x: this._jetX - 14, y: jy - 26, vx: 0, vy: -13.2, hi, dmg },
          { x: this._jetX + 14, y: jy - 26, vx: 0, vy: -13.2, hi, dmg }
        );
        if (this._weaponLv >= 2) {
          this._bullets.push(
            { x: this._jetX - 6, y: jy - 28, vx: -2.4, vy: -12.5, hi: true, dmg: 1.3 },
            { x: this._jetX + 6, y: jy - 28, vx: 2.4, vy: -12.5, hi: true, dmg: 1.3 }
          );
        }
        // 双侧浮游僚机开火 + 周期性发射追踪微导弹
        if (this._wingmanDeploy > 0.65) {
          const wxOff = 42 * this._wingmanDeploy;
          this._bullets.push(
            { x: this._jetX - wxOff, y: jy - 6, vx: 0, vy: -12.6, hi: false, dmg: 0.9 },
            { x: this._jetX + wxOff, y: jy - 6, vx: 0, vy: -12.6, hi: false, dmg: 0.9 }
          );
          this._missileCd = ((this._missileCd || 0) + 1) % 4;
          if (this._missileCd === 0 && (this._enemies.length > 0 || this._boss)) {
            this._missiles.push(
              { x: this._jetX - wxOff, y: jy, vx: -1.8, vy: -6.5, age: 0 },
              { x: this._jetX + wxOff, y: jy, vx: 1.8, vy: -6.5, age: 0 }
            );
          }
        }
      }

      // 3D 飞星入账（击破敌机/母舰双翼弧线飞入右上角计分牌）
      for (let i = this._flyCoins.length - 1; i >= 0; i--) {
        const fc = this._flyCoins[i];
        fc.t += 0.052;
        if (fc.t >= 1) {
          this._score += fc.pts;
          sound.playSfx('star', 65);
          this._flyCoins.splice(i, 1);
        }
      }

      // Boss 登场红色预警灯带 → 三部位可破坏重装母舰（左翼炮塔 + 右翼炮塔 + 核心舰桥）
      if (!this._boss && !this._bossWarnTicks && this._elapsedSec >= this._nextBossSec) {
        this._bossWarnTicks = 78;
        sound.playSfx('tap', 80);
      }
      if (this._bossWarnTicks > 0) {
        this._bossWarnTicks -= 1;
        if (this._bossWarnTicks === 0) {
          const tier = 1 + (this._raidenSector || 0) * 0.28;
          const wingHp = Math.round(14 * tier);
          const coreHp = Math.round(28 * tier);
          this._boss = {
            x: w / 2,
            y: -60,
            targetY: (this.data.hudTopPx || 52) + 86,
            vx: 1.85,
            hp: coreHp,
            maxHp: coreHp,
            hpL: wingHp,
            maxHpL: wingHp,
            hpR: wingHp,
            maxHpR: wingHp,
            fireCd: 44,
            wingFireCd: 32,
            flashCore: 0,
            flashL: 0,
            flashR: 0,
          };
          this._laserHazard = null;
        }
      }

      if (this._boss) {
        const bs = this._boss;
        if (bs.flashCore > 0) bs.flashCore -= 1;
        if (bs.flashL > 0) bs.flashL -= 1;
        if (bs.flashR > 0) bs.flashR -= 1;
        if (bs.y < bs.targetY) {
          bs.y += (bs.targetY - bs.y) * 0.08 + 1.2;
        } else {
          const rage = (bs.hpL <= 0 && bs.hpR <= 0) ? 1.35 : 1.0;
          bs.x += bs.vx * diff * rage;
          if (bs.x < 84 || bs.x > w - 84) bs.vx *= -1;

          // 左右双翼旋转炮塔实时瞄准玩家发射
          bs.wingFireCd -= 1;
          if (bs.wingFireCd <= 0 && (bs.hpL > 0 || bs.hpR > 0)) {
            bs.wingFireCd = Math.max(26, Math.round(48 / diff));
            for (const [alive, wxOff] of [[bs.hpL > 0, -54], [bs.hpR > 0, 54]]) {
              if (!alive) continue;
              const tx = bs.x + wxOff, ty = bs.y + 18;
              const ang = Math.atan2(this._jetX - tx, jy - ty);
              const spdB = 4.2 * Math.min(1.35, diff);
              this._enemyBullets.push({ x: tx, y: ty, vx: Math.sin(ang) * spdB, vy: Math.cos(ang) * spdB });
            }
          }

          // 中央主舰扇形弹幕（双翼全破后进入狂暴五连扇射）
          bs.fireCd -= 1;
          if (bs.fireCd <= 0) {
            bs.fireCd = Math.max(30, Math.round(((bs.hpL <= 0 && bs.hpR <= 0) ? 44 : 62) / diff));
            const spread = (bs.hpL <= 0 && bs.hpR <= 0) ? [-2.8, -1.4, 0, 1.4, 2.8] : [-2.0, 0, 2.0];
            for (const vx of spread) {
              this._enemyBullets.push({ x: bs.x, y: bs.y + 38, vx: vx * (0.85 + 0.15 * diff), vy: 4.1 * diff });
            }
          }
        }
      } else if (!this._bossWarnTicks) {
        // 多样化波次编队生成器（V字突击队 / 斜切编队 / S型旋转飞碟 / 重装精英炮艇）
        this._spawnTick += 1;
        if (this._spawnTick >= Math.max(24, Math.round(48 / diff))) {
          this._spawnTick = 0;
          this._raidenWaveIdx = ((this._raidenWaveIdx || 0) + 1) % 5;
          const wType = this._raidenWaveIdx;
          if (wType === 0) {
            // V 字三机编队
            const cx = 74 + Math.random() * (w - 148);
            for (const [dxOff, dyOff] of [[0, 0], [-42, -32], [42, -32]]) {
              this._enemies.push({
                kind: 'scout', x: cx + dxOff, baseX: cx + dxOff, y: -28 + dyOff,
                vx: 0, vy: 2.75 * diff, hp: 2, maxHp: 2, r: 21, shootCd: 999, hitFlash: 0,
              });
            }
          } else if (wType === 1) {
            // 斜切突袭双机
            const fromLeft = Math.random() < 0.5;
            for (let k = 0; k < 2; k++) {
              const sx = fromLeft ? (46 + k * 34) : (w - 46 - k * 34);
              this._enemies.push({
                kind: 'scout', x: sx, baseX: sx, y: -26 - k * 36,
                vx: (fromLeft ? 1.15 : -1.15) * diff, vy: 2.85 * diff, hp: 2, maxHp: 2, r: 21, shootCd: 999, hitFlash: 0,
              });
            }
          } else if (wType === 2) {
            // 60fps 自旋飞碟猎手（横向 S 型巡航）
            const sx = 68 + Math.random() * (w - 136);
            this._enemies.push({
              kind: 'ufo', x: sx, baseX: sx, y: -32, phase: Math.random() * 6,
              vx: 0, vy: 2.25 * diff, hp: 3.2, maxHp: 3.2, r: 23, shootCd: Math.round(44 / diff), hitFlash: 0,
            });
          } else if (wType === 3) {
            // 黑曜重装精英炮艇（悬停瞄准 + 必掉武器/僚机/护盾胶囊）
            const sx = 64 + Math.random() * (w - 128);
            this._enemies.push({
              kind: 'elite', elite: true, x: sx, baseX: sx, y: -36,
              vx: 0, vy: 1.75 * diff, hp: 5, maxHp: 5, r: 27, shootCd: Math.max(24, Math.round(46 / diff)), hitFlash: 0,
            });
          } else {
            // 旋转太空陨石群
            for (let m = 0; m < 2; m++) {
              const big = m === 0;
              this._meteors.push({
                x: 48 + Math.random() * (w - 96),
                y: -38 - m * 45,
                vx: (Math.random() - 0.5) * 1.1,
                vy: (big ? 2.3 : 3.1) * diff,
                rot: Math.random() * 6,
                vrot: (Math.random() < 0.5 ? -1 : 1) * (big ? 0.045 : 0.08),
                big,
                hp: big ? 4.5 : 2,
                r: big ? 28 : 17,
                hitFlash: 0,
              });
            }
          }
        }

        // 纵向高能激光预警通道（逼迫玩家通过握拳/松手左右走位闪避！）
        this._hazardCd = (this._hazardCd || 180) - 1;
        if (!this._laserHazard && this._hazardCd <= 0 && this._elapsedSec > 6) {
          this._hazardCd = Math.max(170, Math.round(250 / diff));
          const laneX = Math.max(48, Math.min(w - 48, this._jetX));
          this._laserHazard = { x: laneX, w: 54, warnTicks: 64, fireTicks: 26, hit: false };
          sound.playSfx('tap', 70);
        }
      }

      if (this._laserHazard) {
        const lh = this._laserHazard;
        if (lh.warnTicks > 0) {
          lh.warnTicks -= 1;
          if (lh.warnTicks === 0) {
            sound.playSfx('laser', 100);
            this._shakeFrames = 6;
          }
        } else if (lh.fireTicks > 0) {
          lh.fireTicks -= 1;
          if (!lh.hit && Math.abs(this._jetX - lh.x) < (lh.w * 0.5 + 16)) {
            lh.hit = true;
            this._damagePlayer('高能激光命中');
          }
          if (lh.fireTicks <= 0) this._laserHazard = null;
        }
      }

      // 追踪微导弹更新（自动弧线追击最近目标并留尾烟）
      for (let i = this._missiles.length - 1; i >= 0; i--) {
        const m = this._missiles[i];
        m.age += 1;
        let tx = m.x, ty = -40, bestD = 9999;
        if (this._boss) {
          tx = this._boss.hpL > 0 ? this._boss.x - 54 : (this._boss.hpR > 0 ? this._boss.x + 54 : this._boss.x);
          ty = this._boss.y;
          bestD = 1;
        } else {
          for (let j = 0; j < this._enemies.length; j++) {
            const en = this._enemies[j];
            const d = Math.hypot(en.x - m.x, en.y - m.y);
            if (d < bestD) { bestD = d; tx = en.x; ty = en.y; }
          }
        }
        if (bestD < 9000) {
          const desired = Math.atan2(tx - m.x, ty - m.y);
          m.vx += (Math.sin(desired) * 8.5 - m.vx) * 0.16;
          m.vy += (Math.cos(desired) * 8.5 - m.vy) * 0.16;
        }
        m.x += m.vx;
        m.y += m.vy;
        if (m.age % 2 === 0) {
          this._sparkles.push({ x: m.x, y: m.y + 6, vx: 0, vy: 0.6, r: 2.6, life: 0.35, color: '#38bdf8' });
        }
        if (m.y < -30 || m.y > h + 30 || m.age > 95) {
          this._missiles.splice(i, 1);
          continue;
        }
        // 导弹转化为等效高爆子弹命中检测
        this._bullets.push({ x: m.x, y: m.y, vx: 0, vy: 0, hi: true, dmg: 1.8, fromMissile: i });
      }

      // 子弹 & 导弹命中判定（支持母舰左翼/右翼/核心三部位独立破甲！）
      const removeMissiles = new Set();
      for (let i = this._bullets.length - 1; i >= 0; i--) {
        const b = this._bullets[i];
        if (b.fromMissile === undefined) {
          b.x += b.vx;
          b.y += b.vy;
        }
        if (b.y < -24) { this._bullets.splice(i, 1); continue; }

        let consumed = false;
        if (this._boss && this._boss.y > 20) {
          const bs = this._boss;
          // 1) 左翼炮台命中
          if (bs.hpL > 0 && Math.hypot(b.x - (bs.x - 54), b.y - (bs.y + 6)) < 32) {
            bs.hpL -= b.dmg || 1;
            bs.flashL = 3;
            consumed = true;
            if (bs.hpL <= 0) {
              bs.hpL = 0;
              this._score += 90;
              this._shakeFrames = 10;
              sound.playSfx('boom', 85);
              this._ringsFx.push({ x: bs.x - 54, y: bs.y + 6, r: 10, maxR: 68, alpha: 0.9, color: '#fb7185' });
              this._spawnSparkles(bs.x - 54, bs.y + 6, '#fde047', 16);
              this._spawnFlyCoins(bs.x - 54, bs.y + 6, 5, 10);
              this._powerups.push({ x: bs.x - 50, y: bs.y + 12, kind: 'W' });
              this._floatTexts.push({ x: bs.x - 54, y: bs.y - 18, text: '左翼炮塔击破 +90!', life: 1.2, color: '#fde047' });
            }
          // 2) 右翼炮台命中
          } else if (bs.hpR > 0 && Math.hypot(b.x - (bs.x + 54), b.y - (bs.y + 6)) < 32) {
            bs.hpR -= b.dmg || 1;
            bs.flashR = 3;
            consumed = true;
            if (bs.hpR <= 0) {
              bs.hpR = 0;
              this._score += 90;
              this._shakeFrames = 10;
              sound.playSfx('boom', 85);
              this._ringsFx.push({ x: bs.x + 54, y: bs.y + 6, r: 10, maxR: 68, alpha: 0.9, color: '#fb7185' });
              this._spawnSparkles(bs.x + 54, bs.y + 6, '#fde047', 16);
              this._spawnFlyCoins(bs.x + 54, bs.y + 6, 5, 10);
              this._powerups.push({ x: bs.x + 50, y: bs.y + 12, kind: 'S' });
              this._floatTexts.push({ x: bs.x + 54, y: bs.y - 18, text: '右翼炮塔击破 +90!', life: 1.2, color: '#fde047' });
            }
          // 3) 中央核心舰桥命中（双翼未破时受装甲减伤 45%）
          } else if (Math.hypot(b.x - bs.x, b.y - bs.y) < 44) {
            const shieldMult = (bs.hpL > 0 || bs.hpR > 0) ? 0.55 : 1.15;
            bs.hp -= (b.dmg || 1) * shieldMult;
            bs.flashCore = 3;
            consumed = true;
            if (bs.hp <= 0) {
              sound.playSfx('boom', 60);
              sound.playSfx('inflate_ok', 100);
              this._score += 200;
              this._shakeFrames = 18;
              this._ringsFx.push(
                { x: bs.x, y: bs.y, r: 16, maxR: 135, alpha: 1.0, color: '#fde047' },
                { x: bs.x, y: bs.y, r: 8, maxR: 95, alpha: 0.9, color: '#38bdf8' }
              );
              this._spawnSparkles(bs.x, bs.y, '#fde047', 28);
              this._spawnFlyCoins(bs.x, bs.y, 8, 12);
              this._enemyBullets = [];
              const healed = this._lives < (this._maxLives || 5);
              if (healed) this._lives += 1;
              this._raidenSector = ((this._raidenSector || 0) + 1) % 4;
              const SEC_NAMES = ['蔚蓝猎户星域', '紫晶暗影星云', '赤炎陨石星带', '黄金母舰核心'];
              this._floatTexts.push({
                x: w * 0.5, y: bs.y,
                text: healed ? '母舰击毁 +200 · 恢复1心!' : '母舰击毁 +200!',
                life: 1.45, color: '#4ade80',
              });
              this._floatTexts.push({
                x: w * 0.5, y: bs.y + 32,
                text: `跃迁至 · ${SEC_NAMES[this._raidenSector]}`,
                life: 1.5, color: '#7dd3fc',
              });
              this._powerups.push({ x: bs.x, y: bs.y, kind: 'H' });
              this._boss = null;
              this._nextBossSec = this._elapsedSec + Math.max(16, gcfg.bossIntervalSec || 20);
            }
          }
        }

        if (!consumed) {
          for (let j = this._enemies.length - 1; j >= 0; j--) {
            const e = this._enemies[j];
            if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 10) {
              e.hp -= b.dmg || 1;
              e.hitFlash = 3;
              consumed = true;
              if (e.hp <= 0) {
                this._combo += 1;
                this._overdrive = Math.min(100, (this._overdrive || 0) + (e.elite ? 12 : 5));
                const pts = (e.elite ? 35 : (e.kind === 'ufo' ? 22 : 14)) + Math.min(24, this._combo * 2);
                this._score += pts;
                sound.playSfx('boom', 90);
                this._ringsFx.push({ x: e.x, y: e.y, r: 8, maxR: e.elite ? 52 : 34, alpha: 0.82, color: e.elite ? '#fb7185' : '#38bdf8' });
                this._spawnSparkles(e.x, e.y, e.elite ? '#fb7185' : '#38bdf8', e.elite ? 16 : 10);
                if (e.elite || this._combo % 3 === 0) {
                  this._spawnFlyCoins(e.x, e.y, e.elite ? 3 : 1, 10);
                }
                this._floatTexts.push({ x: e.x, y: e.y, text: `+${pts}`, life: 0.85, color: '#fde047' });
                if (e.elite || (e.kind === 'ufo' && Math.random() < 0.35)) {
                  const roll = Math.random();
                  const kind = roll < 0.4 ? 'S' : (roll < 0.72 ? 'W' : 'H');
                  this._powerups.push({ x: e.x, y: e.y, kind });
                }
                this._enemies.splice(j, 1);
              }
              break;
            }
          }
        }

        if (!consumed) {
          for (let k = this._meteors.length - 1; k >= 0; k--) {
            const mt = this._meteors[k];
            if (Math.hypot(b.x - mt.x, b.y - mt.y) < mt.r + 8) {
              mt.hp -= b.dmg || 1;
              mt.hitFlash = 3;
              consumed = true;
              if (mt.hp <= 0) {
                this._score += mt.big ? 24 : 12;
                sound.playSfx('boom', 85);
                this._spawnSparkles(mt.x, mt.y, '#f59e0b', 12);
                this._meteors.splice(k, 1);
              }
              break;
            }
          }
        }

        if (b.fromMissile !== undefined) {
          if (consumed) removeMissiles.add(b.fromMissile);
          this._bullets.splice(i, 1);
        } else if (consumed) {
          this._bullets.splice(i, 1);
        }
      }
      if (removeMissiles.size > 0) {
        this._missiles = this._missiles.filter((_, idx) => !removeMissiles.has(idx));
      }

      // 敌机运动与碰撞
      for (let i = this._enemies.length - 1; i >= 0; i--) {
        const e = this._enemies[i];
        if (e.hitFlash > 0) e.hitFlash -= 1;
        e.y += e.vy;
        if (e.kind === 'ufo') {
          e.phase = (e.phase || 0) + 0.065;
          e.x = Math.max(38, Math.min(w - 38, e.baseX + Math.sin(e.phase) * 64));
        } else {
          e.x += e.vx || 0;
          if (e.x < 36 || e.x > w - 36) e.vx = -(e.vx || 0);
        }
        e.shootCd -= 1;
        if (e.shootCd === 0) {
          if (e.elite) {
            e.shootCd = Math.max(38, Math.round(64 / diff));
            for (const vx of [-1.2, 0, 1.2]) {
              this._enemyBullets.push({ x: e.x, y: e.y + 22, vx, vy: 4.3 * Math.min(1.3, diff) });
            }
          } else {
            this._enemyBullets.push({ x: e.x, y: e.y + 20, vx: 0, vy: 4.4 });
          }
        }
        if (Math.hypot(e.x - this._jetX, e.y - jy) < e.r + 22) {
          this._enemies.splice(i, 1);
          this._damagePlayer('敌机碰撞');
        } else if (e.y > h + 48) {
          this._enemies.splice(i, 1);
        }
      }

      // 旋转太空陨石运动与碰撞
      for (let i = this._meteors.length - 1; i >= 0; i--) {
        const mt = this._meteors[i];
        if (mt.hitFlash > 0) mt.hitFlash -= 1;
        mt.x += mt.vx;
        mt.y += mt.vy;
        mt.rot += mt.vrot;
        if (Math.hypot(mt.x - this._jetX, mt.y - jy) < mt.r + 20) {
          this._meteors.splice(i, 1);
          this._damagePlayer('撞击太空陨石');
        } else if (mt.y > h + 50) {
          this._meteors.splice(i, 1);
        }
      }

      for (let i = this._enemyBullets.length - 1; i >= 0; i--) {
        const eb = this._enemyBullets[i];
        eb.x += eb.vx; eb.y += eb.vy;
        if (Math.hypot(eb.x - this._jetX, eb.y - jy) < 20) {
          this._enemyBullets.splice(i, 1);
          this._damagePlayer('敌弹命中');
        } else if (eb.y > h + 24 || eb.x < -20 || eb.x > w + 20) {
          this._enemyBullets.splice(i, 1);
        }
      }

      // 强化胶囊（握拳有效区自动开启 150px 磁吸力场！）
      for (let i = this._powerups.length - 1; i >= 0; i--) {
        const p = this._powerups[i];
        const dist = Math.hypot(p.x - this._jetX, p.y - jy);
        if (inEffective && dist < 160) {
          p.x += (this._jetX - p.x) * 0.14;
          p.y += (jy - p.y) * 0.14;
        } else {
          p.y += 2.3;
        }
        if (dist < 36) {
          sound.playSfx('inflate_ok', 100);
          if (p.kind === 'S') {
            this._weaponLv = 2;
            this._weaponTimer = 540;
            this._floatTexts.push({ x: p.x, y: p.y, text: '高能散弹主炮!', life: 1.1, color: '#fde047' });
          } else if (p.kind === 'W') {
            this._wingTimer = 600;
            this._overdrive = Math.min(100, (this._overdrive || 0) + 25);
            this._floatTexts.push({ x: p.x, y: p.y, text: '双浮游僚机就位!', life: 1.1, color: '#4ade80' });
          } else {
            this._shield = true;
            this._floatTexts.push({ x: p.x, y: p.y, text: '曲面能量护盾!', life: 1.1, color: '#38bdf8' });
          }
          this._powerups.splice(i, 1);
        } else if (p.y > h + 24) {
          this._powerups.splice(i, 1);
        }
      }

    // =================== 2. 快跑小恐龙 2.0 (16帧60fps开源动画 + 轻重大小跳 + 弹簧云桥 + 5连狂热撞飞) ===================
    } else if (this.data.gameMode === 'dino') {
      const feverOn = this._dashTimer > 0;
      const spd = (feverOn ? 8.2 : 4.8) * diff;
      if (this._magnetTimer > 0) this._magnetTimer -= 1;
      if (this._dashTimer > 0) this._dashTimer -= 1;
      if (this._dinoHurtFrames > 0) this._dinoHurtFrames -= 1;
      if (this._dinoRoarFrames > 0) this._dinoRoarFrames -= 1;
      if (this._dinoRearmFlash > 0) this._dinoRearmFlash = Math.max(0, this._dinoRearmFlash - 0.06);
      if (Math.abs(this._dinoSquash || 0) > 0.005) this._dinoSquash *= 0.82;
      else this._dinoSquash = 0;

      // Advance 60fps 8-frame running stride cadence proportional to track speed
      this._dinoAnimTick = (this._dinoAnimTick || 0) + (feverOn ? 0.34 : 0.24) * Math.min(1.45, diff);
      this._dinoDistPx = (this._dinoDistPx || 0) + spd;
      const distM = Math.floor(this._dinoDistPx / 28);
      if (distM >= (this._dinoNextSignM || 100)) {
        const mark = this._dinoNextSignM || 100;
        this._dinoSigns.push({ x: w + 36, label: `${mark}m`, passed: false });
        this._dinoNextSignM = mark + 100;
      }

      if (this._zone !== 'danger') {
        this._inTargetFrames += 1;
        this._cruiseScoreTick += 1;
        if (this._cruiseScoreTick >= 24) { this._cruiseScoreTick = 0; this._score += 2; }
      }

      const dinoX = w * 0.25;
      const groundY = h - 186;

      // Detect active Sky-Platform underneath Dino so player can run relaxed across the cloud bridge!
      let supportAlt = 0;
      for (let i = 0; i < this._dinoPlatforms.length; i++) {
        const pl = this._dinoPlatforms[i];
        if (dinoX + 16 >= pl.x && dinoX - 18 <= pl.x + pl.w) {
          if (this._dinoY >= pl.alt - 14) {
            supportAlt = Math.max(supportAlt, pl.alt);
          }
        }
      }

      const prevArmed = this._dinoPrevArmed !== false;
      const fired = this._checkDualTrigger(now);
      if (this._triggerArmed && !prevArmed) {
        this._dinoRearmFlash = 1.0; // Crisp green pulse under Dino's feet when re-armed!
      }
      this._dinoPrevArmed = this._triggerArmed;

      if (fired) {
        this._jumpBufferFrames = 12; // 200ms jump buffer
      }
      if (this._jumpBufferFrames > 0) this._jumpBufferFrames -= 1;

      const onSurface = Math.abs(this._dinoY - supportAlt) <= 3 && this._dinoVy <= 0;
      if (this._jumpBufferFrames > 0 && onSurface) {
        this._jumpBufferFrames = 0;
        this._dinoVy = 11.2; // Crisp 80px light-squeeze short jump (fast 0.45s landing for rapid rhythm!)
        this._dinoHoldBoost = 11; // Holding/squeezing harder boosts up to ~150px Super High-Jump!
        this._dinoBoostTicks = 0;
        this._dinoSuperJump = false;
        this._dinoSquash = -0.24; // Upward launch stretch
        sound.playSfx('dino_jump', 120);
        for (let d = 0; d < 5; d++) {
          this._sparkles.push({
            x: dinoX - 10 + (Math.random() - 0.5) * 20,
            y: groundY - supportAlt - 2,
            vx: -1.8 - Math.random() * 2.2,
            vy: -0.8 - Math.random() * 1.8,
            r: 3.5 + Math.random() * 2.5,
            life: 0.6,
            color: 'rgba(254, 243, 199, 0.9)',
          });
        }
        this._emitBattleEvent('jump');
      }

      // Variable-Height sEMG Jump: holding/squeezing harder during takeoff boosts jump apex by +85%!
      if (this._dinoHoldBoost > 0 && this._dinoVy > 1.5 && this._zone !== 'danger') {
        this._dinoHoldBoost -= 1;
        const pf = this._personalForce;
        const strongNeed = pf
          ? Math.max(10, pf.peakMv * 0.68)
          : Math.max(22, Math.min(48, Number(cfg.targetMinMv || 30) * 1.25));
        const curMv = pf ? (this._rmsMv || 0) : (this._inputMv || 0);
        if (curMv >= strongNeed) {
          this._dinoVy += 0.54;
          this._dinoBoostTicks = (this._dinoBoostTicks || 0) + 1;
          if (this._dinoBoostTicks === 5 && !this._dinoSuperJump) {
            this._dinoSuperJump = true;
            this._ringsFx.push({ x: dinoX, y: groundY - this._dinoY + 4, r: 12, vr: 2.6, alpha: 0.85, color: '#38bdf8' });
            this._floatTexts.push({ x: dinoX + 8, y: groundY - this._dinoY - 76, text: '超级高跳!', life: 0.75, color: '#7dd3fc' });
          }
        }
      }

      const prevY = this._dinoY;
      this._dinoY += this._dinoVy;
      if (this._dinoY > supportAlt) {
        this._dinoVy -= 0.78;
        // Landing smoothly onto elevated Sky-Platform or main desert track
        if (this._dinoVy < 0 && prevY >= supportAlt && this._dinoY <= supportAlt) {
          const impact = Math.abs(this._dinoVy);
          this._dinoY = supportAlt;
          this._dinoVy = 0;
          this._dinoHoldBoost = 0;
          this._dinoSuperJump = false;
          if (impact > 4) {
            this._dinoSquash = Math.min(0.28, impact * 0.018);
            for (let d = 0; d < 4; d++) {
              this._sparkles.push({
                x: dinoX + (d < 2 ? -14 : 12),
                y: groundY - supportAlt - 2,
                vx: (d < 2 ? -1 : 1) * (1.2 + Math.random() * 1.8),
                vy: -0.6 - Math.random() * 1.2,
                r: 3 + Math.random() * 2,
                life: 0.48,
                color: 'rgba(253, 230, 138, 0.85)',
              });
            }
          }
        }
      } else {
        this._dinoY = supportAlt;
        this._dinoVy = 0;
        this._dinoSuperJump = false;
      }

      // Record motion afterimage ghosts during Fever Rampage or Super/Spring Jump!
      if ((feverOn || this._dinoSuperJump) && this._tick % 3 === 0) {
        this._dinoGhosts.push({
          x: dinoX,
          y: groundY - this._dinoY,
          frame: this._dinoY > supportAlt + 3 ? 11 : (Math.floor(this._dinoAnimTick) % 8),
          alpha: feverOn ? 0.46 : 0.34,
          gold: feverOn,
        });
        if (this._dinoGhosts.length > 6) this._dinoGhosts.shift();
      }
      for (let i = this._dinoGhosts.length - 1; i >= 0; i--) {
        this._dinoGhosts[i].x -= spd * 0.65;
        this._dinoGhosts[i].alpha -= 0.045;
        if (this._dinoGhosts[i].alpha <= 0) this._dinoGhosts.splice(i, 1);
      }

      // Spawn 4 Varied Boutique Stage Patterns (Cactus Parabola / High-Jump Twin+Saw+Gem / Relax Under Flyer / Spring Sky-Bridge!)
      this._spawnTick += 1;
      const spawnGap = Math.max(46, Math.round(82 / Math.min(1.45, diff)));
      if (this._spawnTick >= spawnGap) {
        this._spawnTick = 0;
        this._dinoSpawnCount = (this._dinoSpawnCount || 0) + 1;

        // Every 4th pattern: Bouncing Kenney Springboard + Elevated Sky-Bridge Relaxation Bonus Stage!
        if (this._dinoSpawnCount % 4 === 0) {
          const sx = w + 44;
          const bridgeAlt = 154;
          const tiles = 6;
          const tileW = 46;
          const bx = sx + 118;
          this._dinoSprings.push({ x: sx, w: 40, h: 32, sprung: false, anim: 0 });
          this._dinoPlatforms.push({ x: bx, w: tiles * tileW, alt: bridgeAlt, tiles, tileW });
          // Glittering Sky Ribbon of Gold Stars & Blue Diamonds along the bridge (100% hazard-free muscle rest!)
          for (let k = 0; k < tiles; k++) {
            const isGem = (k === 2 || k === tiles - 1);
            this._coins.push({
              x: bx + 22 + k * tileW,
              y: groundY - bridgeAlt - 30,
              kind: isGem ? 'gem' : 'coin',
              seq: k,
            });
          }
          // Slightly delay next spawn so Sky-Bridge finishes cleanly
          this._spawnTick = -34;
        } else {
          const roll = Math.random();
          if (roll < Math.min(0.36, gcfg.birdRate + 0.06)) {
            // Pattern C: Mid-Air Swooping Pterodactyl OR Flapping Kenney Bee -> Stay Relaxed & Run Underneath!
            const isBee = Math.random() < 0.48;
            this._obstacles.push({
              x: w + 46,
              kind: isBee ? 'bee' : 'ptero',
              isBird: true,
              w: isBee ? 46 : 52,
              h: 36,
              alt: 96 + Math.random() * 16,
              passed: false,
              hit: false,
            });
            for (let k = 0; k < 4; k++) {
              this._coins.push({ x: w + 30 + k * 34, y: groundY - 24, kind: 'coin', seq: k });
            }
          } else if (roll < 0.68) {
            // Pattern A: Single Cactus or Rock + Ideal Jump-Parabola 5-Star Arc!
            const isRock = Math.random() < 0.32;
            const obX = w + 64;
            this._obstacles.push({
              x: obX,
              kind: isRock ? 'rock' : 'cactus',
              isBird: false,
              w: isRock ? 42 : 36,
              h: isRock ? 40 : 54,
              alt: 0,
              passed: false,
              hit: false,
            });
            for (let k = 0; k < 5; k++) {
              const arcT = k / 4;
              const arcH = 26 + Math.sin(arcT * Math.PI) * 82;
              this._coins.push({ x: obX - 52 + k * 32, y: groundY - arcH, kind: 'coin', seq: k });
            }
          } else {
            // Pattern B: High-Jump Challenge (Twin Cactus Cluster OR 60fps Spinning Buzzsaw) + High-Apex Blue Gem / Powerup!
            const isSaw = this._dinoSpawnCount >= 3 && Math.random() < 0.45;
            const obX = w + 64;
            this._obstacles.push({
              x: obX,
              kind: isSaw ? 'saw' : 'twin_cactus',
              isBird: false,
              w: isSaw ? 46 : 56,
              h: isSaw ? 46 : 64,
              alt: 0,
              passed: false,
              hit: false,
            });
            const pRoll = Math.random();
            if (pRoll < 0.28) {
              this._coins.push({ x: obX + 18, y: groundY - 128, kind: pRoll < 0.15 ? 'magnet' : 'dash' });
            } else {
              this._coins.push({ x: obX - 38, y: groundY - 86, kind: 'coin', seq: 0 });
              this._coins.push({ x: obX + 14, y: groundY - 138, kind: 'gem', seq: 2 });
              this._coins.push({ x: obX + 66, y: groundY - 86, kind: 'coin', seq: 4 });
            }
          }
        }
      }

      // Update Milestone Signposts
      for (let i = this._dinoSigns.length - 1; i >= 0; i--) {
        const sg = this._dinoSigns[i];
        sg.x -= spd;
        if (!sg.passed && sg.x < dinoX) {
          sg.passed = true;
          this._score += 30;
          sound.playSfx('star', 70);
          this._floatTexts.push({ x: dinoX + 16, y: groundY - this._dinoY - 88, text: `里程碑 ${sg.label} +30!`, life: 1.05, color: '#fde047' });
        }
        if (sg.x < -60) this._dinoSigns.splice(i, 1);
      }

      // Update Floating Sky-Platforms
      for (let i = this._dinoPlatforms.length - 1; i >= 0; i--) {
        const pl = this._dinoPlatforms[i];
        pl.x -= spd;
        if (pl.x + pl.w < -40) this._dinoPlatforms.splice(i, 1);
      }

      // Update Bouncing Kenney Springboards
      for (let i = this._dinoSprings.length - 1; i >= 0; i--) {
        const sp = this._dinoSprings[i];
        sp.x -= spd;
        if (sp.anim > 0) sp.anim = Math.max(0, sp.anim - 0.08);
        if (!sp.sprung && Math.abs(dinoX - (sp.x + sp.w * 0.5)) < 28 && this._dinoY < 42) {
          sp.sprung = true;
          sp.anim = 1;
          this._dinoVy = 20.6;
          this._dinoHoldBoost = 0;
          this._dinoSuperJump = true;
          this._dinoSquash = -0.3;
          sound.playSfx('inflate_ok', 100);
          this._ringsFx.push({ x: sp.x + 20, y: groundY - 10, r: 10, vr: 3.2, alpha: 0.95, color: '#fb923c' });
          this._floatTexts.push({ x: dinoX + 24, y: groundY - 90, text: '弹簧飞天 · 松手漫步!', life: 1.15, color: '#fde047' });
        }
        if (sp.x < -60) this._dinoSprings.splice(i, 1);
      }

      // Helper to charge 5-step Golden Fever Rampage
      const addFeverCharge = () => {
        if (this._dashTimer > 0) return;
        this._dinoFever = Math.min(5, (this._dinoFever || 0) + 1);
        if (this._dinoFever >= 5) {
          this._dinoFever = 0;
          this._dashTimer = 270; // 4.5s Golden Invincible Rampage!
          this._shakeFrames = 10;
          sound.playSfx('inflate_ok', 100);
          this._ringsFx.push({ x: dinoX, y: groundY - this._dinoY - 34, r: 16, vr: 4.5, alpha: 1.0, color: '#facc15' });
          this._floatTexts.push({ x: w * 0.5, y: h * 0.34, text: '5连满槽 · 金身狂热暴走!', life: 1.35, color: '#fde047' });
        }
      };

      // Update Obstacles & Fever Smashing Physics
      for (let i = this._obstacles.length - 1; i >= 0; i--) {
        const ob = this._obstacles[i];
        ob.x -= ob.isBird ? spd * 1.24 : spd;
        if (!ob.passed && ob.x + ob.w < dinoX - 16) {
          ob.passed = true;
          if (!ob.hit) {
            this._combo += 1;
            const bonus = ob.isBird ? 25 : 20;
            this._score += bonus;
            sound.playSfx('star', 85);
            addFeverCharge();
            this._floatTexts.push({
              x: dinoX + 10,
              y: groundY - 86 - this._dinoY,
              text: ob.isBird ? `稳控放松 +${bonus}` : `完美跃过 +${bonus}`,
              life: 0.85,
              color: ob.isBird ? '#6ee7b7' : '#fde047',
            });
          }
        }
        if (!ob.hit && dinoX + 18 > ob.x + 6 && dinoX - 16 < ob.x + ob.w - 4) {
          const hitLow = !ob.isBird && this._dinoY < ob.h - 14;
          const hitHigh = ob.isBird && this._dinoY > ob.alt - 46 && this._dinoY < ob.alt + 28;
          if (hitLow || hitHigh) {
            ob.hit = true;
            if (this._dashTimer > 0) {
              // FEVER SMASH: 3D T-Rex roars and knocks obstacle spinning through the sky + 3D flying gold stars!
              this._score += 45;
              this._combo += 1;
              this._shakeFrames = 7;
              this._dinoRoarFrames = 16;
              sound.playSfx('boom', 85);
              this._spawnSparkles(ob.x + ob.w * 0.5, groundY - (ob.isBird ? ob.alt : 30), '#fde047', 16);
              this._spawnFlyCoins(ob.x + ob.w * 0.5, groundY - (ob.isBird ? ob.alt : 34), 3, 10);
              this._floatTexts.push({ x: ob.x, y: groundY - 76 - this._dinoY, text: '狂热撞飞 +45!', life: 0.95, color: '#fde047' });
              this._dinoSmashed.push({
                x: ob.x,
                y: groundY - (ob.isBird ? ob.alt : ob.h * 0.5),
                vx: 8.5 + Math.random() * 4,
                vy: -9.5 - Math.random() * 3.5,
                rot: 0,
                vrot: 0.28 + Math.random() * 0.15,
                kind: ob.kind,
              });
              this._obstacles.splice(i, 1);
              continue;
            } else {
              this._dinoFever = 0;
              this._dinoHurtFrames = 26;
              const msgMap = {
                bee: '误跳碰飞蜂',
                ptero: '误跳碰翼龙',
                saw: '擦碰齿轮锯',
                rock: '绊到岩石',
                twin_cactus: '碰到高仙人掌',
              };
              this._damagePlayer(msgMap[ob.kind] || '碰到仙人掌');
            }
          }
        }
        if (ob.x < -80) this._obstacles.splice(i, 1);
      }

      // Update Smashed Flying Obstacles
      for (let i = this._dinoSmashed.length - 1; i >= 0; i--) {
        const sm = this._dinoSmashed[i];
        sm.x += sm.vx;
        sm.y += sm.vy;
        sm.vy += 0.45;
        sm.rot += sm.vrot;
        if (sm.x > w + 80 || sm.y > h + 80) this._dinoSmashed.splice(i, 1);
      }

      // Update Flying 3D Gold Star Coins curving into top-right Score Plaque!
      for (let i = this._flyCoins.length - 1; i >= 0; i--) {
        const fc = this._flyCoins[i];
        fc.t += 0.05;
        if (fc.t >= 1) {
          this._score += fc.pts;
          sound.playSfx('star', 60);
          this._flyCoins.splice(i, 1);
        }
      }

      // Update Coins, Sparkling Blue Gems & Powerups
      for (let i = this._coins.length - 1; i >= 0; i--) {
        const c = this._coins[i];
        const pullable = (c.kind === 'coin' || c.kind === 'gem');
        if ((this._magnetTimer > 0 || feverOn) && pullable && c.x < w * 0.92 && Math.hypot(c.x - dinoX, c.y - (groundY - 36 - this._dinoY)) < (this._magnetTimer > 0 ? 240 : 135)) {
          c.x += (dinoX - c.x) * 0.24;
          c.y += (groundY - 36 - this._dinoY - c.y) * 0.24;
        } else {
          c.x -= spd;
        }
        if (Math.hypot(c.x - dinoX, c.y - (groundY - 36 - this._dinoY)) < 38) {
          if (c.kind === 'magnet') {
            this._magnetTimer = 380;
            sound.playSfx('inflate_ok', 100);
            this._floatTexts.push({ x: c.x, y: c.y - 12, text: '磁铁吸星开启!', life: 1.1, color: '#38bdf8' });
          } else if (c.kind === 'dash') {
            this._dashTimer = 260;
            this._shakeFrames = 6;
            sound.playSfx('inflate_ok', 100);
            this._floatTexts.push({ x: c.x, y: c.y - 12, text: '金身无敌冲刺!', life: 1.1, color: '#fde047' });
          } else if (c.kind === 'gem') {
            this._score += 35;
            addFeverCharge();
            sound.playSfx('inflate_ok', 90);
            this._spawnSparkles(c.x, c.y, '#38bdf8', 12);
            this._spawnFlyCoins(c.x, c.y, 2, 10);
            this._floatTexts.push({ x: c.x, y: c.y - 14, text: '高空蓝钻 +35!', life: 0.9, color: '#7dd3fc' });
          } else {
            this._score += 10;
            sound.playSfx('star', 55);
            this._spawnSparkles(c.x, c.y, '#fde047', 6);
          }
          this._coins.splice(i, 1);
        } else if (c.x < -50) {
          this._coins.splice(i, 1);
        }
      }

    // =================== 3. 晴空热气球 2.0 (方案A热力阻尼稳控 + 顺风滑翔休息段 + 彩虹三环暴走 + 暖流宝箱 + 童话浮岛) ===================
    } else if (this.data.gameMode === 'cruise') {
      const bx = w * 0.25;
      if (this._boostTimer > 0) this._boostTimer -= 1;
      if (this._rainbowTimer > 0) this._rainbowTimer -= 1;
      const rainbowOn = (this._rainbowTimer || 0) > 0;
      const spdMult = (rainbowOn ? 1.65 : (this._boostTimer > 0 ? 1.42 : 1.0)) * diff;
      const pxPerSec = 2.6 * 60;
      this._cruiseDist = (this._cruiseDist || 0) + 2.6 * spdMult;

      // 处方节律感知：workSec(发力巡航期) vs restSec(顺风滑翔休息期)
      const workSec = Number(cfg.workSec || 5);
      const restSec = Number(cfg.restSec || 5);
      const cycle = Math.max(4, workSec + restSec);
      const phaseNow = ((this._elapsedSec % cycle) + cycle) % cycle;
      const isRestGlide = phaseNow >= workSec;
      this._isRestGlide = isRestGlide;

      const cMv = this._ribbonCenterMvAt(this._elapsedSec);
      const guideY = this._mvToY(cMv);
      const dangerY = this._mvToY(cfg.dangerThresholdMv);

      // 方案 A 核心：热力储层阻尼滤波（消除肌电细微抖动）+ 顺风滑翔期免掉高自动托举！
      let effectiveMv = this._inputMv || 0;
      if (isRestGlide || rainbowOn) {
        // 顺风滑翔休息段 / 彩虹冲刺：松手 0mV 也能乘着顺风气流稳稳托举在星轨高度，完全不掉高度；若主动握拳仍可向上摘高空宝箱
        effectiveMv = Math.max(cMv, effectiveMv);
      }
      this._balloonHeat = (this._balloonHeat || 0) * 0.88 + effectiveMv * 0.12;
      let desiredY = this._mvToY(this._balloonHeat);

      // 上升暖流柱额外热浮力托举
      for (let u = 0; u < (this._updrafts || []).length; u++) {
        const up = this._updrafts[u];
        if (Math.abs(bx - up.x) < up.w * 0.52) {
          desiredY = Math.min(desiredY, up.chestY + 12);
        }
      }

      // 航道柔和微吸附（靠近星轨中心 ±48px 时轻柔稳高，降低患者定力焦虑）
      if (Math.abs(desiredY - guideY) < 48 && this._zone !== 'danger') {
        desiredY = desiredY * 0.72 + guideY * 0.28;
      }

      // 超安全红线保护：顶部黄铜泄压阀自动排气缓降，引导患者放松
      if (this._zone === 'danger') {
        desiredY = Math.max(desiredY, dangerY + 34);
        if (this._tick % 5 === 0) {
          this._sparkles.push({
            x: bx + (Math.random() - 0.5) * 14,
            y: this._balloonY - 58,
            vx: -1.4 - Math.random(),
            vy: -1.6 - Math.random() * 1.2,
            r: 4 + Math.random() * 3,
            life: 0.65,
            color: 'rgba(255, 255, 255, 0.88)',
          });
        }
      }

      // 空气阻尼速度积分 + 吊篮 60fps 钟摆惯性物理
      const accel = (desiredY - this._balloonY) * 0.034;
      this._balloonVy = (this._balloonVy || 0) * 0.80 + accel;
      this._balloonY = Math.max((this.data.hudTopPx || 52) + 66, Math.min(h - 92, this._balloonY + this._balloonVy));

      const targetSwing = Math.max(-0.24, Math.min(0.24, -this._balloonVy * 0.036 - (rainbowOn ? 0.11 : (this._boostTimer > 0 ? 0.06 : 0))));
      this._basketAngVel = (this._basketAngVel || 0) * 0.85 + (targetSwing - (this._basketAng || 0)) * 0.13;
      this._basketAng = (this._basketAng || 0) + this._basketAngVel;

      // 彩虹乘风暴走流光尾迹采样
      if (rainbowOn || this._boostTimer > 0) {
        this._rainbowTrail.push({ x: bx - 10, y: this._balloonY - 8, life: 1.0, rainbow: rainbowOn });
        if (this._rainbowTrail.length > 26) this._rainbowTrail.shift();
      }
      for (let i = this._rainbowTrail.length - 1; i >= 0; i--) {
        this._rainbowTrail[i].x -= 2.8 * spdMult;
        this._rainbowTrail[i].life -= 0.042;
        if (this._rainbowTrail[i].life <= 0) this._rainbowTrail.splice(i, 1);
      }

      // 3D 飞星入账更新
      for (let i = this._flyCoins.length - 1; i >= 0; i--) {
        const fc = this._flyCoins[i];
        fc.t += 0.05;
        if (fc.t >= 1) {
          this._score += fc.pts;
          sound.playSfx('star', 60);
          this._flyCoins.splice(i, 1);
        }
      }

      const half = Math.max(28, (Number(cfg.warningThresholdMv || 180) - Number(cfg.targetMinMv || 30)) * 0.48);
      if ((isRestGlide || Math.abs(this._balloonY - guideY) <= 58 || Math.abs(this._rmsMv - cMv) <= half) && this._zone !== 'danger') {
        this._inTargetFrames += 1;
      }
      if (this._zone !== 'danger') {
        this._cruiseScoreTick += 1;
        if (this._cruiseScoreTick >= 24) {
          this._cruiseScoreTick = 0;
          this._score += (rainbowOn ? 6 : (this._boostTimer > 0 ? 4 : 2));
        }
      }

      // 生成领航星链、黄金穿环、发条童话小飞艇 & 60fps 振翅白鸽
      this._spawnTick += 1;
      if (this._spawnTick >= Math.max(24, Math.round(44 / diff))) {
        this._spawnTick = 0;
        const futureSec = this._elapsedSec + (w * 0.78) / pxPerSec;
        const ry = this._mvToY(this._ribbonCenterMvAt(futureSec));
        if (Math.random() < Math.max(0.24, gcfg.boostRingRate)) {
          this._boostRings.push({ x: w + 38, y: ry, passed: false, isShield: Math.random() < 0.24 });
        } else {
          // 优雅三连弧线领航星链
          for (let s = 0; s < 2; s++) {
            const sSec = futureSec + (s * 26) / pxPerSec;
            this._stars.push({ x: w + 30 + s * 28, y: this._mvToY(this._ribbonCenterMvAt(sSec)), bob: Math.random() * 6 });
          }
        }
        if (Math.random() < gcfg.birdRate) {
          const isBlimp = Math.random() < 0.52;
          const offDir = ry > h * 0.5 ? -1 : 1;
          const obsY = Math.max((this.data.hudTopPx || 52) + 86, Math.min(h - 122, ry + offDir * (isBlimp ? 108 : 96)));
          this._birds.push({
            x: w + 62,
            baseY: obsY,
            phase: Math.random() * 6,
            isBlimp,
            hit: false,
          });
        }
      }

      // 上升暖流柱 + 高空童话星宝箱（鼓励主动握拳乘暖流冲高摘宝！）
      this._updraftCd = (this._updraftCd || 220) - 1;
      if (this._updraftCd <= 0) {
        this._updraftCd = Math.max(240, Math.round(340 / Math.min(1.4, diff)));
        const chestY = Math.max((this.data.hudTopPx || 52) + 92, Math.min(h * 0.40, dangerY + 62));
        this._updrafts.push({
          x: w + 70,
          w: 76,
          chestY,
          gotChest: false,
          bob: 0,
        });
      }
      for (let i = this._updrafts.length - 1; i >= 0; i--) {
        const up = this._updrafts[i];
        up.x -= 2.4 * spdMult;
        up.bob += 0.09;
        const cy = up.chestY + Math.sin(up.bob) * 7;
        if (!up.gotChest && Math.hypot(up.x - bx, cy - this._balloonY) < 56) {
          up.gotChest = true;
          this._score += 75;
          this._combo += 2;
          this._balloonBounce = 1.1;
          sound.playSfx('inflate_ok', 100);
          this._ringsFx.push({ x: up.x, y: cy, r: 12, maxR: 72, alpha: 0.95, color: '#fde047' });
          this._spawnSparkles(up.x, cy, '#fde047', 16);
          this._spawnFlyCoins(up.x, cy, 5, 10);
          this._floatTexts.push({ x: up.x, y: cy - 22, text: '暖流宝箱 +75!', life: 1.15, color: '#fde047' });
        }
        if (up.x < -80) this._updrafts.splice(i, 1);
      }

      // 局部蓄电雷云（先闪烁琥珀紫电光预警 1.1 秒，再劈下局部短闪电，给足预判从容绕开）
      this._stormCd = (this._stormCd || 300) - 1;
      if (this._stormCd <= 0 && this._elapsedSec > 8) {
        this._stormCd = Math.max(230, Math.round(320 / Math.min(1.45, diff)));
        const futureSec = this._elapsedSec + (w * 0.82) / pxPerSec;
        const ry = this._mvToY(this._ribbonCenterMvAt(futureSec));
        const sy = ry > h * 0.48 ? Math.max((this.data.hudTopPx || 52) + 74, ry - 118) : Math.min(h - 175, ry + 86);
        this._stormHazards.push({ x: w + 68, y: sy, warnTicks: 68, strikeTicks: 30, hit: false });
      }
      for (let i = this._stormHazards.length - 1; i >= 0; i--) {
        const sh = this._stormHazards[i];
        sh.x -= 2.5 * spdMult;
        if (sh.x < w * 0.72) {
          if (sh.warnTicks > 0) sh.warnTicks -= 1;
          else if (sh.strikeTicks > 0) {
            sh.strikeTicks -= 1;
            // 局部闪电柱碰撞判定（位于雷云正下方 68px 范围）
            if (!sh.hit && !rainbowOn && Math.abs(sh.x - bx) < 30 && this._balloonY > sh.y + 6 && this._balloonY < sh.y + 92) {
              sh.hit = true;
              this._ringStreak = 0;
              this._damagePlayer('误入雷云闪电');
            }
          } else {
            sh.warnTicks = 75;
            sh.strikeTicks = 28;
          }
        }
        if (sh.x < -85) this._stormHazards.splice(i, 1);
      }

      // 星星收集（彩虹乘风期自动开启 195px 强力星币磁吸！）
      for (let i = this._stars.length - 1; i >= 0; i--) {
        const st = this._stars[i];
        st.bob += 0.1;
        const sy = st.y + Math.sin(st.bob) * 5;
        const dist = Math.hypot(st.x - bx, sy - this._balloonY);
        if ((rainbowOn || this._boostTimer > 0) && dist < (rainbowOn ? 195 : 115) && st.x < w * 0.92) {
          st.x += (bx - st.x) * 0.22;
          st.y += (this._balloonY - st.y) * 0.22;
        } else {
          st.x -= 2.6 * spdMult;
        }
        if (dist < 54) {
          this._combo += 1;
          const mult = rainbowOn ? 2 : 1;
          const pts = (12 + Math.min(20, this._combo * 2)) * mult;
          this._score += pts;
          this._balloonBounce = 0.9;
          sound.playSfx('star', 75);
          this._spawnSparkles(st.x, sy, '#fde047', 8);
          if (this._combo % 4 === 0) this._spawnFlyCoins(st.x, sy, 1, 10);
          this._floatTexts.push({ x: st.x, y: sy - 16, text: `+${pts}`, life: 0.85, color: rainbowOn ? '#fef08a' : '#fde047' });
          this._stars.splice(i, 1);
        } else if (st.x < -36) this._stars.splice(i, 1);
      }

      // 黄金风环 & 气泡护盾（连穿 3 环触发「彩虹乘风暴走」！）
      for (let i = this._boostRings.length - 1; i >= 0; i--) {
        const rg = this._boostRings[i];
        rg.x -= 2.6 * spdMult;
        const dist = Math.hypot(rg.x - bx, rg.y - this._balloonY);
        if (!rg.passed && dist < 52) {
          rg.passed = true;
          sound.playSfx('inflate_ok', 100);
          if (rg.isShield) {
            this._shield = true;
            this._ringsFx.push({ x: rg.x, y: rg.y, r: 14, maxR: 62, alpha: 0.9, color: '#38bdf8' });
            this._floatTexts.push({ x: bx + 10, y: rg.y - 24, text: '童话风盾开启!', life: 1.1, color: '#7dd3fc' });
            this._boostRings.splice(i, 1);
            continue;
          } else {
            rg.passAnim = 0.01;
            const perfect = Math.abs(rg.y - this._balloonY) < 22;
            this._boostTimer = Math.max(this._boostTimer, 185);
            this._ringStreak = Math.min(3, (this._ringStreak || 0) + 1);
            const pts = perfect ? 50 : 35;
            this._score += pts;
            this._ringsFx.push({ x: rg.x, y: rg.y, r: 16, maxR: perfect ? 78 : 58, alpha: 0.95, color: '#5eead4' });
            this._spawnFlyCoins(rg.x, rg.y, perfect ? 3 : 2, 10);
            if (this._ringStreak >= 3) {
              this._ringStreak = 0;
              this._rainbowTimer = 260;
              this._shakeFrames = 7;
              this._ringsFx.push({ x: bx, y: this._balloonY, r: 18, maxR: 110, alpha: 1.0, color: '#f472b6' });
              this._floatTexts.push({ x: w * 0.5, y: h * 0.34, text: '三环连穿 · 彩虹乘风暴走!', life: 1.35, color: '#fef08a' });
            } else {
              this._floatTexts.push({
                x: bx + 12,
                y: rg.y - 26,
                text: `${perfect ? '完美穿环' : '乘风加速'} +${pts} (${this._ringStreak}/3)`,
                life: 1.05,
                color: '#fde047',
              });
            }
          }
        }
        if (rg.passAnim) {
          rg.passAnim = Math.min(1, rg.passAnim + 0.05);
        }
        if (rg.x < -64) {
          if (!rg.passed && !rg.isShield) this._ringStreak = 0;
          this._boostRings.splice(i, 1);
        }
      }

      // 发条童话小飞艇 & 振翅白鸽碰撞（彩虹暴走期直接乘风吹飞得分！）
      for (let i = this._birds.length - 1; i >= 0; i--) {
        const bd = this._birds[i];
        bd.x -= (bd.isBlimp ? 2.9 : 3.3) * spdMult;
        bd.phase += bd.isBlimp ? 0.05 : 0.085;
        const by = bd.baseY + Math.sin(bd.phase) * (bd.isBlimp ? 14 : 24);
        const hitR = bd.isBlimp ? 44 : 36;
        if (!bd.hit && Math.hypot(bd.x - bx, by - this._balloonY) < hitR) {
          bd.hit = true;
          if (rainbowOn) {
            this._score += 40;
            sound.playSfx('star', 90);
            this._spawnSparkles(bd.x, by, '#fde047', 12);
            this._floatTexts.push({ x: bd.x, y: by - 18, text: '彩虹顺风掠过 +40!', life: 0.95, color: '#fef08a' });
            this._birds.splice(i, 1);
            continue;
          } else {
            this._ringStreak = 0;
            this._damagePlayer(bd.isBlimp ? '擦碰发条小飞艇' : '惊扰高空白鸽');
          }
        }
        if (bd.x < -70) this._birds.splice(i, 1);
      }

    // =================== 4. 活力投篮王 2.0 (Kenney CC0 8帧球员 + 三点跑位 + 贴身2K弧形槽 + 花球连发 + 弹簧空接 + 黄金打板!) ===================
    } else if (this.data.gameMode === 'inflate') {
      const groundY = h - 108;

      if (this._stageBannerTimer > 0) this._stageBannerTimer -= 1;
      if (this._towerWave === 0) {
        this._spawnBasketballStage(w, h, groundY);
      }

      if (this._hitStopFrames > 0) {
        this._hitStopFrames -= 1;
        return;
      }

      if (this._reloadCd > 0) this._reloadCd -= 1;
      if (this._onFireTimer > 0) this._onFireTimer -= 1;
      if (this._bankTargetTimer > 0) this._bankTargetTimer -= 1;
      else if (this._tick % 480 === 0) this._bankTargetTimer = 320;
      if (this._followThroughTicks > 0) this._followThroughTicks -= 1;
      if (this._shooterJump > 0) this._shooterJump = Math.max(0, this._shooterJump - 0.9);
      if (this._boardFlash > 0) this._boardFlash = Math.max(0, this._boardFlash - 0.06);
      if (this._netSplash > 0) this._netSplash = Math.max(0, this._netSplash - 0.045);
      this._netSway = (this._netSway || 0) * 0.9;
      if (this._springPad && this._springPad.popTicks > 0) this._springPad.popTicks -= 1;

      for (let i = (this._crowdFlashes || []).length - 1; i >= 0; i--) {
        this._crowdFlashes[i].life -= 0.06;
        if (this._crowdFlashes[i].life <= 0) this._crowdFlashes.splice(i, 1);
      }

      const spots = [Math.round(w * 0.24), Math.round(w * 0.14), Math.round(w * 0.34)];
      this._shooterTargetX = spots[this._spotIdx || 0];
      if (!this._shooterX) this._shooterX = this._shooterTargetX;
      const moveDx = this._shooterTargetX - this._shooterX;
      const isRunningSpot = Math.abs(moveDx) > 2.2;
      if (isRunningSpot && this._followThroughTicks <= 4) {
        this._shooterX += Math.sign(moveDx) * Math.min(Math.abs(moveDx), 3.4);
      } else if (!isRunningSpot) {
        this._shooterX = this._shooterTargetX;
      }
      const sx = this._shooterX;

      this._hoopPhase = (this._hoopPhase || 0) + 0.026 * Math.min(1.45, diff);
      const baseHX = this._hoopBaseX || (w - 78);
      const baseHY = this._hoopBaseY || Math.max(192, groundY - 212);
      if (this._towerWave === 1) {
        this._hoopX = baseHX;
        this._hoopY = baseHY;
      } else if (this._towerWave === 2) {
        this._hoopX = baseHX;
        this._hoopY = baseHY + Math.sin(this._hoopPhase) * 28;
      } else {
        this._hoopX = baseHX - 12 + Math.cos(this._hoopPhase * 0.8) * 20;
        this._hoopY = baseHY + Math.sin(this._hoopPhase * 1.05) * 30;
      }

      const hoopX = this._hoopX;
      const hoopY = this._hoopY;
      const rimR = 23;
      const boardX = hoopX + rimR + 7;

      if (this._skyOrb) {
        this._skyOrb.phase += 0.06;
        this._skyOrb.x = (sx + hoopX) * 0.54;
        this._skyOrb.y = Math.min(groundY - 235, hoopY - 64) + Math.sin(this._skyOrb.phase) * 16;
      }

      if (this._blocker) {
        this._blocker.phase += this._blocker.spd * Math.min(1.35, diff);
        const leapWave = Math.max(0, Math.sin(this._blocker.phase));
        this._blocker.x = hoopX - 56;
        this._blocker.jumpOffset = Math.pow(leapWave, 0.85) * Math.max(85, (groundY - 54) - (hoopY + 6));
        this._blocker.y = (groundY - 54) - this._blocker.jumpOffset;
        this._blocker.isLeaping = leapWave > 0.35;
      }

      this._balls = this._balls || [];
      this._bird = this._balls[0] || null;
      const activeUnscored = this._balls.some((bl) => !bl.scored && !bl.missedFlag);

      if (this._stageBannerTimer <= 20 && !activeUnscored) {
        this._shotClock = Math.max(0, (this._shotClock || 18) - (1 / 60));
        if (this._shotClock <= 0) {
          this._shotClock = this._shotClockMax || 16;
          this._hoopStreak = 0;
          this._onFireTimer = 0;
          this._damagePlayer('24秒进攻超时');
        }
      }

      for (let i = this._flyCoins.length - 1; i >= 0; i--) {
        const fc = this._flyCoins[i];
        fc.t += 0.048;
        if (fc.t >= 1) {
          this._score += fc.pts;
          sound.playSfx('star', 65);
          this._flyCoins.splice(i, 1);
        }
      }

      const startX = sx + 16;
      const startY = groundY - 82;
      const grav = 0.34;
      const Tref = 46;
      const midSpotX = Math.round(w * 0.24) + 16;
      const refDx = Math.max(110, baseHX - midSpotX);
      const curDx = Math.max(85, hoopX - startX);
      const curDy = hoopY - startY;

      const spotSweetMap = [0.56, 0.70, 0.43];
      const baseSweet = spotSweetMap[this._spotIdx || 0] || 0.56;
      const distAdjust = ((hoopX - baseHX) / refDx) * 0.16 - ((hoopY - baseHY) * 0.0008);
      const sweetP = Math.max(0.34, Math.min(0.82, baseSweet + distAdjust));
      this._sweetSpotP = sweetP;

      const vxExact = (curDx - 0.5 * ((this._wind || 0) * 0.022) * Tref * Tref) / Tref;
      const vyExact = (curDy - 0.5 * grav * Tref * Tref) / Tref;
      this._vxExactSpot = vxExact;
      this._vyExactSpot = vyExact;

      if (this._camZoom && this._camZoom > 1.0005) {
        this._camZoom = 1 + (this._camZoom - 1) * 0.88;
      } else {
        this._camZoom = 1;
      }
      if (this._spotPulse > 0) this._spotPulse = Math.max(0, this._spotPulse - 0.028);
      if (this._sweetLockTicks > 0) this._sweetLockTicks -= 1;

      const baseRelMv = Math.min(25, Number(cfg.releaseThresholdMv || 18));
      const pf = this._personalForce;
      let relMv = baseRelMv;
      let rawPull = 0;
      let curCheckMv = this._inputMv;
      if (pf && pf.peakMv > 0) {
        const pfRest = Math.max(3, Number(pf.restMv || 6));
        const pfSpan = Math.max(16, (Number(pf.peakMv) - pfRest) * 1.18);
        relMv = pfRest + 2.5;
        curCheckMv = this._rmsMv;
        rawPull = Math.max(0, Math.min(1, (this._rmsMv - relMv) / pfSpan));
      } else {
        const effFloor = this._restFloor != null ? Math.min(55, this._restFloor) : baseRelMv;
        relMv = Math.max(baseRelMv, effFloor);
        const maxPullMv = Math.max(relMv + 45, Number(cfg.warningThresholdMv || 180) * 1.12);
        rawPull = Math.max(0, Math.min(1, (this._inputMv - relMv) / (maxPullMv - relMv)));
      }

      const canShootNow = !isRunningSpot && this._reloadCd <= 0 && (
        this._onFireTimer > 0 ? this._balls.length < 3 : !activeUnscored
      );

      if (canShootNow) {
        if (this._touchCharging) {
          this._touchHoldTicks = (this._touchHoldTicks || 0) + 1;
          const inSw = Math.abs(this._touchChargeP - sweetP) <= 0.085;
          const stepP = (inSw ? 0.012 : 0.020) * (this._touchChargeDir || 1);
          this._touchChargeP += stepP;
          if (this._touchChargeP >= 0.95) { this._touchChargeP = 0.95; this._touchChargeDir = -1; }
          else if (this._touchChargeP <= 0.10) { this._touchChargeP = 0.10; this._touchChargeDir = 1; }
          this._pullNorm = this._touchChargeP;
          this._pullPeak = this._touchChargeP;
        } else {
          this._pullNorm = this._pullNorm * 0.75 + rawPull * 0.25;
          const pullTrigMv = pf && pf.peakMv > 0
            ? Math.max(relMv + 3.5, Number(pf.trigMv || (relMv + 6)))
            : Math.max(relMv + 8, this._isBleSession ? Math.min(Number(cfg.targetMinMv || 30), 36) : Number(cfg.targetMinMv || 30));
          if (curCheckMv >= pullTrigMv && this._zone !== 'danger') {
            if (this._rmsMv >= Number(cfg.targetMinMv || 30) || (pf && this._rmsMv >= pullTrigMv)) {
              this._inTargetFrames += 1;
            }
            this._pullPeak = Math.max(this._pullPeak, this._pullNorm);
            this._pullHoldFrames += 1;
          }
        }

        const aimP = this._touchCharging ? this._touchChargeP : (this._pullPeak >= 0.12 ? this._pullPeak : this._pullNorm);
        const inSweetNow = Math.abs(aimP - sweetP) <= 0.085;
        if (inSweetNow && aimP > 0.14) {
          this._sweetDwell = (this._sweetDwell || 0) + 1;
          if (this._sweetDwell >= 3) {
            this._sweetLockTicks = 24;
            this._sweetLockP = aimP;
          }
          if (!this._sweetHapticDone) {
            this._sweetHapticDone = true;
            try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
          }
        } else {
          this._sweetDwell = 0;
          if (!inSweetNow && Math.abs(aimP - sweetP) > 0.13) {
            this._sweetHapticDone = false;
          }
        }

        const previewP = (!this._touchCharging && this._sweetLockTicks > 0 && aimP < sweetP) ? this._sweetLockP : aimP;
        const speedScale = 0.54 + ((previewP / Math.max(0.25, sweetP)) * 0.46);
        this._aimShot = {
          x: startX,
          y: startY - previewP * 10,
          vx: vxExact * speedScale,
          vy: vyExact * speedScale,
          p: previewP,
        };

        if (!this._touchCharging) {
          const relaxThreshold = pf && pf.peakMv > 0 ? (relMv + 4) : (relMv + 8);
          if (this._pullPeak >= 0.14 && (curCheckMv <= relaxThreshold || this._pullNorm <= this._pullPeak * 0.58)) {
            this._inflateRelaxFrames = (this._inflateRelaxFrames || 0) + 1;
          } else {
            this._inflateRelaxFrames = 0;
          }
          const released = this._pullPeak >= 0.14 && this._inflateRelaxFrames >= 2;
          const autoHeld = this._pullPeak >= 0.22 && this._pullHoldFrames >= 84;
          if (released || autoHeld) {
            const releaseP = this._sweetLockTicks > 0 ? this._sweetLockP : this._pullPeak;
            this._fireBasketballWithPower(releaseP);
          }
        }
      } else {
        this._aimShot = null;
      }

      const ballR = 14;
      for (let bIdx = this._balls.length - 1; bIdx >= 0; bIdx--) {
        const b = this._balls[bIdx];
        b.age += 1;
        b.prevY = b.y;
        b.vx += (this._wind || 0) * 0.022;
        b.x += b.vx;
        b.y += b.vy;
        b.vy += grav;
        b.rot += b.vx * 0.048;
        if (b.age % 2 === 0) {
          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > 16) b.trail.shift();
        }

        if (this._skyOrb && Math.hypot(b.x - this._skyOrb.x, b.y - this._skyOrb.y) < 30) {
          b.starBonus = true;
          this._score += 40;
          sound.playSfx('star', 95);
          this._spawnSparkles(this._skyOrb.x, this._skyOrb.y, '#fde047', 14);
          this._floatTexts.push({ x: this._skyOrb.x, y: this._skyOrb.y - 16, text: '空中摘星 +40!', life: 1.0, color: '#fde047' });
          this._skyOrb = null;
        }

        if (this._springPad && !b.springBoosted && !b.scored && b.vy > 0 &&
            Math.abs(b.x - this._springPad.x) <= 26 && b.y + ballR >= this._springPad.y - 14) {
          b.springBoosted = true;
          this._springPad.popTicks = 18;
          const Tspring = 34;
          b.y = this._springPad.y - 16 - ballR;
          b.vx = ((hoopX - b.x) - 0.5 * ((this._wind || 0) * 0.022) * Tspring * Tspring) / Tspring;
          b.vy = ((hoopY - b.y) - 0.5 * grav * Tspring * Tspring) / Tspring;
          this._score += 45;
          sound.playSfx('dino_jump', 120);
          this._spawnSparkles(this._springPad.x, this._springPad.y - 10, '#fde047', 14);
          this._floatTexts.push({ x: this._springPad.x, y: this._springPad.y - 36, text: '弹簧空接高抛 +45!', life: 1.1, color: '#fde047' });
        }

        if (this._blocker && this._blocker.isLeaping && !b.bouncedBlocker && !b.scored) {
          const bk = this._blocker;
          if (Math.hypot(b.x - bk.x, b.y - (bk.y - 8)) < ballR + bk.r) {
            b.bouncedBlocker = true;
            b.missedFlag = true;
            b.vx = -Math.abs(b.vx) * 0.58;
            b.vy = -4.0;
            this._hoopStreak = 0;
            this._onFireTimer = 0;
            sound.playSfx('tap', 95);
            this._shakeFrames = 8;
            this._spawnSparkles(bk.x, bk.y - 10, '#fb7185', 14);
            this._floatTexts.push({ x: bk.x - 14, y: bk.y - 34, text: '惨遭机械封盖!', life: 1.0, color: '#fb7185' });
          }
        }

        if (!b.scored && b.vx > 0 && b.x + ballR >= boardX && b.x - ballR <= boardX + 16 && b.y >= hoopY - 82 && b.y <= hoopY + 18) {
          b.x = boardX - ballR;
          b.vx = -Math.abs(b.vx) * 0.50;
          b.vy *= 0.84;
          b.touchedBoard = true;
          if (this._bankTargetTimer > 0 && b.y >= hoopY - 46 && b.y <= hoopY - 2) {
            b.hitGoldBank = true;
          }
          this._boardFlash = 1.0;
          sound.playSfx('tap', 80);
        }

        const rims = [{ rx: hoopX - rimR, ry: hoopY }, { rx: hoopX + rimR, ry: hoopY }];
        for (let rIdx = 0; rIdx < rims.length; rIdx++) {
          const rm = rims[rIdx];
          const dx = b.x - rm.rx;
          const dy = b.y - rm.ry;
          const dist = Math.hypot(dx, dy);
          const minDist = ballR + 4.0;
          if (dist > 0 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            b.x = rm.rx + nx * minDist;
            b.y = rm.ry + ny * minDist;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= 1.54 * vn * nx;
              b.vy -= 1.54 * vn * ny;
              if (!b.touchedRim) sound.playSfx('tap', 75);
              b.touchedRim = true;
            }
          }
        }

        if (!b.scored && b.vy > 0 && b.prevY <= hoopY + 5 && b.y >= hoopY - 3 && Math.abs(b.x - hoopX) <= rimR - 3.5) {
          b.scored = true;
          b.vx *= 0.25;
          this._netSplash = 1.0;
          this._netSway = (b.x - hoopX) * 0.45;
          this._hoopStreak = (this._hoopStreak || 0) + 1;
          this._combo += 1;
          this._basketsInStage = (this._basketsInStage || 0) + 1;
          this._shotClock = Math.min(24, (this._shotClockMax || 16) + (b.hitGoldBank ? 4 : 0));

          const isCleanSwish = !b.touchedRim && !b.touchedBoard;
          const isBankShot = b.touchedBoard && !b.touchedRim;
          if (isCleanSwish || b.isBuzzer) {
            this._hitStopFrames = 3;
            this._camZoom = 1.038;
            this._crowdFlashes = this._crowdFlashes || [];
            for (let cf = 0; cf < 8; cf++) {
              this._crowdFlashes.push({
                x: 24 + Math.random() * (w - 48),
                y: groundY - 30 - Math.random() * 26,
                r: 5 + Math.random() * 7,
                life: 1.0,
              });
            }
          }

          if (this._hoopStreak >= 3 && this._onFireTimer <= 0) {
            this._onFireTimer = 480;
            this._floatTexts.push({ x: w * 0.5, y: hoopY - 72, text: 'ON FIRE · 8秒无限连发开启!', life: 1.4, color: '#fb923c' });
          }

          let basePts = isCleanSwish ? (b.isThreePt ? 95 : 80) : (isBankShot ? 65 : 50);
          if (b.hitGoldBank) basePts *= 2;
          if (b.isMoney) basePts = Math.round(basePts * 1.8);
          if (b.isBuzzer) basePts += 70;
          const pts = basePts + Math.min(35, this._combo * 5);
          this._score += pts;

          sound.playSfx('inflate_ok', 95);
          if (isCleanSwish) sound.playSfx('star', 80);
          this._shakeFrames = (isCleanSwish || b.isBuzzer) ? 11 : 6;
          this._ringsFx.push({ x: hoopX, y: hoopY + 4, r: 10, maxR: 58, alpha: 0.9, color: isCleanSwish ? '#fde047' : '#34c759' });
          this._spawnSparkles(hoopX, hoopY + 14, isCleanSwish ? '#fde047' : '#34c759', isCleanSwish ? 24 : 14);
          this._spawnFlyCoins(hoopX, hoopY + 10, b.isMoney || b.isBuzzer ? 7 : 4, 12);

          let label = isCleanSwish ? (b.isThreePt ? `三分空心 +${pts}!` : `空心入网 +${pts}!`) : (isBankShot ? `打板入筐 +${pts}!` : `颠筐命中 +${pts}!`);
          if (b.hitGoldBank) label = `黄金打板暴击 +${pts} (+4s)!`;
          else if (b.isBuzzer) label = `压哨绝杀 +${pts}!`;
          else if (b.isMoney) label = `花球双倍 +${pts}!`;

          this._floatTexts.push({
            x: hoopX - 34,
            y: hoopY - 38,
            text: label,
            life: 1.25,
            color: (isCleanSwish || b.isMoney || b.hitGoldBank || b.isBuzzer) ? '#fde047' : '#4ade80',
          });

          this._spotIdx = ((this._spotIdx || 0) + 1) % 3;
          this._spotPulse = 1.0;

          if (this._basketsInStage >= 3) {
            this._score += 120;
            if (this._towerTheme === 3 && this._lives < (this._maxLives || 5)) {
              this._lives += 1;
              this._floatTexts.push({ x: w * 0.5, y: h * 0.34, text: '总决赛夺冠 +120 · 恢复1心!', life: 1.45, color: '#4ade80' });
            } else {
              this._floatTexts.push({ x: w * 0.5, y: h * 0.34, text: '连进3球 · 晋级新球场 +120!', life: 1.35, color: '#fde047' });
            }
            this._advanceCourtPending = true;
          }
        }

        if (b.y >= groundY - ballR) {
          b.y = groundY - ballR;
          b.vy *= -0.46;
          b.vx *= 0.72;
          if (!b.scored && !b.missedFlag) {
            b.missedFlag = true;
            this._hoopStreak = 0;
            const hint = b.touchedRim
              ? '刷筐而出 · 差一点!'
              : (b.touchedBoard ? '力度偏重 · 收一点力 ↓' : (b.x < hoopX - 8 ? '力度偏轻 · 多发一点力 ↑' : '弧度偏出'));
            this._floatTexts.push({
              x: Math.max(64, Math.min(w - 84, b.x)),
              y: groundY - 36,
              text: hint,
              life: 0.95,
              color: '#cbd5e1',
            });
          }
        }

        const doneAfterScore = b.scored && b.y > hoopY + 92;
        if (doneAfterScore || b.x > w + 48 || b.x < -38 || b.age > 115 || (Math.abs(b.vy) < 0.8 && b.y >= groundY - ballR - 2 && b.age > 34)) {
          this._balls.splice(bIdx, 1);
        }
      }

      this._bird = this._balls[0] || null;
      if (this._balls.length === 0 && this._advanceCourtPending) {
        this._advanceCourtPending = false;
        this._spawnBasketballStage(w, h, groundY);
      } else if (!this._skyOrb && this._balls.length === 0 && this._towerWave >= 2 && Math.random() < 0.04) {
        this._skyOrb = { x: (sx + hoopX) * 0.54, baseY: hoopY - 64, y: hoopY - 64, phase: 0 };
      }

    // =================== 5. 极速切水果 2.0 (抛物线飞果 + 霸王巨果连斩 + 四大道场 + 升级刀光) ===================
    } else if (this.data.gameMode === 'slice') {
      if (this._zone !== 'danger') this._inTargetFrames += 1;
      if (this._freezeTimer > 0) this._freezeTimer -= 1;
      if (this._frenzyTimer > 0) this._frenzyTimer -= 1;
      if (this._sliceFlash > 0) this._sliceFlash = Math.max(0, this._sliceFlash - 0.08);
      if (this._stageBannerTimer > 0) this._stageBannerTimer -= 1;

      const timeScale = this._freezeTimer > 0 ? 0.52 : 1.0;
      const cx = w * 0.5;
      const cy = h * 0.48;

      // Ambient dojo particles (bamboo leaves / sakura petals / snow / gold leaf)
      if (!this._slicePetals || this._slicePetals.length < 16) {
        this._slicePetals = Array.from({ length: 16 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: -0.45 - Math.random() * 0.55,
          vy: 0.65 + Math.random() * 0.9,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.06,
          sz: 4 + Math.random() * 4.5,
        }));
      }
      for (let i = 0; i < this._slicePetals.length; i++) {
        const pt = this._slicePetals[i];
        pt.x += pt.vx * timeScale;
        pt.y += pt.vy * timeScale;
        pt.rot += pt.vrot * timeScale;
        if (pt.y > h + 16 || pt.x < -16) {
          pt.x = Math.random() * (w + 60);
          pt.y = -12;
        }
      }

      if (this._checkDualTrigger(now) && !this._slashAnim) {
        this._triggerBoardSlash();
      }
      if (this._slashAnim) {
        this._slashAnim.t += 0.17;
        if (this._slashAnim.t >= 1) this._slashAnim = null;
      }

      // Golden Mega-Pineapple Boss update
      if (this._sliceBoss) {
        const bs = this._sliceBoss;
        bs.phase += 0.12;
        bs.y += (bs.targetY - bs.y) * 0.14;
        if (bs.hitFlash > 0) bs.hitFlash -= 1;
        if (bs.scale > 1) bs.scale = Math.max(1, bs.scale - 0.028);
        bs.timer -= timeScale;
        if (bs.timer <= 0) {
          this._floatTexts.push({ x: cx, y: cy - 40, text: '霸王巨果溜走啦!', life: 1.0, color: '#cbd5e1' });
          this._sliceBoss = null;
          this._sliceWaveCd = 34;
        }
      } else {
        // Summon Golden Boss every 8 sliced fruits once board is clear
        if ((this._sliceCount || 0) >= 8 && this._fruits.length === 0) {
          this._sliceCount = 0;
          this._sliceBoss = {
            x: cx,
            y: -64,
            targetY: cy,
            hp: 5,
            maxHp: 5,
            timer: 240,
            maxTimer: 240,
            hitFlash: 0,
            scale: 1,
            scars: [],
            phase: 0,
          };
          this._stageBannerText = '霸王巨果降临 · 连续发力5连斩!';
          this._stageBannerTimer = 135;
          sound.playSfx('star', 85);
        } else {
          // Parabolic Fruit Toss + Multi-Fruit Blitz (NEVER mix bomb & fruit in same wave!)
          this._sliceWaveCd = (this._sliceWaveCd || 0) - timeScale;
          if (this._sliceWaveCd <= 0 && this._fruits.length === 0) {
            const bombProb = !gcfg.bombEnabled ? 0 : Math.min(0.32, gcfg.bombRate + Math.max(0, ramp - 1) * 0.05);
            const isBombWave = this._frenzyTimer === 0 && Math.random() < bombProb;
            const T = Math.max(40, Math.round(56 / Math.sqrt(diff)));
            const startY = h + 28;
            const spawnParabolic = (side, txOff, tyOff, isBomb) => {
              const startX = side < 0 ? -24 : w + 24;
              const tx = cx + txOff;
              const ty = cy + tyOff;
              const g = (2 * (startY - ty)) / (T * T);
              const vy = -g * T;
              const vx = (tx - startX) / T;
              const roll = Math.random();
              const ft = roll < 0.14 ? FRUIT_CATALOG[4] : FRUIT_CATALOG[Math.floor(Math.random() * 4)];
              this._fruits.push({
                x: startX,
                y: startY,
                vx,
                vy,
                g,
                r: isBomb ? 30 : ft.r,
                isBomb,
                ft,
                rot: 0,
                vrot: side < 0 ? 0.055 : -0.055,
                dodged: false,
                passedApex: false,
              });
            };

            if (isBombWave) {
              spawnParabolic(Math.random() < 0.5 ? -1 : 1, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, true);
              this._sliceWaveCd = Math.round(T * 1.45);
            } else {
              const blitzRoll = Math.random();
              const count = (this._frenzyTimer > 0 || blitzRoll < 0.14) ? 3 : (blitzRoll < 0.44 ? 2 : 1);
              if (count === 1) {
                spawnParabolic(Math.random() < 0.5 ? -1 : 1, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 14, false);
              } else if (count === 2) {
                spawnParabolic(-1, -22, -8, false);
                spawnParabolic(1, 22, 8, false);
              } else {
                spawnParabolic(-1, -28, 6, false);
                spawnParabolic(1, 28, 6, false);
                spawnParabolic(Math.random() < 0.5 ? -1 : 1, 0, -22, false);
              }
              this._sliceWaveCd = Math.round(T * 1.38);
            }
          }
        }
      }

      for (let i = this._fruits.length - 1; i >= 0; i--) {
        const f = this._fruits[i];
        f.x += f.vx * timeScale;
        f.y += f.vy * timeScale;
        f.vy += f.g * timeScale;
        f.rot += f.vrot * timeScale;
        if (f.vy > 0) f.passedApex = true;
        if (f.isBomb && !f.dodged && f.passedApex && f.y > cy + 78) {
          f.dodged = true;
          this._score += 15;
          sound.playSfx('star', 80);
          this._floatTexts.push({ x: cx, y: cy - 42, text: '冷静躲雷 +15', life: 0.9, color: '#4ade80' });
        }
        if (f.y > h + 76 || f.x < -76 || f.x > w + 76) {
          this._fruits.splice(i, 1);
        }
      }

      for (let i = this._halves.length - 1; i >= 0; i--) {
        const hf = this._halves[i];
        hf.x += hf.vx * timeScale;
        hf.y += hf.vy * timeScale;
        hf.vy += 0.28 * timeScale;
        hf.rot += hf.vrot * timeScale;
        if (hf.y > h + 70) this._halves.splice(i, 1);
      }

      for (let i = this._juiceStains.length - 1; i >= 0; i--) {
        this._juiceStains[i].alpha -= 0.0024;
        if (this._juiceStains[i].alpha <= 0) this._juiceStains.splice(i, 1);
      }
    }

    // Shared FX
    for (let i = this._sparkles.length - 1; i >= 0; i--) {
      const p = this._sparkles[i];
      p.x += p.vx; p.y += p.vy; p.life -= 0.045;
      if (p.life <= 0) this._sparkles.splice(i, 1);
    }
    for (let i = this._ringsFx.length - 1; i >= 0; i--) {
      const r = this._ringsFx[i];
      const step = r.maxR ? Math.max(3.4, (r.maxR - r.r) * 0.16) : 3.4;
      r.r += step;
      r.alpha -= 0.048;
      if (r.alpha <= 0) this._ringsFx.splice(i, 1);
    }
    for (let i = this._floatTexts.length - 1; i >= 0; i--) {
      const ft = this._floatTexts[i];
      ft.y -= 1.5; ft.life -= 0.025;
      if (ft.life <= 0) this._floatTexts.splice(i, 1);
    }
    if (this._shakeFrames > 0) this._shakeFrames -= 1;
    if (this._alertAlpha > 0) this._alertAlpha = Math.max(0, this._alertAlpha - 0.03);
    if (this._balloonBounce > 0) this._balloonBounce = Math.max(0, this._balloonBounce - 0.08);

    // Same-Screen Dual-Player Battle Step (True Scene-Aware Smart AI + Real Opponent Projectiles!)
    if (this.data.battleMode) {
      const myPow = this._calcNormPower();
      if (this.data.gameMode === 'tug') {
        if (!this._myOverheated && myPow >= 0.35) {
          this._inTargetFrames += 1;
          if (this._tick % 12 === 0) this._score += Math.round((4 + myPow * 8) * (this._battleFrenzy ? 2 : 1));
        }
      }

      if (this.data.battleRoomId === 'LOCAL_AI') {
        this._battleRemainSec = Math.max(0, Math.ceil(60 - this._elapsedSec));
        this._battleFrenzy = this._battleRemainSec <= 15;
        if (this._battleRemainSec <= 0) this.onFinishSession();
      }

      const aiTier = this._battleAiTier || 'normal';
      const aiAcc = aiTier === 'hard' ? 0.94 : (aiTier === 'easy' ? 0.68 : 0.82);
      const isAi = Boolean(this._opp && this._opp.isAi);

      // ---- 1. Raiden Scene-Aware AI + Live Opponent Plasma Bolts ----
      if (this.data.gameMode === 'raiden') {
        if (isAi) {
          let aimX = w * 0.65;
          if (this._boss) aimX = this._boss.x;
          else if (this._enemies.length) {
            const target = this._enemies.reduce((best, e) => (e.y > best.y ? e : best), this._enemies[0]);
            aimX = target.x;
          }
          this._oppJetX += (aimX - this._oppJetX) * (0.06 + aiAcc * 0.08);
          this._opp.posNorm = Math.max(0.08, Math.min(0.92, this._oppJetX / w));
          this._oppFireCd -= 1;
          if (this._oppFireCd <= 0 && (this._enemies.length || this._boss)) {
            this._oppFireCd = aiTier === 'hard' ? 14 : (aiTier === 'easy' ? 28 : 20);
            this._oppBullets.push({ x: this._oppJetX - 10, y: h - 180, vy: -11 });
            this._oppBullets.push({ x: this._oppJetX + 10, y: h - 180, vy: -11 });
          }
        } else {
          this._oppJetX += (this._opp.posSmooth * w - this._oppJetX) * 0.2;
          if (this._tick % 18 === 0 && !this._opp.overheated && this._opp.normPower > 0.3) {
            this._oppBullets.push({ x: this._oppJetX, y: h - 180, vy: -11 });
          }
        }
        for (let i = this._oppBullets.length - 1; i >= 0; i--) {
          const ob = this._oppBullets[i];
          ob.y += ob.vy;
          if (ob.y < -20) { this._oppBullets.splice(i, 1); continue; }
          if (this._boss && Math.hypot(ob.x - this._boss.x, ob.y - this._boss.y) < 58) {
            this._oppBullets.splice(i, 1);
            this._spawnSparkles(ob.x, ob.y, '#fb923c', 5);
            if (isAi) this._opp.score += 6;
            continue;
          }
          for (let j = this._enemies.length - 1; j >= 0; j--) {
            const e = this._enemies[j];
            if (Math.hypot(ob.x - e.x, ob.y - e.y) < e.r + 12) {
              this._oppBullets.splice(i, 1);
              this._spawnSparkles(e.x, e.y, '#fb923c', 10);
              if (isAi) {
                const pts = (e.elite ? 22 : 12) * (this._battleFrenzy ? 2 : 1);
                this._opp.score += pts;
                this._floatTexts.push({ x: e.x, y: e.y - 12, text: `对手击毁 +${pts}`, life: 0.85, color: '#fb923c' });
              }
              this._enemies.splice(j, 1);
              break;
            }
          }
        }

      // ---- 2. Dino Scene-Aware AI (Reads Cacti & Pterodactyls!) ----
      } else if (this.data.gameMode === 'dino') {
        const oppDx = w * 0.36;
        if (isAi && this._oppDinoY <= 2) {
          for (let i = 0; i < this._obstacles.length; i++) {
            const ob = this._obstacles[i];
            const dist = ob.x - oppDx;
            if (!ob.isBird && !ob.oppJudged && dist > 18 && dist < 86) {
              ob.oppJudged = true;
              if (Math.random() < aiAcc) {
                this._oppDinoVy = 15.0;
                this._opp.score += 18 * (this._battleFrenzy ? 2 : 1);
                this._floatTexts.push({ x: oppDx, y: h - 195, text: '对手跃过!', life: 0.75, color: '#fb923c' });
              }
              break;
            }
            if (ob.isBird && !ob.oppJudged && dist < 0 && dist > -40) {
              ob.oppJudged = true;
              if (this._oppDinoY <= 6) {
                this._opp.score += 15;
                this._floatTexts.push({ x: oppDx, y: h - 185, text: '对手低头闪避!', life: 0.75, color: '#fb923c' });
              }
            }
          }
        }
        this._oppDinoY += this._oppDinoVy;
        if (this._oppDinoY > 0) this._oppDinoVy -= 0.74;
        else { this._oppDinoY = 0; this._oppDinoVy = 0; }
        this._opp.posNorm = Math.min(1, this._oppDinoY / 140);

      // ---- 3. Balloon Cruise Scene-Aware AI (Chases Stars/Rings & Dodges Birds!) ----
      } else if (this.data.gameMode === 'cruise') {
        const obx = w * 0.42;
        if (isAi) {
          let desiredY = this._mvToY(this._ribbonCenterMvAt(this._elapsedSec));
          const nearStar = this._stars.find((st) => st.x > obx - 10 && st.x < obx + 140);
          if (nearStar) desiredY = nearStar.y;
          const nearBird = this._birds.find((bd) => bd.x > obx - 20 && bd.x < obx + 110);
          if (nearBird) {
            const by = nearBird.baseY + Math.sin(nearBird.phase) * 26;
            if (Math.abs(desiredY - by) < 62) desiredY = by > h * 0.5 ? by - 78 : by + 78;
          }
          this._oppBalloonY += (desiredY - this._oppBalloonY) * (0.07 + aiAcc * 0.06);
          this._opp.posNorm = Math.max(0.05, Math.min(0.95, 1 - (this._oppBalloonY - 120) / Math.max(100, h - 240)));
          if (this._tick % 26 === 0) this._opp.score += 4 * (this._battleFrenzy ? 2 : 1);
          for (let i = 0; i < this._boostRings.length; i++) {
            const rg = this._boostRings[i];
            if (!rg.oppHit && Math.hypot(rg.x - obx, rg.y - this._oppBalloonY) < 48) {
              rg.oppHit = true;
              this._oppBoostTimer = 150;
              this._opp.score += 30;
              this._spawnSparkles(rg.x, rg.y, '#fb923c', 10);
              this._floatTexts.push({ x: obx, y: this._oppBalloonY - 40, text: rg.isShield ? '对手护盾!' : '对手穿环 +30!', life: 0.9, color: '#fb923c' });
            }
          }
        } else {
          const targetY = 130 + (1 - this._opp.posSmooth) * (h - 260);
          this._oppBalloonY += (targetY - this._oppBalloonY) * 0.16;
        }
        if (this._oppBoostTimer > 0) this._oppBoostTimer -= 1;

      // ---- 4. Slingshot Archer Scene-Aware AI + Visible Opponent Arc & Flying Projectiles! ----
      } else if (this.data.gameMode === 'inflate') {
        const groundY = h - 98;
        const baseX = w - 92;
        if (isAi) {
          const targetPig = this._pigs.length ? this._pigs[0] : { x: baseX, y: groundY - 95, isChest: false };
          const sx = 68, sy = groundY - 62, T = 34, grav = 0.36;
          const startX = sx - 18, startY = sy - 10;
          const jitterY = Math.sin(this._elapsedSec * 2.2) * (1 - aiAcc) * 55;
          const tx = targetPig.x, ty = targetPig.y + jitterY;
          const vx = (tx - startX) / T;
          const vy = (ty - startY - 0.5 * grav * T * (T - 1)) / T;
          this._oppAimArc = { startX, startY, vx, vy, tx, ty };

          this._oppShotCd -= 1;
          if (this._oppShotCd <= 0) {
            this._oppShotCd = aiTier === 'hard' ? 115 : (aiTier === 'easy' ? 185 : 145);
            const hit = Math.random() < aiAcc;
            const pts = hit ? (targetPig.isChest ? 80 : 50) : 15;
            this._spawnOppSlingshotShot(tx, hit ? targetPig.y : targetPig.y - 45, hit ? `对手命中 +${pts}!` : '对手擦边 +15');
            this._opp.score += pts * (this._battleFrenzy ? 2 : 1);
          }
        }
        for (let i = this._oppProjectiles.length - 1; i >= 0; i--) {
          const pr = this._oppProjectiles[i];
          pr.age += 1;
          pr.x += pr.vx;
          pr.y += pr.vy;
          pr.vy += 0.36;
          if (pr.age % 2 === 0) pr.trail.push({ x: pr.x, y: pr.y });
          if (pr.age >= 34 || pr.y >= groundY - 12) {
            this._spawnSparkles(pr.x, pr.y, '#fb923c', 14);
            this._floatTexts.push({ x: Math.min(w - 60, pr.x), y: pr.y - 18, text: pr.label, life: 1.05, color: '#fb923c' });
            this._oppProjectiles.splice(i, 1);
          }
        }

      // ---- 5. Fruit Ninja Scene-Aware AI (Tracks Real Fruits & Avoids Bombs!) ----
      } else if (this.data.gameMode === 'slice') {
        if (isAi) {
          const safeFruits = this._fruits.filter((f) => !f.isBomb && f.x > 40 && f.x < w - 20);
          let tx = w * 0.5 + Math.sin(this._elapsedSec * 2.1) * w * 0.25;
          let ty = h * 0.48 + Math.cos(this._elapsedSec * 1.7) * 40;
          if (safeFruits.length) {
            const target = safeFruits[0];
            tx = target.x; ty = target.y;
          }
          // Curve away from bombs
          for (let i = 0; i < this._fruits.length; i++) {
            const f = this._fruits[i];
            if (f.isBomb && Math.hypot(tx - f.x, ty - f.y) < 62) {
              ty += (ty < f.y ? -72 : 72);
            }
          }
          this._oppBladeX += (tx - this._oppBladeX) * (0.12 + aiAcc * 0.12);
          this._oppBladeY += (ty - this._oppBladeY) * (0.12 + aiAcc * 0.12);
          this._oppBladeTrail.push({ x: this._oppBladeX, y: this._oppBladeY, life: 1 });
          if (this._oppBladeTrail.length > 14) this._oppBladeTrail.shift();

          for (let i = 0; i < safeFruits.length; i++) {
            const f = safeFruits[i];
            if (!f.oppCut && Math.hypot(f.x - this._oppBladeX, f.y - this._oppBladeY) < f.r + 18) {
              f.oppCut = true;
              const pts = (f.ft.pts || 15) * (this._battleFrenzy ? 2 : 1);
              this._opp.score += pts;
              this._spawnSparkles(f.x, f.y, '#fb923c', 8);
              this._floatTexts.push({ x: f.x, y: f.y - 24, text: `对手连斩 +${pts}`, life: 0.85, color: '#fb923c' });
            }
          }
        } else {
          const ox = (w * 0.15) + ((Math.sin(this._elapsedSec * 2.6) * 0.5 + 0.5) * w * 0.7);
          const oy = h * 0.24 + this._opp.posSmooth * h * 0.52;
          this._oppBladeTrail.push({ x: ox, y: oy, life: 1 });
          if (this._oppBladeTrail.length > 12) this._oppBladeTrail.shift();
        }
        for (let i = this._oppBladeTrail.length - 1; i >= 0; i--) {
          this._oppBladeTrail[i].life -= 0.09;
          if (this._oppBladeTrail[i].life <= 0) this._oppBladeTrail.splice(i, 1);
        }

      // ---- 6. Tug-of-War Dynamic Rubber-Band AI (Smooth Damped, 3s Cold-Start Grace) ----
      } else if (this.data.gameMode === 'tug' && this.data.battleRoomId === 'LOCAL_AI') {
        const behind = Math.max(-1, Math.min(1, this._ropePos / 60));
        const baseSkill = aiTier === 'hard' ? 0.74 : (aiTier === 'easy' ? 0.44 : 0.60);
        const adaptive = Math.max(0.28, Math.min(0.92, baseSkill + behind * 0.22 + 0.10 * Math.sin(this._elapsedSec * 1.1)));
        const wasHot = this._opp.overheated;
        this._opp.overheated = (this._elapsedSec > 3.2) && (aiTier !== 'hard') && behind > 0.55 && Math.sin(this._elapsedSec * 0.8) > 0.92;
        if (!wasHot && this._opp.overheated) {
          this._floatTexts.push({ x: w * 0.5, y: (this.data.hudTopPx || 52) + 150, text: '对手过热打滑!', life: 1.0, color: '#ef4444' });
        }
        const targetOppPow = this._opp.overheated ? 0 : adaptive;
        this._opp.normPower += (targetOppPow - this._opp.normPower) * 0.08;
        if (!this._opp.overheated && this._tick % 14 === 0) {
          this._opp.score += Math.round((5 + this._opp.normPower * 9) * (this._battleFrenzy ? 2 : 1));
        }
        const fMe = this._myOverheated ? -0.25 : myPow;
        const fOpp = this._opp.overheated ? -0.25 : this._opp.normPower;
        this._ropePos = Math.max(-100, Math.min(100, this._ropePos + (fMe - fOpp) * 0.42 * (this._battleFrenzy ? 1.8 : 1.0)));
        if (Math.abs(this._ropePos) >= 99.5) this.onFinishSession();
      }

      this._ropePosSmooth += (this._ropePos - this._ropePosSmooth) * 0.14;
      this._opp.posSmooth += (this._opp.posNorm - this._opp.posSmooth) * 0.14;
    }
  },

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  },

  // Glossy Vector Game Heart (Zero Emoji)
  _drawHeart(ctx, cx, cy, size, lit) {
    ctx.save();
    ctx.translate(cx, cy);
    const s = size;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.36);
    ctx.bezierCurveTo(-s * 0.65, -s * 0.15, -s * 0.55, -s * 0.68, 0, -s * 0.32);
    ctx.bezierCurveTo(s * 0.55, -s * 0.68, s * 0.65, -s * 0.15, 0, s * 0.36);
    ctx.closePath();
    ctx.fillStyle = lit ? '#ff4d6d' : 'rgba(30, 20, 12, 0.35)';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = lit ? '#ffffff' : 'rgba(255, 255, 255, 0.35)';
    ctx.stroke();
    if (lit) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath();
      ctx.arc(-s * 0.22, -s * 0.22, s * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  _drawArcadeHud(ctx, w, h) {
    const navTop = this._navTopPx || ((this.data.statusBarHeight || 24) + 6);
    const navH = this._navHeightPx || 32;
    const navCy = navTop + navH * 0.5;
    const topY = this.data.hudTopPx || (navTop + navH + 8);
    const cfg = this.data.config;
    this._hitBoxes = [];

    // 1. Row 1 (Aligned horizontally with WeChat top-right native capsule — zero collision!)
    const pillX = 12, pillW = 108;
    ctx.save();
    this._roundRect(ctx, pillX, navTop, pillW, navH, navH * 0.5);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.54)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Subtle vertical dividers inside Apple glass control capsule
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(pillX + 36, navTop + 8, 1, navH - 16);
    ctx.fillRect(pillX + 72, navTop + 8, 1, navH - 16);

    // Back chevron
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pillX + 21, navCy - 5.5);
    ctx.lineTo(pillX + 15, navCy);
    ctx.lineTo(pillX + 21, navCy + 5.5);
    ctx.stroke();
    this._hitBoxes.push({ id: 'back', x: pillX, y: navTop, w: 36, h: navH });

    // Pause bars
    ctx.fillStyle = '#ffffff';
    this._roundRect(ctx, pillX + 49, navCy - 5.5, 3.2, 11, 1.5); ctx.fill();
    this._roundRect(ctx, pillX + 56, navCy - 5.5, 3.2, 11, 1.5); ctx.fill();
    this._hitBoxes.push({ id: 'pause', x: pillX + 36, y: navTop, w: 36, h: navH });

    // Sound speaker
    const spCx = pillX + 90;
    ctx.fillStyle = this.data.muted ? 'rgba(255,255,255,0.45)' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(spCx - 6, navCy - 2.5);
    ctx.lineTo(spCx - 2.5, navCy - 2.5);
    ctx.lineTo(spCx + 2, navCy - 6);
    ctx.lineTo(spCx + 2, navCy + 6);
    ctx.lineTo(spCx - 2.5, navCy + 2.5);
    ctx.lineTo(spCx - 6, navCy + 2.5);
    ctx.closePath();
    ctx.fill();
    if (this.data.muted) {
      ctx.strokeStyle = '#ff453a';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(spCx - 6, navCy - 6); ctx.lineTo(spCx + 6, navCy + 6); ctx.stroke();
    } else {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(spCx + 2, navCy, 4.5, -0.65, 0.65); ctx.stroke();
    }
    this._hitBoxes.push({ id: 'mute', x: pillX + 72, y: navTop, w: 36, h: navH });
    ctx.restore();

    // Compact Live 4-Bar Bluetooth RSSI Pill (sits safely between left nav capsule & WeChat right capsule)
    if (this._isBleSession && bleManager.connected) {
      const rx = pillX + pillW + 8;
      const maxRight = (this._capsuleLeftPx || (w - 98)) - 8;
      if (rx + 46 <= maxRight) {
        const lvl = this._bleRssiLevel || 3;
        const barCol = lvl <= 1 ? '#ff453a' : (lvl === 2 ? '#ff9f0a' : '#30d158');
        ctx.save();
        this._roundRect(ctx, rx, navCy - 11, 46, 22, 11);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.50)';
        ctx.fill();
        for (let b = 0; b < 4; b++) {
          const bh = 4 + b * 2.5;
          ctx.fillStyle = b < lvl ? barCol : 'rgba(255,255,255,0.25)';
          ctx.fillRect(rx + 8 + b * 4.4, navCy + 5 - bh, 2.8, bh);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = '600 9px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(this._bleRssi !== null ? `${this._bleRssi}` : 'BLE', rx + 26, navCy + 0.5);
        ctx.restore();
      }
    }

    // 2. Row 2 (Cleanly below WeChat Menu Capsule — Hearts on Left, Apple Frosted Score Pill on Right)
    const totalHearts = this._maxLives || 5;
    const heartsW = totalHearts * 19 + 14;
    ctx.save();
    this._roundRect(ctx, 12, topY + 2, heartsW, 28, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.fill();
    for (let i = 0; i < totalHearts; i++) {
      this._drawHeart(ctx, 25 + i * 19, topY + 16.5, 14.5, i < this._lives);
    }
    ctx.restore();

    const sbW = 116, sbH = 32, sbX = w - sbW - 12, sbY = topY;
    ctx.save();
    this._roundRect(ctx, sbX, sbY, sbW, sbH, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.fill();
    ctx.strokeStyle = this._combo >= 3 ? 'rgba(250, 204, 21, 0.72)' : 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (this._imgs && this._imgs.star) {
      ctx.drawImage(this._imgs.star, sbX + 9, sbY + 5, 22, 22);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 17px -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${this._score}`, sbX + sbW - 14, sbY + 16.5);

    if (this._combo >= 2) {
      const cbW = 38;
      this._roundRect(ctx, sbX - cbW - 6, sbY + 5, cbW, 22, 11);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.92)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`x${this._combo}`, sbX - cbW * 0.5 - 6, sbY + 16.5);
    }

    if (cfg.difficultyRampEnabled !== false && (this._diffScale || 1) > 1.04) {
      const badgeW = 54, badgeH = 18, badgeX = w - badgeW - 12;
      const badgeY = this.data.battleMode ? (topY + 82) : (sbY + sbH + 5);
      this._roundRect(ctx, badgeX, badgeY, badgeW, badgeH, 9);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.46)';
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.font = '600 10px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${(this._diffScale || 1).toFixed(1)}x 速`, badgeX + badgeW * 0.5, badgeY + 9.5);
    }
    ctx.restore();

    // 3. Sleek Apple Fitness Bottom sEMG Telemetry Bar + Action Capsules
    const barX = 14, barY = h - 42, barH = 28;
    const isSim = this.data.sourceMode === 'simulator';
    const rightBtnsW = isSim ? 136 : 74;
    const barW = w - barX - rightBtnsW - 18;

    ctx.save();
    this._roundRect(ctx, barX, barY, barW, barH, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.66)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const pf = this._personalForce;
    const maxScale = pf && pf.peakMv > 0
      ? Math.max(40, Math.min(Number(cfg.dangerThresholdMv || 260) * 1.1, Number(pf.peakMv) * 1.65))
      : Math.max(100, Number(cfg.maxDisplayMv || 350));
    const fillRatio = Math.max(0.04, Math.min(1, this._rmsMv / maxScale));
    this._roundRect(ctx, barX + 3, barY + 3, Math.max(12, (barW - 6) * fillRatio), barH - 6, 11);
    ctx.fillStyle = this._zone === 'danger' ? '#ff453a' : (this._zone === 'warning' ? '#ff9f0a' : '#30d158');
    ctx.fill();

    if (Number(cfg.dangerThresholdMv || 260) < maxScale) {
      const redX = barX + 3 + (barW - 6) * Math.min(0.98, Number(cfg.dangerThresholdMv || 260) / maxScale);
      ctx.fillStyle = 'rgba(255, 69, 58, 0.95)';
      ctx.fillRect(redX - 1, barY + 3, 2, barH - 6);
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 11.5px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const peakRef = (pf && pf.peakMv) || bleManager.controlPeak;
    const relative = peakRef && barW > 185 ? ` · ${Math.min(150, Math.round(this._rmsMv * 100 / peakRef))}%` : '';
    const reading = this._waitReason ? '肌电 等待中' : `肌电 ${this._rmsMv} mV${relative}`;
    ctx.fillText(reading, barX + 11, barY + barH * 0.5 + 0.5);
    ctx.restore();

    let nextBtnX = barX + barW + 8;
    if (isSim) {
      ctx.save();
      this._roundRect(ctx, nextBtnX, barY, 56, barH, 14);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.82)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 11px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('测红线', nextBtnX + 28, barY + barH * 0.5 + 0.5);
      ctx.restore();
      this._hitBoxes.push({ id: 'surge', x: nextBtnX, y: barY, w: 56, h: barH });
      nextBtnX += 62;
    }

    ctx.save();
    this._roundRect(ctx, nextBtnX, barY, 70, barH, 14);
    ctx.fillStyle = 'rgba(48, 209, 88, 0.90)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('完成', nextBtnX + 35, barY + barH * 0.5 + 0.5);
    ctx.restore();
    this._hitBoxes.push({ id: 'finish', x: nextBtnX, y: barY, w: 70, h: barH });

    if (this._leadOff) {
      ctx.save();
      this._roundRect(ctx, w / 2 - 114, topY + 38, 228, 28, 14);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.92)'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '600 11.5px -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('电极未贴紧 · 已过滤干扰', w / 2, topY + 52);
      ctx.restore();
    } else if (this._zone === 'danger') {
      ctx.save();
      this._roundRect(ctx, w / 2 - 114, topY + 38, 228, 28, 14);
      ctx.fillStyle = 'rgba(255, 59, 48, 0.92)'; ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '600 12px -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`超安全红线 ${cfg.dangerThresholdMv}mV · 请放松`, w / 2, topY + 52);
      ctx.restore();
    }
  },

  _drawRigLayer(ctx, img, pivotX, pivotY, rotRad, scaleY, dx, dy) {
    if (!img) return;
    ctx.save();
    ctx.translate(pivotX + dx, pivotY + dy);
    if (rotRad) ctx.rotate(rotRad);
    if (scaleY !== 1) ctx.scale(1, scaleY);
    ctx.drawImage(img, -pivotX, -pivotY, 136, 136);
    ctx.restore();
  },

  _drawAnimatedPtero(ctx, x, y, phase, scale = 1) {
    const imgs = this._imgs || {};
    ctx.save();
    ctx.translate(x, y);

    // Subtle speed wind trails behind
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(24 * scale, -7 * scale); ctx.lineTo(42 * scale, -7 * scale);
    ctx.moveTo(28 * scale, 3 * scale); ctx.lineTo(46 * scale, 3 * scale);
    ctx.stroke();

    if (imgs.pteroBody && imgs.pteroWfront && imgs.pteroWback) {
      const s = (66 / 136) * scale;
      ctx.scale(s, s);
      ctx.translate(-68, -68);

      const flap = Math.cos(phase); // +1 (wings up) .. -1 (wings swept down)
      const sy = flap >= 0 ? (0.12 + 0.88 * flap) : (-0.10 + 0.78 * flap);
      const bob = -flap * 4.5;
      const tilt = Math.sin(phase) * 0.08;

      this._drawRigLayer(ctx, imgs.pteroWback, 36, 48, tilt - (1 - flap) * 0.12, sy, 0, bob);
      this._drawRigLayer(ctx, imgs.pteroBody, 60, 68, tilt, 1, 0, bob);
      this._drawRigLayer(ctx, imgs.pteroWfront, 71, 71, tilt + (1 - flap) * 0.14, sy, 0, bob);
    } else if (imgs.ptero) {
      ctx.drawImage(imgs.ptero, -34 * scale, -28 * scale, 68 * scale, 56 * scale);
    }
    ctx.restore();
  },

  _drawAnimatedDino(ctx, x, y, animTick, isJumping, vy, dashOn, squash = 0, hurtFrames = 0) {
    const imgs = this._imgs || {};
    ctx.save();
    ctx.translate(x, y);

    // Golden Fever Rampage Aura OR Blue Magnet Field Ring
    if (dashOn) {
      const pulse = 54 + Math.sin((this._tick || 0) * 0.35) * 5;
      const g = ctx.createRadialGradient(4, -44, 12, 4, -44, pulse);
      g.addColorStop(0, 'rgba(254, 240, 138, 0.14)');
      g.addColorStop(0.72, 'rgba(250, 204, 21, 0.36)');
      g.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(4, -44, pulse, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(4, -44, 48, 0, Math.PI * 2); ctx.stroke();
    } else if (this._magnetTimer > 0) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + 0.25 * Math.sin((this._tick || 0) * 0.25)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(4, -44, 46, 0, Math.PI * 2); ctx.stroke();
    }

    if (hurtFrames > 0 && Math.floor(hurtFrames / 3) % 2 === 1) {
      ctx.globalAlpha = 0.55;
    }

    // Elastic Squash & Stretch pivoted right at 3D T-Rex feet (y = 0)
    const sx = 1 + squash * 0.20;
    const sy = 1 - squash * 0.18;
    const pitch = isJumping ? Math.max(-0.14, Math.min(0.14, -vy * 0.009)) : 0;
    ctx.scale(sx, sy);
    if (pitch) ctx.rotate(pitch);

    // 3D 云朵小骑士骑坐在恐龙背鞍上（先画骑士下半身被恐龙背自然遮挡，避免浮空穿模！）
    const rideBob = isJumping ? -3 : Math.abs(Math.sin(animTick * 0.78)) * -3;
    const rideTilt = isJumping ? 0.14 : (0.06 + Math.sin(animTick * 0.78) * 0.05);
    if (imgs.msKnight) {
      ctx.save();
      ctx.translate(-15, -58 + rideBob);
      ctx.rotate(rideTilt);
      if ((this._dinoRoarFrames || 0) > 0) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.beginPath(); ctx.arc(0, -6, 26, 0, Math.PI * 2); ctx.fill();
      } else if (this._zone === 'danger') {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
        ctx.beginPath(); ctx.arc(0, -6, 24, 0, Math.PI * 2); ctx.fill();
      }
      ctx.drawImage(imgs.msKnight, -22, -30, 44, 56);
      if (this._zone === 'danger') {
        ctx.fillStyle = '#fecaca';
        ctx.font = '700 10px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('慢一点~', 0, -34);
      }
      ctx.restore();
    }

    // 16-Frame 3D Pixar-Vinyl Baby T-Rex Skeletal Atlas (4x4 grid of 112x112 cells)
    if (imgs.dinoSheet) {
      let frameIdx;
      if (hurtFrames > 8) {
        frameIdx = 14; // 3D Hurt wince
      } else if ((this._dinoRoarFrames || 0) > 0) {
        frameIdx = 15; // 3D Fever Rampage dash!
      } else if (isJumping) {
        if (vy > 8.5) frameIdx = 9;       // 3D Launch push-off
        else if (vy > 2.8) frameIdx = 10; // 3D Rising
        else if (vy > -2.8) frameIdx = 11;// 3D Apex glide
        else if (vy > -8.5) frameIdx = 12;// 3D Descending
        else frameIdx = 13;               // 3D Landing brace
      } else {
        frameIdx = Math.floor(Math.max(0, animTick)) % 8; // Full 8-frame 60fps 3D elliptical gait!
      }
      const cw = 112, ch = 112;
      const col = frameIdx % 4;
      const row = Math.floor(frameIdx / 4);
      const dw = 104, dh = 104;
      ctx.drawImage(imgs.dinoSheet, col * cw, row * ch, cw, ch, -dw * 0.49, -dh + 7, dw, dh);
    } else if (imgs.dino) {
      ctx.drawImage(imgs.dino, -50, -96, 100, 100);
    }

    // 恐龙背上的棕色皮质马鞍绑带 + 缰绳（把骑士和恐龙牢牢融合为一体！）
    if (imgs.msKnight) {
      ctx.save();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      // Saddle girth strap hugging dino back
      ctx.beginPath();
      ctx.moveTo(-19, -43 + rideBob * 0.4);
      ctx.quadraticCurveTo(-9, -37 + rideBob * 0.4, -2, -45 + rideBob * 0.4);
      ctx.stroke();
      // Saddle gold buckle + rein up to dino collar
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-10, -54 + rideBob);
      ctx.quadraticCurveTo(-2, -48 + rideBob * 0.5, 4, -53);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(-10, -40 + rideBob * 0.4, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  },

  _drawTugFighter(ctx, cx, cy, isTop, power, overheated, frenzy, tick) {
    // Facing direction: top fighter faces DOWN (+1), bottom fighter faces UP (-1)
    const dir = isTop ? 1 : -1;
    const pulling = !overheated && power >= 0.18;
    const phase = tick * (pulling ? (0.18 + power * 0.12) : 0.08);
    // Smooth athletic lean-back when pulling, slip forward when overheated, gentle breath when idle
    const pullBack = overheated ? -8 : (pulling ? (power * 14) : Math.sin(phase) * 2.2);
    const swayX = overheated ? Math.sin(tick * 0.2) * 3 : (pulling ? Math.sin(phase) * 2.5 : 0);
    const stompL = pulling ? Math.sin(phase) * 6 : 0;
    const stompR = pulling ? Math.sin(phase + Math.PI) * 6 : 0;

    const mainCol = overheated ? '#ef4444' : (isTop ? '#f97316' : '#0ea5e9');
    const darkCol = overheated ? '#991b1b' : (isTop ? '#c2410c' : '#0369a1');
    const lightCol = overheated ? '#fecaca' : (isTop ? '#fed7aa' : '#bae6fd');

    ctx.save();
    ctx.translate(cx + swayX, cy - dir * pullBack);

    // 1. Frenzy / Active Power Aura Ring
    if (frenzy || pulling) {
      const auraR = 40 + (pulling ? power * 10 : 0) + Math.sin(tick * 0.18) * 3;
      ctx.strokeStyle = frenzy ? 'rgba(250, 204, 21, 0.7)' : (isTop ? 'rgba(249, 115, 22, 0.35)' : 'rgba(14, 165, 233, 0.35)');
      ctx.lineWidth = frenzy ? 4 : 3;
      ctx.beginPath(); ctx.arc(0, 0, auraR, 0, Math.PI * 2); ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.beginPath(); ctx.ellipse(0, -dir * 4, 34, 14, 0, 0, Math.PI * 2); ctx.fill();

    // 2. Articulated Stomping Boots (alternating brace steps when pulling!)
    for (const [bx, st] of [[-18, stompL], [18, stompR]]) {
      ctx.fillStyle = darkCol;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      this._roundRect(ctx, bx - 9, -dir * (10 + st) - 7, 18, 14, 7);
      ctx.fill(); ctx.stroke();
    }

    // 3. Sturdy Q-Mecha / Power-Fighter Torso
    const bodyGrad = ctx.createLinearGradient(-24, -24, 24, 24);
    bodyGrad.addColorStop(0, lightCol);
    bodyGrad.addColorStop(0.35, mainCol);
    bodyGrad.addColorStop(1, darkCol);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.2;
    this._roundRect(ctx, -26, -18, 52, 36, 16);
    ctx.fill(); ctx.stroke();

    // Shoulder pads
    ctx.fillStyle = mainCol;
    ctx.beginPath(); ctx.arc(-26, dir * 2, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(26, dir * 2, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // 4. Gripping Arms reaching firmly onto the central energy rope
    const gripY = dir * 32;
    ctx.strokeStyle = darkCol;
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-24, dir * 6); ctx.quadraticCurveTo(-20, dir * 22, -6, gripY);
    ctx.moveTo(24, dir * 6); ctx.quadraticCurveTo(20, dir * 22, 6, gripY);
    ctx.stroke();
    // Glowing power gloves on rope
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(-5, gripY, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(5, gripY, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // 5. Helmeted Hero Head + Expressive Glowing Visor
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(0, -dir * 4, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // Colored helmet crest
    ctx.fillStyle = mainCol;
    ctx.beginPath();
    ctx.arc(0, -dir * 4, 19, isTop ? Math.PI * 1.1 : Math.PI * 0.1, isTop ? Math.PI * 1.9 : Math.PI * 0.9);
    ctx.fill();

    // Expressive visor & eyes (focused when pulling, dizzy/sweating when overheated!)
    ctx.fillStyle = '#0f172a';
    this._roundRect(ctx, -14, dir * 2 - 7, 28, 12, 6);
    ctx.fill();
    ctx.fillStyle = overheated ? '#ff3b30' : (frenzy ? '#fde047' : '#38bdf8');
    if (overheated) {
      // Flashing X-like strained eyes
      ctx.fillRect(-10, dir * 2 - 3, 7, 3);
      ctx.fillRect(3, dir * 2 - 3, 7, 3);
    } else {
      const eyeH = pulling ? 5 : 4;
      ctx.beginPath(); ctx.arc(-6, dir * 2 - 1, eyeH * 0.65, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(6, dir * 2 - 1, eyeH * 0.65, 0, Math.PI * 2); ctx.fill();
    }

    // 6. Overheat Steam Puffs & Sweat Drops (Stage 3 visual cue!)
    if (overheated) {
      for (let s = 0; s < 3; s++) {
        const st = ((tick * 0.04 + s * 0.33) % 1);
        const sx = (s - 1) * 18 + Math.sin(st * 6) * 4;
        const sy = -dir * (24 + st * 28);
        ctx.fillStyle = `rgba(255, 255, 255, ${(1 - st) * 0.85})`;
        ctx.beginPath(); ctx.arc(sx, sy, 5 + st * 6, 0, Math.PI * 2); ctx.fill();
      }
      // Blue sweat drop
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath(); ctx.arc(24, -dir * 12 + Math.sin(tick * 0.25) * 4, 4, 0, Math.PI * 2); ctx.fill();
    }

    ctx.restore();
  },

  _render() {
    const ctx = this._ctx;
    if (!ctx) return;
    const w = this._width;
    const h = this._height;
    const cfg = this.data.config;
    const imgs = this._imgs || {};

    ctx.save();
    if (this._shakeFrames > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    // =================== 0. 双人能量拔河 (100% Same-Screen Dual-Player Tug-of-War!) ===================
    if (this.data.gameMode === 'tug') {
      const topY = (this.data.hudTopPx || 52) + 92;
      const botY = h - 78;
      const midY = (topY + botY) * 0.5;
      const span = (botY - topY) * 0.34;
      const coreY = midY + (this._ropePosSmooth / 100) * span;

      // Top Coral Territory (Opponent) vs Bottom Teal Territory (Me)
      const gTop = ctx.createLinearGradient(0, 0, 0, midY);
      gTop.addColorStop(0, '#fff1e6'); gTop.addColorStop(1, '#fed7aa');
      ctx.fillStyle = gTop; ctx.fillRect(0, 0, w, midY);

      const gBot = ctx.createLinearGradient(0, midY, 0, h);
      gBot.addColorStop(0, '#ccfbf1'); gBot.addColorStop(1, '#e0f2fe');
      ctx.fillStyle = gBot; ctx.fillRect(0, midY, w, h - midY);

      // Frenzy Golden Border Pulse in final 15s
      if (this._battleFrenzy) {
        ctx.strokeStyle = `rgba(245, 158, 11, ${0.45 + 0.35 * Math.sin(this._tick * 0.3)})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, w - 10, h - 10);
      }

      // Center Line + Top/Bottom Victory Goal Lines
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(20, midY); ctx.lineTo(w - 20, midY); ctx.stroke();
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.55)';
      ctx.beginPath(); ctx.moveTo(36, midY - span); ctx.lineTo(w - 36, midY - span); ctx.stroke();
      ctx.strokeStyle = 'rgba(13, 148, 136, 0.55)';
      ctx.beginPath(); ctx.moveTo(36, midY + span); ctx.lineTo(w - 36, midY + span); ctx.stroke();
      ctx.restore();

      const oppY = topY + 62;
      const myY = botY - 64;
      const cx = w * 0.5;

      // Braided Energy Tug Rope + Flowing Power Nodes
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = this._opp.overheated ? '#ef4444' : '#f97316';
      ctx.lineWidth = 10 + this._opp.normPower * 9;
      ctx.beginPath(); ctx.moveTo(cx, oppY + 26); ctx.lineTo(cx, coreY); ctx.stroke();

      ctx.strokeStyle = this._myOverheated ? '#ef4444' : '#0ea5e9';
      ctx.lineWidth = 10 + this._myNormPower * 9;
      ctx.beginPath(); ctx.moveTo(cx, myY - 26); ctx.lineTo(cx, coreY); ctx.stroke();

      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx, oppY + 26); ctx.lineTo(cx, myY - 26); ctx.stroke();

      // Animated energy flow pulses moving along rope toward pulling side
      if (!this._myOverheated && this._myNormPower > 0.2) {
        const ft = (this._tick * 0.045) % 1;
        const py = coreY + (myY - 26 - coreY) * ft;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath(); ctx.arc(cx, py, 5.5, 0, Math.PI * 2); ctx.fill();
      }
      if (!this._opp.overheated && this._opp.normPower > 0.2) {
        const ft = (this._tick * 0.045) % 1;
        const py = coreY + (oppY + 26 - coreY) * ft;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath(); ctx.arc(cx, py, 5.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      // Spawn subtle foot dust particles when fighters pull hard
      if (!this._myOverheated && this._myNormPower > 0.45 && this._tick % 10 === 0) {
        this._sparkles.push({ x: cx + (Math.random() - 0.5) * 34, y: myY + 18, vx: (Math.random() - 0.5) * 1.6, vy: 1.4, r: 4, life: 0.55, color: 'rgba(255,255,255,0.75)' });
      }
      if (!this._opp.overheated && this._opp.normPower > 0.45 && this._tick % 10 === 0) {
        this._sparkles.push({ x: cx + (Math.random() - 0.5) * 34, y: oppY - 18, vx: (Math.random() - 0.5) * 1.6, vy: -1.4, r: 4, life: 0.55, color: 'rgba(255,255,255,0.75)' });
      }

      // Center Clash Energy Core
      ctx.save();
      ctx.translate(cx, coreY);
      const pulse = 1 + Math.sin(this._tick * 0.35) * 0.08;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = this._battleFrenzy ? 'rgba(250, 204, 21, 0.45)' : 'rgba(255, 255, 255, 0.48)';
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
      if (imgs.star) ctx.drawImage(imgs.star, -26, -26, 52, 52);
      ctx.restore();

      // Top Opponent 60fps Articulated Red/Orange Energy Fighter
      this._drawTugFighter(ctx, cx, oppY, true, this._opp.normPower, this._opp.overheated, this._battleFrenzy, this._tick);
      ctx.save();
      ctx.fillStyle = this._opp.overheated ? '#dc2626' : '#c2410c';
      ctx.font = 'bold 12px -apple-system, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(this._opp.overheated ? `${this._opp.name} · 过热打滑!` : `${this._opp.name} · 能量 ${Math.round(this._opp.normPower * 100)}%`, cx, oppY - 46);
      ctx.restore();

      // Bottom My 60fps Articulated Cyan/Blue Energy Fighter
      this._drawTugFighter(ctx, cx, myY, false, this._myNormPower, this._myOverheated, this._battleFrenzy, this._tick);
      ctx.save();
      ctx.fillStyle = this._myOverheated ? '#dc2626' : '#0369a1';
      ctx.font = 'bold 12px -apple-system, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(this._myOverheated ? '己方过热打滑 · 快放松!' : `己方稳控输出 · 能量 ${Math.round(this._myNormPower * 100)}%`, cx, myY + 50);
      ctx.restore();

    // =================== 1. 雷电战机 3D PBR 科幻机甲版 (高轨行星环深空 + 3D金属机甲 + 全息锁定环 + 六边形力场护盾) ===================
    } else if (this.data.gameMode === 'raiden') {
      const sec = (this._raidenSector || 0) % 4;
      const SECTORS = [
        { c0: '#030816', c1: '#071735', tint: 'rgba(14, 165, 233, 0.08)', neb: 'rgba(56, 189, 248, 0.18)', grid: 'rgba(56, 189, 248, 0.11)' },
        { c0: '#0e0520', c1: '#1d0c3d', tint: 'rgba(168, 85, 247, 0.16)', neb: 'rgba(192, 132, 252, 0.20)', grid: 'rgba(192, 132, 252, 0.12)' },
        { c0: '#17060d', c1: '#2f0d19', tint: 'rgba(244, 63, 94, 0.16)', neb: 'rgba(251, 113, 133, 0.18)', grid: 'rgba(251, 113, 133, 0.12)' },
        { c0: '#130e04', c1: '#281d08', tint: 'rgba(234, 179, 8, 0.14)', neb: 'rgba(250, 204, 21, 0.17)', grid: 'rgba(250, 204, 21, 0.12)' },
      ];
      const st = SECTORS[sec];

      // Layer 1: 3D 高轨行星大气弧光与轨道星环背景（微视差浮动 + 四星域光影滤镜）
      if (imgs.ksOrbitalBg) {
        const driftY = Math.sin(this._tick * 0.008) * 14;
        ctx.drawImage(imgs.ksOrbitalBg, -8, -18 + driftY, w + 16, h + 36);
        if (sec > 0) {
          ctx.fillStyle = st.tint;
          ctx.fillRect(0, 0, w, h);
        }
      } else {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, st.c0); g.addColorStop(1, st.c1);
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }

      // Layer 2: 3D 透视全息跃迁网格线（营造高空俯视立体纵深感）
      ctx.save();
      ctx.strokeStyle = st.grid;
      ctx.lineWidth = 1;
      const vpX = w * 0.5, vpY = -120;
      for (let ln = -3; ln <= 3; ln++) {
        ctx.beginPath();
        ctx.moveTo(vpX + ln * 18, vpY);
        ctx.lineTo(vpX + ln * 115, h);
        ctx.stroke();
      }
      const gridScroll = (this._tick * 2.4) % 90;
      for (let gy = gridScroll; gy < h; gy += 90) {
        ctx.globalAlpha = Math.min(1, gy / h) * 0.65;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
      }
      ctx.restore();

      // Layer 3: 轻量化动态星云辉光（零 per-frame Gradient 分配）+ 视差星尘流
      const nebY = ((this._tick * 0.75) % (h + 260)) - 130;
      ctx.fillStyle = st.neb;
      ctx.beginPath(); ctx.arc(w * 0.65, nebY, 130, 0, Math.PI * 2); ctx.fill();

      for (let i = 0; i < this._spaceStars.length; i++) {
        const s = this._spaceStars[i];
        const fast = s.vy > 3.0;
        ctx.fillStyle = i % 3 === 0 ? '#38bdf8' : 'rgba(255,255,255,0.82)';
        if (fast) {
          ctx.fillRect(s.x, s.y, 1.5, 10 + s.vy * 2.4);
        } else {
          ctx.fillRect(s.x, s.y, s.r * 1.6, s.r * 1.6);
        }
      }

      // 纵向高能激光预警通道与多层体积光束
      if (this._laserHazard) {
        const lh = this._laserHazard;
        ctx.save();
        if (lh.warnTicks > 0) {
          const blink = 0.14 + 0.16 * Math.sin(this._tick * 0.55);
          ctx.fillStyle = `rgba(244, 63, 94, ${blink})`;
          ctx.fillRect(lh.x - lh.w / 2, 0, lh.w, h);
          ctx.setLineDash([8, 6]);
          ctx.strokeStyle = 'rgba(251, 113, 133, 0.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(lh.x - lh.w / 2, 0); ctx.lineTo(lh.x - lh.w / 2, h);
          ctx.moveTo(lh.x + lh.w / 2, 0); ctx.lineTo(lh.x + lh.w / 2, h);
          ctx.stroke();
          ctx.fillStyle = '#fecdd3';
          ctx.font = '900 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('! 高能光束锁定 · 快机动闪避 !', lh.x, (this.data.hudTopPx || 52) + 86);
        } else {
          const lg = ctx.createLinearGradient(lh.x - lh.w * 0.8, 0, lh.x + lh.w * 0.8, 0);
          lg.addColorStop(0, 'rgba(244, 63, 94, 0)');
          lg.addColorStop(0.25, 'rgba(244, 63, 94, 0.55)');
          lg.addColorStop(0.5, '#ffffff');
          lg.addColorStop(0.75, 'rgba(244, 63, 94, 0.55)');
          lg.addColorStop(1, 'rgba(244, 63, 94, 0)');
          ctx.fillStyle = lg;
          ctx.fillRect(lh.x - lh.w * 0.8, 0, lh.w * 1.6, h);
        }
        ctx.restore();
      }

      // Boss 登场全息科幻红黑警报灯带
      if (this._bossWarnTicks > 0) {
        const wy = (this.data.hudTopPx || 52) + 96;
        const pulseA = 0.75 + 0.22 * Math.sin(this._tick * 0.45);
        ctx.save();
        ctx.fillStyle = `rgba(127, 29, 29, ${pulseA})`;
        ctx.fillRect(0, wy - 24, w, 48);
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, wy - 24); ctx.lineTo(w, wy - 24);
        ctx.moveTo(0, wy + 24); ctx.lineTo(w, wy + 24);
        ctx.stroke();
        ctx.fillStyle = '#fff1f2';
        ctx.font = '900 15px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('WARNING · 重装无畏母舰跃迁接近', w * 0.5, wy);
        ctx.restore();
      }

      const jx = this._jetX, jy = h - 122;

      // 三部位 3D 重装无畏母舰 Boss（无缝咬合左右重甲副翼 + 60fps 追踪炮塔 + 反应堆呼吸辉光 + 全息锁定环）
      if (this._boss) {
        const bs = this._boss;
        const hoverY = Math.sin(this._tick * 0.07) * 5;
        const by = bs.y + hoverY;
        const rage = bs.hpL <= 0 && bs.hpR <= 0;

        ctx.save();
        ctx.translate(bs.x, by);

        // 3D 高空投影暗影（营造悬浮立体层次）
        ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
        ctx.beginPath(); ctx.ellipse(10, 18, bs.hpL > 0 || bs.hpR > 0 ? 78 : 44, 58, 0, 0, Math.PI * 2); ctx.fill();

        // 母舰底部能量场（零 Gradient 分配）
        ctx.fillStyle = rage ? 'rgba(244, 63, 94, 0.22)' : 'rgba(56, 189, 248, 0.18)';
        ctx.beginPath(); ctx.arc(0, 4, 76, 0, Math.PI * 2); ctx.fill();

        // 左翼 3D 重甲舱（镜像严丝合缝咬合在 -45px 接驳口）
        if (bs.hpL > 0) {
          ctx.save();
          ctx.translate(-45, 7);
          if (bs.flashL > 0) ctx.globalAlpha = 0.6;
          if (imgs.ksBossWing) {
            ctx.save();
            ctx.scale(-1, 1);
            ctx.drawImage(imgs.ksBossWing, -25, -59, 50, 118);
            ctx.restore();
          }
          const angL = Math.atan2(jx - (bs.x - 45), jy - (by + 28));
          ctx.translate(-3, 22);
          ctx.rotate(-angL);
          if (imgs.ksTurret) ctx.drawImage(imgs.ksTurret, -4.5, -5, 9, 32);
          ctx.restore();
        }
        // 右翼 3D 重甲舱（严丝合缝咬合在 +45px 接驳口）
        if (bs.hpR > 0) {
          ctx.save();
          ctx.translate(45, 7);
          if (bs.flashR > 0) ctx.globalAlpha = 0.6;
          if (imgs.ksBossWing) {
            ctx.drawImage(imgs.ksBossWing, -25, -59, 50, 118);
          }
          const angR = Math.atan2(jx - (bs.x + 45), jy - (by + 28));
          ctx.translate(3, 22);
          ctx.rotate(-angR);
          if (imgs.ksTurret) ctx.drawImage(imgs.ksTurret, -4.5, -5, 9, 32);
          ctx.restore();
        }

        // 中央 3D 核心舰体（88:148 精确无拉伸比例 -> 82x138）
        if (imgs.ksBossCore) {
          ctx.drawImage(imgs.ksBossCore, -41, -69, 82, 138);
        }

        // 中央青紫反应堆 60fps 呼吸能量核（双层轻量化光晕，零 Gradient 分配）
        const corePulse = 12 + Math.sin(this._tick * 0.2) * 3;
        ctx.fillStyle = rage ? 'rgba(251, 113, 133, 0.36)' : 'rgba(56, 189, 248, 0.36)';
        ctx.beginPath(); ctx.arc(0, 2, corePulse * 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath(); ctx.arc(0, 2, corePulse * 0.55, 0, Math.PI * 2); ctx.fill();

        // 全息分段旋转战术锁定环
        ctx.save();
        ctx.translate(0, 2);
        ctx.rotate(this._tick * 0.035);
        ctx.strokeStyle = rage ? 'rgba(251, 113, 133, 0.72)' : 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = 1.6;
        for (let seg = 0; seg < 3; seg++) {
          ctx.beginPath();
          ctx.arc(0, 0, 26, seg * (Math.PI * 2 / 3), seg * (Math.PI * 2 / 3) + 1.15);
          ctx.stroke();
        }
        ctx.restore();

        if (bs.flashCore > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.42)';
          ctx.beginPath(); ctx.ellipse(0, 0, 38, 62, 0, 0, Math.PI * 2); ctx.fill();
        }

        // 科幻装甲血条（带发光进度边）
        this._roundRect(ctx, -66, -80, 132, 9, 4.5);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.88)'; ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)'; ctx.lineWidth = 1; ctx.stroke();
        const totalBossHp = Math.max(0, bs.hp) + Math.max(0, bs.hpL) + Math.max(0, bs.hpR);
        const totalBossMax = bs.maxHp + bs.maxHpL + bs.maxHpR;
        this._roundRect(ctx, -64, -78, 128 * (totalBossHp / totalBossMax), 5, 2.5);
        ctx.fillStyle = rage ? '#fb7185' : '#38bdf8'; ctx.fill();
        ctx.restore();
      }

      // 3D 全息旋转能量晶核道具（零 Gradient 分配，流畅 60fps）
      for (let i = 0; i < this._powerups.length; i++) {
        const p = this._powerups[i];
        const bob = Math.sin(this._tick * 0.14 + i) * 4;
        const col = p.kind === 'S' ? '#facc15' : (p.kind === 'W' ? '#4ade80' : '#38bdf8');
        const rgba = p.kind === 'S' ? 'rgba(250, 204, 21, 0.26)' : (p.kind === 'W' ? 'rgba(74, 222, 128, 0.26)' : 'rgba(56, 189, 248, 0.26)');
        ctx.save();
        ctx.translate(p.x, p.y + bob);
        ctx.fillStyle = rgba;
        ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, Math.PI * 2); ctx.fill();

        ctx.rotate(this._tick * 0.08 + i);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(0, 0, 17, 7, 0.4, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, 17, 7, -0.4, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      // 高能体积等离子光束、尾迹追踪微导弹 & 敌方等离子星弹
      for (let i = 0; i < this._bullets.length; i++) {
        const b = this._bullets[i];
        ctx.save();
        ctx.translate(b.x, b.y);
        if (b.vx) ctx.rotate(Math.atan2(b.vx, -b.vy));
        // 外层等离子辉光罩 + 亮白高能核芯
        ctx.fillStyle = b.hi ? 'rgba(56, 189, 248, 0.42)' : 'rgba(125, 211, 252, 0.34)';
        this._roundRect(ctx, b.hi ? -6.5 : -4.5, -20, b.hi ? 13 : 9, b.hi ? 38 : 30, 5); ctx.fill();
        ctx.fillStyle = b.hi ? '#38bdf8' : '#7dd3fc';
        this._roundRect(ctx, b.hi ? -3.5 : -2.4, -18, b.hi ? 7 : 4.8, b.hi ? 32 : 24, 3); ctx.fill();
        ctx.fillStyle = '#ffffff';
        this._roundRect(ctx, -1.3, -16, 2.6, b.hi ? 26 : 18, 1.3); ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < this._missiles.length; i++) {
        const m = this._missiles[i];
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(Math.atan2(m.vx, -m.vy));
        ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.beginPath(); ctx.arc(0, 10, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e2e8f0';
        this._roundRect(ctx, -3, -10, 6, 18, 3); ctx.fill();
        ctx.fillStyle = '#facc15';
        this._roundRect(ctx, -2.5, -10, 5, 6, 2); ctx.fill();
        ctx.restore();
      }
      for (let i = 0; i < this._enemyBullets.length; i++) {
        const eb = this._enemyBullets[i];
        ctx.fillStyle = 'rgba(244, 63, 94, 0.35)';
        ctx.beginPath(); ctx.arc(eb.x, eb.y, 9.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath(); ctx.arc(eb.x, eb.y, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(eb.x, eb.y, 2.5, 0, Math.PI * 2); ctx.fill();
      }

      // 旋转太空陨石（3D 阴影 + 60fps 自旋）
      for (let i = 0; i < this._meteors.length; i++) {
        const mt = this._meteors[i];
        const sp = mt.big ? imgs.ksMeteor1 : imgs.ksMeteor2;
        const sz = mt.big ? 58 : 34;
        ctx.save();
        ctx.translate(mt.x, mt.y);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
        ctx.beginPath(); ctx.arc(6, 10, mt.r * 0.9, 0, Math.PI * 2); ctx.fill();
        ctx.rotate(mt.rot);
        if (sp) {
          ctx.drawImage(sp, -sz / 2, -sz * 0.44, sz, sz * 0.88);
        } else {
          ctx.fillStyle = '#78716c';
          ctx.beginPath(); ctx.arc(0, 0, mt.r, 0, Math.PI * 2); ctx.fill();
        }
        if (mt.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.48)';
          ctx.beginPath(); ctx.arc(0, 0, mt.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // 3D 金属机甲敌军编队（黑赤突击机 + 重装黑金炮艇 + 3D 侧倾投影 + 反应堆红光呼吸）
      for (let i = 0; i < this._enemies.length; i++) {
        const e = this._enemies[i];
        if (e.elite && e.shootCd <= 18 && e.shootCd > 0) {
          ctx.save();
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = `rgba(251, 113, 133, ${0.45 + 0.4 * Math.sin(this._tick * 0.6)})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(e.x, e.y + 26); ctx.lineTo(jx, jy); ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.translate(e.x, e.y);

        // 3D 高空投影
        ctx.fillStyle = 'rgba(2, 6, 23, 0.46)';
        ctx.beginPath(); ctx.ellipse(7, 12, e.elite ? 26 : 20, e.elite ? 22 : 18, 0, 0, Math.PI * 2); ctx.fill();

        const bankE = e.kind === 'ufo'
          ? Math.cos(e.phase || 0) * -0.24
          : (e.elite ? Math.sin(this._tick * 0.08 + i) * 0.07 : (e.vx || 0) * -0.09);
        ctx.rotate(bankE);
        ctx.scale(1 - Math.abs(bankE) * 0.25, 1);

        if (e.elite && imgs.ksEnemy2) {
          ctx.drawImage(imgs.ksEnemy2, -33, -30, 66, 61);
        } else if (imgs.ksEnemy1) {
          ctx.drawImage(imgs.ksEnemy1, -27, -26, 54, 51);
        }

        // 敌机赤红能量核呼吸微光（零 Gradient 分配）
        const er = 6.5 + Math.sin(this._tick * 0.22 + i) * 1.8;
        ctx.fillStyle = 'rgba(244, 63, 94, 0.42)';
        ctx.beginPath(); ctx.arc(0, -4, er, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255, 241, 242, 0.85)';
        ctx.beginPath(); ctx.arc(0, -4, er * 0.42, 0, Math.PI * 2); ctx.fill();

        if (e.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.52)';
          ctx.beginPath(); ctx.arc(0, 0, e.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // 3D 金星弧线飞入右上角计分牌
      if (imgs.star && this._flyCoins.length > 0) {
        for (let i = 0; i < this._flyCoins.length; i++) {
          const fc = this._flyCoins[i];
          if (fc.t < 0) continue;
          const u = 1 - fc.t;
          const fx = u * u * fc.x + 2 * u * fc.t * fc.cx + fc.t * fc.t * fc.tx;
          const fy = u * u * fc.y + 2 * u * fc.t * fc.cy + fc.t * fc.t * fc.ty;
          const sc = 1 - fc.t * 0.25;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(fc.t * 5);
          ctx.scale(sc, sc);
          ctx.drawImage(imgs.star, -13, -13, 26, 26);
          ctx.restore();
        }
      }

      // 主角 3D 钛银重型机甲战机 + 双侧 3D 浮游僚机 + 马赫环等离子喷焰 + 六边形全息蜂窝力场护盾
      const bank = Math.max(-0.26, Math.min(0.26, (this._jetVx || 0) * 0.034));
      const spanMv = Math.max(110, Number(cfg.warningThresholdMv || 180) * 0.92);
      const emgBoost = Math.max(0, Math.min(1, this._inputMv / spanMv));

      // 双侧 3D 浮游僚机（80:67 精确比例 -> 44x37，带 3D 投影与青色核心辉光）
      if ((this._wingmanDeploy || 0) > 0.05 && imgs.ksWingman) {
        const dep = this._wingmanDeploy;
        const bobW = Math.sin(this._tick * 0.18) * 3.5;
        for (const dir of [-1, 1]) {
          ctx.save();
          ctx.globalAlpha = dep;
          ctx.translate(jx + dir * 50 * dep, jy + 12 + bobW);
          ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
          ctx.beginPath(); ctx.ellipse(5, 12, 16, 12, 0, 0, Math.PI * 2); ctx.fill();
          ctx.rotate(bank * 0.85);
          ctx.scale(1 - Math.abs(bank) * 0.25, 1);
          // 僚机双喷口等离子尾焰
          const wfH = 14 + emgBoost * 10 + Math.sin(this._tick * 0.9) * 3;
          for (const wnx of [-5, 5]) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
            ctx.beginPath(); ctx.moveTo(wnx - 3, 14); ctx.lineTo(wnx, 14 + wfH); ctx.lineTo(wnx + 3, 14); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath(); ctx.moveTo(wnx - 1.4, 14); ctx.lineTo(wnx, 14 + wfH * 0.55); ctx.lineTo(wnx + 1.4, 14); ctx.closePath(); ctx.fill();
          }
          ctx.drawImage(imgs.ksWingman, -22, -18.5, 44, 37);
          ctx.restore();
        }
      }

      ctx.save();
      ctx.translate(jx, jy);

      // 主机 3D 高空投影（随侧倾动态偏移，立体悬浮感拉满）
      ctx.fillStyle = 'rgba(2, 6, 23, 0.50)';
      ctx.beginPath(); ctx.ellipse(8 + bank * 24, 16, 30, 24, 0, 0, Math.PI * 2); ctx.fill();

      ctx.save();
      ctx.rotate(bank);
      ctx.scale(1 - Math.abs(bank) * 0.32, 1);

      // 60fps 马赫环双引擎等离子喷焰（多层纯色零 Gradient 分配，极速顺滑）
      const flameH = 22 + emgBoost * 24 + Math.sin(this._tick * 0.95) * 5;
      for (const nx of [-10, 10]) {
        ctx.fillStyle = 'rgba(37, 99, 235, 0.42)';
        ctx.beginPath(); ctx.moveTo(nx - 7.5, 26); ctx.lineTo(nx, 26 + flameH * 1.15); ctx.lineTo(nx + 7.5, 26); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.moveTo(nx - 5, 26); ctx.lineTo(nx, 26 + flameH * 0.88); ctx.lineTo(nx + 5, 26); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.moveTo(nx - 2.4, 27); ctx.lineTo(nx, 27 + flameH * 0.5); ctx.lineTo(nx + 2.4, 27); ctx.closePath(); ctx.fill();
      }

      // 双电磁轨道炮枪口星芒闪光（零 Gradient 分配）
      if (this._muzzleFlash > 0) {
        for (const mx of [-12, 12]) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.48)';
          ctx.beginPath(); ctx.arc(mx, -34, 11, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(mx, -34, 5, 0, Math.PI * 2); ctx.fill();
        }
      }

      // 主角 3D 金属机甲战机（124:113 原始比例无拉伸 -> 78x71）
      if (imgs.jet) {
        ctx.drawImage(imgs.jet, -39, -35.5, 78, 71);
      }

      // 机身中央反应堆 60fps 青色等离子呼吸光晕（零 Gradient 分配）
      const coreR = 9.5 + emgBoost * 5.5 + Math.sin(this._tick * 0.25) * 1.6;
      ctx.fillStyle = `rgba(56, 189, 248, ${0.36 + emgBoost * 0.28})`;
      ctx.beginPath(); ctx.arc(0, 3, coreR, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath(); ctx.arc(0, 3, coreR * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // 超红线武器过热电弧告警
      if (this._zone === 'danger' && this._tick % 4 < 2) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.stroke();
      }

      // 3D 全息六边形蜂窝能量护盾（零 Gradient 分配）
      if (this._shield) {
        ctx.save();
        const shR = 46;
        ctx.rotate(this._tick * 0.025);
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k;
          const px = Math.cos(a) * shR, py = Math.sin(a) * shR;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.fill();
        ctx.strokeStyle = `rgba(125, 211, 252, ${0.7 + 0.25 * Math.sin(this._tick * 0.18)})`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      // 左侧紧凑科幻「EMP 超载能量槽」（蓄满 100% 自动清屏暴击）
      const odX = 16, odY = h - 186, odH = 98, odW = 8;
      ctx.save();
      this._roundRect(ctx, odX, odY, odW, odH, 4);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)'; ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
      const odPct = Math.max(0, Math.min(1, (this._overdrive || 0) / 100));
      if (odPct > 0.02) {
        const fh = (odH - 4) * odPct;
        this._roundRect(ctx, odX + 2, odY + odH - 2 - fh, odW - 4, fh, 2);
        ctx.fillStyle = odPct >= 0.85 ? '#fde047' : '#38bdf8';
        ctx.fill();
      }
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('EMP', odX - 2, odY - 6);
      ctx.restore();

      // EMP 全屏脉冲闪光
      if (this._empFlash > 0) {
        ctx.fillStyle = `rgba(125, 211, 252, ${this._empFlash * 0.35})`;
        ctx.fillRect(0, 0, w, h);
      }

      // 右下角 3D 全息战机领航员通讯窗（零渐变 60fps，随肌电状态变色互动）
      if (imgs.msPilot) {
        const isDanger = this._zone === 'danger';
        const isBoost = this._zone === 'target' || this._empFlash > 0;
        const hx = w - 76, hy = h - 178, hw = 64, hh = 74;
        const jitterX = isDanger ? Math.sin(this._tick * 1.4) * 2.5 : 0;
        const bobY = isBoost ? Math.sin(this._tick * 0.28) * 3 : Math.sin(this._tick * 0.1) * 1.5;
        ctx.save();
        ctx.translate(hx + jitterX, hy);
        this._roundRect(ctx, 0, 0, hw, hh, 14);
        ctx.fillStyle = isDanger ? 'rgba(127, 29, 29, 0.62)' : (isBoost ? 'rgba(8, 47, 73, 0.72)' : 'rgba(15, 23, 42, 0.58)');
        ctx.fill();
        ctx.strokeStyle = isDanger ? '#f87171' : (isBoost ? '#38bdf8' : 'rgba(94, 234, 212, 0.55)');
        ctx.lineWidth = isBoost ? 2 : 1.3;
        ctx.stroke();
        ctx.drawImage(imgs.msPilot, 6, 3 + bobY, 52, 60);
        // Subtle hologram scanlines
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        for (let sy = 8; sy < hh - 16; sy += 6) ctx.fillRect(4, sy, hw - 8, 1.5);
        // Compact status badge
        ctx.fillStyle = isDanger ? '#fca5a5' : (isBoost ? '#fde047' : '#5eead4');
        ctx.font = '700 9px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isDanger ? '放松散热!' : (isBoost ? '火力全开' : '领航中'), hw * 0.5, hh - 6);
        ctx.restore();
      }

      // Same-Screen Opponent Fighter Jet + Real Coral Plasma Bolts
      if (this.data.battleMode && this._opp) {
        for (let i = 0; i < this._oppBullets.length; i++) {
          const ob = this._oppBullets[i];
          ctx.fillStyle = '#fb923c';
          this._roundRect(ctx, ob.x - 3, ob.y - 12, 6, 16, 3); ctx.fill();
          ctx.fillStyle = '#fff7ed';
          this._roundRect(ctx, ob.x - 1.2, ob.y - 10, 2.4, 11, 1); ctx.fill();
        }
        const ox = Math.max(42, Math.min(w - 42, this._oppJetX || this._opp.posSmooth * w));
        const oy = h - 160;
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.translate(ox, oy);
        ctx.strokeStyle = this._opp.overheated ? '#ef4444' : '#fb923c';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 36, 0, Math.PI * 2); ctx.stroke();
        if (imgs.jet) ctx.drawImage(imgs.jet, -32, -32, 64, 64);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#fed7aa'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(this._opp.overheated ? '对手过热' : '对手', 0, -40);
        ctx.restore();
      }

    // =================== 2. 快跑小恐龙 3.0 (Quaternius CC0 3D骨骼霸王龙 + 三大无缝生态奇观 + 黄金分割立体峡谷跑道) ===================
    } else if (this.data.gameMode === 'dino') {
      const distScroll = this._dinoDistPx || (this._scrollX * 1.5) || 0;
      const distM = Math.floor(distScroll / 28);
      // 3 Dynamic Biomes cycling every 180m: 0=翡翠绿洲 (Oasis), 1=红岩落日 (Sunset Canyon), 2=极光星夜 (Aurora Night)
      const biomeIdx = Math.floor(distM / 180) % 3;
      const targetSunset = biomeIdx === 1 ? 1 : 0;
      const targetNight = biomeIdx === 2 ? 1 : 0;
      this._sunsetBlend = (this._sunsetBlend || 0) + (targetSunset - (this._sunsetBlend || 0)) * 0.022;
      this._nightBlend = (this._nightBlend || 0) + (targetNight - (this._nightBlend || 0)) * 0.022;
      const sb = Math.max(0, Math.min(1, this._sunsetBlend || 0));
      const nb = Math.max(0, Math.min(1, this._nightBlend || 0));

      const mix3 = (cDay, cSun, cNit) => {
        const wDay = Math.max(0, 1 - sb - nb);
        const r = Math.round(cDay[0] * wDay + cSun[0] * sb + cNit[0] * nb);
        const g = Math.round(cDay[1] * wDay + cSun[1] * sb + cNit[1] * nb);
        const b = Math.round(cDay[2] * wDay + cSun[2] * sb + cNit[2] * nb);
        return `rgb(${r},${g},${b})`;
      };

      // Golden-Ratio Portrait Track Elevation (lifts stage out of bottom margin, zero empty sky!)
      const groundY = h - 186;

      // 1. Cached Multi-Biome Atmospheric Sky & Static Gradients (avoids 6 GPU gradient allocations/frame!)
      const gradKey = `${Math.round(sb * 20)}_${Math.round(nb * 20)}_${w}_${h}`;
      let gc = this._dinoGradCache;
      if (!gc || gc.key !== gradKey) {
        const skyG = ctx.createLinearGradient(0, 0, 0, groundY);
        skyG.addColorStop(0, mix3([56, 178, 246], [153, 46, 98], [13, 18, 52]));
        skyG.addColorStop(0.48, mix3([148, 224, 252], [244, 114, 72], [29, 38, 98]));
        skyG.addColorStop(1, mix3([254, 243, 199], [253, 204, 118], [58, 64, 136]));

        const sunX0 = w - 74, sunY0 = 166 + sb * 46;
        const halo = ctx.createRadialGradient(sunX0, sunY0, 8, sunX0, sunY0, 68);
        halo.addColorStop(0, sb > 0.4 ? 'rgba(254, 215, 170, 0.85)' : 'rgba(254, 249, 195, 0.78)');
        halo.addColorStop(1, 'rgba(254, 240, 138, 0)');

        const hazeG = ctx.createLinearGradient(0, groundY - 90, 0, groundY);
        hazeG.addColorStop(0, 'rgba(254, 243, 199, 0)');
        hazeG.addColorStop(1, nb > 0.35 ? `rgba(38, 44, 108, ${0.36 * nb})` : 'rgba(254, 236, 196, 0.36)');

        const duneG = ctx.createLinearGradient(0, groundY - 56, 0, groundY);
        duneG.addColorStop(0, mix3([245, 200, 118], [222, 114, 64], [72, 64, 152]));
        duneG.addColorStop(1, mix3([214, 154, 82], [172, 76, 48], [46, 40, 112]));

        const dockG = ctx.createLinearGradient(0, h - 86, 0, h);
        dockG.addColorStop(0, 'rgba(15, 23, 42, 0)');
        dockG.addColorStop(0.38, 'rgba(15, 23, 42, 0.54)');
        dockG.addColorStop(1, 'rgba(15, 23, 42, 0.78)');

        gc = {
          key: gradKey, skyG, halo, hazeG, duneG, dockG,
          ridgeCol: mix3([158, 206, 226], [186, 90, 98], [36, 42, 104]),
          mesaShadowCol: mix3([176, 108, 72], [122, 42, 56], [34, 32, 88]),
          mesaSunCol: mix3([232, 168, 106], [196, 86, 68], [58, 54, 132]),
        };
        this._dinoGradCache = gc;
      }
      ctx.fillStyle = gc.skyG;
      ctx.fillRect(0, 0, w, groundY);

      // Celestial Bodies: Radiant Sun Halo / Sunset Disc / Twinkling Stars + Sweeping Aurora Borealis!
      ctx.save();
      const sunX = w - 74, sunY = 166 + sb * 46;
      if (nb < 0.9) {
        ctx.globalAlpha = 1 - nb * 0.9;
        ctx.fillStyle = gc.halo;
        ctx.beginPath(); ctx.arc(sunX, sunY, 68, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = sb > 0.4 ? '#fed7aa' : '#fef9c3';
        ctx.beginPath(); ctx.arc(sunX, sunY, 24 + sb * 6, 0, Math.PI * 2); ctx.fill();
      }
      if (nb > 0.04) {
        // Starfield + Crescent Moon + Emerald-Cyan Aurora Ribbon
        ctx.globalAlpha = nb * 0.92;
        ctx.fillStyle = '#fef9c3';
        for (let s = 0; s < 24; s++) {
          const sx = ((s * 79 + 23) % w);
          const sy = 96 + ((s * 43) % Math.max(140, groundY * 0.46));
          const sr = 1.0 + (s % 3) * 0.55 + Math.sin(this._tick * 0.08 + s) * 0.35;
          ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.5, sr), 0, Math.PI * 2); ctx.fill();
        }
        // Aurora Borealis Curtain
        const aurG = ctx.createLinearGradient(0, 118, 0, 250);
        aurG.addColorStop(0, 'rgba(45, 212, 191, 0)');
        aurG.addColorStop(0.5, `rgba(52, 211, 153, ${0.26 * nb})`);
        aurG.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = aurG;
        ctx.beginPath();
        ctx.moveTo(0, 230);
        for (let ax = 0; ax <= w; ax += 25) {
          ctx.lineTo(ax, 155 + Math.sin(ax * 0.018 + this._tick * 0.03) * 22);
        }
        ctx.lineTo(w, 250); ctx.lineTo(0, 250); ctx.closePath(); ctx.fill();

        // Crescent Moon
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath(); ctx.arc(w - 66, 158, 19, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = mix3([29, 38, 98], [29, 38, 98], [22, 28, 78]);
        ctx.beginPath(); ctx.arc(w - 58, 153, 16, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      // Two-Tone 3D Lit Volumetric Cumulus Cloud Cushions (0.08x parallax)
      ctx.save();
      ctx.globalAlpha = Math.max(0.18, 0.82 - nb * 0.52);
      for (let c = 0; c < 3; c++) {
        const cx = ((w + 200) - (((distScroll * 0.08) + c * 205) % (w + 200))) - 100;
        const cy = 172 + c * 46;
        // Shaded 3D cloud underside
        ctx.fillStyle = sb > 0.35 ? 'rgba(234, 152, 138, 0.75)' : 'rgba(186, 222, 248, 0.82)';
        ctx.beginPath();
        ctx.arc(cx, cy + 6, 23, 0, Math.PI * 2);
        ctx.arc(cx + 24, cy + 2, 29, 0, Math.PI * 2);
        ctx.arc(cx + 50, cy + 6, 21, 0, Math.PI * 2);
        ctx.fill();
        // Sunlit 3D cloud crown
        ctx.fillStyle = sb > 0.35 ? '#ffedd5' : '#ffffff';
        ctx.beginPath();
        ctx.arc(cx, cy, 23, 0, Math.PI * 2);
        ctx.arc(cx + 23, cy - 8, 30, 0, Math.PI * 2);
        ctx.arc(cx + 49, cy, 21, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Parallax Layer 1 (0.11x): Distant Atmospheric Canyon Range (fast 48px stride)
      ctx.fillStyle = gc.ridgeCol;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = 0; x <= w + 48; x += 48) {
        const ridgeH = 196 + Math.sin((x + distScroll * 0.11) * 0.009) * 36 + Math.cos((x + distScroll * 0.07) * 0.019) * 16;
        ctx.lineTo(x, groundY - ridgeH);
      }
      ctx.lineTo(w, groundY); ctx.closePath(); ctx.fill();

      // Parallax Layer 2 (0.22x): 3D Sunlit & Shadow-Faceted Monument-Valley Red-Rock Mesas
      ctx.save();
      const mesaShadowCol = gc.mesaShadowCol;
      const mesaSunCol = gc.mesaSunCol;
      const mesaRimCol = sb > 0.4 ? 'rgba(254, 215, 170, 0.50)' : `rgba(255, 243, 210, ${0.46 - nb * 0.24})`;
      const mesaSpan = 248;
      const mesaOff = (distScroll * 0.22) % mesaSpan;
      for (let m = -1; m <= 2; m++) {
        const mx = m * mesaSpan - mesaOff;
        if (mx > w + 20 || mx + 190 < 0) continue;
        // Left 3D shaded cliff facet
        ctx.fillStyle = mesaShadowCol;
        ctx.beginPath();
        ctx.moveTo(mx - 14, groundY);
        ctx.lineTo(mx + 18, groundY - 148);
        ctx.lineTo(mx + 56, groundY - 148);
        ctx.lineTo(mx + 44, groundY);
        ctx.closePath(); ctx.fill();

        // Main sunlit cliff face + stepped secondary plateau
        ctx.fillStyle = mesaSunCol;
        ctx.beginPath();
        ctx.moveTo(mx + 42, groundY);
        ctx.lineTo(mx + 55, groundY - 148);
        ctx.lineTo(mx + 96, groundY - 148);
        ctx.lineTo(mx + 114, groundY - 102);
        ctx.lineTo(mx + 154, groundY - 102);
        ctx.lineTo(mx + 186, groundY);
        ctx.closePath(); ctx.fill();

        // Secondary step inner 3D shadow wedge
        ctx.fillStyle = mesaShadowCol;
        ctx.beginPath();
        ctx.moveTo(mx + 96, groundY - 148);
        ctx.lineTo(mx + 114, groundY - 102);
        ctx.lineTo(mx + 104, groundY);
        ctx.lineTo(mx + 88, groundY);
        ctx.closePath(); ctx.fill();

        // Crisp 3D sunlit top bevel
        ctx.strokeStyle = mesaRimCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx + 55, groundY - 147);
        ctx.lineTo(mx + 96, groundY - 147);
        ctx.moveTo(mx + 114, groundY - 101);
        ctx.lineTo(mx + 154, groundY - 101);
        ctx.stroke();
      }
      ctx.fillStyle = gc.hazeG;
      ctx.fillRect(0, groundY - 90, w, 90);
      ctx.restore();

      // Parallax Layer 3 (0.48x): 3D Sunlit Rolling Dunes (fast 44px stride)
      ctx.fillStyle = gc.duneG;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      for (let x = 0; x <= w + 44; x += 44) {
        const dy = 36 + Math.sin((x + distScroll * 0.48) * 0.016) * 15 + Math.cos((x + distScroll * 0.30) * 0.031) * 6;
        ctx.lineTo(x, groundY - dy);
      }
      ctx.lineTo(w, groundY); ctx.closePath(); ctx.fill();

      if (imgs.kdCac1 || imgs.kdBush) {
        ctx.save();
        ctx.globalAlpha = 0.85 - nb * 0.25;
        const propSpan = 170;
        const propBase = Math.floor((distScroll * 0.48) / propSpan);
        const propOff = (distScroll * 0.48) % propSpan;
        for (let k = -1; k <= 3; k++) {
          const idx = propBase + k;
          const px = k * propSpan - propOff + 30;
          const duneY = groundY - 32 - Math.sin((px + distScroll * 0.48) * 0.016) * 13;
          if (idx % 2 === 0 && imgs.kdCac1) {
            ctx.drawImage(imgs.kdCac1, px, duneY - 38, 36, 42);
          } else if (imgs.kdBush) {
            ctx.drawImage(imgs.kdBush, px, duneY - 22, 42, 26);
          }
        }
        ctx.restore();
      }

      // Anime Speed Lines + Golden Vignette during Fever Rampage!
      if (this._dashTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
        ctx.lineWidth = 2.4;
        for (let sl = 0; sl < 10; sl++) {
          const ly = 108 + ((sl * 57) % Math.max(160, groundY - 130));
          const lx = w - (((this._tick * 28 + sl * 113) % (w + 140)));
          ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + 84, ly); ctx.stroke();
        }
        ctx.restore();
      }

      // 2. Pre-baked Offscreen 3D Ground Strip (28 tile drawImage calls -> 1 SINGLE blit/frame!)
      const tw = 68;
      const gOff = distScroll % tw;
      if (imgs.kdSandMid && imgs.kdSandCtr) {
        const stripW = Math.ceil(w + tw * 2);
        const stripH = Math.ceil(h - groundY + 12);
        if (!this._dinoGroundCache && typeof wx !== 'undefined' && typeof wx.createOffscreenCanvas === 'function') {
          try {
            const oc = wx.createOffscreenCanvas({ type: '2d', width: stripW, height: stripH });
            const octx = oc.getContext('2d');
            for (let tx = 0; tx < stripW; tx += tw) {
              octx.drawImage(imgs.kdSandMid, tx, 0, tw + 1, 68);
              for (let ty = 66; ty < stripH; ty += 66) {
                octx.drawImage(imgs.kdSandCtr, tx, ty, tw + 1, 68);
              }
            }
            this._dinoGroundCache = { canvas: oc, w: stripW, h: stripH };
          } catch (e) {
            this._dinoGroundCache = { failed: true };
          }
        }
        if (this._dinoGroundCache && this._dinoGroundCache.canvas) {
          ctx.drawImage(this._dinoGroundCache.canvas, -gOff, groundY - 9, this._dinoGroundCache.w, this._dinoGroundCache.h);
        } else {
          for (let tx = -gOff; tx < w + tw; tx += tw) {
            ctx.drawImage(imgs.kdSandMid, tx, groundY - 9, tw + 1, 68);
            for (let ty = groundY + 57; ty < h; ty += 66) {
              ctx.drawImage(imgs.kdSandCtr, tx, ty, tw + 1, 68);
            }
          }
        }
      } else {
        ctx.fillStyle = '#c27834';
        ctx.fillRect(0, groundY, w, h - groundY);
      }
      // Subtle biome night/sunset tint over earth strata + cached frosted dark-glass bottom HUD shelf
      if (nb > 0.04 || sb > 0.04) {
        ctx.fillStyle = nb > sb ? `rgba(24, 24, 72, ${nb * 0.44})` : `rgba(124, 45, 18, ${sb * 0.22})`;
        ctx.fillRect(0, groundY - 4, w, h - groundY + 4);
      }
      ctx.fillStyle = gc.dockG;
      ctx.fillRect(0, h - 86, w, 86);

      // Roadside 100m Milestone Wooden Signposts (kd_sign.png)
      for (let i = 0; i < this._dinoSigns.length; i++) {
        const sg = this._dinoSigns[i];
        ctx.save();
        if (imgs.kdSign) {
          ctx.drawImage(imgs.kdSign, sg.x - 22, groundY - 46, 44, 48);
        }
        this._roundRect(ctx, sg.x - 25, groundY - 67, 50, 19, 9.5);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.82)'; ctx.fill();
        ctx.fillStyle = '#fde047'; ctx.font = 'bold 10.5px -apple-system, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(sg.label, sg.x, groundY - 57.5);
        ctx.restore();
      }

      // 3. Elevated 3D Carved Sandstone-Grass Sky Islands (Relaxation Bonus Zone!)
      for (let i = 0; i < this._dinoPlatforms.length; i++) {
        const pl = this._dinoPlatforms[i];
        const py = groundY - pl.alt;
        // Soft aerial ambient shadow under floating island
        ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.beginPath();
        ctx.ellipse(pl.x + pl.w * 0.5, py + 44, pl.w * 0.44, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let k = 0; k < pl.tiles; k++) {
          const sp = k === 0 ? imgs.kdPlatL : (k === pl.tiles - 1 ? imgs.kdPlatR : imgs.kdPlatM);
          if (sp) {
            ctx.drawImage(sp, pl.x + k * pl.tileW, py - 5, pl.tileW + 2, 50);
          } else {
            ctx.fillStyle = '#f59e0b';
            this._roundRect(ctx, pl.x + k * pl.tileW, py, pl.tileW, 22, 6); ctx.fill();
          }
        }
      }

      // 4. Bouncing 3D Chrome-Coil & Red-Cushion Springboards (kd_spring0 / kd_spring1)
      for (let i = 0; i < this._dinoSprings.length; i++) {
        const sp = this._dinoSprings[i];
        const spImg = sp.sprung ? imgs.kdSpring1 : imgs.kdSpring0;
        const bounceH = sp.sprung ? (48 + sp.anim * 10) : 38;
        ctx.fillStyle = 'rgba(28, 16, 6, 0.24)';
        ctx.beginPath();
        ctx.ellipse(sp.x + 20, groundY + 2, 22, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        if (spImg) {
          ctx.drawImage(spImg, sp.x - 5, groundY - bounceH + 5, 50, bounceH);
        } else {
          ctx.fillStyle = '#ea580c';
          this._roundRect(ctx, sp.x, groundY - 22, 40, 22, 6); ctx.fill();
        }
      }

      // 5. Parabolic Gold Stars, High-Apex 3D Sapphire Gems (kd_gem.png) & Powerup Orbs
      for (let i = 0; i < this._coins.length; i++) {
        const c = this._coins[i];
        const bob = Math.sin(this._tick * 0.16 + (c.seq || i)) * 3.5;
        if (c.kind === 'coin' && imgs.star) {
          ctx.drawImage(imgs.star, c.x - 14, c.y - 14 + bob, 28, 28);
        } else if (c.kind === 'gem') {
          ctx.save();
          ctx.translate(c.x, c.y + bob);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
          ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill();
          if (imgs.kdGem) ctx.drawImage(imgs.kdGem, -19, -19, 38, 39);
          else if (imgs.star) ctx.drawImage(imgs.star, -16, -16, 32, 32);
          ctx.restore();
        } else {
          const sp = c.kind === 'magnet' ? imgs.powerMagnet : (c.kind === 'dash' ? imgs.powerDash : imgs.star);
          ctx.save();
          ctx.translate(c.x, c.y + bob);
          ctx.fillStyle = c.kind === 'magnet' ? 'rgba(56, 189, 248, 0.25)' : 'rgba(251, 146, 60, 0.28)';
          ctx.beginPath(); ctx.arc(0, 0, 23, 0, Math.PI * 2); ctx.fill();
          if (sp) ctx.drawImage(sp, -21, -21, 42, 42);
          ctx.restore();
        }
      }

      // 6. Unified 3D Vinyl & Brushed-Metal Canyon Obstacles (3D Flowering Cactus / 3D Boulder / 3D Steel Buzzsaw / 4-Frame 3D Baby Pterodactyl!)
      for (let i = 0; i < this._obstacles.length; i++) {
        const ob = this._obstacles[i];
        const isAerial = ob.isBird || ob.kind === 'bee';
        ctx.fillStyle = isAerial ? 'rgba(28, 16, 6, 0.14)' : 'rgba(28, 16, 6, 0.26)';
        ctx.beginPath();
        ctx.ellipse(ob.x + ob.w * 0.5, groundY + 2, ob.w * (isAerial ? 0.38 : 0.54), isAerial ? 4.2 : 6.0, 0, 0, Math.PI * 2);
        ctx.fill();

        if (ob.kind === 'bee') {
          const swoopY = groundY - ob.alt + Math.sin(this._tick * 0.13 + i) * 8;
          const beeImg = (Math.floor(this._tick / 4) % 2 === 0) ? imgs.kdBee0 : imgs.kdBee1;
          ctx.save();
          ctx.translate(ob.x + 24, swoopY);
          ctx.rotate(Math.cos(this._tick * 0.13 + i) * 0.07);
          if (beeImg) ctx.drawImage(beeImg, -33, -27, 66, 54);
          ctx.restore();
        } else if (ob.isBird) {
          const swoopY = groundY - ob.alt + Math.sin(this._tick * 0.12 + i * 1.6) * 10;
          const wf = Math.floor(this._tick / 3) % 4;
          ctx.save();
          ctx.translate(ob.x + 28, swoopY);
          ctx.rotate(Math.cos(this._tick * 0.12 + i * 1.6) * 0.08);
          if (imgs.kdWasp) {
            ctx.drawImage(imgs.kdWasp, wf * 112, 0, 112, 92, -37, -30, 74, 61);
          } else if (imgs.kdBee0) {
            ctx.drawImage(imgs.kdBee0, -33, -27, 66, 54);
          }
          ctx.restore();
        } else if (ob.kind === 'saw') {
          // Track blade slot shadow + spinning 3D brushed-steel buzzsaw
          ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
          this._roundRect(ctx, ob.x - 2, groundY - 3, ob.w + 4, 6, 3); ctx.fill();
          ctx.save();
          ctx.translate(ob.x + ob.w * 0.5, groundY - ob.h * 0.40);
          ctx.rotate(-this._tick * 0.25);
          if (imgs.kdSaw) ctx.drawImage(imgs.kdSaw, -29, -29, 58, 58);
          ctx.restore();
        } else if (ob.kind === 'rock') {
          if (imgs.kdRock) ctx.drawImage(imgs.kdRock, ob.x - 6, groundY - ob.h - 2, ob.w + 14, ob.h + 8);
          else if (imgs.cactus) ctx.drawImage(imgs.cactus, ob.x - 8, groundY - ob.h - 2, ob.w + 16, ob.h + 6);
        } else if (ob.kind === 'twin_cactus') {
          if (imgs.cactus) {
            ctx.drawImage(imgs.cactus, ob.x - 8, groundY - ob.h - 4, 48, ob.h + 8);
            ctx.drawImage(imgs.kdCac1 || imgs.cactus, ob.x + 24, groundY - ob.h * 0.80 - 2, 38, ob.h * 0.80 + 6);
          }
        } else {
          if (imgs.cactus) {
            ctx.drawImage(imgs.cactus, ob.x - 10, groundY - ob.h - 4, ob.w + 20, ob.h + 8);
          } else {
            ctx.fillStyle = '#16a34a';
            this._roundRect(ctx, ob.x, groundY - ob.h, ob.w, ob.h, 8); ctx.fill();
          }
        }
      }

      // Smashed Flying Obstacles Spinning Off-Screen during Fever!
      for (let i = 0; i < this._dinoSmashed.length; i++) {
        const sm = this._dinoSmashed[i];
        ctx.save();
        ctx.translate(sm.x, sm.y);
        ctx.rotate(sm.rot);
        const sp = sm.kind === 'saw' ? imgs.kdSaw : (sm.kind === 'bee' || sm.kind === 'ptero' ? imgs.kdBee0 : (sm.kind === 'rock' ? imgs.kdRock : imgs.cactus));
        if (sp) ctx.drawImage(sp, -26, -26, 52, 52);
        ctx.restore();
      }

      // 7. 3D T-Rex Contact Shadow + Peripheral sEMG Force Charge & Re-Arm Ring!
      const dx = w * 0.25;
      let shadowBaseY = groundY;
      for (let i = 0; i < this._dinoPlatforms.length; i++) {
        const pl = this._dinoPlatforms[i];
        if (dx + 16 >= pl.x && dx - 18 <= pl.x + pl.w && this._dinoY >= pl.alt - 10) {
          shadowBaseY = Math.min(shadowBaseY, groundY - pl.alt);
        }
      }
      const heightAboveSurface = Math.max(0, shadowBaseY - (groundY - this._dinoY));
      const shScale = Math.max(0.32, 1 - heightAboveSurface / 210);
      ctx.save();
      ctx.fillStyle = `rgba(28, 16, 6, ${0.30 * shScale})`;
      ctx.beginPath();
      ctx.ellipse(dx + 2, shadowBaseY + 3, 38 * shScale, 8.5 * shScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const pf = this._personalForce;
      const trigRef = pf ? pf.trigMv : Math.min(Number(cfg.targetMinMv || 30), 36);
      const curForce = pf ? (this._rmsMv || 0) : (this._inputMv || 0);
      const chargeRatio = Math.max(0, Math.min(1, curForce / Math.max(8, trigRef)));
      if (this._dinoRearmFlash > 0.02) {
        ctx.strokeStyle = `rgba(52, 199, 89, ${this._dinoRearmFlash * 0.92})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(dx + 2, groundY - this._dinoY + 2, 42 + (1 - this._dinoRearmFlash) * 10, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (chargeRatio > 0.14) {
        ctx.strokeStyle = this._triggerArmed ? 'rgba(56, 189, 248, 0.88)' : 'rgba(250, 204, 21, 0.82)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(dx + 2, groundY - this._dinoY + 2, 40, 9.5, 0, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * chargeRatio);
        ctx.stroke();
      }
      ctx.restore();

      // 8. 3D Afterimage Ghosts + 16-Frame 60fps 3D Pixar-Vinyl Baby T-Rex!
      for (let i = 0; i < this._dinoGhosts.length; i++) {
        const gh = this._dinoGhosts[i];
        if (!imgs.dinoSheet) break;
        ctx.save();
        ctx.globalAlpha = gh.alpha;
        const col = gh.frame % 4, row = Math.floor(gh.frame / 4);
        ctx.drawImage(imgs.dinoSheet, col * 112, row * 112, 112, 112, gh.x - 51, gh.y - 97, 104, 104);
        ctx.restore();
      }

      const isJumping = heightAboveSurface > 3;
      if (!isJumping && this._tick % 6 === 0) {
        this._sparkles.push({
          x: dx - 24,
          y: groundY - this._dinoY - 2,
          vx: -2.9,
          vy: -0.5 - Math.random() * 0.8,
          r: 3.4 + Math.random() * 2.2,
          life: 0.52,
          color: 'rgba(255, 245, 215, 0.88)',
        });
      }
      this._drawAnimatedDino(
        ctx,
        dx,
        groundY - this._dinoY,
        this._dinoAnimTick || 0,
        isJumping,
        this._dinoVy,
        this._dashTimer > 0,
        this._dinoSquash || 0,
        this._dinoHurtFrames || 0
      );

      // Flying 3D Gold Stars curving up into top-right Score Plaque!
      if (imgs.star && this._flyCoins && this._flyCoins.length) {
        for (let i = 0; i < this._flyCoins.length; i++) {
          const fc = this._flyCoins[i];
          if (fc.t < 0) continue;
          const t = Math.min(1, fc.t);
          const omt = 1 - t;
          const fx = omt * omt * fc.x + 2 * omt * t * fc.cx + t * t * fc.tx;
          const fy = omt * omt * fc.y + 2 * omt * t * fc.cy + t * t * fc.ty;
          const sz = 26 * (1 - t * 0.22);
          ctx.drawImage(imgs.star, fx - sz / 2, fy - sz / 2, sz, sz);
        }
      }

      // 9. Boutique Centered Frosted-Glass Telemetry Pill (Distance + Biome + 5-Crystal Fever Meter)
      if (!this.data.battleMode) {
        const pillW = 204, pillH = 26;
        const px = (w - pillW) * 0.5;
        const py = (this.data.hudTopPx || 52) + 46;
        const biomeNames = ['翡翠绿洲', '红岩落日', '极光星夜'];
        const biomeCols = ['#34d399', '#fb923c', '#38bdf8'];
        ctx.save();
        this._roundRect(ctx, px, py, pillW, pillH, 13);
        ctx.fillStyle = this._dashTimer > 0 ? 'rgba(234, 138, 12, 0.90)' : 'rgba(15, 23, 42, 0.52)';
        ctx.fill();
        ctx.strokeStyle = this._dashTimer > 0 ? 'rgba(254, 240, 138, 0.85)' : 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (this._dashTimer > 0) {
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 11.5px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`金身狂热冲刺 · ${(this._dashTimer / 60).toFixed(1)}s`, px + pillW * 0.5, py + pillH * 0.5 + 0.5);
        } else {
          // Biome indicator dot + live distance (m)
          ctx.fillStyle = biomeCols[biomeIdx];
          ctx.beginPath(); ctx.arc(px + 14, py + pillH * 0.5, 4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 11px -apple-system, sans-serif';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${distM}m · ${biomeNames[biomeIdx]}`, px + 23, py + pillH * 0.5 + 0.5);

          // Hairline divider + 5 Fever Charge Gems
          ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.fillRect(px + 124, py + 6, 1, pillH - 12);
          for (let k = 0; k < 5; k++) {
            const lit = k < (this._dinoFever || 0);
            this._roundRect(ctx, px + 133 + k * 12, py + 8, 9, 10, 3);
            ctx.fillStyle = lit ? '#facc15' : 'rgba(255, 255, 255, 0.20)';
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Same-Screen Opponent Dino (if battleMode active)
      if (this.data.battleMode && this._opp) {
        const oppDx = w * 0.38;
        const oppJump = this._oppDinoY || 0;
        ctx.save();
        ctx.globalAlpha = 0.68;
        this._drawAnimatedDino(ctx, oppDx, groundY - oppJump, (this._dinoAnimTick || 0) + 2, oppJump > 3, this._oppDinoVy || 0, false, 0, 0);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = this._opp.overheated ? '#ef4444' : '#ea580c';
        ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(this._opp.overheated ? '对手过热' : '对手', oppDx, groundY - oppJump - 90);
        ctx.restore();
      }

    // =================== 3. 晴空热气球 2.0 (四层60fps视差童话浮岛 + 旋转风车 + 四大天际演进 + 分件摆动热气球 + 丝绸气流航线) ===================
    } else if (this.data.gameMode === 'cruise') {
      const dist = this._cruiseDist || (this._scrollX * 1.4) || 0;
      const rainbowOn = (this._rainbowTimer || 0) > 0;
      const isRest = Boolean(this._isRestGlide);

      // 1. 四大童话海拔天际平滑插值（0:晴空风车浮岛 -> 1:落日琥珀云海 -> 2:星夜天灯盛典 -> 3:极光彩虹平流层）
      const realmPos = ((this._score || 0) / 260) % 4;
      const r0 = Math.floor(realmPos) % 4;
      const r1 = (r0 + 1) % 4;
      const rt = realmPos - Math.floor(realmPos);
      const REALMS = [
        { top: [56, 152, 236], mid: [137, 207, 250], bot: [232, 247, 255], mist: 'rgba(255,255,255,0.45)', night: 0, lantern: 0, aurora: 0 },
        { top: [124, 58, 128], mid: [238, 122, 86],  bot: [254, 224, 158], mist: 'rgba(254,215,170,0.42)', night: 0.25, lantern: 0.3, aurora: 0 },
        { top: [15, 23, 66],   mid: [39, 46, 112],   bot: [86, 78, 148],   mist: 'rgba(165,180,252,0.22)', night: 1.0, lantern: 1.0, aurora: 0.2 },
        { top: [13, 42, 78],   mid: [32, 118, 152],  bot: [186, 242, 238], mist: 'rgba(167,243,208,0.34)', night: 0.65, lantern: 0.15, aurora: 1.0 },
      ];
      const lerp = (a, b, t) => a + (b - a) * t;
      const mixRgb = (a, b, t) => `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
      const A = REALMS[r0], B = REALMS[r1];
      const nightAmt = lerp(A.night, B.night, rt);
      const lanternAmt = lerp(A.lantern, B.lantern, rt);
      const auroraAmt = lerp(A.aurora, B.aurora, rt);

      const cGradKey = `${r0}_${Math.round(rt * 24)}_${w}_${h}`;
      let cgc = this._cruiseGradCache;
      if (!cgc || cgc.key !== cGradKey) {
        const skyG = ctx.createLinearGradient(0, 0, 0, h);
        skyG.addColorStop(0, mixRgb(A.top, B.top, rt));
        skyG.addColorStop(0.54, mixRgb(A.mid, B.mid, rt));
        skyG.addColorStop(1, mixRgb(A.bot, B.bot, rt));

        const sunG = ctx.createRadialGradient(w * 0.78, 148, 8, w * 0.78, 148, 118);
        sunG.addColorStop(0, '#fffbeb');
        sunG.addColorStop(0.35, 'rgba(254, 240, 138, 0.55)');
        sunG.addColorStop(1, 'rgba(254, 240, 138, 0)');

        const ag = ctx.createLinearGradient(0, 80, w, 230);
        ag.addColorStop(0, '#34d399');
        ag.addColorStop(0.5, '#38bdf8');
        ag.addColorStop(1, '#c084fc');

        cgc = { key: cGradKey, skyG, sunG, ag };
        this._cruiseGradCache = cgc;
      }
      ctx.fillStyle = cgc.skyG;
      ctx.fillRect(0, 0, w, h);

      // 远景天体：暖阳柔光 / 星夜闪烁星辰 / 极光丝带 / 漫天升空孔明灯（天灯节）
      if (nightAmt < 0.75) {
        ctx.save();
        ctx.globalAlpha = (1 - nightAmt) * 0.55;
        ctx.fillStyle = cgc.sunG;
        ctx.beginPath(); ctx.arc(w * 0.78, 148, 118, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (nightAmt > 0.15) {
        ctx.save();
        ctx.fillStyle = '#fef9c3';
        for (let s = 0; s < 22; s++) {
          const sx = (s * 67 + 23) % w;
          const sy = 76 + ((s * 47) % Math.round(h * 0.52));
          ctx.globalAlpha = nightAmt * (0.45 + 0.45 * Math.sin(this._tick * 0.08 + s));
          ctx.beginPath(); ctx.arc(sx, sy, 1.0 + (s % 3) * 0.55, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
      if (auroraAmt > 0.08) {
        ctx.save();
        ctx.fillStyle = cgc.ag;
        for (let band = 0; band < 2; band++) {
          ctx.globalAlpha = auroraAmt * (band === 0 ? 0.28 : 0.20);
          ctx.beginPath();
          ctx.moveTo(0, 140 + band * 34);
          for (let x = 0; x <= w; x += 36) {
            const ay = 128 + band * 34 + Math.sin(x * 0.016 + this._tick * 0.03 + band) * 22;
            ctx.lineTo(x, ay);
          }
          ctx.lineTo(w, 225 + band * 34);
          ctx.lineTo(0, 225 + band * 34);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      if (lanternAmt > 0.12) {
        ctx.save();
        for (let l = 0; l < 9; l++) {
          const lx = ((w + 80 - ((dist * 0.18 + l * 83) % (w + 80))) - 40);
          const ly = ((h - ((this._tick * (0.45 + (l % 3) * 0.15) + l * 97) % (h - 90))));
          ctx.globalAlpha = lanternAmt * 0.24;
          ctx.fillStyle = '#fb923c';
          ctx.beginPath(); ctx.arc(lx, ly, 17, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = lanternAmt * 0.45;
          ctx.fillStyle = '#fde68a';
          ctx.beginPath(); ctx.arc(lx, ly, 9, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = lanternAmt * 0.88;
          ctx.fillStyle = '#fb923c';
          this._roundRect(ctx, lx - 5, ly - 7, 10, 13, 3); ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(lx, ly + 3, 2.5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // 2. Parallax Layer 1 (0.22x): 远景柔光云海铺底
      // 高空安全红线风暴警戒带（开启红线守护时，直观标出高空红线禁区）
      if ((this.data.config || {}).redlineEnabled !== false) {
        const dangerMv = Number((this.data.config || {}).dangerThresholdMv || 260);
        const redY = Math.max((this.data.hudTopPx || 52) + 54, this._mvToY(dangerMv));
        const inRed = this._zone === 'danger';
        ctx.save();
        ctx.fillStyle = inRed ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.09)';
        ctx.fillRect(0, 0, w, redY);
        ctx.strokeStyle = inRed ? '#ff453a' : 'rgba(239, 68, 68, 0.62)';
        ctx.lineWidth = inRed ? 2.5 : 1.6;
        ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(0, redY); ctx.lineTo(w, redY); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = inRed ? '#ff453a' : 'rgba(185, 28, 28, 0.78)';
        this._roundRect(ctx, w - 102, redY - 19, 90, 16, 8);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 9px -apple-system, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`红线禁区 ${dangerMv}mV`, w - 57, redY - 11);
        ctx.restore();
      }

      if (imgs.crCloud) {
        ctx.save();
        ctx.globalAlpha = 0.42;
        const span1 = 230;
        const off1 = (dist * 0.22) % span1;
        for (let k = -1; k <= 3; k++) {
          const cx = k * span1 - off1;
          const cy = h - 168 + (k % 2) * 18;
          ctx.drawImage(imgs.crCloud, cx, cy, 186, 106);
        }
        ctx.restore();
      }

      // 3. Parallax Layer 2 (0.36x): 立体手绘童话浮空风车岛（带 60fps 实时旋转木风车扇叶 + 飞瀑水雾）& 花树浮岛！
      {
        const islSpan = 285;
        const baseIdx = Math.floor((dist * 0.36) / islSpan);
        const islOff = (dist * 0.36) % islSpan;
        for (let k = -1; k <= 2; k++) {
          const idx = baseIdx + k;
          const ix = k * islSpan - islOff + 70;
          const isMill = Math.abs(idx) % 2 === 0;
          const floatBob = Math.sin(this._tick * 0.035 + idx * 1.7) * 7;
          const iy = (isMill ? h * 0.36 : h * 0.50) + ((Math.abs(idx * 37) % 3) - 1) * 34 + floatBob;

          ctx.save();
          ctx.translate(ix, iy);
          if (isMill && imgs.crIslandMill) {
            ctx.drawImage(imgs.crIslandMill, -67, -86, 134, 172);
            // 60fps 实时旋转童话木制四叶风车翼（精准铆接在红顶石屋山墙风车轴 x=+6, y=-44）
            ctx.save();
            ctx.translate(6, -44);
            ctx.rotate(this._tick * 0.026 + idx);
            for (let b = 0; b < 4; b++) {
              ctx.rotate(Math.PI * 0.5);
              ctx.strokeStyle = '#78350f';
              ctx.lineWidth = 2.4;
              ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -34); ctx.stroke();
              ctx.fillStyle = 'rgba(255, 251, 235, 0.92)';
              ctx.strokeStyle = '#b45309';
              ctx.lineWidth = 1.2;
              this._roundRect(ctx, 1.5, -33, 9, 23, 2);
              ctx.fill(); ctx.stroke();
            }
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
            ctx.restore();

            // 浮岛悬崖瀑布底端 60fps 氤氲水雾粒子
            const mistA = 0.45 + 0.25 * Math.sin(this._tick * 0.15 + idx);
            ctx.fillStyle = `rgba(224, 242, 254, ${mistA})`;
            ctx.beginPath(); ctx.arc(24, 72 + Math.sin(this._tick * 0.2) * 3, 11, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(16, 76, 8, 0, Math.PI * 2); ctx.fill();
          } else if (imgs.crIslandTree) {
            ctx.drawImage(imgs.crIslandTree, -61, -88, 122, 176);
            // 花树随风飘落的花瓣光点
            for (let p = 0; p < 3; p++) {
              const pt = ((this._tick * 0.015 + p * 0.33 + idx) % 1);
              ctx.fillStyle = `rgba(253, 186, 116, ${1 - pt})`;
              ctx.beginPath();
              ctx.arc(-10 - pt * 45, -38 + pt * 36 + Math.sin(pt * 8) * 5, 2.6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
      }

      // 4. Parallax Layer 3 (0.64x): 中景立体手绘翻涌云朵群
      if (imgs.crCloud) {
        ctx.save();
        ctx.globalAlpha = 0.82;
        const span2 = 250;
        const off2 = (dist * 0.64) % span2;
        for (let k = -1; k <= 3; k++) {
          const cx = k * span2 - off2 + 30;
          const cy = h - 122 + Math.sin(this._tick * 0.04 + k) * 5;
          ctx.drawImage(imgs.crCloud, cx, cy, 152, 88);
        }
        ctx.restore();
      }

      // 顶部安全红线柔化为「高空强风警戒云层」（去除生硬紫框，保留清晰红线提示）
      const dangerY = this._mvToY(cfg.dangerThresholdMv);
      const topWarnG = ctx.createLinearGradient(0, 0, 0, dangerY + 12);
      topWarnG.addColorStop(0, 'rgba(239, 68, 68, 0.22)');
      topWarnG.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = topWarnG;
      ctx.fillRect(0, 0, w, dangerY + 12);
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.78)';
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(0, dangerY); ctx.lineTo(w, dangerY); ctx.stroke();
      ctx.restore();

      // 5. 丝绸气流航线（替代旧的医疗绿塑料带！顺风滑翔休息期变为银青托举羽流，巡航期为暖金领航风带）
      const bx = w * 0.25;
      const pxPerSec = 2.6 * 60;
      const streamPts = [];
      for (let x = 0; x <= w + 16; x += 16) {
        const cmv = this._ribbonCenterMvAt(this._elapsedSec + (x - bx) / pxPerSec);
        streamPts.push({ x, y: this._mvToY(cmv) });
      }
      ctx.save();
      ctx.lineCap = 'round';
      // 柔和空气流光主丝带
      ctx.strokeStyle = rainbowOn
        ? 'rgba(253, 224, 71, 0.34)'
        : (isRest ? 'rgba(125, 211, 252, 0.32)' : 'rgba(255, 255, 255, 0.26)');
      ctx.lineWidth = 34;
      ctx.beginPath();
      streamPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      // 上下双股流动风缕细丝线
      for (const offY of [-16, 0, 16]) {
        ctx.strokeStyle = offY === 0
          ? (isRest ? 'rgba(186, 230, 253, 0.82)' : 'rgba(254, 249, 195, 0.78)')
          : 'rgba(255, 255, 255, 0.36)';
        ctx.lineWidth = offY === 0 ? 2.4 : 1.3;
        if (offY === 0) {
          ctx.setLineDash([14, 10]);
          ctx.lineDashOffset = -(this._tick * 2.4);
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        streamPts.forEach((p, idx) => {
          const wy = p.y + offY + Math.sin(p.x * 0.03 - this._tick * 0.12 + offY) * 3;
          if (idx === 0) ctx.moveTo(p.x, wy); else ctx.lineTo(p.x, wy);
        });
        ctx.stroke();
      }
      ctx.restore();

      // 6. 上升暖流柱 + 高空童话星宝箱 (crSkyChest)
      for (let i = 0; i < (this._updrafts || []).length; i++) {
        const up = this._updrafts[i];
        ctx.save();
        const ug = ctx.createLinearGradient(up.x, h - 80, up.x, up.chestY - 30);
        ug.addColorStop(0, 'rgba(253, 224, 71, 0)');
        ug.addColorStop(0.45, 'rgba(253, 224, 71, 0.20)');
        ug.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = ug;
        ctx.fillRect(up.x - up.w * 0.5, up.chestY - 30, up.w, h - up.chestY);
        // 上升暖风微光气泡流
        for (let p = 0; p < 4; p++) {
          const prog = ((this._tick * 0.022 + p * 0.25) % 1);
          const py = (h - 90) - prog * (h - 90 - up.chestY);
          const px = up.x + Math.sin(prog * 7 + p * 2) * 18;
          ctx.fillStyle = `rgba(254, 249, 195, ${(1 - prog) * 0.75})`;
          ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
        }
        if (!up.gotChest && imgs.crSkyChest) {
          const cy = up.chestY + Math.sin(up.bob) * 7;
          ctx.translate(up.x, cy);
          ctx.rotate(Math.sin(up.bob * 0.8) * 0.07);
          ctx.drawImage(imgs.crSkyChest, -26, -49, 52, 98);
        }
        ctx.restore();
      }

      // 7. 立体蓄电雷云（预警电弧闪烁 -> 局部闪电劈落）
      for (let i = 0; i < (this._stormHazards || []).length; i++) {
        const sh = this._stormHazards[i];
        ctx.save();
        ctx.translate(sh.x, sh.y);
        const charging = sh.warnTicks > 0 && sh.warnTicks < 46;
        const striking = sh.warnTicks <= 0 && sh.strikeTicks > 0;
        if (imgs.crStorm) {
          ctx.drawImage(imgs.crStorm, -58, -34, 116, 69);
        } else if (imgs.cloud) {
          ctx.drawImage(imgs.cloud, -44, -30, 88, 62);
        }
        if (striking) {
          // 动态锯齿闪电束
          ctx.strokeStyle = 'rgba(196, 181, 253, 0.55)';
          ctx.lineWidth = 9;
          ctx.beginPath();
          ctx.moveTo(0, 18); ctx.lineTo(-10, 44); ctx.lineTo(8, 60); ctx.lineTo(-6, 92);
          ctx.stroke();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 3.2;
          ctx.stroke();
        } else if (charging && this._tick % 6 < 3) {
          // 雷云内部细微紫金电弧预警（去掉生硬纯黄圆圈）
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-18, 6); ctx.lineTo(-6, 15); ctx.lineTo(4, 8); ctx.lineTo(16, 18);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 8. 3D 镂空童话羽翼风环【后半环】（先于热气球绘制，实现热气球从环心真正穿过的立体前后遮挡！）
      for (let i = 0; i < this._boostRings.length; i++) {
        const rg = this._boostRings[i];
        const bob = Math.sin(this._tick * 0.10 + i) * 4;
        const scR = 1 + (rg.passAnim || 0) * 0.14;
        ctx.save();
        ctx.translate(rg.x, rg.y + bob);
        ctx.scale(scR, scR);
        if (rg.passAnim) ctx.globalAlpha = Math.max(0.35, 1 - rg.passAnim * 0.55);
        if (rg.isShield && imgs.powerShield) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.beginPath(); ctx.arc(0, 0, 26, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(imgs.powerShield, -23, -23, 46, 46);
        } else if (imgs.ringGold) {
          // 环内旋转青金微风流光点
          for (let m = 0; m < 3; m++) {
            const ang = this._tick * 0.08 + m * 2.09;
            const mx = Math.cos(ang) * 14, my = Math.sin(ang) * 28;
            ctx.fillStyle = m === 0 ? 'rgba(94, 234, 212, 0.75)' : 'rgba(254, 240, 138, 0.75)';
            ctx.beginPath(); ctx.arc(mx, my, 2.4, 0, Math.PI * 2); ctx.fill();
          }
          // 仅绘制远端右半环 (sx = 59..119 of 119x132 -> 94x104)
          ctx.drawImage(imgs.ringGold, 59, 0, 60, 132, 0, -52, 47, 104);
        }
        ctx.restore();
      }

      // 领航金星链
      for (let i = 0; i < this._stars.length; i++) {
        const st = this._stars[i];
        const sy = st.y + Math.sin(st.bob) * 5;
        if (imgs.star) {
          ctx.drawImage(imgs.star, st.x - 17, sy - 17, 34, 34);
        }
      }

      // 9. 发条童话小飞艇（带 60fps 旋转尾螺旋桨与蒸汽烟圈）& 60fps 双翼振翅高空白鸽（彻底告别史前翼龙！）
      for (let i = 0; i < this._birds.length; i++) {
        const bd = this._birds[i];
        const by = bd.baseY + Math.sin(bd.phase) * (bd.isBlimp ? 14 : 24);
        ctx.save();
        ctx.translate(bd.x, by);
        if (bd.isBlimp && imgs.crBlimp) {
          ctx.rotate(Math.cos(bd.phase) * 0.05);
          ctx.drawImage(imgs.crBlimp, -44, -32, 88, 64);
          // 飞艇尾部旋转小螺旋桨叶
          const propH = Math.max(3, Math.abs(Math.sin(this._tick * 0.55 + i)) * 13);
          ctx.fillStyle = '#fcd34d';
          this._roundRect(ctx, 29, 13 - propH * 0.5, 3.5, propH, 1.5);
          ctx.fill();
        } else {
          // 60fps 立体手绘振翅白鸽（远翼 + 圆润鸽身 + 近翼阴影立体分层）
          const flap = Math.sin(this._tick * 0.30 + i * 1.3);
          ctx.rotate(Math.cos(bd.phase) * 0.08);
          // 远侧翅膀
          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(2, -2);
          ctx.quadraticCurveTo(10, -22 * flap, 20, -14 * flap);
          ctx.quadraticCurveTo(12, -2, 2, 2);
          ctx.fill();
          // 白鸽身体与尾羽
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.ellipse(0, 0, 15, 7.5, -0.08, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.moveTo(12, -2); ctx.lineTo(23, -6); ctx.lineTo(21, 3); ctx.closePath(); ctx.fill();
          // 橘黄小鸟喙与眼睛
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath(); ctx.moveTo(-14, -1); ctx.lineTo(-20, 1); ctx.lineTo(-14, 3); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#1e293b';
          ctx.beginPath(); ctx.arc(-9, -1.5, 1.6, 0, Math.PI * 2); ctx.fill();
          // 近侧主翅
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-2, 0);
          ctx.quadraticCurveTo(6, -26 * flap, 18, -18 * flap);
          ctx.quadraticCurveTo(10, 4, -2, 3);
          ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }

      // 10. 彩虹乘风暴走 7 色吉卜力流光尾带
      if (this._rainbowTrail && this._rainbowTrail.length > 2) {
        const RB_COLS = ['#fb7185', '#fb923c', '#facc15', '#4ade80', '#38bdf8', '#a78bfa'];
        ctx.save();
        ctx.lineCap = 'round';
        const bands = rainbowOn ? RB_COLS : ['rgba(254, 240, 138, 0.55)', 'rgba(255, 255, 255, 0.45)'];
        for (let c = 0; c < bands.length; c++) {
          ctx.strokeStyle = bands[c];
          ctx.lineWidth = rainbowOn ? 4.5 : 3;
          ctx.globalAlpha = rainbowOn ? 0.72 : 0.45;
          ctx.beginPath();
          for (let k = 0; k < this._rainbowTrail.length; k++) {
            const pt = this._rainbowTrail[k];
            const py = pt.y - (bands.length * 2.2) + c * 4.5;
            if (k === 0) ctx.moveTo(pt.x, py); else ctx.lineTo(pt.x, py);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // 11. 主角分体骨骼热气球（呼吸受热球囊 crCanopy + 三阶实时燃烧火焰 + 独立 60fps 钟摆藤编吊篮 crBasket）
      ctx.save();
      ctx.translate(bx, this._balloonY);
      const canopyTilt = Math.max(-0.14, Math.min(0.14, (this._balloonVy || 0) * 0.018));
      ctx.rotate(canopyTilt);

      const trigMv = this._personalForce ? this._personalForce.trigMv : Math.min(Number(cfg.targetMinMv || 30), 38);
      const heatRatio = Math.max(0, Math.min(1, (this._balloonHeat || 0) / Math.max(20, Number(cfg.warningThresholdMv || 180) * 0.85)));
      const firing = (this._inputMv || 0) >= trigMv * 0.75;

      // 燃烧器三阶动态火焰（微火暖橙 -> 稳控耀金 -> 冲刺亮青白）照亮球囊喉部！
      if (firing || isRest || rainbowOn) {
        const flH = (firing ? (12 + heatRatio * 14) : 8) + Math.sin(this._tick * 0.75) * 3.5;
        // 球囊内部暖光漫反射辉光
        const glowG = ctx.createRadialGradient(0, -2, 2, 0, -2, 34);
        glowG.addColorStop(0, firing ? 'rgba(254, 240, 138, 0.52)' : 'rgba(186, 230, 253, 0.35)');
        glowG.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = glowG;
        ctx.beginPath(); ctx.arc(0, -2, 34, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = this._zone === 'danger' ? '#ef4444' : (rainbowOn ? '#38bdf8' : '#f97316');
        ctx.beginPath(); ctx.moveTo(-6.5, 19); ctx.quadraticCurveTo(0, 19 - flH * 1.45, 6.5, 19); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath(); ctx.moveTo(-3.4, 19); ctx.quadraticCurveTo(0, 19 - flH * 0.92, 3.4, 19); ctx.closePath(); ctx.fill();
      }

      // 球囊受热呼吸微膨胀动画（109:132 原始比例 -> 84x102）
      const breathX = 1 + this._balloonBounce * 0.09 + (firing ? 0.025 + Math.sin(this._tick * 0.16) * 0.012 : 0);
      const breathY = 1 + this._balloonBounce * 0.07 + (firing ? 0.018 : 0);
      ctx.save();
      ctx.scale(breathX, breathY);
      if (imgs.crCanopy) {
        ctx.drawImage(imgs.crCanopy, -42, -79, 84, 102);
      } else if (imgs.balloon) {
        ctx.drawImage(imgs.balloon, -46, -62, 92, 120);
      }
      ctx.restore();

      // 独立 60fps 钟摆悬索与藤编吉祥物吊篮（绕球囊底环 pivot (0, 21) 自然惯性摆动！）
      if (imgs.crBasket) {
        ctx.save();
        ctx.translate(0, 21);
        ctx.rotate(this._basketAng || 0);
        // 四根紧绷棕麻吊索连接底环与吊篮耳扣
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-11, -1); ctx.lineTo(-16, 17);
        ctx.moveTo(11, -1);  ctx.lineTo(16, 17);
        ctx.moveTo(-6, 0);   ctx.lineTo(-9, 17);
        ctx.moveTo(6, 0);    ctx.lineTo(9, 17);
        ctx.stroke();
        // 3D 探险船长站在吊篮内（先画船长再画藤编篮壁，形成真实前后遮挡层次！）
        if (imgs.msCaptain) {
          const capDanger = this._zone === 'danger';
          const capTarget = this._zone === 'target';
          const capBob = capDanger ? 4 : (capTarget ? Math.sin(this._tick * 0.22) * 2.5 : Math.sin(this._tick * 0.1) * 1.2);
          ctx.save();
          ctx.translate(0, capBob);
          if (capTarget) ctx.rotate(Math.sin(this._tick * 0.18) * 0.07);
          ctx.drawImage(imgs.msCaptain, -17, -14, 34, 41);
          ctx.restore();
        }
        ctx.drawImage(imgs.crBasket, -25, 3, 50, 50);
        ctx.restore();
      }

      // 童话风盾 / 彩虹暴走光环
      if (this._shield || rainbowOn) {
        ctx.strokeStyle = rainbowOn ? '#fde047' : 'rgba(125, 211, 252, 0.88)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(0, -6, 52, 68, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();

      // 11b. 3D 镂空童话羽翼风环【前半环】（盖在热气球外侧，形成真实前后穿环立体感！）
      if (imgs.ringGold) {
        for (let i = 0; i < this._boostRings.length; i++) {
          const rg = this._boostRings[i];
          if (rg.isShield) continue;
          const bob = Math.sin(this._tick * 0.10 + i) * 4;
          const scR = 1 + (rg.passAnim || 0) * 0.14;
          ctx.save();
          ctx.translate(rg.x, rg.y + bob);
          ctx.scale(scR, scR);
          if (rg.passAnim) ctx.globalAlpha = Math.max(0.35, 1 - rg.passAnim * 0.55);
          // 仅绘制近端左半环 (sx = 0..60 of 119x132 -> 47x104)
          ctx.drawImage(imgs.ringGold, 0, 0, 60, 132, -47, -52, 47.5, 104);
          ctx.restore();
        }
      }

      // 12. 3D 飞星入账弧线
      if (imgs.star && this._flyCoins && this._flyCoins.length > 0) {
        for (let i = 0; i < this._flyCoins.length; i++) {
          const fc = this._flyCoins[i];
          if (fc.t < 0) continue;
          const u = 1 - fc.t;
          const fx = u * u * fc.x + 2 * u * fc.t * fc.cx + fc.t * fc.t * fc.tx;
          const fy = u * u * fc.y + 2 * u * fc.t * fc.cy + fc.t * fc.t * fc.ty;
          const sz = 26 * (1 - fc.t * 0.22);
          ctx.drawImage(imgs.star, fx - sz / 2, fy - sz / 2, sz, sz);
        }
      }

      // 13. Parallax Layer 4 (1.38x): 前景快速掠过的薄雾云缕（一秒拉满高空穿云速度感！）
      if (imgs.crCloud) {
        ctx.save();
        ctx.globalAlpha = 0.30;
        const fgSpan = 420;
        const fgOff = (dist * 1.38) % fgSpan;
        for (let k = -1; k <= 2; k++) {
          const fx = k * fgSpan - fgOff;
          ctx.drawImage(imgs.crCloud, fx, h - 84, 196, 96);
        }
        ctx.restore();
      }

      // 14. 顶部轻量康复节律与穿环徽章提示（顺风滑翔休息 vs 点火稳控巡航 + 3环彩虹槽）
      {
        const pillY = (this.data.hudTopPx || 52) + (this.data.battleMode ? 92 : 48);
        ctx.save();
        this._roundRect(ctx, 14, pillY, 134, 24, 12);
        ctx.fillStyle = rainbowOn
          ? 'rgba(234, 88, 12, 0.88)'
          : (isRest ? 'rgba(14, 116, 144, 0.78)' : 'rgba(28, 20, 12, 0.56)');
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const label = rainbowOn
          ? `彩虹乘风 ${(this._rainbowTimer / 60).toFixed(1)}s`
          : (isRest ? '顺风滑翔 · 放松手部' : '点火巡航 · 稳控发力');
        ctx.fillText(label, 24, pillY + 12.5);

        // 右侧 3 环彩虹进度点
        if (!rainbowOn) {
          const rx = w - 84;
          this._roundRect(ctx, rx, pillY + 2, 70, 20, 10);
          ctx.fillStyle = 'rgba(28, 20, 12, 0.52)';
          ctx.fill();
          ctx.fillStyle = '#fde68a';
          ctx.font = 'bold 9px sans-serif';
          ctx.fillText('风环', rx + 8, pillY + 12.5);
          for (let p = 0; p < 3; p++) {
            ctx.fillStyle = p < (this._ringStreak || 0) ? '#facc15' : 'rgba(255,255,255,0.28)';
            ctx.beginPath(); ctx.arc(rx + 38 + p * 11, pillY + 12, 3.8, 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.restore();
      }

      // Same-Screen Opponent Balloon (Real Star-Chasing & Bird-Dodging Path!)
      if (this.data.battleMode && this._opp) {
        const obx = w * 0.42;
        const oby = this._oppBalloonY || (130 + (1 - this._opp.posSmooth) * (h - 260));
        ctx.save();
        ctx.globalAlpha = 0.68;
        ctx.translate(obx, oby);
        ctx.strokeStyle = this._opp.overheated ? '#ef4444' : (this._oppBoostTimer > 0 ? '#facc15' : '#f97316');
        ctx.lineWidth = this._oppBoostTimer > 0 ? 4.5 : 3;
        ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.stroke();
        if (imgs.balloon) ctx.drawImage(imgs.balloon, -34, -44, 68, 88);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#c2410c'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(this._opp.overheated ? '对手过热' : (this._oppBoostTimer > 0 ? '对手加速' : '对手'), 0, -48);
        ctx.restore();
      }

    // =================== 4. 活力投篮王 2.0 (3D透视球场 + 看台闪光灯 + LED场边屏 + 2K头顶对称弧槽 + 镜头律动!) ===================
    } else if (this.data.gameMode === 'inflate') {
      const groundY = h - 104;
      const theme = this._towerTheme || 0;
      const wallTop = groundY - 58;
      const zoom = this._camZoom || 1;
      ctx.save();
      if (zoom > 1.001) {
        const zx = (this._hoopX || (w - 78)) * 0.65 + w * 0.35;
        const zy = this._hoopY || (groundY - 208);
        ctx.translate(zx, zy);
        ctx.scale(zoom, zoom);
        ctx.translate(-zx, -zy);
      }

      // 1. Multi-Layer Arena Backdrop + Stadium Bleachers + Camera Flashes
      if (theme === 0) {
        if (imgs.sky) ctx.drawImage(imgs.sky, 0, 0, w, wallTop + 20);
        else {
          const bg = ctx.createLinearGradient(0, 0, 0, wallTop);
          bg.addColorStop(0, '#50b2ff'); bg.addColorStop(1, '#d8f1ff');
          ctx.fillStyle = bg; ctx.fillRect(0, 0, w, wallTop);
        }
        ctx.fillStyle = '#47ad6d';
        for (const [tx, tr] of [[44, 42], [110, 34], [176, 38], [w - 115, 36], [w - 52, 46]]) {
          ctx.beginPath(); ctx.arc(tx, wallTop + 12, tr, Math.PI, 0); ctx.fill();
        }
      } else if (theme === 1) {
        const bg = ctx.createLinearGradient(0, 0, 0, wallTop);
        bg.addColorStop(0, '#c2410c'); bg.addColorStop(0.55, '#fb923c'); bg.addColorStop(1, '#fde68a');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, wallTop);
        ctx.fillStyle = 'rgba(254, 249, 195, 0.55)';
        ctx.beginPath(); ctx.arc(w * 0.42, wallTop - 16, 48, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(0, wallTop - 10, w, 14);
      } else {
        const bg = ctx.createLinearGradient(0, 0, 0, wallTop);
        bg.addColorStop(0, theme === 3 ? '#1a103d' : '#0b1329');
        bg.addColorStop(0.6, theme === 3 ? '#3b1578' : '#172554');
        bg.addColorStop(1, theme === 3 ? '#6b2138' : '#1e293b');
        ctx.fillStyle = bg; ctx.fillRect(0, 0, w, wallTop);
        const spotCol = theme === 3 ? 'rgba(250, 204, 21, 0.09)' : 'rgba(56, 189, 248, 0.09)';
        ctx.fillStyle = spotCol;
        ctx.beginPath(); ctx.moveTo(w * 0.22, 0); ctx.lineTo(0, groundY); ctx.lineTo(w * 0.46, groundY); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(w * 0.78, 0); ctx.lineTo(w * 0.54, groundY); ctx.lineTo(w, groundY); ctx.closePath(); ctx.fill();
      }

      // Tiered Stadium Bleachers & Crowd Silhouette + Swish Camera Flashes
      ctx.fillStyle = theme <= 1 ? 'rgba(30, 41, 59, 0.82)' : 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(0, wallTop, w, 34);
      ctx.fillStyle = theme <= 1 ? 'rgba(71, 85, 105, 0.65)' : 'rgba(51, 65, 85, 0.72)';
      for (let cx0 = 14; cx0 < w; cx0 += 20) {
        const cheerBob = this._netSplash > 0.2 ? Math.abs(Math.sin(this._tick * 0.4 + cx0)) * 4 : 0;
        ctx.beginPath(); ctx.arc(cx0, wallTop + 11 - cheerBob, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx0 + 10, wallTop + 23 - cheerBob * 0.7, 5.5, 0, Math.PI * 2); ctx.fill();
      }
      for (let i = 0; i < (this._crowdFlashes || []).length; i++) {
        const cf = this._crowdFlashes[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, cf.life);
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath(); ctx.arc(cf.x, cf.y, cf.r, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // Integrated Courtside Digital LED Ribbon Board
      const ledY = groundY - 24;
      const onFire = (this._onFireTimer || 0) > 0 || (this._hoopStreak || 0) >= 3;
      const isMoneyReady = (this._basketsInStage === 2) || (this._onFireTimer > 0);
      const spotNames = ['中投位', '三分远投', '篮下近投'];
      const windStr = this._wind ? (this._wind < 0 ? ` · 逆风${Math.abs(this._wind)}` : ` · 顺风${this._wind}`) : '';
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, ledY, w, 24);
      ctx.fillStyle = onFire ? '#fb923c' : '#38bdf8';
      ctx.fillRect(0, ledY, w, 2);
      ctx.save();
      ctx.font = 'bold 11px -apple-system, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = this._zone === 'danger' ? '#ff453a' : (onFire ? '#fde047' : '#38bdf8');
      const leftLed = this._zone === 'danger'
        ? 'ALERT · 用力过猛请放松'
        : (onFire ? `ON FIRE 无限连发 ${Math.ceil((this._onFireTimer || 0) / 60)}s` : `STAGE ${this._towerWave} · 进球 ${this._basketsInStage || 0}/3`);
      ctx.fillText(leftLed, 12, ledY + 13);
      ctx.textAlign = 'right';
      ctx.fillStyle = isMoneyReady ? '#f43f5e' : '#e2e8f0';
      ctx.fillText(`${isMoneyReady ? '花球x2 · ' : ''}${spotNames[this._spotIdx || 0]}${windStr}`, w - 12, ledY + 13);
      ctx.restore();

      // 2. Pre-baked Offscreen 3D Maple Hardwood Court (5 gradients + 25 plank lines -> 1 blit/frame!)
      const courtKey = `${theme}_${onFire ? 1 : 0}_${w}_${h}`;
      const courtH = Math.max(10, Math.ceil(h - groundY));
      if ((!this._inflateCourtCache || this._inflateCourtCache.key !== courtKey) && typeof wx !== 'undefined' && typeof wx.createOffscreenCanvas === 'function') {
        try {
          const oc = wx.createOffscreenCanvas({ type: '2d', width: Math.ceil(w), height: courtH });
          const octx = oc.getContext('2d');
          const floorGrad = octx.createLinearGradient(0, 0, 0, courtH);
          floorGrad.addColorStop(0, theme === 2 ? '#2b394f' : '#f2a654');
          floorGrad.addColorStop(0.28, theme === 2 ? '#1f2b3e' : '#e08a34');
          floorGrad.addColorStop(0.75, theme === 2 ? '#131c2b' : '#c26a1b');
          floorGrad.addColorStop(1, theme === 2 ? '#0b111d' : '#9a4d0e');
          octx.fillStyle = floorGrad;
          octx.fillRect(0, 0, w, courtH);

          for (let row = 0, py = 0; py < courtH; row++, py += 15) {
            if (row % 2 === 0) {
              octx.fillStyle = theme === 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255, 243, 214, 0.08)';
              octx.fillRect(0, py, w, 7.5);
            }
            octx.strokeStyle = theme === 2 ? 'rgba(148, 163, 184, 0.14)' : 'rgba(120, 53, 15, 0.20)';
            octx.lineWidth = 1;
            octx.beginPath(); octx.moveTo(0, py); octx.lineTo(w, py); octx.stroke();
          }
          octx.strokeStyle = theme === 2 ? 'rgba(148, 163, 184, 0.10)' : 'rgba(120, 53, 15, 0.14)';
          octx.lineWidth = 1;
          for (let k = -3; k <= 5; k++) {
            octx.beginPath(); octx.moveTo(w * 0.45 + k * 54, 0); octx.lineTo(w * 0.45 + k * 92, courtH); octx.stroke();
          }
          const sheenG = octx.createLinearGradient(0, 0, 0, 46);
          sheenG.addColorStop(0, onFire ? 'rgba(251, 146, 60, 0.24)' : 'rgba(186, 230, 253, 0.20)');
          sheenG.addColorStop(1, 'rgba(255, 255, 255, 0)');
          octx.fillStyle = sheenG;
          octx.fillRect(0, 0, w, 46);
          for (const lx of [w * 0.24, w * 0.56, w * 0.82]) {
            const spotRefl = octx.createRadialGradient(lx, 18, 2, lx, 24, 52);
            spotRefl.addColorStop(0, 'rgba(255, 255, 255, 0.18)');
            spotRefl.addColorStop(1, 'rgba(255, 255, 255, 0)');
            octx.fillStyle = spotRefl;
            octx.fillRect(lx - 54, 0, 108, 52);
          }
          octx.beginPath();
          octx.moveTo(w * 0.56, 2); octx.lineTo(w, 2); octx.lineTo(w, courtH - 50); octx.lineTo(w * 0.43, courtH - 50); octx.closePath();
          octx.fillStyle = theme === 2 ? 'rgba(14, 165, 233, 0.28)' : (theme === 3 ? 'rgba(124, 58, 237, 0.36)' : 'rgba(220, 38, 38, 0.34)');
          octx.fill();
          octx.strokeStyle = 'rgba(255, 255, 255, 0.78)'; octx.lineWidth = 2.4; octx.stroke();
          octx.beginPath(); octx.ellipse(w - 58, 28, w * 0.76, 56, 0, Math.PI * 0.56, Math.PI * 1.02); octx.stroke();
          this._inflateCourtCache = { key: courtKey, canvas: oc };
        } catch (e) {
          this._inflateCourtCache = { key: courtKey, failed: true };
        }
      }
      if (this._inflateCourtCache && this._inflateCourtCache.canvas) {
        ctx.drawImage(this._inflateCourtCache.canvas, 0, groundY, w, courtH);
      } else {
        ctx.fillStyle = theme === 2 ? '#1f2b3e' : '#e08a34';
        ctx.fillRect(0, groundY, w, courtH);
      }

      const spots = [
        { x: Math.round(w * 0.24), lbl: '中投 · 中力' },
        { x: Math.round(w * 0.14), lbl: '三分 · 大力' },
        { x: Math.round(w * 0.34), lbl: '篮下 · 轻力' },
      ];
      for (let si = 0; si < spots.length; si++) {
        const sp = spots[si];
        const active = si === (this._spotIdx || 0);
        ctx.save();
        if (active && this._spotPulse > 0.02) {
          const pr = 22 + (1 - this._spotPulse) * 18;
          ctx.strokeStyle = `rgba(74, 222, 128, ${this._spotPulse * 0.75})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(sp.x, groundY + 12, pr, pr * 0.3, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.strokeStyle = active ? '#4ade80' : 'rgba(255,255,255,0.32)';
        ctx.lineWidth = active ? 2.6 : 1.4;
        ctx.beginPath();
        ctx.ellipse(sp.x, groundY + 12, active ? 22 : 15, active ? 6.5 : 4.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (active) {
          this._roundRect(ctx, sp.x - 32, groundY + 22, 64, 17, 8.5);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
          ctx.fill();
          ctx.fillStyle = '#4ade80';
          ctx.font = '600 9.5px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(sp.lbl, sp.x, groundY + 30.5);
        }
        ctx.restore();
      }

      const sx = this._shooterX || spots[0].x;
      const hoopX = this._hoopX || (w - 78);
      const hoopY = this._hoopY || Math.max(192, groundY - 212);
      const rimR = 23;
      const boardX = hoopX + rimR + 7;
      const pull = (this._touchCharging ? this._touchChargeP : (this._pullPeak >= 0.12 ? this._pullPeak : this._pullNorm)) || 0;

      // Kenney CC0 Mid-Court Spring Bounce Pad (kd_spring0 / kd_spring1)
      if (this._springPad) {
        const pad = this._springPad;
        const spImg = pad.popTicks > 0 ? (imgs.kdSpring1 || imgs.kdSpring0) : (imgs.kdSpring0 || imgs.kdSpring1);
        ctx.save();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.beginPath(); ctx.ellipse(pad.x, groundY + 6, 24, 7, 0, 0, Math.PI * 2); ctx.fill();
        if (spImg) {
          ctx.drawImage(spImg, pad.x - 21, groundY - 22, 42, 30);
        } else {
          ctx.fillStyle = '#facc15';
          this._roundRect(ctx, pad.x - 18, groundY - 10, 36, 12, 5); ctx.fill();
        }
        ctx.restore();
      }

      if (this._skyOrb) {
        ctx.save();
        ctx.translate(this._skyOrb.x, this._skyOrb.y);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
        ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill();
        if (imgs.star) ctx.drawImage(imgs.star, -18, -18, 36, 36);
        ctx.restore();
      }

      // Stage 4 3D Brushed-Titanium Mecha Shot-Blocking Defender
      if (this._blocker) {
        const bk = this._blocker;
        ctx.save();
        const shadowScale = Math.max(0.35, 1 - (bk.jumpOffset || 0) / 210);
        ctx.fillStyle = `rgba(15, 23, 42, ${0.18 * shadowScale})`;
        ctx.beginPath(); ctx.ellipse(bk.x, groundY + 8, 28 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(15, 23, 42, ${0.38 * shadowScale})`;
        ctx.beginPath(); ctx.ellipse(bk.x, groundY + 8, 16 * shadowScale, 4.5 * shadowScale, 0, 0, Math.PI * 2); ctx.fill();
        if (imgs.kbDefender) {
          const defFrame = bk.isLeaping ? 1 : 0;
          ctx.drawImage(imgs.kbDefender, defFrame * 96, 0, 96, 128, bk.x - 36, bk.y - 46, 72, 96);
        } else {
          ctx.fillStyle = '#e11d48';
          ctx.beginPath(); ctx.arc(bk.x, bk.y, bk.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // 3. True 3D Pro Arena Padded Stanchion, 3D Shot Clock Cube, Perspective Tempered-Glass Backboard & Metallic Rim!
      const poleX = boardX + 28;
      ctx.save();
      // Dual-layer AO shadow under arena stanchion base
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath(); ctx.ellipse(poleX - 2, groundY + 11, 28, 8.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.beginPath(); ctx.ellipse(poleX - 1, groundY + 10, 17, 5, 0, 0, Math.PI * 2); ctx.fill();

      // Cylindrical Brushed-Steel Stanchion Column (3D metallic gradient!)
      const colTopY = hoopY - 38;
      const poleG = ctx.createLinearGradient(poleX - 8, 0, poleX + 8, 0);
      poleG.addColorStop(0, '#1e293b');
      poleG.addColorStop(0.35, '#94a3b8');
      poleG.addColorStop(0.55, '#e2e8f0');
      poleG.addColorStop(1, '#0f172a');
      ctx.fillStyle = poleG;
      this._roundRect(ctx, poleX - 7, colTopY, 14, groundY - colTopY + 6, 5);
      ctx.fill();

      // Twin 3D Hydraulic Support Boom Arms behind backboard
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(poleX - 3, hoopY - 10); ctx.lineTo(boardX + 12, hoopY - 22);
      ctx.moveTo(poleX - 3, hoopY - 34); ctx.lineTo(boardX + 10, hoopY - 52);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(poleX - 3, hoopY - 11.5); ctx.lineTo(boardX + 12, hoopY - 23.5);
      ctx.moveTo(poleX - 3, hoopY - 35.5); ctx.lineTo(boardX + 10, hoopY - 53.5);
      ctx.stroke();

      // 3D Sculpted Arena Protective Foam Padding Base (front beveled face + dark right 3D side!)
      const padH = Math.min(82, (groundY - hoopY) * 0.48 + 34);
      const padY = groundY - padH + 10;
      const padFrontG = ctx.createLinearGradient(poleX - 16, padY, poleX + 6, padY + padH);
      padFrontG.addColorStop(0, theme === 3 ? '#7c3aed' : '#1d4ed8');
      padFrontG.addColorStop(1, theme === 3 ? '#4c1d95' : '#1e3a8a');
      ctx.fillStyle = padFrontG;
      ctx.beginPath();
      ctx.moveTo(poleX - 11, padY);
      ctx.lineTo(poleX + 4, padY);
      ctx.lineTo(poleX + 7, padY + padH);
      ctx.lineTo(poleX - 17, padY + padH);
      ctx.closePath();
      ctx.fill();
      // Right extruded 3D side face of foam pad
      ctx.fillStyle = theme === 3 ? '#2e1065' : '#0f172a';
      ctx.beginPath();
      ctx.moveTo(poleX + 4, padY);
      ctx.lineTo(poleX + 13, padY + 4);
      ctx.lineTo(poleX + 15, padY + padH - 2);
      ctx.lineTo(poleX + 7, padY + padH);
      ctx.closePath();
      ctx.fill();
      // Specular highlight seam on foam edge
      ctx.strokeStyle = 'rgba(191, 219, 254, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(poleX - 11, padY + 1); ctx.lineTo(poleX - 16, padY + padH - 1); ctx.stroke();

      // 3D 云朵啦啦队前排边线应援（立于右侧前场地板角，不遮挡墙面文字、不与机器人或篮架穿模！）
      if (imgs.msCheer) {
        const cheering = (this._netSplash || 0) > 0.05 || (this._onFireTimer || 0) > 0;
        const cheerX = w - 34;
        const cheerBaseY = groundY + 30;
        const cheerJump = cheering ? Math.abs(Math.sin(this._tick * 0.34)) * 16 : Math.abs(Math.sin(this._tick * 0.14)) * 4;
        const cheerTilt = cheering ? Math.sin(this._tick * 0.34) * 0.14 : Math.sin(this._tick * 0.12) * 0.06;
        const cAo = Math.max(0.45, 1 - cheerJump * 0.025);
        ctx.save();
        ctx.fillStyle = `rgba(15, 23, 42, ${0.30 * cAo})`;
        ctx.beginPath(); ctx.ellipse(cheerX, cheerBaseY + 2, 17 * cAo, 4.5 * cAo, 0, 0, Math.PI * 2); ctx.fill();
        ctx.translate(cheerX, cheerBaseY - cheerJump);
        ctx.rotate(cheerTilt);
        if (cheering) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
          ctx.beginPath(); ctx.arc(0, -25, 28, 0, Math.PI * 2); ctx.fill();
        }
        ctx.drawImage(imgs.msCheer, -27, -51, 54, 52);
        ctx.restore();
      }

      // 3D Extruded Digital 24s Shot Clock Cube + Chrome Mast
      const scSec = Math.ceil(this._shotClock || 15);
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(boardX + 6, hoopY - 86); ctx.lineTo(boardX + 6, hoopY - 98); ctx.stroke();
      // Right 3D depth face of shot clock box
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(boardX + 16, hoopY - 122);
      ctx.lineTo(boardX + 23, hoopY - 118);
      ctx.lineTo(boardX + 23, hoopY - 95);
      ctx.lineTo(boardX + 16, hoopY - 98);
      ctx.closePath();
      ctx.fill();
      this._roundRect(ctx, boardX - 24, hoopY - 122, 40, 25, 5);
      ctx.fillStyle = '#090d16'; ctx.fill();
      ctx.strokeStyle = scSec <= 4 ? '#ef4444' : '#f59e0b';
      ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = scSec <= 4 ? '#ff453a' : '#fde047';
      ctx.font = '900 13px monospace';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${scSec < 10 ? '0' + scSec : scSec}`, boardX - 4, hoopY - 109);

      // 3D 3/4-Perspective Tempered-Glass Backboard (with aluminum frame, 3D depth side, diagonal skylight reflections & shooter's square!)
      const goldBankOn = (this._bankTargetTimer || 0) > 0;
      const bbL = boardX - 3, bbR = boardX + 17;
      const bbTopL = hoopY - 88, bbTopR = hoopY - 78;
      const bbBotL = hoopY + 12, bbBotR = hoopY + 20;

      // 3D Metallic right thickness bezel of backboard (5px extruded depth)
      const frameEdgeG = ctx.createLinearGradient(bbR, bbTopR, bbR + 6, bbBotR);
      frameEdgeG.addColorStop(0, '#e2e8f0');
      frameEdgeG.addColorStop(0.5, '#64748b');
      frameEdgeG.addColorStop(1, '#334155');
      ctx.fillStyle = frameEdgeG;
      ctx.beginPath();
      ctx.moveTo(bbR, bbTopR);
      ctx.lineTo(bbR + 5.5, bbTopR + 2);
      ctx.lineTo(bbR + 5.5, bbBotR - 1);
      ctx.lineTo(bbR, bbBotR);
      ctx.closePath();
      ctx.fill();

      // Translucent Tempered Acrylic Glass Pane
      const glassG = ctx.createLinearGradient(bbL, bbTopL, bbR, bbBotR);
      if (this._boardFlash > 0) {
        glassG.addColorStop(0, 'rgba(254, 249, 195, 0.96)');
        glassG.addColorStop(1, 'rgba(253, 224, 71, 0.90)');
      } else {
        glassG.addColorStop(0, 'rgba(224, 242, 254, 0.72)');
        glassG.addColorStop(0.5, 'rgba(148, 197, 235, 0.54)');
        glassG.addColorStop(1, 'rgba(203, 232, 252, 0.76)');
      }
      ctx.fillStyle = glassG;
      ctx.beginPath();
      ctx.moveTo(bbL, bbTopL);
      ctx.lineTo(bbR, bbTopR);
      ctx.lineTo(bbR, bbBotR);
      ctx.lineTo(bbL, bbBotL);
      ctx.closePath();
      ctx.fill();

      // Diagonal Tempered-Glass Specular Reflection Streaks
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.beginPath();
      ctx.moveTo(bbL - 4, bbTopL + 18);
      ctx.lineTo(bbR + 4, bbTopR - 6);
      ctx.lineTo(bbR + 4, bbTopR + 12);
      ctx.lineTo(bbL - 4, bbTopL + 36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.beginPath();
      ctx.moveTo(bbL - 4, bbTopL + 46);
      ctx.lineTo(bbR + 4, bbTopR + 22);
      ctx.lineTo(bbR + 4, bbTopR + 30);
      ctx.lineTo(bbL - 4, bbTopL + 54);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Brushed Aluminum Outer Frame Bevel
      ctx.strokeStyle = goldBankOn ? '#facc15' : '#f8fafc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(bbL, bbTopL); ctx.lineTo(bbR, bbTopR); ctx.lineTo(bbR, bbBotR); ctx.lineTo(bbL, bbBotL);
      ctx.closePath();
      ctx.stroke();

      // 3D Perspective Inner Shooter's Target Square on Glass
      const sqL = bbL + 3, sqR = bbR - 3;
      const sqTopL = hoopY - 40, sqTopR = hoopY - 34;
      const sqBotL = hoopY - 5, sqBotR = hoopY;
      if (goldBankOn) {
        const glowA = 0.55 + 0.4 * Math.sin(this._tick * 0.25);
        ctx.fillStyle = `rgba(250, 204, 21, ${glowA * 0.45})`;
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.7 + glowA * 0.3})`;
        ctx.lineWidth = 3;
      } else {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
      }
      ctx.beginPath();
      ctx.moveTo(sqL, sqTopL); ctx.lineTo(sqR, sqTopR); ctx.lineTo(sqR, sqBotR); ctx.lineTo(sqL, sqBotL);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 3D Heavy-Duty Orange Breakaway Spring-Box Mount
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(hoopX + rimR - 1, hoopY - 4, 10, 10);
      ctx.fillStyle = '#f97316';
      ctx.fillRect(hoopX + rimR - 1, hoopY - 5, 9, 4);

      if (onFire) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.45 + 0.25 * Math.sin(this._tick * 0.3)})`;
        ctx.lineWidth = 10;
        ctx.beginPath(); ctx.ellipse(hoopX, hoopY, rimR + 3, 7.5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      // 3D Cylindrical Shaded Back Half of Metallic Torus Rim
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 6.5;
      ctx.beginPath(); ctx.ellipse(hoopX, hoopY + 1, rimR, 5.5, 0, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.ellipse(hoopX, hoopY, rimR, 5.5, 0, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 237, 213, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(hoopX, hoopY - 1.2, rimR - 0.5, 4.8, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      ctx.restore();

      // 4. Centered Overhead Symmetric NBA 2K Curved Shot Meter & Aiming Preview Arc (Never clips left screen edge!)
      if (this._aimShot) {
        const grav = 0.34;
        const shot = this._aimShot;
        const sweet = this._sweetSpotP || 0.56;
        const inSweet = Math.abs(pull - sweet) <= 0.085 || (this._sweetLockTicks > 0 && pull > 0.10);
        let simX = shot.x, simY = shot.y, simVx = shot.vx, simVy = shot.vy;
        for (let step = 1; step <= 22; step++) {
          simVx += (this._wind || 0) * 0.022;
          simX += simVx;
          simY += simVy;
          simVy += grav;
          if (step % 2 === 0) {
            const fade = Math.max(0.18, 1 - step / 24);
            ctx.fillStyle = inSweet ? `rgba(74, 222, 128, ${fade})` : `rgba(255, 255, 255, ${fade * 0.82})`;
            ctx.beginPath(); ctx.arc(simX, simY, (inSweet ? 4.3 : 3.3) * fade + 1.1, 0, Math.PI * 2); ctx.fill();
          }
        }

        const arcCx = Math.max(54, Math.min(w - 54, sx + 2));
        const arcCy = groundY - 58 - (this._shooterJump || 0);
        const arcR = 42;
        const aStart = -Math.PI * 0.84;
        const aEnd = -Math.PI * 0.16;
        const aSpan = aEnd - aStart;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.68)';
        ctx.lineWidth = 10;
        ctx.beginPath(); ctx.arc(arcCx, arcCy, arcR, aStart, aEnd); ctx.stroke();

        const swA0 = aStart + Math.max(0, sweet - 0.085) * aSpan;
        const swA1 = aStart + Math.min(1, sweet + 0.085) * aSpan;
        ctx.strokeStyle = inSweet ? '#4ade80' : 'rgba(74, 222, 128, 0.58)';
        ctx.lineWidth = inSweet ? 11.5 : 8.5;
        ctx.beginPath(); ctx.arc(arcCx, arcCy, arcR, swA0, swA1); ctx.stroke();

        // Redline Overload Tail on Overhead Shot Meter
        if ((this.data.config || {}).redlineEnabled !== false) {
          ctx.strokeStyle = this._zone === 'danger' ? '#ff3b30' : 'rgba(255, 59, 48, 0.65)';
          ctx.lineWidth = 9;
          ctx.beginPath(); ctx.arc(arcCx, arcCy, arcR, aStart + 0.88 * aSpan, aEnd); ctx.stroke();
        }

        if (pull > 0.02) {
          const pClamped = Math.min(1, pull);
          const curA = aStart + pClamped * aSpan;
          ctx.strokeStyle = this._zone === 'danger' ? '#ff453a' : (inSweet ? '#30d158' : '#fb923c');
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.arc(arcCx, arcCy, arcR, aStart, curA);
          ctx.stroke();

          // Glowing needle dot on overhead arc
          const dotX = arcCx + Math.cos(curA) * arcR;
          const dotY = arcCy + Math.sin(curA) * arcR;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(dotX, dotY, 4.5, 0, Math.PI * 2); ctx.fill();
        }

        // Live contextual micro-cue above overhead arc
        let cueTxt = '';
        let cueBg = 'rgba(15, 23, 42, 0.64)';
        if (inSweet && pull > 0.12) {
          cueTxt = '甜点锁定 · 松手!';
          cueBg = 'rgba(34, 197, 94, 0.92)';
        } else if (pull > sweet + 0.09) {
          cueTxt = '力度偏大';
          cueBg = 'rgba(245, 158, 11, 0.90)';
        } else if (pull <= 0.04 && this._towerWave === 1 && (this._basketsInStage || 0) === 0) {
          cueTxt = '握拳或长按蓄力';
        }
        if (cueTxt) {
          const pillY = arcCy - arcR - 22;
          this._roundRect(ctx, arcCx - 46, pillY, 92, 18, 9);
          ctx.fillStyle = cueBg;
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 10px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cueTxt, arcCx, pillY + 9.5);
        }
        ctx.restore();
      }

      // 5. Kenney CC0 8-Frame Streetball Athlete
      const moveDx = (this._shooterTargetX || sx) - sx;
      const isRunning = Math.abs(moveDx) > 2.2 && this._followThroughTicks <= 4;
      const jumpY = this._shooterJump || 0;
      const shooterDrawY = groundY - 76 - jumpY;

      let frameIdx = 0;
      if (isRunning) {
        frameIdx = 5 + (Math.floor(this._tick / 4) % 3);
      } else if (this._followThroughTicks > 14 || jumpY > 4) {
        frameIdx = 3;
      } else if (this._followThroughTicks > 0) {
        frameIdx = 4;
      } else if (pull >= 0.28) {
        frameIdx = 2;
      } else if (pull >= 0.06) {
        frameIdx = 1;
      } else {
        frameIdx = 0;
      }

      ctx.save();
      if (pull > 0.08 && !isRunning) {
        ctx.strokeStyle = Math.abs(pull - (this._sweetSpotP || 0.56)) <= 0.085 ? '#4ade80' : 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(sx, groundY + 9, 24 + pull * 10, 7 + pull * 2.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Dual-layer Ground Ambient Occlusion (AO) Shadow under 3D Athlete
      const aoScale = Math.max(0.45, 1 - jumpY * 0.025);
      ctx.fillStyle = `rgba(15, 23, 42, ${0.18 * aoScale})`;
      ctx.beginPath(); ctx.ellipse(sx + 1, groundY + 9, 28 * aoScale, 8 * aoScale, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(15, 23, 42, ${0.40 * aoScale})`;
      ctx.beginPath(); ctx.ellipse(sx + 2, groundY + 9, 17 * aoScale, 4.8 * aoScale, 0, 0, Math.PI * 2); ctx.fill();

      if (imgs.kbShooter) {
        if (isRunning && moveDx < 0) {
          ctx.save();
          ctx.translate(sx, shooterDrawY - 6);
          ctx.scale(-1, 1);
          ctx.drawImage(imgs.kbShooter, frameIdx * 96, 0, 96, 128, -38, 0, 76, 101);
          ctx.restore();
        } else {
          ctx.drawImage(imgs.kbShooter, frameIdx * 96, 0, 96, 128, sx - 38, shooterDrawY - 6, 76, 101);
        }
      } else if (imgs.mascot) {
        ctx.drawImage(imgs.mascot, sx - 28, shooterDrawY + 12, 56, 68);
      }

      if (this._aimShot && !isRunning && this._followThroughTicks <= 0) {
        const dribbleWave = pull < 0.06 ? Math.abs(Math.sin(this._tick * 0.22)) : 0;
        const ballX = sx + (pull >= 0.06 ? 14 : 20);
        const ballY = pull < 0.06
          ? (groundY - 4 - dribbleWave * 30)
          : (shooterDrawY + 46 - pull * 24);
        const ballSprite = isMoneyReady && imgs.kbMoneyball ? imgs.kbMoneyball : imgs.slingshot;

        if (pull < 0.06) {
          const dScale = 1 - dribbleWave * 0.35;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.beginPath(); ctx.ellipse(ballX, groundY + 10, 11 * dScale, 3.8 * dScale, 0, 0, Math.PI * 2); ctx.fill();
        }
        if (onFire) {
          ctx.fillStyle = 'rgba(251, 146, 60, 0.38)';
          ctx.beginPath(); ctx.arc(ballX, ballY, 20 + Math.sin(this._tick * 0.35) * 3, 0, Math.PI * 2); ctx.fill();
        }
        if (ballSprite) {
          ctx.drawImage(ballSprite, ballX - 15, ballY - 15, 30, 30);
        } else {
          ctx.fillStyle = '#ea580c';
          ctx.beginPath(); ctx.arc(ballX, ballY, 13, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();

      // 6. All Active Flying Basketballs + Real-Time Perspective Floor Shadows + 60fps Animated Flame Plume!
      const activeBalls = this._balls || [];
      for (let bIdx = 0; bIdx < activeBalls.length; bIdx++) {
        const b = activeBalls[bIdx];
        const heightAboveFloor = Math.max(0, (groundY - 14) - b.y);
        const shScale = Math.max(0.28, 1 - heightAboveFloor / 290);
        ctx.save();
        ctx.fillStyle = `rgba(15, 23, 42, ${0.28 * shScale})`;
        ctx.beginPath();
        ctx.ellipse(b.x, groundY + 10, 16 * shScale, 5 * shScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const ballOnFire = onFire || b.isMoney || b.isBuzzer;
        for (let i = 0; i < b.trail.length; i++) {
          const pt = b.trail[i];
          const tRatio = (i + 1) / b.trail.length;
          ctx.fillStyle = ballOnFire
            ? (b.isMoney ? `rgba(59, 130, 246, ${tRatio * 0.52})` : `rgba(251, 146, 60, ${tRatio * 0.68})`)
            : `rgba(255, 255, 255, ${tRatio * 0.52})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, (ballOnFire ? 11 : 6) * tRatio, 0, Math.PI * 2);
          ctx.fill();
        }

        if (ballOnFire) {
          const flLen = 22 + Math.sin(this._tick * 0.55 + bIdx * 1.7) * 6;
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI);
          ctx.fillStyle = b.isMoney ? 'rgba(244, 63, 94, 0.78)' : 'rgba(249, 115, 22, 0.84)';
          ctx.beginPath();
          ctx.moveTo(6, -11);
          ctx.quadraticCurveTo(14 + flLen * 0.55, Math.sin(this._tick * 0.65) * 3, 10 + flLen, 0);
          ctx.quadraticCurveTo(14 + flLen * 0.55, -Math.sin(this._tick * 0.65) * 3, 6, 11);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = b.isMoney ? 'rgba(96, 165, 250, 0.88)' : 'rgba(254, 240, 138, 0.92)';
          ctx.beginPath();
          ctx.moveTo(6, -6);
          ctx.quadraticCurveTo(11 + flLen * 0.35, 0, 8 + flLen * 0.62, 0);
          ctx.quadraticCurveTo(11 + flLen * 0.35, 0, 6, 6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }

        ctx.save();
        ctx.translate(b.x, b.y);
        if (ballOnFire) {
          ctx.fillStyle = b.isMoney ? 'rgba(244, 63, 94, 0.34)' : 'rgba(253, 224, 71, 0.42)';
          ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill();
        }
        ctx.rotate(b.rot);
        const bImg = b.isMoney && imgs.kbMoneyball ? imgs.kbMoneyball : imgs.slingshot;
        if (bImg) {
          ctx.drawImage(bImg, -16, -16, 32, 32);
        } else {
          ctx.fillStyle = '#ea580c';
          ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // 7. 3D Shaded Braided Cord Net & 3D Cylindrical Metallic Front Torus Rim
      ctx.save();
      const splash = this._netSplash || 0;
      const sway = (this._netSway || 0) + Math.sin(this._tick * 0.3) * splash * 7;
      const netH = 38 - splash * 12;
      const botHalfW = (rimR - 7) + splash * 6;
      const cols = 6;
      // Pass 1: Cool depth shadow cords
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.lineWidth = 2.8;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const tx = (hoopX - rimR + 3) + u * (rimR * 2 - 6);
        if (c < cols) {
          const bxR = (hoopX - botHalfW + sway) + ((c + 1) / cols) * (botHalfW * 2);
          ctx.beginPath(); ctx.moveTo(tx + 1, hoopY + 3); ctx.lineTo(bxR + 1, hoopY + netH + 1); ctx.stroke();
        }
      }
      // Pass 2: Crisp braided white/gold cords
      ctx.strokeStyle = splash > 0.2 ? '#fef08a' : 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 2.0;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const tx = (hoopX - rimR + 3) + u * (rimR * 2 - 6);
        const bxR = c < cols ? (hoopX - botHalfW + sway) + ((c + 1) / cols) * (botHalfW * 2) : null;
        const bxL = c > 0 ? (hoopX - botHalfW + sway) + ((c - 1) / cols) * (botHalfW * 2) : null;
        if (bxR !== null) {
          ctx.beginPath(); ctx.moveTo(tx, hoopY + 2); ctx.lineTo(bxR, hoopY + netH); ctx.stroke();
        }
        if (bxL !== null) {
          ctx.beginPath(); ctx.moveTo(tx, hoopY + 2); ctx.lineTo(bxL, hoopY + netH); ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.moveTo(hoopX - rimR * 0.78 + sway * 0.5, hoopY + netH * 0.52);
      ctx.lineTo(hoopX + rimR * 0.78 + sway * 0.5, hoopY + netH * 0.52);
      ctx.moveTo(hoopX - botHalfW + sway, hoopY + netH);
      ctx.lineTo(hoopX + botHalfW + sway, hoopY + netH);
      ctx.stroke();

      // 3D Cylindrical Front Torus Rim (underside core shadow + enamel orange + top specular highlight!)
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 6.8;
      ctx.beginPath(); ctx.ellipse(hoopX, hoopY + 1.2, rimR, 5.5, 0, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = onFire ? '#facc15' : '#f97316';
      ctx.lineWidth = 4.8;
      ctx.beginPath(); ctx.ellipse(hoopX, hoopY, rimR, 5.5, 0, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 247, 237, 0.88)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(hoopX, hoopY - 1.1, rimR - 0.5, 4.6, 0, Math.PI * 0.08, Math.PI * 0.92); ctx.stroke();
      ctx.restore();

      for (let i = 0; i < this._flyCoins.length; i++) {
        const fc = this._flyCoins[i];
        if (fc.t < 0) continue;
        const u = 1 - fc.t;
        const fx = u * u * fc.x + 2 * u * fc.t * fc.cx + fc.t * fc.t * fc.tx;
        const fy = u * u * fc.y + 2 * u * fc.t * fc.cy + fc.t * fc.t * fc.ty;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(fc.t * 9);
        if (imgs.star) ctx.drawImage(imgs.star, -13, -13, 26, 26);
        else {
          ctx.fillStyle = '#facc15';
          ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore(); // end camera zoom pulse

      // Subtle warm ON FIRE arena edge aura
      if (onFire) {
        ctx.save();
        const pulseA = 0.14 + 0.08 * Math.sin(this._tick * 0.22);
        ctx.strokeStyle = `rgba(251, 146, 60, ${pulseA})`;
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.restore();
      }

      if (this._stageBannerTimer > 0) {
        const alpha = Math.min(1, this._stageBannerTimer / 24);
        ctx.save();
        ctx.globalAlpha = alpha;
        this._roundRect(ctx, w / 2 - 126, h * 0.23, 252, 38, 19);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'; ctx.fill();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '800 14px -apple-system, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(this._stageBannerText, w / 2, h * 0.23 + 19);
        ctx.restore();
      }

    // =================== 5. 极速切水果 2.0 (3D 高质感道场 + 抛物线飞果 + 霸王连斩 + 阶梯刀光) ===================
    } else if (this.data.gameMode === 'slice') {
      const dojo = SLICE_DOJOS[this._sliceDojo || 0] || SLICE_DOJOS[0];
      const cx = w * 0.5;
      const cy = h * 0.48;

      // Zero-alloc layered Japanese Dojo Cedar Wood Wall (60fps mobile safe)
      ctx.fillStyle = dojo.bgTop; ctx.fillRect(0, 0, w, h * 0.34);
      ctx.fillStyle = dojo.bgMid; ctx.fillRect(0, h * 0.34, w, h * 0.34);
      ctx.fillStyle = dojo.bgBot; ctx.fillRect(0, h * 0.68, w, h * 0.34);

      // Vertical cedar plank seams & subtle horizontal dojo timber beam
      ctx.strokeStyle = dojo.plank; ctx.lineWidth = 2.5;
      for (let px = 54; px < w; px += 66) {
        ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(0, h * 0.18, w, 12);
      ctx.fillRect(0, h * 0.80, w, 14);

      // Ambient dojo badge (top-left under HUD)
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      this._roundRect(ctx, 14, (this.data.hudTopPx || 52) + 52, 118, 24, 12);
      ctx.fill();
      ctx.fillStyle = dojo.accent;
      ctx.beginPath(); ctx.arc(26, (this.data.hudTopPx || 52) + 64, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px -apple-system, sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(dojo.name, 36, (this.data.hudTopPx || 52) + 64);
      ctx.restore();

      // Ambient drifting dojo particles (bamboo leaves / sakura / snow / gold leaf)
      if (this._slicePetals) {
        ctx.save();
        ctx.fillStyle = dojo.particle;
        for (let i = 0; i < this._slicePetals.length; i++) {
          const pt = this._slicePetals[i];
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.globalAlpha = 0.55;
          if (dojo.shape === 'snow') {
            ctx.beginPath(); ctx.arc(0, 0, pt.sz * 0.48, 0, Math.PI * 2); ctx.fill();
          } else if (dojo.shape === 'gold') {
            ctx.fillRect(-pt.sz * 0.5, -pt.sz * 0.35, pt.sz, pt.sz * 0.7);
          } else {
            ctx.beginPath(); ctx.ellipse(0, 0, pt.sz * 0.75, pt.sz * 0.36, 0, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
        ctx.restore();
      }

      // Subtle Dojo Crest Watermark
      if (imgs.logo) {
        ctx.save();
        ctx.globalAlpha = 0.06;
        ctx.drawImage(imgs.logo, cx - 72, cy - 72, 144, 144);
        ctx.restore();
      }

      // 3D 道场居合师父（立于砧板左上方，随飞果入圈/斩击/霸王战/躲雷/红线过力实时互动！）
      if (imgs.msSamurai) {
        const mx = Math.max(46, cx - 122);
        const my = cy - 118;
        const slashing = Boolean(this._slashAnim);
        const samDanger = this._zone === 'danger';
        const samBob = slashing ? -8 : Math.sin(this._tick * 0.11) * 3;
        const samScale = slashing ? 1.12 : 1.0;
        ctx.save();
        ctx.translate(mx, my + samBob);
        ctx.scale(samScale, samScale);
        ctx.fillStyle = samDanger ? 'rgba(239, 68, 68, 0.30)' : (slashing ? 'rgba(250, 204, 21, 0.24)' : 'rgba(15, 23, 42, 0.28)');
        ctx.beginPath(); ctx.arc(0, 4, 34, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = samDanger ? '#ff453a' : (slashing ? '#fde047' : dojo.accent);
        ctx.lineWidth = (slashing || samDanger) ? 2.4 : 1.5;
        ctx.stroke();
        ctx.drawImage(imgs.msSamurai, -30, -37, 60, 76);
        if (samDanger) {
          ctx.fillStyle = '#fecaca';
          ctx.font = '700 10px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('收力凝神!', 0, 46);
        }
        ctx.restore();
      }

      // 3D Round Hinoki Cedar Chopping Board (sp_board.png - pure circular center!)
      if (imgs.board) {
        ctx.drawImage(imgs.board, cx - 90, cy - 90, 180, 180);
      }

      // Dynamic Contracting Rhythm Ring + Go / No-Go / Boss Aura
      const activeItems = this._fruits.filter((f) => Math.hypot(f.x - cx, f.y - cy) <= 94);
      const hasBombInRing = activeItems.some((f) => f.isBomb);
      const hasFruitInRing = activeItems.some((f) => !f.isBomb);
      const bossActive = Boolean(this._sliceBoss && this._sliceBoss.y >= cy - 55);
      let ringCol = 'rgba(255, 255, 255, 0.42)';
      if (bossActive) ringCol = '#facc15';
      else if (hasBombInRing) ringCol = '#ef4444';
      else if (hasFruitInRing) ringCol = '#22c55e';

      ctx.save();
      if (hasFruitInRing || bossActive) {
        const pulse = 68 + Math.sin(this._tick * 0.28) * 5;
        ctx.fillStyle = bossActive ? 'rgba(250, 204, 21, 0.16)' : 'rgba(34, 197, 94, 0.14)';
        ctx.beginPath(); ctx.arc(cx, cy, pulse + 10, 0, Math.PI * 2); ctx.fill();
      } else if (hasBombInRing) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.beginPath(); ctx.arc(cx, cy, 74, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = (hasFruitInRing || hasBombInRing || bossActive) ? 5 : 3;
      ctx.setLineDash((hasFruitInRing || hasBombInRing || bossActive) ? [] : [8, 6]);
      ctx.beginPath(); ctx.arc(cx, cy, 66, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      // Contracting preview ring for nearest approaching fruit
      if (!bossActive && this._fruits.length > 0) {
        let minDist = 999;
        let nearest = null;
        for (let i = 0; i < this._fruits.length; i++) {
          const d = Math.hypot(this._fruits[i].x - cx, this._fruits[i].y - cy);
          if (d < minDist) { minDist = d; nearest = this._fruits[i]; }
        }
        if (nearest && minDist > 66 && minDist < 220) {
          const prog = (minDist - 66) / 154;
          const pr = 66 + prog * 46;
          ctx.save();
          ctx.strokeStyle = nearest.isBomb ? 'rgba(239, 68, 68, 0.45)' : 'rgba(250, 204, 21, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(cx, cy, pr, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
      }

      if (this._freezeTimer > 0) {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.18)';
        ctx.fillRect(0, 0, w, h);
      }

      // Persistent Juicy Splatters on Wood
      for (let i = 0; i < this._juiceStains.length; i++) {
        const js = this._juiceStains[i];
        ctx.save();
        ctx.globalAlpha = Math.max(0, js.alpha);
        ctx.fillStyle = js.color;
        ctx.beginPath();
        ctx.arc(js.x, js.y, js.r, 0, Math.PI * 2);
        ctx.arc(js.x + js.r * 0.78, js.y - js.r * 0.45, js.r * 0.36, 0, Math.PI * 2);
        ctx.arc(js.x - js.r * 0.68, js.y + js.r * 0.52, js.r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Rotating Split Fruit Halves (3D melon / orange / kiwi / dragonfruit)
      for (let i = 0; i < this._halves.length; i++) {
        const hf = this._halves[i];
        const spImg = hf.ft.halfSp ? imgs[hf.ft.halfSp] : imgs[hf.ft.sp];
        const sz = hf.ft.r * 2.15;
        ctx.save();
        ctx.translate(hf.x, hf.y);
        ctx.rotate(hf.rot);
        if (hf.side === 1) ctx.scale(-1, 1);
        if (spImg) {
          ctx.drawImage(spImg, -sz / 2, -sz / 2, sz, sz);
        } else {
          ctx.fillStyle = hf.ft.flesh;
          ctx.beginPath(); ctx.arc(0, 0, hf.ft.r * 0.8, 0, Math.PI); ctx.fill();
        }
        ctx.restore();
      }

      // Parabolic Glossy 3D Fruits & Cast-Iron Bombs
      for (let i = 0; i < this._fruits.length; i++) {
        const f = this._fruits[i];
        const sz = f.r * 2.3;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        if (f.isBomb) {
          ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + 0.14 * Math.sin(this._tick * 0.45)})`;
          ctx.beginPath(); ctx.arc(0, 0, f.r + 12, 0, Math.PI * 2); ctx.fill();
          if (imgs.bomb) {
            ctx.drawImage(imgs.bomb, -sz / 2, -sz / 2, sz, sz);
          } else {
            ctx.fillStyle = '#1e293b';
            ctx.beginPath(); ctx.arc(0, 0, f.r, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = (this._tick % 6 < 3) ? '#fef08a' : '#ff5e57';
          ctx.beginPath(); ctx.arc(f.r * 0.46, -f.r * 0.62, 6 + (this._tick % 3), 0, Math.PI * 2); ctx.fill();
        } else {
          const fImg = imgs[f.ft.sp];
          if (fImg) {
            ctx.drawImage(fImg, -sz / 2, -sz / 2, sz, sz);
          } else {
            ctx.fillStyle = f.ft.flesh;
            ctx.beginPath(); ctx.arc(0, 0, f.r, 0, Math.PI * 2); ctx.fill();
          }
        }
        ctx.restore();
      }

      // Golden Mega-Pineapple Boss (5-Hit Multi-Slash Rush!)
      if (this._sliceBoss) {
        const bs = this._sliceBoss;
        const bob = Math.sin(bs.phase) * 5;
        ctx.save();
        ctx.translate(bs.x, bs.y + bob);
        // Radiant golden aura (zero-alloc concentric circles)
        ctx.fillStyle = 'rgba(250, 204, 21, 0.18)';
        ctx.beginPath(); ctx.arc(0, 0, 74 + Math.sin(bs.phase * 1.5) * 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.24)';
        ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.fill();
        ctx.scale(bs.scale, bs.scale);
        if (imgs.goldBoss) {
          ctx.drawImage(imgs.goldBoss, -48, -76, 96, 152);
        } else {
          ctx.fillStyle = '#facc15';
          ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.fill();
        }
        // Golden slash scars from previous hits
        for (let s = 0; s < bs.scars.length; s++) {
          const sc = bs.scars[s];
          ctx.save();
          ctx.translate(sc.ox, sc.oy);
          ctx.rotate(sc.ang);
          ctx.strokeStyle = '#fef9c3';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(34, 0); ctx.stroke();
          ctx.restore();
        }
        if (bs.hitFlash > 0) {
          ctx.fillStyle = `rgba(255, 255, 255, ${bs.hitFlash * 0.09})`;
          ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();

        // Boss HP pips & countdown bar below board
        const barW = 136;
        const bx = cx - barW / 2;
        const by = cy + 96;
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        this._roundRect(ctx, bx - 6, by - 6, barW + 12, 34, 12);
        ctx.fill();
        const pipW = (barW - 16) / bs.maxHp;
        for (let p = 0; p < bs.maxHp; p++) {
          ctx.fillStyle = p < bs.hp ? '#facc15' : 'rgba(255, 255, 255, 0.16)';
          this._roundRect(ctx, bx + p * (pipW + 4), by, pipW, 10, 4);
          ctx.fill();
        }
        const timeRatio = Math.max(0, bs.timer / bs.maxTimer);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(bx, by + 16, barW, 5);
        ctx.fillStyle = timeRatio > 0.3 ? '#38bdf8' : '#ef4444';
        ctx.fillRect(bx, by + 16, barW * timeRatio, 5);
        ctx.restore();
      }

      // Opponent Crimson Blade Trail in Battle Mode
      if (this.data.battleMode && this._oppBladeTrail && this._oppBladeTrail.length > 1) {
        for (let i = 1; i < this._oppBladeTrail.length; i++) {
          const p0 = this._oppBladeTrail[i - 1], p1 = this._oppBladeTrail[i];
          ctx.strokeStyle = `rgba(249, 115, 22, ${p1.life * 0.85})`;
          ctx.lineWidth = 10 * p1.life;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        }
      }

      // Tiered Combo Crescent Slash VFX + 3D Poised Katana
      if (this._slashAnim) {
        const t = this._slashAnim.t;
        const dir = this._slashAnim.dir || 1;
        const tier = this._slashAnim.tier || this._getSliceTier(this._combo);
        const alpha = 1 - t;
        ctx.save();
        // Outer glow arc
        ctx.strokeStyle = `${tier.outer}${alpha * 0.45})`;
        ctx.lineWidth = 30 * (1 - t * 0.45);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + 92 * dir, cy - 88);
        ctx.quadraticCurveTo(cx + 16 * dir, cy - 8, cx - 92 * dir, cy + 88);
        ctx.stroke();
        // Mid vibrant arc
        ctx.strokeStyle = `${tier.mid}${alpha})`;
        ctx.lineWidth = 16 * (1 - t * 0.5);
        ctx.stroke();
        // Razor white core
        ctx.strokeStyle = tier.core;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 5 * (1 - t * 0.4);
        ctx.stroke();
        if (imgs.katana) {
          ctx.translate(cx + (58 - t * 124) * dir, cy - 58 + t * 124);
          if (dir < 0) ctx.scale(-1, 1);
          ctx.rotate(-0.65 + t * 1.45);
          ctx.drawImage(imgs.katana, -66, -66, 132, 132);
        }
        ctx.restore();
      } else if (imgs.katana) {
        const hover = Math.sin(this._tick * 0.12) * 5;
        ctx.save();
        ctx.translate(cx + 80, cy - 78 + hover);
        ctx.rotate((hasFruitInRing || bossActive) ? -0.22 : 0);
        ctx.drawImage(imgs.katana, -62, -62, 124, 124);
        ctx.restore();
      }

      // Subtle Golden Impact Flash on Multi-Slash / Boss Kill
      if (this._sliceFlash > 0) {
        ctx.fillStyle = `rgba(253, 224, 71, ${this._sliceFlash * 0.22})`;
        ctx.fillRect(0, 0, w, h);
      }

      // Stage / Boss Banner (Dojo Advancement & Boss Arrival)
      if (this._stageBannerTimer > 0 && this._stageBannerText) {
        const ba = Math.min(1, this._stageBannerTimer / 24);
        ctx.save();
        ctx.globalAlpha = ba;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        this._roundRect(ctx, w * 0.1, h * 0.22, w * 0.8, 38, 19);
        ctx.fill();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.68)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '800 13px -apple-system, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(this._stageBannerText, w * 0.5, h * 0.22 + 19);
        ctx.restore();
      }
    }

    // Shared Shockwaves + Sparkles + Floating Arcade Text
    for (let i = 0; i < this._ringsFx.length; i++) {
      const r = this._ringsFx[i];
      ctx.save(); ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.strokeStyle = r.color; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    for (let i = 0; i < this._sparkles.length; i++) {
      const p = this._sparkles[i];
      ctx.save(); ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    for (let i = 0; i < this._floatTexts.length; i++) {
      const ft = this._floatTexts[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.15));
      ctx.font = '800 16px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      const tw = ctx.measureText(ft.text).width;
      const fx = Math.max(tw * 0.5 + 14, Math.min(w - tw * 0.5 - 14, ft.x));
      this._roundRect(ctx, fx - tw * 0.5 - 10, ft.y - 13, tw + 20, 26, 13);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
      ctx.fill();
      ctx.fillStyle = ft.color || '#ffffff';
      ctx.fillText(ft.text, fx, ft.y + 0.5);
      ctx.restore();
    }

    // 80% 安全红线提前琥珀边缘预警光晕 + 越线强绯红脉冲警示框与顶部横幅（零渐变 60fps）
    if ((this.data.config || {}).redlineEnabled !== false) {
      const dangerMv = Number((this.data.config || {}).dangerThresholdMv || 260);
      if (this._rmsMv >= dangerMv) {
        const pulse = 0.65 + 0.35 * Math.sin(this._tick * 0.36);
        ctx.save();
        ctx.fillStyle = `rgba(255, 59, 48, ${(0.16 * pulse).toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = `rgba(255, 59, 48, ${(0.72 + 0.28 * pulse).toFixed(2)})`;
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, w - 14, h - 14);
        // 顶部居中醒目红色警示胶囊
        const bw = Math.min(286, w - 32);
        const bx = (w - bw) * 0.5;
        const by = (this.data.hudTopPx || 52) + 46;
        this._roundRect(ctx, bx, by, bw, 34, 17);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.94)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 13px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`⚠ 超过安全红线 · 请立即放松 (${Math.round(this._rmsMv)}/${dangerMv}mV)`, w * 0.5, by + 17);
        ctx.restore();
      } else if (this._rmsMv >= dangerMv * 0.8) {
        const p = Math.min(1, (this._rmsMv - dangerMv * 0.8) / Math.max(10, dangerMv * 0.2));
        const a = (0.28 + 0.35 * p) * (0.75 + 0.25 * Math.sin(this._tick * 0.25));
        ctx.save();
        ctx.strokeStyle = `rgba(245, 158, 11, ${a.toFixed(2)})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.restore();
      }
    }

    if (this._alertAlpha > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${this._alertAlpha * 0.24})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
    this._drawArcadeHud(ctx, w, h);
    if (this.data.battleMode) this._drawBattleBar(ctx, w, h);
    if (this._waitReason || this._resumeCountdown > 0) {
      this._drawReadinessOverlay(ctx, w, h);
    }

    // Silky Canvas Entry Fade-In (eliminates harsh cut on scene switch)
    if ((this._sceneFade || 0) < 1) {
      this._sceneFade = Math.min(1, (this._sceneFade || 0) + 0.07);
      ctx.save();
      ctx.fillStyle = `rgba(255, 248, 231, ${1 - this._sceneFade})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  },

  _drawReadinessOverlay(ctx, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.46;

    if (this._waitReason) {
      const isBle = this._waitReason === 'ble';
      const isReconn = isBle && Boolean(this._autoReconnecting || this._reconnecting);
      const cardW = Math.min(300, w - 44);
      const cardH = isBle ? 256 : 196;
      const x = cx - cardW / 2;
      const y = cy - cardH / 2;

      this._roundRect(ctx, x, y, cardW, cardH, 26);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.fill();
      ctx.strokeStyle = isReconn ? 'rgba(0, 122, 255, 0.28)' : (isBle ? 'rgba(255, 59, 48, 0.28)' : 'rgba(245, 158, 11, 0.32)');
      ctx.lineWidth = 2;
      ctx.stroke();

      // Pulsing Apple-style status icon ring (Blue when auto-reconnecting, Red when disconnected, Amber when skin-off)
      const pulse = 1 + Math.sin(this._tick * 0.12) * 0.14;
      const accent = isReconn ? '#007aff' : (isBle ? '#ff3b30' : '#f59e0b');
      const halo = isReconn ? 'rgba(0, 122, 255, 0.14)' : (isBle ? 'rgba(255, 59, 48, 0.14)' : 'rgba(245, 158, 11, 0.16)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(cx, y + 48, 24 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(cx, y + 48, 11, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#1c1c1e';
      ctx.font = '800 18px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const waitingData = this._waitReason === 'data';
      const bleTitle = isReconn ? '传感器重连中…' : '传感器已断开';
      ctx.fillText(isBle ? bleTitle : (waitingData ? '等待肌电数据' : '请检查电极接触'), cx, y + 96);

      ctx.fillStyle = '#64748b';
      ctx.font = '500 13px -apple-system, sans-serif';
      const rssiLabel = this._bleRssi !== null && this._bleRssi !== undefined ? (this._bleRssi >= -68 ? '顺畅' : (this._bleRssi >= -82 ? '良好' : '差')) : '';
      const rssiHint = rssiLabel ? `（上次信号${rssiLabel}）` : '';
      const sub1 = isBle
        ? (isReconn ? `请保持设备靠近手机${rssiHint}` : `蓝牙链路已中断${rssiHint}，重连后`)
        : (waitingData ? '未收到新数据，恢复传输后' : '检测到信号异常，恢复后');
      ctx.fillText(sub1, cx, y + 124);
      ctx.fillText('恢复后将自动倒计时 3 秒继续', cx, y + 144);

      if (isBle) {
        const btnW = cardW - 48;
        const btnX = cx - btnW / 2;
        const btnY = y + 168;
        this._roundRect(ctx, btnX, btnY, btnW, 42, 21);
        ctx.fillStyle = isReconn ? '#e5e5ea' : '#007aff';
        ctx.fill();
        ctx.fillStyle = isReconn ? '#636366' : '#ffffff';
        ctx.font = '700 14px -apple-system, sans-serif';
        ctx.fillText(isReconn ? '正在自动重连…' : '重新连接', cx, btnY + 21);
        if (!isReconn) this._hitBoxes.push({ id: 'reconnect', x: btnX, y: btnY, w: btnW, h: 42 });

        // Secondary safe exit link so user is never trapped
        ctx.fillStyle = '#8e8e93';
        ctx.font = '600 13px -apple-system, sans-serif';
        ctx.fillText('结束并结算', cx, y + 232);
        this._hitBoxes.push({ id: 'finish', x: cx - 56, y: y + 216, w: 112, h: 30 });
      }
    } else if (this._resumeCountdown > 0) {
      const sec = Math.max(1, Math.ceil(this._resumeCountdown / 60));
      const frac = (this._resumeCountdown % 60) / 60;
      const scale = 1 + (1 - frac) * 0.16;

      // Glowing Apple-style 3-2-1 countdown ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = 'rgba(255, 253, 247, 0.96)';
      ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(34, 197, 94, 0.22)';
      ctx.lineWidth = 8;
      ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();

      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (frac || 1));
      ctx.stroke();

      ctx.scale(scale, scale);
      ctx.fillStyle = '#15803d';
      ctx.font = '900 54px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(sec), 0, 2);
      ctx.restore();

      this._roundRect(ctx, cx - 104, cy + 84, 208, 32, 16);
      ctx.fillStyle = 'rgba(22, 163, 74, 0.92)';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('信号已就绪 · 即将继续', cx, cy + 100);
    }

    ctx.restore();
  },

  _drawBattleBar(ctx, w) {
    const topY = (this.data.hudTopPx || 52) + 46;
    const barW = w - 28;
    const x = 14;
    ctx.save();
    this._roundRect(ctx, x, topY, barW, 38, 19);
    ctx.fillStyle = 'rgba(28, 20, 12, 0.78)';
    ctx.fill();
    ctx.strokeStyle = this._battleFrenzy ? '#facc15' : 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = this._battleFrenzy ? 2.5 : 1.5;
    ctx.stroke();

    // Left: Me
    ctx.fillStyle = this._myOverheated ? '#ef4444' : '#22c55e';
    ctx.beginPath(); ctx.arc(x + 16, topY + 19, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 12px -apple-system, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`己方 ${this._score}`, x + 26, topY + 19);

    // Center: Countdown Pill
    const cdText = this._battleFrenzy ? `双倍 ${this._battleRemainSec}s` : `${this._battleRemainSec}s`;
    this._roundRect(ctx, w / 2 - 38, topY + 6, 76, 26, 13);
    ctx.fillStyle = this._battleFrenzy ? '#f59e0b' : 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(cdText, w / 2, topY + 19);

    // Right: Opponent
    const oppScore = this._opp ? this._opp.score : 0;
    ctx.fillStyle = (this._opp && this._opp.overheated) ? '#ef4444' : '#fb923c';
    ctx.beginPath(); ctx.arc(x + barW - 16, topY + 19, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fed7aa'; ctx.font = 'bold 12px -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`对手 ${oppScore}`, x + barW - 26, topY + 19);
    ctx.restore();
  },

  onTogglePause() {
    if (this.data.paused && !this._readyForGame()) return;
    sound.playSfx('tap');
    const nextPaused = !this.data.paused;
    const rate = this._totalFrames > 10 ? Math.round((this._inTargetFrames / this._totalFrames) * 100) : 100;
    if (nextPaused) {
      sound.pauseBgm();
      this.setData({ paused: true, score: this._score, complianceRate: rate });
    } else {
      sound.startBgm(this.data.gameMode);
      this.setData({ paused: false }, () => {
        setTimeout(() => this._initCanvas(), 50);
      });
    }
  },

  onSimSurge() {
    const boost = Math.max(200, Number(this.data.config.dangerThresholdMv || 260) + 65);
    bleManager.triggerSimulatorSurge(boost);
  },

  onBackTap() {
    sound.playSfx('tap');
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },

  async onFinishSession() {
    if (this.data.showResult) return;
    if (this._battleTimer) { clearInterval(this._battleTimer); this._battleTimer = null; }
    sound.stopBgm();

    const durationSec = Math.max(1, Math.round((Date.now() - this._startedAt) / 1000));
    const avgRmsMv = this._rmsSamples ? Number((this._sumRmsMv / this._rmsSamples).toFixed(1)) : 0;
    const complianceRate = this._totalFrames > 10 ? Math.round((this._inTargetFrames / this._totalFrames) * 100) : 100;
    const alerts = this.alertEngine.alertCount;

    let earnedStars = 1;
    if (complianceRate >= 75 && alerts <= 1 && this._lives >= 2) earnedStars = 3;
    else if (complianceRate >= 50) earnedStars = 2;

    const oppScore = this._opp ? Number(this._opp.score || 0) : 0;
    let battleOutcome = 'win';
    let battleOutcomeTitle = 'PK 胜利!';
    if (this.data.battleMode) {
      if (this.data.gameMode === 'tug') {
        if (this._ropePos > 3) { battleOutcome = 'win'; battleOutcomeTitle = '拔河获胜!'; }
        else if (this._ropePos < -3) { battleOutcome = 'lose'; battleOutcomeTitle = '虽败犹荣!'; }
        else { battleOutcome = 'draw'; battleOutcomeTitle = '势均力敌!'; }
      } else {
        if (this._score > oppScore) { battleOutcome = 'win'; battleOutcomeTitle = 'PK 胜利!'; }
        else if (this._score < oppScore) { battleOutcome = 'lose'; battleOutcomeTitle = '虽败犹荣!'; }
        else { battleOutcome = 'draw'; battleOutcomeTitle = '势均力敌!'; }
      }
      const finRes = await api.battleFinish({
        won: battleOutcome === 'win',
        draw: battleOutcome === 'draw',
        alertCount: alerts,
      });
      if (finRes && finRes.rank) this.setData({ battleRankTier: finRes.rank.tier });
    }

    if (this.data.config.alertAudio) {
      sound.playSfx((this.data.battleMode && battleOutcome === 'lose') ? 'error' : 'win', 200);
    }

    const zeroRedlineBadge = ((this.data.config || {}).redlineEnabled !== false) && alerts === 0 && durationSec >= 5;
    if (zeroRedlineBadge) this._score += 30;

    this.setData({
      paused: true,
      showFit: false,
      score: this._score,
      opponentScore: oppScore,
      battleOutcome,
      battleOutcomeTitle,
      complianceRate,
      alertCount: alerts,
      earnedStars,
      zeroRedlineBadge,
      finalDurationSec: durationSec,
      finalMaxRms: Number(this._maxRmsMv.toFixed(1)),
      showResult: true,
    });

    api.reportSession({
      deviceId: bleManager.deviceId || 'default',
      gameMode: this.data.gameMode,
      score: this._score,
      complianceRate,
      durationSec,
      maxRmsMv: Number(this._maxRmsMv.toFixed(1)),
      avgRmsMv,
      baselineMv: bleManager.stats.baselineMv || 0,
      alertCount: alerts,
      targetMinMv: this.data.config.targetMinMv || 70,
      dangerThresholdMv: this.data.config.dangerThresholdMv,
      envelopeCurve: this._envelopeCurve,
      source: bleManager.mode === 'simulator' ? 'simulator' : 'ble',
    });
  },

  onReplay() {
    if (!this._readyForGame()) return;
    sound.playSfx('tap');
    sound.startBgm(this.data.gameMode);
    this._resetRunState();
    this.setData({
      showResult: false,
      showGuide: false,
      paused: false,
      score: 0,
      opponentScore: 0,
      alertCount: 0,
      complianceRate: 100,
    }, () => {
      setTimeout(() => this._initCanvas(), 60);
      if (this.data.battleMode) this._startBattleSync();
    });
  },

  onGoHome() {
    sound.playSfx('tap');
    wx.navigateBack({ fail: () => wx.reLaunch({ url: '/pages/index/index' }) });
  },
});
