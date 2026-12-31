'use strict';

const bleManager = require('../../utils/bleManager');
const api = require('../../utils/api');
const sound = require('../../utils/soundManager');

const { messages } = require('../../utils/signalCheck');

const emptyCheck = {
  guidePhase: 'fit', scRequired: 0, candidateMv: 0,
  scCalibrating: false, scSeconds: '0.0', scProgress: 0,
  scStep1: 'idle', scStep1Msg: '', scStep2: 'idle', scCycles: 0, scPeakMv: 0, scSaved: false,
};

Page({
  data: {
    statusBarHeight: 24,
    hudTopPx: 54,
    navTopPx: 30,
    menuHeightPx: 32,
    navRightPx: 106,
    connected: false,
    autoReconnecting: false,
    mode: 'idle',
    deviceName: '',
    savedDevice: bleManager.getSavedDevice(),
    scanning: false,
    nearbyCount: 0, scanEnded: false,
    bleStage: 'idle', // idle | scanning | connecting | paired
    connectingId: '',
    connectingName: '',
    connectStep: 1,
    devices: [],
    allDevices: [],
    showAllBle: false,
    rmsMv: 0,
    emgFillPct: 0,
    emgRedlineZone: 'safe', // 'safe' | 'warn' | 'danger'
    redlineMarkerPct: 74,
    showRedlineSheet: false,
    rlDraftEnabled: true,
    rlDraftDangerMv: 260,
    rlDraftWarnMv: 208,
    diagRawMv: 0,
    baselineMv: 0,
    leadOff: false,
    leadOffText: '检测到悬空干扰',
    contactQuality: 'good',
    rssi: null,
    rssiLevel: 0,
    rssiText: '',
    batteryMv: 0, batteryPct: null, rawCharging: false, batteryLabel: '', chargeEtaText: '', charging: false,
    totalScore: 0,
    mascotTip: '肌电小助手陪你一起训练',
    showMascotTip: false,
    showBleSheet: false,
    bleSheetTab: 'connect',
    showAutoCheck: false,
    autoCheckState: 'checking', // 'checking' | 'ok' | 'failed'
    autoCheckProgress: 0,
    autoCheckTitle: '正在检测电极贴合',
    autoCheckSub: '请保持放松，通过后自动进入游戏',
    autoCheckErrorTitle: '',
    autoCheckErrorSub: '',
    autoCheckGameMode: '',
    ...emptyCheck,
    placementReady: false,
    hasRaw: false,
    fitSides: ['不分侧', '左侧', '右侧'], fitSide: 0, fitMark: '', referenceMv: '',
    linkHint: '',
    pendingDevice: '',
    hasBaseline: false,
    preNotchRmsMv: 0,
    motionText: '暂无数据',
    gap: false,
    showQuickProfile: false,
    qpWxCode: '',
    qpAvatarUrl: '',
    qpNickName: '',
    qpMuscles: ['足踝肌群 (小腿前侧)', '股四头肌 (大腿前侧)', '前臂屈腕肌群', '手部抓握肌群'],
    qpMuscleIdx: 0,
    qpStages: [
      { id: 'early_wakeup', short: '轻柔适应', stage: '轻柔适应', presetId: 'early_wakeup' },
      { id: 'mid_endurance', short: '标准耐力', stage: '标准耐力', presetId: 'mid_endurance' },
      { id: 'late_power', short: '进阶反应', stage: '进阶反应', presetId: 'late_power' },
    ],
    qpStageId: 'mid_endurance',
    qpAgreed: false,
    patientId: api.getPatientId(),
    patient: null,
    profile: api.getLocalProfile(),
    habit: api.getEffortHabit(),
    apiBase: api.getApiBase(),
    config: api.getCachedConfig(),
    configFromServer: false,
    ankleLobbyMode: 'hub',
    ankleFrontCard: 'keep',
    ankleFoot: 'left',
    ankleAction: 'plantar', // 'plantar' 脚尖下压 | 'dorsi' 向上勾脚 | 'both' 上下往复
    ankleCurSlot: 'morning',
    ankleDoneCount: 0,
    ankleTotalSlots: 4,
    ankleRingPct: 0,
    ankleTodayReps: 0,
    ankleDays: [],
    anklePosture: 'lying',
    ankleHoldSec: 6,
    ankleVoiceOn: true,
    ankleBeatReps: 20,
    ankleBeatSpeed: 0.8,
    ankleBgmId: 'calm',
    ankleBeatSongs: [
      { id: 'calm', name: '星海钢琴 · 舒缓推荐', bpm: '舒缓节拍', stars: '★★☆☆☆', diff: '轻柔钢琴', cover: '/assets/images/rm/cover_calm.jpg', bestGrade: 'NEW', bestGradeClass: 'new', bestScoreText: '' },
      { id: 'city', name: '都市晚风 · 轻柔律动', bpm: '温和节拍', stars: '★★★☆☆', diff: '舒缓合成', cover: '/assets/images/rm/cover_city.jpg', bestGrade: 'NEW', bestGradeClass: 'new', bestScoreText: '' },
      { id: 'edm', name: '晴空微风 · 轻快节奏', bpm: '标准节拍', stars: '★★★☆☆', diff: '明快律动', cover: '/assets/images/rm/cover_edm.jpg', bestGrade: 'NEW', bestGradeClass: 'new', bestScoreText: '' },
      { id: 'arcade', name: '晨曦跃动 · 活力节拍', bpm: '轻快节拍', stars: '★★★★☆', diff: '活力进阶', cover: '/assets/images/rm/cover_arcade.jpg', bestGrade: 'NEW', bestGradeClass: 'new', bestScoreText: '' },
    ],
    ankleActiveSong: { id: 'calm', name: '星海钢琴 · 舒缓推荐', bpm: '舒缓节拍', stars: '★★☆☆☆', diff: '轻柔钢琴', cover: '/assets/images/rm/cover_calm.jpg', bestGrade: 'NEW', bestGradeClass: 'new', bestScoreText: '' },
    bgmMuted: false,
    showHomePrefs: false,
    showUserGuide: false,
    showLegacyGames: false,
    anklePlans: [
      { id: 'p10', title: '轻享热身组', reps: 10, est: '约2.5分钟', badge: '入门热身', desc: '适合初次体验或晨起唤醒', accent: '#0284c7', soft: '#f0f9ff', dark: '#0369a1' },
      { id: 'p15', title: '标准训练组', reps: 15, est: '约4分钟', badge: '标准量', desc: '15 次舒缓节拍 · 轻松达标', accent: '#0d9488', soft: '#f0fdfa', dark: '#0f766e' },
      { id: 'p20', title: '经典打卡组', reps: 20, est: '约5分钟', badge: '推荐主力', desc: '20 次/组 · 4 时段主力打卡', accent: '#10b981', soft: '#ecfdf5', dark: '#047857', featured: true },
      { id: 'p30', title: '进阶耐力组', reps: 30, est: '约8分钟', badge: '高阶强化', desc: '30 次强化小腿泵血循环', accent: '#6366f1', soft: '#eef2ff', dark: '#4338ca' },
    ],
    ankleCourses: [
      { id: 'full_pump', name: '标准足踝训练全套', tag: '经典推荐', icon: '↻', accent: '#14b8a6', accentSoft: '#f0fdfa', accentDark: '#0f766e', desc: '勾脚尖 30° → 放松 → 绷脚尖 50° → 放松 → 踝关节平缓环绕', patch: '贴胫骨前肌', defaultSets: 20, estMin: '约5分钟' },
      { id: 'morning_wake', name: '晨起轻柔唤醒', tag: '早9点推荐', icon: '☀', accent: '#0284c7', accentSoft: '#f0f9ff', accentDark: '#0369a1', desc: '慢速舒缓勾脚与绷脚，低阻力激活下肢循环', patch: '轻柔阈值-15%', defaultSets: 15, estMin: '约3分钟' },
      { id: 'dorsi_focus', name: '胫骨前肌专项 · 勾脚强化', tag: '足背伸30°', icon: '↑', accent: '#06b6d4', accentSoft: '#ecfeff', accentDark: '#0e7490', desc: '短勾激活 2s + 稳控长勾 5s 双段递进，专攻足背伸耐力', patch: '贴小腿前外侧', defaultSets: 20, estMin: '约4分钟' },
      { id: 'plantar_focus', name: '小腿三头肌专项 · 脚尖下压', tag: '足跖屈50°', icon: '↓', accent: '#f97316', accentSoft: '#fff7ed', accentDark: '#c2410c', desc: '轻压 2s + 深压保持 5s，强化小腿后侧泵血耐力', patch: '贴小腿后侧', defaultSets: 20, estMin: '约4分钟' },
      { id: 'tempo_hiit', name: '节拍快慢交替 · 反应进阶', tag: '节奏进阶', icon: '♪', accent: '#8b5cf6', accentSoft: '#f5f3ff', accentDark: '#6d28d9', desc: '快勾 1.5s + 快绷 1.5s + 长条稳控 4s 混合连击', patch: '快慢肌协同', defaultSets: 20, estMin: '约4分钟' },
      { id: 'night_relax', name: '睡前舒缓环绕 · 柔韧放松', tag: '晚21点推荐', icon: '☾', accent: '#6366f1', accentSoft: '#eef2ff', accentDark: '#4338ca', desc: '顺时针慢绕 + 逆时针慢绕 + 轻柔勾脚伸展', patch: '睡前柔韧放松', defaultSets: 12, estMin: '约3分钟' },
    ],
    ankleTodaySlots: [
      { key: 'morning', label: '早9点', sets: 0, targetSets: 20, status: 'pending' },
      { key: 'noon', label: '午13点', sets: 0, targetSets: 20, status: 'pending' },
      { key: 'afternoon', label: '下午17', sets: 0, targetSets: 20, status: 'pending' },
      { key: 'evening', label: '晚21点', sets: 0, targetSets: 20, status: 'pending' },
    ],
  },

  onLoad() {
    try {
      const sys = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      const navTopPx = menu && menu.top ? menu.top : (sys.statusBarHeight || 24) + 6;
      const menuHeightPx = menu && menu.height ? menu.height : 32;
      const menuWidthPx = menu && menu.width ? menu.width : 87;
      const navRightPx = menu && menu.left ? Math.max(102, (sys.windowWidth || 375) - menu.left + 10) : (menuWidthPx + 18);
      const hudTopPx = menu && menu.bottom ? menu.bottom + 8 : (sys.statusBarHeight || 24) + 44;
      this.setData({ statusBarHeight: sys.statusBarHeight || 24, hudTopPx, navTopPx, menuHeightPx, menuWidthPx, navRightPx });
    } catch (e) {}

    const tips = [
      '肌电小助手陪你一起训练',
      '保持规律呼吸，避免用力过猛',
      '每次训练成绩都会自动记录',
      '挑一款喜欢的游戏开始打卡吧',
    ];
    let idx = 0;
    this._tipTimer = setInterval(() => {
      if (this._pageHidden) return;
      idx = (idx + 1) % tips.length;
      this.setData({ mascotTip: tips[idx] });
    }, 4000);

    this._lastUiUpdate = 0;
    this._unsub = bleManager.subscribe((evt) => {
      if (this._pageHidden && (evt.type === 'emg' || evt.type === 'rssi' || evt.type === 'streamStalled' || evt.type === 'repair' || evt.type === 'rawStale')) {
        return;
      }
      if (evt.type === 'connection') {
        if (this._pageHidden) return;
        this.setData({
          connected: evt.connected,
          autoReconnecting: !evt.connected && Boolean(evt.autoReconnecting),
          charging: !!bleManager.stats.charging,
          mode: evt.mode,
          deviceName: evt.deviceName || '',
          hasRaw: false, gap: false, rssi: null, rssiLevel: 0, rssiText: '',
          rmsMv: evt.connected ? this.data.rmsMv : 0,
          emgFillPct: evt.connected ? this.data.emgFillPct : 0,
          emgRedlineZone: evt.connected ? this.data.emgRedlineZone : 'safe',
          batteryPct: evt.connected ? bleManager.batteryPercent() : null,
          rawCharging: evt.connected ? Boolean(bleManager._rawCharging) : false,
          batteryLabel: bleManager.batteryLabel(),
          chargeEtaText: evt.connected ? bleManager.chargeEtaLabel() : '',
          pendingDevice: bleManager.pendingDeviceId ? this.data.pendingDevice : '',
          linkHint: evt.autoReconnecting ? '传感器连接中断，正在重连' : '',
          ...(evt.connected && evt.mode === 'ble' ? this._fitData() : {}),
        });
        if (evt.connected && evt.reconnected) {
          this.setData({ savedDevice: bleManager.getSavedDevice() });
          wx.showToast({ title: '已自动连接上次传感器', icon: 'none' });
        } else if (evt.connected && evt.mode === 'ble') {
          this.setData({ savedDevice: bleManager.getSavedDevice() });
        } else if (!evt.connected && evt.autoReconnecting) {
          wx.showToast({ title: '传感器连接中断，正在自动重连...', icon: 'none', duration: 1800 });
        } else if (!evt.connected && evt.reason === 'reconnect_failed') {
          // 取消阻塞式「未能恢复肌电数据」弹窗，仅保留温和状态提示与手动连接入口
          this.setData({ linkHint: '连接已断开，请确认设备开机后点击重连' });
        }
      } else if (evt.type === 'connectStep' && this.data.connectingId === evt.deviceId) {
        this.setData({ connectStep: evt.step });
      } else if (evt.type === 'setupFailed' || evt.type === 'setupCleared') {
        this.setData({ pendingDevice: evt.deviceName || '' });
      } else if (evt.type === 'streamStalled') {
        this.setData({ gap: true, linkHint: evt.truncated ? '肌电包被截断，请检查 MTU' : '保留蓝牙连接，等待肌电数据恢复' });
      } else if (evt.type === 'repair') {
        this.setData({ linkHint: evt.truncated ? '数据包截断，请检查蓝牙 MTU 设置' : '正在重新订阅肌电数据' });
      } else if (evt.type === 'rawStale') {
        this.setData({ hasRaw: false, rmsMv: 0, gap: true, leadOff: false, contactQuality: 'unknown',
          linkHint: '未收到新肌电数据，暂时无法判断贴合' });
      } else if (evt.type === 'calibrationReset') {
        const interrupted = this.data.scCalibrating || this.data.scStep1 === 'pass';
        this.setData({
          ...emptyCheck, placementReady: false, baselineMv: 0, hasBaseline: false, rmsMv: 0,
          charging: !!bleManager.stats.charging,
          ...(evt.reason === 'changed' && bleManager.mode === 'ble' ? this._fitData() : {}),
          leadOff: false, contactQuality: 'unknown', hasRaw: false,
          scStep1: interrupted && messages[evt.reason] ? 'fail' : 'idle',
          scStep1Msg: interrupted ? messages[evt.reason] || '' : '',
        });
      } else if (evt.type === 'calibration' && evt.owner === 'autocheck') {
        if (!this.data.showAutoCheck) return;
        if (evt.stage === 'rest') {
          this.setData({
            autoCheckState: 'checking',
            autoCheckProgress: Math.max(12, Math.min(55, evt.progress || 0)),
            autoCheckTitle: '第 1 步 · 静息贴合检测',
            autoCheckSub: `请将电极贴紧皮肤并保持放松`,
          });
        } else if (evt.stage === 'response') {
          this.setData({
            autoCheckState: 'checking',
            autoCheckProgress: Math.max(60, Math.min(92, evt.progress || 65)),
            autoCheckTitle: '第 2 步 · 请轻握发力 1 次',
            autoCheckSub: '确认电极已贴紧皮肤（请控制在红线内）',
          });
        } else if (evt.stage === 'done') {
          this._passAutoCheck(this.data.autoCheckGameMode || this._pendingGameMode);
        } else if (evt.stage === 'failed') {
          const failMap = {
            floating_air: ['电极未贴紧皮肤', '请将背面 3 颗金属触点同时贴紧皮肤'],
            no_contact: ['未检测到肌肉发力', '请确认电极已贴紧皮肤，再轻轻握拳发力 1 次'],
            mains_hum: ['检测到强电源干扰', '请贴紧 3 颗金属触点，并远离电源适配器'],
            saturated: ['电极接触异常', '请重新调整绑带，使电极平整贴合皮肤'],
            flatline: ['未检测到肌电信号', '请确认电极贴紧肌肉部位后重试'],
            no_data: ['未收到肌电数据', '请确认传感器已开机，并靠近手机'],
            disconnected: ['蓝牙连接已中断', '请重新连接传感器后再试'],
          };
          const [t, s] = failMap[evt.reason] || ['贴合检测未通过', evt.message || '请确认背面 3 颗金属触点紧贴皮肤'];
          this._failAutoCheck(t, s);
        }
      } else if (evt.type === 'calibration' && evt.owner === 'index') {
        if (evt.stage === 'done' && evt.mode === 'ble') {
          this.setData({ ...this._fitData(), scSaved: !!evt.firstRecord });
        }
        const passed = evt.stage === 'response' || evt.stage === 'done';
        if ((passed && this.data.scStep1 !== 'pass') ||
            (evt.stage === 'done' && this.data.scStep2 !== 'pass')) sound.playSfx('star');
        this.setData({
          scCalibrating: evt.stage === 'rest',
          scProgress: evt.progress,
          candidateMv: evt.candidateMv || 0,
          scSeconds: (evt.validMs / 1000).toFixed(1),
          scStep1: passed ? 'pass' : evt.stage === 'failed' ? 'fail' : 'idle',
          scStep1Msg: evt.message,
          guidePhase: evt.guidePhase,
          scStep2: evt.stage === 'done' ? 'pass' : 'idle',
          scRequired: evt.requiredCycles,
          placementReady: bleManager.placementReady,
          scCycles: evt.cycles,
          scPeakMv: evt.peakMv,
          hasBaseline: bleManager.placementReady && bleManager.stats.calibrated,
          baselineMv: bleManager.stats.baselineMv,
          ...(evt.reason === 'no_data' ? { hasRaw: false } : {}),
        });
      } else if (evt.type === 'emg') {
        const now = Date.now();
        if (now - this._lastUiUpdate > 200) {
          this._lastUiUpdate = now;
          const reasonMap = {
            mains_hum: '检测到强工频干扰，请检查三个触点并远离电源适配器',
            saturated: '信号轨饱和/电极接触异常',
            floating_air: '持续高幅悬空噪声',
            flatline: '未检测到有效肌电输入',
          };
          const isAirOff = Boolean(evt.leadOff) || evt.contactQuality === 'lead_off';
          const cleanRms = isAirOff ? 0 : Number(evt.rmsMv || 0);
          const cfg = this.data.config || {};
          const rlOn = cfg.redlineEnabled !== false;
          const dangerMv = Math.max(120, Number(cfg.dangerThresholdMv || 260));
          const maxDisp = Math.max(dangerMv * 1.25, Number(cfg.maxDisplayMv || 350));
          const fillPct = isAirOff ? 0 : Math.max(4, Math.min(100, Math.round((cleanRms / maxDisp) * 100)));
          const markerPct = Math.max(45, Math.min(90, Math.round((dangerMv / maxDisp) * 100)));
          let rlZone = 'safe';
          if (!isAirOff && rlOn && cleanRms >= dangerMv) rlZone = 'danger';
          else if (!isAirOff && rlOn && cleanRms >= dangerMv * 0.8) rlZone = 'warn';
          if (rlZone === 'danger' && now - (this._lastRedlineMascotAt || 0) > 1800) {
            this._lastRedlineMascotAt = now;
            try { wx.vibrateLong({ fail() {} }); } catch (e) {}
            sound.playSfx('warn', 350);
            this.setData({ mascotTip: '超过安全红线啦，快放松！', showMascotTip: true });
            if (this._mascotHideTimer) clearTimeout(this._mascotHideTimer);
            this._mascotHideTimer = setTimeout(() => this.setData({ showMascotTip: false }), 2400);
          }
          const patch = {
            rmsMv: cleanRms,
            emgFillPct: fillPct,
            redlineMarkerPct: markerPct,
            emgRedlineZone: rlZone,
            hasRaw: !!bleManager.dataReady(),
            placementReady: bleManager.placementReady,
            linkHint: '',
            hasBaseline: Boolean(evt.stats.calibrated && (bleManager.placementReady || bleManager.mode === 'simulator')),
            preNotchRmsMv: evt.preNotchRmsMv,
            motionText: evt.motion === 'moving' ? '检测到移动' : evt.motion === 'still' ? '稳定' : '暂无数据',
            gap: Boolean(evt.gap),
            diagRawMv: evt.diagRawMv !== undefined ? evt.diagRawMv : evt.rawRmsMv,
            baselineMv: evt.baselineMv !== undefined ? evt.baselineMv : this.data.baselineMv,
            leadOff: Boolean(evt.leadOff),
            leadOffText: reasonMap[evt.leadOffReason] || '检测到电极悬空未贴合',
            contactQuality: evt.contactQuality || (evt.leadOff ? 'lead_off' : 'good'),
            batteryMv: evt.stats.batteryMv,
            batteryPct: bleManager.batteryPercent(evt.stats.batteryMv),
            rawCharging: Boolean(bleManager._rawCharging),
            chargeEtaText: bleManager.chargeEtaLabel(evt.stats.batteryMv),
          };
          this.setData(patch);
        }
      } else if (evt.type === 'status') {
        this.setData({
          batteryMv: evt.stats.batteryMv,
          batteryPct: bleManager.batteryPercent(evt.stats.batteryMv),
          rawCharging: Boolean(bleManager._rawCharging),
          batteryLabel: bleManager.batteryLabel(),
          chargeEtaText: bleManager.chargeEtaLabel(evt.stats.batteryMv),
        });
      } else if (evt.type === 'rssi') {
        this.setData({
          rssi: evt.rssi,
          rssiLevel: evt.rssiLevel,
          rssiText: evt.rssiText,
        });
      } else if (evt.type === 'scanEnded' && this.data.scanning) {
        this.setData({ scanning: false, bleStage: 'idle', scanEnded: true, nearbyCount: evt.nearby, devices: [] });
      } else if (evt.type === 'adapterOff') {
        this.setData({ scanning: false, bleStage: 'idle', devices: [] });
        wx.showModal({
          title: '蓝牙已关闭',
          content: '检测到手机蓝牙已关闭，请重新开启蓝牙后再连接 AAW sEMG Core 传感器。',
          showCancel: false,
          confirmText: '我知道了',
        });
      }
    });
  },

  onShow() {
    this._pageHidden = false;
    this._navigating = false;
    if (this.data.ankleLobbyMode === 'beat' && !sound.isMuted()) {
      sound.startBgm(this.data.ankleBgmId || 'calm');
    }
    this._loadAnkleSummary();
    this._loadRmRecords();
    const profile = api.getLocalProfile();
    const previous = this.data.profile;
    const changed = (previous && previous.id) !== (profile && profile.id) ||
      (previous && previous.muscle) !== (profile && profile.muscle);
    if (changed) bleManager.resetBaseline();
    const savedDevice = bleManager.getSavedDevice();
    this.setData({
      placementReady: bleManager.placementReady,
      ...(bleManager.mode === 'ble' ? this._fitData() : { habit: api.getEffortHabit(profile) }),
      connected: bleManager.connected,
      charging: !!bleManager.stats.charging,
      mode: bleManager.mode,
      deviceName: bleManager.deviceName,
      savedDevice,
      batteryPct: bleManager.connected ? bleManager.batteryPercent() : null,
      rawCharging: bleManager.connected ? Boolean(bleManager._rawCharging) : false,
      batteryLabel: bleManager.batteryLabel(),
      chargeEtaText: bleManager.connected ? bleManager.chargeEtaLabel() : '',
      rssi: bleManager.stats ? bleManager.stats.rssi : null,
      rssiLevel: (bleManager.stats && bleManager.stats.rssiLevel) || 0,
      rssiText: (bleManager.stats && bleManager.stats.rssiText) || '',
      profile,
      patientId: (profile && profile.id) || api.getPatientId(),
    });
    // 仅在用户曾配对过传感器时才后台静默重连，避免新用户/审核员首次打开首页即弹出蓝牙权限框
    if (savedDevice && !bleManager.connected && !bleManager._manualDisconnect) {
      bleManager.autoPairNearby();
    }
    this.onSyncConfig(true);
    this._loadTotalScore();
    this._lastVisit = bleManager.visit;

    // 微信审核合规（5.12 账号登录规范）：进入首页严禁自动弹出登录/头像/昵称/手机号授权弹窗，
    // 必须让用户先自由浏览并完整体验跟练、音游、打卡等服务后，再由用户主动点击「登录」自行选择授权。
    if (this._resumeScan) {
      this._resumeScan = false;
      if (this.data.showBleSheet && this.data.bleSheetTab === 'connect' && !this.data.scanning &&
          !bleManager.connected && this.data.bleStage === 'idle') this.onToggleScan();
    }
  },

  async _openQuickProfilePrompt() {
    const dictRes = await api.fetchDictionaries();
    const patch = { showQuickProfile: true };
    if (dictRes && dictRes.ok && dictRes.muscles && dictRes.stages) {
      patch.qpMuscles = dictRes.muscles;
      patch.qpMuscleIdx = 0;
      patch.qpStages = dictRes.stages;
      const defSt = dictRes.stages.find((s) => s.presetId === 'mid_endurance') || dictRes.stages[0];
      if (defSt) patch.qpStageId = defSt.id;
    }
    this.setData(patch);
  },

  onQuickChooseAvatar(e) {
    const tempUrl = e && e.detail && e.detail.avatarUrl;
    if (!tempUrl) return;
    try {
      const fs = wx.getFileSystemManager();
      fs.saveFile({
        tempFilePath: tempUrl,
        success: (res) => this.setData({ qpAvatarUrl: res.savedFilePath || tempUrl }),
        fail: () => this.setData({ qpAvatarUrl: tempUrl }),
      });
    } catch (err) {
      this.setData({ qpAvatarUrl: tempUrl });
    }
  },

  onQuickNickInput(e) {
    this.setData({ qpNickName: (e.detail && e.detail.value) || '' });
  },

  onQuickMusclePick(e) {
    this.setData({ qpMuscleIdx: Number(e.detail.value) || 0 });
  },

  onQuickStageTap(e) {
    const id = e.currentTarget.dataset.id;
    if (id) this.setData({ qpStageId: id });
  },

  onQuickTogglePrivacy() {
    this.setData({ qpAgreed: !this.data.qpAgreed });
  },

  onShowPrivacy() {
    wx.showModal({
      title: '用户隐私保护指引',
      content: '1. 本程序仅在您主动授权并填写后，收集您的微信头像、昵称、训练部位与肌电运动统计数据，用于提供个性化的康复训练与负荷提醒。\n2. 个人发力基线保存在本机，可随档案一并清除。\n3. 蓝牙权限仅用于连接您身边的表面肌电传感器，不会扫描或上传无关设备信息。',
      showCancel: false,
      confirmText: '我知道了',
    });
  },

  onShowDisclaimer() {
    wx.showModal({
      title: '使用安全须知',
      content: '本小程序及配套表面肌电传感器仅用于日常居家康复训练与发力节奏辅助练习。训练过程中如感明显酸痛或不适，请立即停止并咨询康复医师。',
      showCancel: false,
      confirmText: '我已了解',
    });
  },

  onSkipQuickProfile() {
    const app = getApp();
    if (app && app.globalData) app.globalData.skippedProfilePrompt = true;
    this.setData({ showQuickProfile: false });
  },

  async onQuickSubmitProfile() {
    if (this._qpSubmitting) return;
    if (!this.data.qpAgreed) {
      wx.showToast({ title: '请先勾选同意隐私保护指引', icon: 'none' });
      return;
    }
    const name = (this.data.qpNickName || '').trim();
    if (!name) {
      wx.showToast({ title: '请轻触获取微信昵称或填写姓名', icon: 'none' });
      return;
    }
    this._qpSubmitting = true;
    wx.showLoading({ title: '正在保存档案...' });
    try {
      const muscle = this.data.qpMuscles[this.data.qpMuscleIdx] || '足踝肌群 (小腿前侧)';
      const curPid = String(this.data.patientId || api.getPatientId() || '');
      const wxCode = await new Promise((resolve) => {
        wx.login({
          success: (r) => resolve((r && r.code) || ''),
          fail: () => resolve(''),
        });
      });
      const res = await api.registerPatient({
        patientId: /^P\d+/i.test(curPid) ? curPid : undefined,
        wxCode: wxCode || this.data.qpWxCode || '',
        avatarUrl: this.data.qpAvatarUrl || '',
        nickName: name,
        realName: name,
        muscle,
        stage: '标准康复',
        presetId: 'mid_endurance',
        agreedPrivacy: true,
      });
      wx.hideLoading();
      this._qpSubmitting = false;
      if (!res || !res.ok) {
        wx.showToast({ title: (res && res.error) || '保存失败', icon: 'none' });
        return;
      }
      const profile = api.getLocalProfile();
      this.setData({
        showQuickProfile: false,
        profile,
        patientId: (profile && profile.id) || api.getPatientId(),
      });
      bleManager.resetBaseline();
      this.setData({ habit: api.getEffortHabit(profile) });
      this.openPlacementCheck();
      this.onSyncConfig(true);
    } catch (err) {
      wx.hideLoading();
      this._qpSubmitting = false;
      wx.showToast({ title: '保存异常，请重试', icon: 'none' });
    }
  },

  onHide() {
    this._pageHidden = true;
    sound.stopBgm();
    if (this.data.devices.length) this.setData({ devices: [] });
    if (this.data.scanning) {
      this._resumeScan = true;
      bleManager.stopScan();
      this.setData({ scanning: false, bleStage: 'idle' });
    }
    this._cancelCheck();
    this._clearAutoCheckTimers();
    bleManager.cancelCalibration('autocheck');
  },

  onUnload() {
    if (this._unsub) this._unsub();
    if (this._tipTimer) clearInterval(this._tipTimer);
    bleManager.cancelCalibration('index');
    bleManager.stopScan();
  },

  async _loadTotalScore() {
    const res = await api.fetchSessions(30);
    if (res && res.sessions) {
      const sum = res.sessions.reduce((acc, s) => acc + Number(s.score || 0), 0);
      this.setData({ totalScore: sum });
    }
  },

  openBleSheet() {
    this._cancelCheck();
    const savedDevice = bleManager.getSavedDevice();
    this.setData({
      showBleSheet: true,
      bleSheetTab: 'connect',
      savedDevice,
      bleStage: this.data.scanning ? 'scanning' : 'idle',
      connectingId: '',
      connectingName: '',
    });
    // 真机未连接真实蓝牙时：直接开启雷达扫描（避免 iOS 未扫描直接 createBLEConnection 卡 12 秒超时）
    if (!this.data.scanning && this.data.mode !== 'ble') {
      try {
        const sys = wx.getSystemInfoSync();
        if (sys && sys.platform !== 'devtools') {
          this.onToggleScan();
        }
      } catch (e) {}
    }
  },

  async onConnectSaved() {
    const saved = this.data.savedDevice || bleManager.getSavedDevice();
    if (!saved || !saved.deviceId) return;
    await this.onConnectDevice({
      currentTarget: { dataset: { id: saved.deviceId, name: saved.name || 'AAWLab sEMG', saved: true } },
    });
  },

  onForgetSaved() {
    bleManager.clearSavedDevice();
    this.setData({ savedDevice: null });
    wx.showToast({ title: '已清除配对记忆', icon: 'none' });
  },

  openPlacementCheck() {
    if (this.data.bleStage === 'connecting' || this.data.bleStage === 'paired') return;
    this._cancelCheck();
    if (bleManager.connected && bleManager.mode === 'ble') this.openSelfCheck();
    else this.setData({
      showBleSheet: true, bleSheetTab: 'connect',
      bleStage: this.data.scanning ? 'scanning' : 'idle',
    });
  },

  _fitData() {
    const { profile, habit, fit, ref } = bleManager.placement.context(bleManager);
    return { profile, habit, fitSide: fit.side, fitMark: fit.mark,
      referenceMv: ref ? ref.center.toFixed(1) : '' };
  },

  onFitMark() {
    if (this.data.scCalibrating || this.data.scStep1 === 'pass') return;
    const token = bleManager.visit;
    wx.showModal({
      title: '绑带刻度（选填）', editable: true, content: this.data.fitMark,
      placeholderText: '例如第 3 格，留空清除',
      success: res => {
        if (res.confirm && token === bleManager.visit && this.data.connected) {
          this.onFitOption({ currentTarget: { dataset: { field: 'mark' } }, detail: { value: res.content } });
        }
      },
    });
  },

  onFitOption(e) {
    if (this.data.scCalibrating || this.data.scStep1 === 'pass') return;
    const selection = bleManager.placement;
    if (e.currentTarget.dataset.field === 'side') {
      selection.side = Number(e.detail.value);
      selection.mark = null;
    } else {
      selection.mark = String(e.detail.value || '').trim().slice(0, 10);
    }
    bleManager.resetBaseline();
    this.setData({ ...this._fitData(), hasRaw: !!bleManager.dataReady() });
  },

  async onReadBattery() {
    if (!bleManager.connected || bleManager.mode !== 'ble') return;
    if (!bleManager.ctrlCharId || !bleManager.dataReady() || this.data.scCalibrating ||
        (this.data.scStep1 === 'pass' && this.data.scStep2 !== 'pass')) {
      wx.showToast({ title: '请在连接稳定、校准结束后刷新', icon: 'none' });
      return;
    }
    const now = Date.now();
    if (now - (this._batteryRequestAt || 0) < 3000) return;
    this._batteryRequestAt = now;
    try {
      await bleManager.writeControl('status');
      setTimeout(() => {
        if (this.data.showBleSheet && bleManager.connected &&
            (!bleManager.lastBattery || bleManager.lastBattery.at < now)) {
          wx.showToast({ title: '设备暂未返回新电压', icon: 'none' });
        }
      }, 2000);
    } catch (e) {
      wx.showToast({ title: '未能读取电池电压', icon: 'none' });
    }
  },

  onLinkDetails() {
    const log = bleManager.diagnostics();
    const last = log[log.length - 1] || {};
    const first = log[0] || {};
    const delta = name => (last[name] || 0) - (first[name] || 0);
    const count = name => log.filter(r => r.kind === name).length;
    const peak = name => log.reduce((max, row) => Math.max(max, row[name] || 0), 0);
    const failure = log.filter(r => r.kind === 'dialFailed').pop();
    const contact = log.filter(r => r.kind === 'contact' && r.reason !== 'ok').length;
    const truncated = log.some(r => r.reason === 'truncated_raw' || r.truncated);
    const drops = log.filter(r => r.kind === 'deviceDrop').reduce((n, r) => n + r.delta, 0);
    wx.showModal({
      title: '最近 60 秒 · 连接详情',
      content: [
        ...(bleManager.batteryLabel() ? [bleManager.batteryLabel()] : []),
        ...(failure ? ['上次连接失败 · ' + (failure.message || failure.api) +
          (failure.errCode == null ? '' : ' (' + failure.errCode + ')')] : []),
        '蓝牙断开 ' + count('disconnected') + ' 次，肌电停流超过 4 秒 ' + count('streamStalled') + ' 次',
        '蓝牙通知 ' + delta('notifications') + ' 次，收到肌电 ' + delta('packets') + ' 包',
        '单包处理最长 ' + peak('callbackPeakMs') + ' ms，滤波及信号检查最长 ' + peak('filterPeakMs') + ' ms',
        '定时器延迟 ≥250 ms 共 ' + count('eventLoopLag') + ' 次',
        '回调延迟 ' + delta('delays') + ' 次，重复或旧包 ' + delta('repeats') + ' 个',
        '缺样 ' + delta('missing') + ' 点，解析失败 ' + delta('parseDrops') + ' 包',
        '设备报告丢包增量 ' + drops + '，MTU ' + (last.mtu || '未知'),
        '接触异常 ' + contact + ' 次，信号强度 ' + (last.rssi == null ? '未知' : last.rssi + ' dBm'),
        ...(truncated ? ['检测到截断包，请核对通信配置与 MTU。'] : []),
      ].join('\n'), showCancel: false,
    });
  },

  openSelfCheck() {
    if (!bleManager.connected) {
      this.setData({ showBleSheet: true, bleSheetTab: 'connect' });
      return;
    }
    this.setData({
      showBleSheet: true,
      bleSheetTab: 'selfcheck',
      ...(bleManager.mode === 'ble' ? this._fitData() : {}),
    });
  },

  switchBleTab(e) {
    const tab = (e.currentTarget && e.currentTarget.dataset.tab) || 'connect';
    if (tab !== 'selfcheck') this._cancelCheck();
    this.setData({ bleSheetTab: tab });
  },

  _cancelCheck() {
    bleManager.cancelCalibration('index');
    this.setData({ ...emptyCheck });
  },

  onResetSelfCheck() {
    bleManager.resetBaseline();
  },

  onStartSelfCheckCal() {
    if (bleManager.stats.charging) return;
    if (this.data.scCalibrating) return;
    if (!bleManager.connected) {
      this.setData({ bleSheetTab: 'connect', connected: false });
      wx.showToast({ title: '请重新连接传感器', icon: 'none' });
      return;
    }
    if (!bleManager.dataReady()) {
      wx.showToast({ title: '请等待连续肌电数据', icon: 'none' });
      return;
    }
    this._cancelCheck();
    this.setData(this._fitData());
    if (!bleManager.startCalibration('index')) {
      wx.showToast({ title: '已有校准正在进行', icon: 'none' });
    }
  },

  closeSheets() {
    this._cancelCheck();
    if (this._pairTimer) { clearTimeout(this._pairTimer); this._pairTimer = null; }
    if (this.data.scanning) {
      bleManager.stopScan();
    }
    this.setData({
      showBleSheet: false,
      devices: [],
    allDevices: [],
    showAllBle: false,
      scCalibrating: false,
      scanning: false,
      bleStage: 'idle',
      connectingId: '',
      connectingName: '',
    });
  },

  async onPullDownRefresh() {
    await Promise.all([
      this.onSyncConfig(true),
      this._loadAnkleSummary(),
      this._loadTotalScore(),
    ]);
    this._loadRmRecords();
    wx.stopPullDownRefresh();
    wx.showToast({ title: '训练数据已同步', icon: 'none' });
  },

  _formatDevices(list) {
    return (list || []).map((d) => {
      const rssi = typeof d.RSSI === 'number' ? d.RSSI : null;
      const rssiLevel = rssi == null ? 0 : rssi >= -55 ? 4 : (rssi >= -68 ? 3 : (rssi >= -82 ? 2 : 1));
      const rssiText = ['信号未知', '信号差', '信号良好', '信号顺畅', '信号顺畅'][rssiLevel];
      const rawId = String(d.deviceId || '');
      const shortId = rawId.length > 14 ? `${rawId.slice(0, 6)}…${rawId.slice(-5)}` : rawId;
      return { ...d, rssiLevel, rssiText, shortId };
    }).sort((a, b) => (b.RSSI || -100) - (a.RSSI || -100));
  },

  onToggleShowAllBle() {
    this.setData({ showAllBle: !this.data.showAllBle });
  },

  async onToggleScan() {
    if (this.data.scanning) {
      bleManager.stopScan();
      this.setData({ scanning: false, bleStage: 'idle', devices: [], allDevices: [], showAllBle: false });
      return;
    }
    this.setData({ scanning: true, bleStage: 'scanning', devices: [], allDevices: [], showAllBle: false, nearbyCount: 0, scanEnded: false });
    this._autoConnectingInSheet = false;
    try {
      await bleManager.startScan((devices, nearbyCount, allList) => {
        if (!this.data.scanning) return;
        const formatted = this._formatDevices(devices);
        this.setData({
          bleStage: 'scanning',
          nearbyCount,
          devices: formatted,
          allDevices: this._formatDevices(allList || []),
        });
        // 发现匹配传感器后全自动配对，无需用户手动点击「连接」
        if (formatted.length > 0 && !this._autoConnectingInSheet && this.data.bleStage === 'scanning') {
          this._autoConnectingInSheet = true;
          const saved = this.data.savedDevice || bleManager.getSavedDevice();
          const target = (saved && formatted.find((d) => d.deviceId === saved.deviceId)) || formatted[0];
          if (target && target.deviceId) {
            this.onConnectDevice({
              currentTarget: { dataset: { id: target.deviceId, name: target.name || 'AAW sEMG Core' } },
            });
          }
        }
      });
    } catch (err) {
      this.setData({ scanning: false, bleStage: 'idle' });
      const code = err && err.code;
      if (code === 'BLE_AUTH') {
        wx.showModal({
          title: '需要蓝牙与位置权限',
          content: err.message || '请在小程序设置中开启蓝牙与位置权限，以便搜索肌电传感器。',
          confirmText: '去开启',
          cancelText: '取消',
          success: (r) => {
            if (r.confirm) wx.openSetting();
          },
        });
      } else if (code === 'DEVTOOLS') {
        wx.showModal({
          title: '请使用手机真机连接',
          content: err.message,
          showCancel: false,
          confirmText: '我知道了',
        });
      } else {
        wx.showModal({
          title: code === 'BLE_OFF' ? '蓝牙暂不可用' : '扫描启动失败',
          content: (err && err.message) || '请先在手机控制中心或系统设置中打开蓝牙，再搜索连接 AAW sEMG Core 传感器。',
          showCancel: false,
          confirmText: '我知道了',
        });
      }
    }
  },

  onCancelConnect() {
    this._connectCancelled = true;
    if (this._pairTimer) { clearTimeout(this._pairTimer); this._pairTimer = null; }
    bleManager.disconnect();
    this.setData({
      bleStage: 'idle',
      devices: [],
    allDevices: [],
    showAllBle: false,
      connectingId: '',
      connectingName: '',
      connectStep: 1,
    });
  },

  onRetrySetup() {
    const id = bleManager.pendingDeviceId;
    if (id) return this.onConnectDevice({ currentTarget: { dataset: { id, name: this.data.pendingDevice } } });
  },

  async onConnectDevice(e) {
    if (this.data.bleStage === 'connecting' || this.data.bleStage === 'paired') return;
    this._connectCancelled = false;
    const { id, name, saved } = e.currentTarget.dataset;
    const item = this.data.devices.find(d => d.deviceId === id) || (this.data.allDevices || []).find(d => d.deviceId === id);
    if (!saved && id !== bleManager.pendingDeviceId && item && !bleManager.recentlySeen(item)) {
      this.setData({ devices: this.data.devices.filter(d => bleManager.recentlySeen(d)) });
      wx.showToast({ title: '设备广播已过期，正在重新搜索', icon: 'none' });
      if (!this.data.scanning) this.onToggleScan();
      return;
    }
    try { wx.vibrateShort({ type: 'light' }); } catch (err) {}
    this.setData({
      scanning: false,
      devices: [],
      allDevices: [],
      showAllBle: false,
      bleStage: 'connecting',
      connectingId: id,
      connectingName: name || 'AAW sEMG Core',
      connectStep: 1,
    });
    try {
      await bleManager.openAdapter();
      await bleManager.connect(id, name);
      if (this._connectCancelled) return;
      try { wx.vibrateShort({ type: 'medium' }); } catch (err) {}
      sound.playSfx('star', 80);
      this.setData({
        bleStage: 'paired',
        connectStep: 3,
        connectingId: '',
      });
      this._pairTimer = setTimeout(() => {
        if (!this.data.showBleSheet) return;
        const pending = this._pendingGameMode;
        this.setData({
          bleStage: 'idle',
          showBleSheet: false,
        });
        if (pending) {
          this._startAutoCheckForGame(pending);
        } else {
          wx.showToast({ title: '蓝牙已配对，可直接选游戏开玩', icon: 'none' });
        }
      }, 850);
    } catch (err) {
      if (this._connectCancelled) return;
      const failedDial = err.api === 'createBLEConnection';
      this.setData({
        bleStage: 'idle',
        connectingId: '',
        connectingName: '',
        connectStep: 1,
      });
      wx.showModal({
        title: failedDial ? '蓝牙连接未建立' : err.step === 2 ? '未能读取设备服务' : err.step === 3 ? '未能开启肌电通知' : '连接未成功',
        content: failedDial ? '收到了传感器广播，但手机未能建立连接。请确认设备仍开机且未被其他手机或电脑连接。\n' + err.message :
          (err.message || '请检查设备状态'),
        confirmText: failedDial ? '重新搜索' : '知道了',
        showCancel: failedDial,
        success: res => {
          if (failedDial && res.confirm && this.data.showBleSheet && !this.data.scanning &&
              !bleManager.connected && this.data.bleStage === 'idle') this.onToggleScan();
        },
      });
    }
  },

  onStartSimulator() {
    if (bleManager.mode === 'ble' || bleManager.pendingDeviceId) return;
    bleManager.stopScan();
    this.setData({ scanning: false, showBleSheet: false });
    bleManager.startSimulator();
    wx.showToast({ title: '模拟信号已就绪', icon: 'none' });
  },

  onDisconnect() {
    bleManager.disconnect();
    wx.showToast({ title: '已断开', icon: 'none' });
  },

  _applySyncedConfig(res) {
    if (!res || !res.config) return;
    const c = res.config;
    bleManager.setNotch50Hz(c.notch50Hz !== false);
    if (bleManager.setBlockWhileCharging) bleManager.setBlockWhileCharging(Boolean(c.blockWhileCharging));
    const patch = {
      patient: res.patient || null,
      config: c,
      configFromServer: Boolean(res.fromServer),
    };
    if (!this._userPickedReps && Number(c.targetReps) >= 5) {
      patch.ankleBeatReps = Math.max(5, Math.min(50, Math.round(Number(c.targetReps))));
    }
    if (!this._userPickedHold && Number(c.holdSec) >= 3) {
      patch.ankleHoldSec = Math.max(3, Math.min(8, Math.round(Number(c.holdSec))));
    }
    if (!this._userPickedAction && ['plantar', 'dorsi', 'both'].includes(c.defaultAction)) {
      patch.ankleAction = c.defaultAction;
    }
    const bp = c.beatParams || {};
    if (!this._userPickedSpeed && [0.8, 1, 1.25].includes(Number(bp.defaultSpeed))) {
      patch.ankleBeatSpeed = Number(bp.defaultSpeed);
    }
    if (!this._userPickedBgm && ['calm', 'city', 'edm', 'arcade'].includes(bp.defaultBgm)) {
      patch.ankleBgmId = bp.defaultBgm;
      const foundSong = (this.data.ankleBeatSongs || []).find((s) => s.id === bp.defaultBgm);
      if (foundSong) patch.ankleActiveSong = foundSong;
    }
    this.setData(patch);
  },

  async onSyncConfig(silent = true) {
    const pid = api.getPatientId();
    const app = getApp();
    const res = app && typeof app.refreshConfig === 'function'
      ? await app.refreshConfig(pid)
      : await api.fetchConfig(pid);
    this.setData({ patientId: pid });
    this._applySyncedConfig(res);
    if (!silent) {
      wx.showToast({
        title: res.fromServer ? '已同步训练参数' : '使用本地缓存',
        icon: res.fromServer ? 'success' : 'none',
      });
    }
  },

  _safeNavigate(url) {
    const now = Date.now();
    if (this._navigating || now - (this._lastNavAt || 0) < 600) {
      return;
    }
    this._navigating = true;
    this._lastNavAt = now;
    clearTimeout(this._navResetTimer);
    this._navResetTimer = setTimeout(() => { this._navigating = false; }, 1200);
    try { sound.playSfx('tap'); } catch (e) {}
    wx.navigateTo({
      url,
      complete: () => {
        setTimeout(() => { this._navigating = false; }, 250);
      },
      fail: (err) => {
        this._navigating = false;
        console.error('[navigateTo failed]', url, err);
        wx.showToast({ title: '跳转失败，请重新编译', icon: 'none' });
      },
    });
  },

  _clearAutoCheckTimers() {
    if (this._acTimer) { clearInterval(this._acTimer); this._acTimer = null; }
    if (this._acNavTimer) { clearTimeout(this._acNavTimer); this._acNavTimer = null; }
  },

  _failAutoCheck(title, sub) {
    this._clearAutoCheckTimers();
    bleManager.cancelCalibration('autocheck');
    try { wx.vibrateShort({ type: 'medium' }); } catch (e) {}
    this.setData({
      showAutoCheck: true,
      autoCheckState: 'failed',
      autoCheckErrorTitle: title || '检测未通过',
      autoCheckErrorSub: sub || '请检查背面 3 颗金属触点是否紧贴皮肤',
    });
  },

  _passAutoCheck(gameMode) {
    this._clearAutoCheckTimers();
    bleManager.cancelCalibration('autocheck');
    const targetMode = gameMode || this.data.autoCheckGameMode || this._pendingGameMode || 'cruise';
    this._pendingGameMode = '';
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    sound.playSfx('star');
    this.setData({
      showAutoCheck: true,
      autoCheckState: 'ok',
      autoCheckProgress: 100,
      autoCheckTitle: '检测通过',
      autoCheckSub: '正在进入游戏...',
      placementReady: true,
      hasBaseline: true,
      baselineMv: bleManager.stats.baselineMv || this.data.baselineMv,
    });
    this._acNavTimer = setTimeout(() => {
      this._acNavTimer = null;
      this.setData({ showAutoCheck: false });
      this._safeNavigate(`/pkg_game/pages/game/game?mode=${targetMode}`);
    }, 340);
  },

  _startAutoCheckForGame(gameMode) {
    this._clearAutoCheckTimers();
    bleManager.cancelCalibration('autocheck');
    this._pendingGameMode = gameMode;

    if (!bleManager.connected) {
      this.setData({ showAutoCheck: false });
      this.openBleSheet();
      return;
    }

    this.setData({
      showBleSheet: false,
      showAutoCheck: true,
      autoCheckState: 'checking',
      autoCheckProgress: 10,
      autoCheckTitle: '正在检测电极贴合',
      autoCheckSub: '请保持放松，通过后自动进入游戏',
      autoCheckErrorTitle: '',
      autoCheckErrorSub: '',
      autoCheckGameMode: gameMode,
    });

    if (bleManager.stats.charging) {
      this._failAutoCheck('设备正在充电', '请拔掉充电线后再开始训练');
      return;
    }

    // 每次开局都执行真实 2 步贴合检测（0.8 秒静息 + 1 次轻握激活），杜绝未贴皮肤误通过！
    // 等待数据流就绪（最多 2.5 秒），就绪后立即启动贴合检测
    if (!bleManager.dataReady()) {
      const waitStart = Date.now();
      let pct = 10;
      this._acTimer = setInterval(() => {
        if (!this.data.showAutoCheck) { this._clearAutoCheckTimers(); return; }
        if (!bleManager.connected) {
          this._failAutoCheck('蓝牙连接已中断', '请重新连接传感器后再试');
          return;
        }
        if (bleManager.dataReady()) {
          this._clearAutoCheckTimers();
          if (!bleManager.startCalibration('autocheck')) {
            this._failAutoCheck('检测启动失败', '请稍后重试');
          }
          return;
        }
        pct = Math.min(28, pct + 3);
        this.setData({ autoCheckProgress: pct, autoCheckSub: '正在接收传感器信号...' });
        if (Date.now() - waitStart >= 2500) {
          this._failAutoCheck('未收到肌电信号', '请确认传感器已开机，并靠近手机');
        }
      }, 220);
      return;
    }

    // 直接启动 2 秒自动检测进度条
    if (!bleManager.startCalibration('autocheck')) {
      this._failAutoCheck('检测启动失败', '请稍后重试');
    }
  },

  onRetryAutoCheck() {
    const mode = this.data.autoCheckGameMode || this._pendingGameMode || 'cruise';
    this._startAutoCheckForGame(mode);
  },

  onForceEnterGame() {
    const mode = this.data.autoCheckGameMode || this._pendingGameMode || 'cruise';
    this._clearAutoCheckTimers();
    bleManager.cancelCalibration('autocheck');
    this._pendingGameMode = '';
    this.setData({ showAutoCheck: false });
    this._safeNavigate(`/pkg_game/pages/game/game?mode=${mode}`);
  },

  onCancelAutoCheck() {
    this._clearAutoCheckTimers();
    bleManager.cancelCalibration('autocheck');
    this._pendingGameMode = '';
    this.setData({ showAutoCheck: false });
  },

  launchGame(e) {
    const gameMode = (e.currentTarget && e.currentTarget.dataset.mode) || 'cruise';
    const enabledGames = (this.data.config && this.data.config.enabledGames) || {};
    if (enabledGames[gameMode] === false) {
      wx.showToast({ title: '该模式暂未开放', icon: 'none' });
      return;
    }
    if (this._navigating || Date.now() - (this._lastNavAt || 0) < 800) {
      return;
    }
    if (!bleManager.connected) {
      this._pendingGameMode = gameMode;
      this.openBleSheet();
      return;
    }
    if (bleManager.mode === 'simulator') {
      this._safeNavigate(`/pkg_game/pages/game/game?mode=${gameMode}`);
      return;
    }
    // 真实蓝牙模式：自动检测（带进度条）→ 成功自动进游戏，失败才展示提示卡片
    this._startAutoCheckForGame(gameMode);
  },

  openRedlineSheet() {
    const cfg = this.data.config || {};
    const d = Math.max(120, Math.min(400, Math.round(Number(cfg.dangerThresholdMv || 260))));
    sound.playSfx('tap');
    this.setData({
      showRedlineSheet: true,
      rlDraftEnabled: cfg.redlineEnabled !== false,
      rlDraftDangerMv: d,
      rlDraftWarnMv: Math.round(d * 0.8),
    });
  },

  closeRedlineSheet() {
    this.setData({ showRedlineSheet: false });
  },

  onToggleRedlineDraft(e) {
    this.setData({ rlDraftEnabled: Boolean(e.detail && e.detail.value) });
  },

  onPickRedlinePreset(e) {
    if (!this.data.rlDraftEnabled) return;
    const mv = Number(e.currentTarget.dataset.mv || 260);
    sound.playSfx('tap');
    this.setData({ rlDraftDangerMv: mv, rlDraftWarnMv: Math.round(mv * 0.8) });
  },

  onRedlineSlider(e) {
    const mv = Math.max(120, Math.min(400, Number(e.detail && e.detail.value) || 260));
    this.setData({ rlDraftDangerMv: mv, rlDraftWarnMv: Math.round(mv * 0.8) });
  },

  async saveRedlineSettings() {
    const enabled = Boolean(this.data.rlDraftEnabled);
    const dangerMv = Math.max(120, Math.min(400, Number(this.data.rlDraftDangerMv) || 260));
    sound.playSfx('star');
    const res = await api.saveConfig({ redlineEnabled: enabled, dangerThresholdMv: dangerMv });
    const nextCfg = (res && res.config) || { ...this.data.config, redlineEnabled: enabled, dangerThresholdMv: dangerMv };
    const app = getApp();
    if (app && app.globalData) app.globalData.config = nextCfg;
    const maxDisp = Math.max(dangerMv * 1.25, Number(nextCfg.maxDisplayMv || 350));
    this.setData({
      config: nextCfg,
      showRedlineSheet: false,
      redlineMarkerPct: Math.max(45, Math.min(90, Math.round((dangerMv / maxDisp) * 100))),
    });
    wx.showToast({ title: enabled ? `安全红线已设为 ${dangerMv} mV` : '已关闭安全红线守护', icon: 'none' });
  },

  onTapMascot() {
    const tips = [
      '肌电小助手陪你一起训练',
      '保持规律呼吸，避免用力过猛',
      '先做 4 秒测力校准，游戏更跟手哦',
      '挑一款喜欢的游戏开始打卡吧',
    ];
    this._mascotTipIdx = ((this._mascotTipIdx || 0) + 1) % tips.length;
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    sound.playSfx('star');
    this.setData({ mascotTip: tips[this._mascotTipIdx], showMascotTip: true });
    if (this._mascotHideTimer) clearTimeout(this._mascotHideTimer);
    this._mascotHideTimer = setTimeout(() => {
      this.setData({ showMascotTip: false });
    }, 3400);
  },

  async _loadAnkleSummary() {
    const res = await api.fetchAnkleCheckin();
    if (res && res.today && res.today.slots) {
      const slots = res.today.slots;
      const totalReps = slots.reduce((acc, s) => acc + Number(s.sets || 0), 0);
      const rawDays = Array.isArray(res.days) ? res.days : [];
      const todayDate = res.today.date || '';
      const days = rawDays.map((d, i) => ({
        date: d.date,
        isToday: d.date === todayDate,
        shortLabel: d.date === todayDate ? `第${i + 1}天·今` : `第${i + 1}天`,
        slots: d.slots || [],
      }));
      const totalSlots = Math.max(1, Number(res.today.totalSlots || slots.length || 4));
      const doneCount = Number(res.today.doneCount || 0);
      const savedAct = res.settings && ['plantar', 'dorsi', 'both'].includes(res.settings.action)
        ? res.settings.action
        : '';
      this.setData({
        ankleFoot: (res.settings && res.settings.foot) || this.data.ankleFoot || 'left',
        ankleAction: savedAct || this.data.ankleAction || (this.data.config && this.data.config.defaultAction) || 'plantar',
        ankleCurSlot: res.currentSlot || (slots[0] && slots[0].key) || 'morning',
        ankleTodaySlots: slots,
        ankleDoneCount: doneCount,
        ankleTotalSlots: totalSlots,
        ankleRingPct: Math.min(100, Math.round((doneCount / totalSlots) * 100)),
        ankleTodayReps: totalReps,
        ankleDays: days,
      });
    }
  },

  onTapDeckCard(e) {
    const c = e.currentTarget.dataset.card === 'beat' ? 'beat' : 'keep';
    if (this.data.ankleFrontCard !== c) {
      this.setData({ ankleFrontCard: c });
    } else {
      this.setData({ ankleLobbyMode: c });
      if (c === 'beat') sound.startBgm(this.data.ankleBgmId || 'calm');
      else sound.stopBgm();
    }
  },

  enterDeckMode(e) {
    const c = e.currentTarget.dataset.card === 'beat' ? 'beat' : 'keep';
    this.setData({ ankleFrontCard: c, ankleLobbyMode: c });
    if (c === 'beat') sound.startBgm(this.data.ankleBgmId || 'calm');
    else sound.stopBgm();
  },

  selectDeckCard(e) {
    const c = e.currentTarget.dataset.card === 'beat' ? 'beat' : 'keep';
    this.setData({ ankleFrontCard: c });
  },

  swapDeckCard() {
    this.setData({ ankleFrontCard: this.data.ankleFrontCard === 'keep' ? 'beat' : 'keep' });
  },

  onDeckTouchStart(e) {
    const t = e.touches && e.touches[0];
    this._deckTouchX = t ? t.clientX : 0;
    this._deckTouchY = t ? t.clientY : 0;
  },

  onDeckTouchEnd(e) {
    const t = e.changedTouches && e.changedTouches[0];
    if (!t || !this._deckTouchX) return;
    const dx = t.clientX - this._deckTouchX;
    const dy = t.clientY - this._deckTouchY;
    this._deckTouchX = 0;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      this.setData({ ankleFrontCard: dx < 0 ? 'beat' : 'keep' });
    }
  },

  setAnkleLobbyMode(e) {
    const raw = e.currentTarget.dataset.mode;
    const m = ['hub', 'keep', 'beat', 'checkin'].includes(raw) ? raw : 'hub';
    this.setData({ ankleLobbyMode: m });
    if (m === 'beat') {
      sound.startBgm(this.data.ankleBgmId || 'calm');
    } else {
      sound.stopBgm();
    }
    if (m === 'checkin' || m === 'hub') this._loadAnkleSummary();
  },

  setAnkleFoot(e) {
    const f = e.currentTarget.dataset.foot === 'right' ? 'right' : 'left';
    this.setData({ ankleFoot: f });
    api.saveAnkleCheckin({ foot: f, setsCompleted: 0 });
  },

  toggleAnkleFoot() {
    const f = this.data.ankleFoot === 'right' ? 'left' : 'right';
    this.setData({ ankleFoot: f });
    api.saveAnkleCheckin({ foot: f, setsCompleted: 0 });
  },

  setAnkleAction(e) {
    const raw = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.action;
    const act = ['plantar', 'dorsi', 'both'].includes(raw) ? raw : 'plantar';
    this._userPickedAction = true;
    this.setData({ ankleAction: act });
    api.saveAnkleCheckin({ action: act, setsCompleted: 0 });
  },

  cycleAnkleAction() {
    const order = ['plantar', 'dorsi', 'both'];
    const labels = { plantar: '脚尖下压（小腿后侧）', dorsi: '向上勾脚（小腿前外侧）', both: '上下往复（勾脚实测+下压拉伸）' };
    const idx = order.indexOf(this.data.ankleAction || 'plantar');
    const next = order[(idx + 1) % order.length];
    this._userPickedAction = true;
    this.setData({ ankleAction: next });
    api.saveAnkleCheckin({ action: next, setsCompleted: 0 });
    wx.showToast({ title: `已切换：${labels[next]}`, icon: 'none', duration: 1500 });
  },

  toggleAnklePosture() {
    this.setData({ anklePosture: this.data.anklePosture === 'standing' ? 'lying' : 'standing' });
  },

  cycleAnkleHold() {
    this._userPickedHold = true;
    const choices = [4, 5, 6, 8];
    const idx = choices.indexOf(Number(this.data.ankleHoldSec || 6));
    this.setData({ ankleHoldSec: choices[(idx + 1) % choices.length] });
  },

  toggleAnkleVoice() {
    const next = this.data.ankleVoiceOn === false;
    sound.setVoiceEnabled(next);
    this.setData({ ankleVoiceOn: next });
  },

  _loadRmRecords() {
    let rec = {};
    try { rec = wx.getStorageSync('aaw_rm_records') || {}; } catch (e) {}
    const songs = (this.data.ankleBeatSongs || []).map((s) => {
      const r = rec[s.id];
      if (!r || !r.bestScore) {
        return { ...s, bestGrade: 'NEW', bestGradeClass: 'new', bestStars: 0, bestScoreText: '' };
      }
      const g = r.bestGrade || 'A';
      const gc = (g === 'SSS' || g === 'SS') ? 'sss' : (g === 'S' ? 's' : 'a');
      const stars = Number(r.bestStars || (g === 'SSS' || g === 'SS' ? 3 : (g === 'S' ? 2 : 1)));
      return {
        ...s,
        bestGrade: g,
        bestGradeClass: gc,
        bestStars: stars,
        bestScoreText: `最高分 ${r.bestScore}${r.bestAcc ? (' · 准度 ' + r.bestAcc + '%') : ''}`,
      };
    });
    const active = songs.find((x) => x.id === this.data.ankleBgmId) || songs[0];
    this.setData({ ankleBeatSongs: songs, ankleActiveSong: active });
  },

  cycleBeatQuickPreset() {
    const presets = [
      { reps: 15, speed: 0.8, tip: '15次 · 舒缓' },
      { reps: 20, speed: 0.8, tip: '20次 · 舒缓' },
      { reps: 20, speed: 1,   tip: '20次 · 标准' },
      { reps: 20, speed: 1.25, tip: '20次 · 轻快' },
      { reps: 30, speed: 1,   tip: '30次 · 标准' },
    ];
    const curIdx = presets.findIndex((p) => p.reps === (this.data.ankleBeatReps || 20) && p.speed === (this.data.ankleBeatSpeed || 0.8));
    const next = presets[(curIdx + 1) % presets.length];
    this._userPickedReps = true;
    this._userPickedSpeed = true;
    this.setData({ ankleBeatReps: next.reps, ankleBeatSpeed: next.speed });
    wx.showToast({ title: `已切换：${next.tip}`, icon: 'none', duration: 1200 });
  },

  setBeatReps(e) {
    this._userPickedReps = true;
    const r = Number(e.currentTarget.dataset.reps || 20);
    this.setData({ ankleBeatReps: r });
  },

  setBeatSpeed(e) {
    this._userPickedSpeed = true;
    const sp = Number(e.currentTarget.dataset.speed || 0.8);
    this.setData({ ankleBeatSpeed: [0.8, 1, 1.25].includes(sp) ? sp : 0.8 });
  },

  selectBeatSong(e) {
    this._userPickedBgm = true;
    const id = e.currentTarget.dataset.id || 'calm';
    const found = (this.data.ankleBeatSongs || []).find((s) => s.id === id) || this.data.ankleBeatSongs[0];
    this.setData({ ankleBgmId: id, ankleActiveSong: found });
    sound.startBgm(id);
  },

  toggleLobbyBgm() {
    const muted = sound.toggleMute();
    this.setData({ bgmMuted: muted });
    if (!muted && this.data.ankleLobbyMode === 'beat') {
      sound.startBgm(this.data.ankleBgmId || 'calm');
    }
  },

  launchAnkleSong(e) {
    const ds = e.currentTarget.dataset || {};
    const id = ds.id || this.data.ankleBgmId || 'calm';
    const found = (this.data.ankleBeatSongs || []).find((s) => s.id === id);
    if (found) this.setData({ ankleBgmId: id, ankleActiveSong: found });
    const sets = ds.reps || this.data.ankleBeatReps || 20;
    const voiceFlag = this.data.ankleVoiceOn !== false ? 1 : 0;
    const sp = this.data.ankleBeatSpeed || 0.8;
    const act = this.data.ankleAction || 'plantar';
    this._safeNavigate(`/pages/ankle/ankle?mode=beat&foot=${this.data.ankleFoot}&action=${act}&sets=${sets}&hold=${this.data.ankleHoldSec || 6}&posture=${this.data.anklePosture || 'lying'}&voice=${voiceFlag}&bgm=${id}&speed=${sp}`);
  },

  launchAnkle(e) {
    const ds = e.currentTarget.dataset || {};
    const m = ds.mode === 'beat' ? 'beat' : 'keep';
    const sets = ds.reps || ds.sets || this.data.ankleBeatReps || 20;
    const voiceFlag = this.data.ankleVoiceOn !== false ? 1 : 0;
    const bgmId = this.data.ankleBgmId || 'calm';
    const sp = this.data.ankleBeatSpeed || 0.8;
    const act = this.data.ankleAction || 'plantar';
    this._safeNavigate(`/pages/ankle/ankle?mode=${m}&foot=${this.data.ankleFoot}&action=${act}&sets=${sets}&hold=${this.data.ankleHoldSec || 6}&posture=${this.data.anklePosture || 'lying'}&voice=${voiceFlag}&bgm=${bgmId}&speed=${sp}`);
  },

  openHomePrefs() { this.setData({ showHomePrefs: true }); },
  closeHomePrefs() { this.setData({ showHomePrefs: false }); },
  openUserGuide() { this.setData({ showUserGuide: true }); },
  closeUserGuide() { this.setData({ showUserGuide: false }); },

  goProfile() {
    this._safeNavigate('/pages/profile/profile');
  },

  goLogs() {
    this._safeNavigate('/pages/logs/logs');
  },
});
