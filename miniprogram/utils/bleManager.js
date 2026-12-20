'use strict';

const { SignalCheck, median } = require('./signalCheck');
const { Placement } = require('./placement');
const LIVE_SCAN_MS = 12000;

const {
  SERVICE_UUID,
  FLAG_CHARGING,
  DATA_UUID,
  CTRL_UUID,
  decodePacket,
  encodeCtrlCommand,
  EmgSignalProcessor,
} = require('./aawProtocol');

/**
 * WeChat Mini Program BLE Manager for AAW sEMG Core
 * Includes a built-in realistic EMG Simulator for testing in DevTools without hardware.
 */
class BleManager {
  constructor() {
    this.visit = 0;
    this.placement = new Placement();
    this._session = 0;
    this._retries = 0;
    this._diagnostics = [];
    this.streamStalled = false;
    this._notifyCount = 0;
    this._filterPeakMs = this._callbackPeakMs = 0;
    this.placementReady = false;
    this.connected = false;
    this.mode = 'idle'; // 'idle' | 'ble' | 'simulator'
    this.deviceId = '';
    this.deviceName = '';
    this.pendingDeviceId = '';
    this.serviceId = '';
    this.dataCharId = '';
    this.ctrlCharId = '';

    this.processor = new EmgSignalProcessor();
    this.listeners = new Set();

    this._chargingSources = new Set();
    this._rawCharging = false;
    this.blockWhileCharging = false; // 可配置开关：默认关闭充电限制，可在后台「肌电安全阈值」随时开启
    this.stats = {
      charging: null,
      rawPackets: 0, missingSamples: 0, delays: 0, duplicates: 0,
      imuPackets: 0,
      statusPackets: 0,
      parseDrops: 0,
      batteryMv: 0,
      mtu: 23,
      latestImu: null,
      rmsMv: 0,
      rawRmsMv: 0,
      baselineMv: 0,
      calibrated: false,
      rawGaps: 0,
      rssi: null,
      rssiLevel: 0,
      rssiText: '',
    };

    this._simTimer = null;
    this._rssiTimer = null;
    this._simPhase = 0;
    this._simBoost = 0; // Manual boost for testing red-line threshold alarm
    this._bleBound = false;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(event) {
    this.listeners.forEach((fn) => {
      try {
        fn(event);
      } catch (err) {
        console.error('[BleManager listener error]', err);
      }
    });
  }

  setNotch50Hz(enabled) {
    if (Boolean(enabled) === this.processor.notch50Hz) return;
    this._resetStream('changed', Boolean(enabled));
  }

  _resetStream(reason, notch = this.processor.notch50Hz, fs = 1600) {
    this.cancelCalibration();
    this.placementReady = false;
    this.placement.pending = null;
    this.controlPeak = 0;
    this._stableAt = this._repairAt = this._streamStart = 0;
    this.streamStalled = false;
    this._missingLink = false;
    this._lastNotifyAt = 0;
    this._interrupted = false;
    this._receivedPair = false;
    if (reason === 'disconnected') {
      this.stats.uptimeMs = null;
      this._chargingSources.clear();
      this.stats.charging = null;
      this._chargeClearSince = null;
    }
    this.processor = new EmgSignalProcessor({ notch50Hz: notch, sampleRateHz: fs });
    this._expectedIndex = null;
    this._stopRawWatch();
    if (this.connected && this.mode === 'ble' && reason === 'changed') this._startRawWatch();
    this._lastRawAt = this._imuAt = this._motionUntil = this._gapUntil = 0;
    this._deviceDrops = null;
    Object.assign(this.stats, {
      baselineMv: 0, rmsMv: 0, rawRmsMv: 0, leadOff: false, latestImu: null,
      calibrated: false, rawGaps: 0,
    });
    this._emit({ type: 'calibrationReset', reason });
  }

  hasFreshRaw() {
    return Boolean(this.connected && this._lastRawAt && Date.now() - this._lastRawAt <= 500);
  }

  setBlockWhileCharging(enabled) {
    const next = Boolean(enabled);
    if (this.blockWhileCharging === next) return;
    this.blockWhileCharging = next;
    this.stats.charging = next ? Boolean(this._rawCharging) : false;
  }

  dataReady() {
    return this.mode === 'simulator' || ((!this.blockWhileCharging || this.stats.charging === false) &&
      this.hasFreshRaw() && !this._interrupted &&
      this._receivedPair && !this._background);
  }

  // 仅 App.onShow 开启新一轮。页面之间返回不重复要求佩戴检查。
  beginVisit() {
    this.visit++;
    this.placement.pending = null;
    this._resumeLink();
    this.resetBaseline('entry');
  }

  canTrain() {
    return this.connected && (this.mode === 'simulator' || (this.mode === 'ble' && !this.stats.leadOff));
  }

  startCalibration(owner) {
    if (!this.connected || this._check || !this.dataReady()) return false;
    const simulated = this.mode === 'simulator';
    const context = simulated ? null : this.placement.context(this);
    // 只需完成 1 次轻柔发力+放松即可通过，大幅降低患者重复自检门槛
    const required = simulated && owner === 'game' ? 0 : 1;
    const check = new SignalCheck(required, Date.now());
    this.placementReady = false;
    this.controlPeak = 0;
    check.context = context;
    this._check = check;
    this._owner = owner;
    this._checkTimer = setInterval(() => {
      if (check !== this._check) return;
      const now = Date.now();
      if (!this.hasFreshRaw()) check.interrupt('no_data');
      check.expire(now);
      this._reportCheck();
    }, 200);
    this._reportCheck();
    return true;
  }

  cancelCalibration(owner) {
    if (owner && owner !== this._owner) return;
    if (this._checkTimer != null) clearInterval(this._checkTimer);
    this._checkTimer = null;
    this._check = this._owner = null;
  }

  resetBaseline(reason = 'reset') {
    this.controlPeak = 0;
    this.placement.pending = null;
    this.placementReady = false;
    this.cancelCalibration();
    this.processor.commitBaseline(0);
    this.stats.baselineMv = 0;
    this.stats.calibrated = false;
    this._emit({ type: 'calibrationReset', reason });
  }

  _reportCheck() {
    const check = this._check;
    if (!check) return;
    if (check.context && check.stage === 'response' && !check.reviewed) {
      check.reviewed = true;
      if (this.placement.needsRepeat(check.context, check.candidateMv)) {
        check.stage = 'failed';
        check.reason = 'recheck';
      }
    }
    const event = { type: 'calibration', owner: this._owner, mode: this.mode, ...check.status() };
    if (check.stage === 'done') {
      if (check.context && event.efforts && event.efforts.length > 0) {
        try { this.placement.commit(check.context, event); } catch (e) {}
      }
      this.processor.commitBaseline(check.candidateMv || 0);
      this.stats.calibrated = true;
      this.stats.baselineMv = check.candidateMv || 0;
      this.placementReady = true;
      if (check.context) {
        const peak = event.efforts && event.efforts.length ? median(event.efforts.map(e => e.peakMv)) : 0;
        this.controlPeak = check.context.profile && peak >= Math.max(12, 8 * (check.noiseMadMv || 1)) ? peak : 0;
      }
    }
    if (check.stage === 'done' || check.stage === 'failed') {
      if (check.context) {
        const ref = check.context.ref;
        this._log('calibration', {
          reason: check.reason, overLimit: check.highWindows || 0,
          // 只统计交集，供回放评估 85 mV 上限。不自动放宽上限。
          highNearReference: ref ? check.highNearReference || 0 : null,
          reviewBelowLimit: check.reason === 'recheck',
        });
      }
      this.cancelCalibration();
    }
    this._emit(event);
  }

  _gap(now) {
    this.stats.rawGaps = (this.stats.rawGaps || 0) + 1;
    this._gapUntil = now + 1000;
    if (this._check) this._check.interrupt('gap');
  }

  _handleRaw(pkt, simulated = false) {
    const now = Date.now();
    if (pkt.sampleRateHz !== this.processor.sampleRateHz) {
      this._resetStream('changed', this.processor.notch50Hz, pkt.sampleRateHz);
    }
    if (!simulated) {
      const gap = this._expectedIndex == null ? 0 : (pkt.firstSampleIndex - this._expectedIndex) >>> 0;
      const delayed = this._lastRawAt && now - this._lastRawAt > 500;
      if (gap >= 0x80000000 && !delayed) {
        this.stats.duplicates++;
        return;
      }
      if (gap || delayed) {
        if (gap >= 0x80000000) {
          this._resetStream('changed', this.processor.notch50Hz, pkt.sampleRateHz);
        } else if (gap) {
          this.stats.missingSamples += gap;
          this._log('missing', { samples: gap });
        } else {
          this.stats.delays++;
          this._log('delayed');
        }
        this._gap(now);
        this._stableAt = 0;
        if (delayed) this._interrupted = true;
      }
      this._expectedIndex = (pkt.firstSampleIndex + pkt.sampleCount) >>> 0;
      this.streamStalled = false;
      this._startRawWatch();
      // 已建立的数据流偶发缺样只作废对应窗口，不能反复触发游戏的 3 秒恢复倒计时。
      if (this._lastRawAt && !gap && !delayed) this._receivedPair = true;
      if (!this._stableAt) this._stableAt = now;
      this._repairAt = this._truncated = 0;
      if (now - this._stableAt >= 1000) {
        if (this._interrupted) this._log('resumed');
        this._interrupted = false;
        // 短暂恢复不重新发放重试次数，防止数秒一断时无限重连。
        if (now - this._stableAt >= 30000) {
          this._retries = 0;
          this._retryEnded = false;
        }
      }
    }
    this._lastRawAt = now;
    this.stats.rawPackets++;
    // 保留链路活性，充电期间不把波形送入滤波、校准、游戏或告警。
    if (!simulated && this.stats.charging) return;
    const motion = !this._imuAt || now - this._imuAt > 500 ? 'unknown'
      : (now < this._motionUntil ? 'moving' : 'still');
    const check = this._interrupted ? null : this._check;
    const stage = check && check.stage;
    if (check) check.expire(now);
    const filterStart = Date.now();
    const processed = this.processor.pushSamples(pkt.samplesMv, pkt.sampleRateHz, {
      simulated, check, moving: motion === 'moving',
    });
    if (!simulated) this._filterPeakMs = Math.max(this._filterPeakMs, Date.now() - filterStart);
    if (processed.leadOff) {
      this._cleanSkinPackets = 0;
      if (check && typeof check.markLeadOff === 'function') {
        check.markLeadOff(processed.leadOffReason);
      }
    } else if (check && typeof check.clearLeadOff === 'function') {
      check.clearLeadOff();
    }
    if (check && stage !== check.stage) {
      this._reportCheck();
      if (check.stage === 'done') {
        processed.baselineMv = check.candidateMv;
        processed.rmsMv = 0;
      }
    }
    this.stats.rmsMv = processed.rmsMv;
    this.stats.rawRmsMv = processed.rawRmsMv;
    if (processed.leadOff !== this.stats.leadOff && !simulated) {
      this._log('contact', { reason: processed.leadOffReason || 'ok' });
    }
    this.stats.leadOff = processed.leadOff;
    this._emit({
      type: 'emg', ...processed, motion, gap: now < this._gapUntil,
      sampleRateHz: pkt.sampleRateHz, stats: { ...this.stats }, mode: this.mode,
    });
  }

  // ---------- Simulator Mode (for DevTools / Demo) ----------
  startSimulator() {
    if (this.mode === 'ble' || this.pendingDeviceId || this._connecting) return;
    this.disconnect();
    this.mode = 'simulator';
    this.connected = true;
    this.deviceId = 'SIM-AAW-CORE-01';
    this.deviceName = 'AAWLab sEMG (模拟)';
    this.stats.batteryMv = 4080;
    this.stats.mtu = 247;
    this._simPhase = 0;
    this._simBoost = 0;

    this._emit({ type: 'connection', connected: true, mode: 'simulator', deviceName: this.deviceName });

    // Generate 40 samples every 25ms (~1600 Hz equivalent)
    // Clean cyclic contraction-relaxation waveform that reliably dips to ~20 mV rest troughs
    this._simTimer = setInterval(() => {
      this._simPhase += 0.055;
      const cycle = Math.sin(this._simPhase);
      const baseEnvelope = cycle > 0
        ? (22 + Math.pow(cycle, 0.85) * 142 + Math.sin(this._simPhase * 3.1) * 10)
        : (20 + Math.abs(cycle) * 8);
      const targetRms = this._check && this._check.stage === 'rest'
        ? 20 : Math.max(14, baseEnvelope + this._simBoost);
      this._simBoost *= 0.94; // Decay manual surge smoothly

      const samples = new Float32Array(40);
      for (let i = 0; i < 40; i++) {
        // Pseudo-EMG zero-mean random oscillation
        const noise = (Math.random() * 2 - 1) * targetRms * 1.732;
        samples[i] = noise;
      }

      this._handleRaw({ samplesMv: samples, sampleRateHz: 1600 }, true);
    }, 25);
  }

  triggerSimulatorSurge(boostMv = 220) {
    if (this.mode === 'simulator') {
      this._simBoost = boostMv;
    }
  }

  // ---------- Real BLE Mode (AAW sEMG Core) ----------
  _watchAdapterState() {
    if (this._watchingAdapter) return;
    this._watchingAdapter = true;
    try {
      wx.onBluetoothAdapterStateChange((res) => {
        if (typeof res.available !== 'boolean') return;
        this._adapterOff = !res.available;
        if (this._adapterOff) {
          this._cancelAutoReconnect();
          if (this.pendingDeviceId) {
            this.pendingDeviceId = '';
            this._emit({ type: 'setupCleared' });
          }
          if (this._connecting && !this.connected) {
            ++this._session;
            this._connecting = null;
          }
          if (this.mode === 'ble') this._loseLink('adapterOff');
          this._emit({ type: 'adapterOff' });
        } else if (!this.connected) this._startAutoReconnect();
      });
    } catch (e) {}
  }

  openAdapter() {
    this._watchAdapterState();
    return new Promise((resolve, reject) => {
      wx.openBluetoothAdapter({
        success: () => {
          // 某些机型 openBluetoothAdapter 会返回 success 但 available 为 false，再核验一次状态
          wx.getBluetoothAdapterState({
            success: (st) => {
              if (st && st.available === false) {
                const e = new Error('手机蓝牙未开启，请先打开手机蓝牙后再搜索传感器');
                e.code = 'BLE_OFF';
                reject(e);
              } else {
                this._adapterOff = false;
                resolve();
              }
            },
            fail: () => resolve(),
          });
        },
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          const lower = msg.toLowerCase();
          if (lower.includes('already opened')) {
            wx.getBluetoothAdapterState({
              success: (st) => {
                if (st && st.available === false) {
                  const e = new Error('手机蓝牙未开启，请先打开手机蓝牙后再搜索传感器');
                  e.code = 'BLE_OFF';
                  reject(e);
                } else {
                  this._adapterOff = false;
                  resolve();
                }
              },
              fail: () => resolve(),
            });
            return;
          }
          reject(this._scanError(err));
        },
      });
    });
  }

  async startScan(onDeviceFound) {
    if (this._connecting) return;
    try {
      const sys = wx.getSystemInfoSync();
      if (sys && sys.platform === 'devtools') {
        const e = new Error('电脑开发者工具不支持真实蓝牙，请点击工具栏「预览」用手机微信扫码连接');
        e.code = 'DEVTOOLS';
        throw e;
      }
    } catch (e) {
      if (e && e.code === 'DEVTOOLS') throw e;
    }

    const token = this._scanToken = (this._scanToken || 0) + 1;
    await this.openAdapter();
    if (token !== this._scanToken) return;
    this._removeScanListener();
    const seen = new Map();
    const nearby = new Map();
    const allNearby = new Map();
    const report = () => {
      lastReport = Date.now();
      const devices = Array.from(seen.values()).filter(dev => this.recentlySeen(dev));
      const allList = Array.from(allNearby.values())
        .filter(dev => this.recentlySeen(dev))
        .sort((a, b) => (b.RSSI || -100) - (a.RSSI || -100))
        .slice(0, 12);
      if (onDeviceFound) onDeviceFound(devices, nearby.size, allList);
    };
    const normalize = value => String(value || '').toLowerCase().replace(/[-{}]/g, '');
    const service = normalize(SERVICE_UUID);
    const isCore = uuid => {
      const n = normalize(uuid);
      return n === service || n.startsWith('9f9a0001');
    };
    // 对齐官方 console.aawlab.com/ble-direct 广播名前缀（AAWLab / CH1~CH4 / ESP32 / sEMG / Core）
    const targetName = value => /^(aaw|ch\d?\b|ch[_-]|esp32)|aaw|semg/i.test(String(value || '').trim());
    let lastReport = 0;
    const collect = (devices, live) => {
      if (token !== this._scanToken) return;
      let found = false;
      for (const dev of devices || []) {
        if (!dev.deviceId) continue;
        // 微信缓存只用于补全名称，不能用来证明本轮扫描收到了广播。
        if (live) nearby.set(dev.deviceId, { at: Date.now(), RSSI: dev.RSSI });
        const signal = nearby.get(dev.deviceId);
        const rawLabel = (dev.localName || dev.name || '').trim();
        if (signal && rawLabel) {
          allNearby.set(dev.deviceId, {
            deviceId: dev.deviceId,
            name: rawLabel,
            RSSI: signal.RSSI,
            lastSeenAt: signal.at,
          });
        }
        // Android 的 name 可能为 Unknown 或旧别名。localName 需要独立判断。
        const name = [dev.localName, dev.name].find(value => value && targetName(value));
        const services = [].concat(dev.advertisServiceUUIDs || [], Object.keys(dev.serviceData || {}));
        const previous = seen.get(dev.deviceId);
        if (!name && !previous && !services.some(isCore) &&
            !(live && this._lastVerifiedId === dev.deviceId)) continue;
        seen.set(dev.deviceId, {
          deviceId: dev.deviceId,
          name: name || (previous && previous.name) || 'AAW sEMG Core',
          RSSI: signal && signal.RSSI,
          lastSeenAt: signal && signal.at,
        });
        if (signal && !this.recentlySeen(previous)) found = true;
      }
      const now = Date.now();
      if (found || now - lastReport >= 1000) report();
    };

    this._scanListener = res => collect(res.devices, true);
    wx.onBluetoothDeviceFound(this._scanListener);
    try {
      await new Promise((resolve, reject) => {
        wx.startBluetoothDevicesDiscovery({
          allowDuplicatesKey: true,
          success: resolve,
          fail: err => {
            const msg = (err && err.errMsg) || '';
            if (/already discovering/i.test(msg)) return resolve();
            reject(this._scanError(err));
          },
        });
      });
    } catch (err) {
      if (token !== this._scanToken) return;
      this._removeScanListener();
      throw err;
    }
    if (token !== this._scanToken) return;
    wx.getBluetoothDevices({ success: res => collect(res.devices, false) });
    // 若手机系统底层仍保持着上一轮的 GATT 连接，外设不会继续发广播，主动从已连接表捞回
    if (wx.getConnectedBluetoothDevices) {
      wx.getConnectedBluetoothDevices({
        services: [SERVICE_UUID],
        success: res => {
          const list = (res.devices || []).map(d => ({ ...d, RSSI: -52, advertisServiceUUIDs: [SERVICE_UUID] }));
          collect(list, true);
        },
      });
    }
    // 部分手机停止发现后不会进入 startBluetoothDevicesDiscovery 的 fail 回调。
    this._scanWatch = setInterval(() => {
      if (Date.now() - lastReport >= 1000) report();
      wx.getBluetoothAdapterState({
        success: state => {
          if (token !== this._scanToken || state.discovering !== false) return;
          ++this._scanToken;
          this._removeScanListener();
          this._emit({ type: 'scanEnded', nearby: nearby.size });
        },
      });
    }, 2500);
  }

  recentlySeen(device) {
    return !!(device && device.lastSeenAt && Date.now() - device.lastSeenAt <= LIVE_SCAN_MS);
  }

  _scanError(err) {
    const msg = (err && err.errMsg) || '';
    if (/auth|deny|permission|location/i.test(msg)) {
      return Object.assign(new Error('请检查微信的蓝牙、附近设备和小程序蓝牙授权'), { code: 'BLE_AUTH' });
    }
    if ((err && err.errCode === 10001) || /not available|not open/i.test(msg)) {
      return Object.assign(new Error('蓝牙暂不可用，请检查手机蓝牙开关和微信蓝牙权限'), { code: 'BLE_OFF' });
    }
    return new Error(msg || '蓝牙扫描启动失败，请重新搜索');
  }

  _removeScanListener() {
    if (this._scanWatch != null) clearInterval(this._scanWatch);
    this._scanWatch = null;
    if (this._scanListener) wx.offBluetoothDeviceFound(this._scanListener);
    this._scanListener = null;
  }

  stopScan() {
    this._scanToken = (this._scanToken || 0) + 1;
    this._removeScanListener();
    wx.stopBluetoothDevicesDiscovery({ complete() {} });
  }

  _sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  connect(deviceId, deviceName = 'AAWLab sEMG', automatic = false) {
    if (this._connecting && this._lastDeviceId === deviceId) return this._connecting;
    if (this.connected && this.mode === 'ble' && this.deviceId === deviceId) return Promise.resolve();
    if (this._connecting || this.mode === 'ble' || (this.pendingDeviceId && this.pendingDeviceId !== deviceId)) {
      return Promise.reject(new Error('请先手动断开当前设备，再切换传感器'));
    }
    this._cancelAutoReconnect();
    if (!automatic) {
      this._retries = 0;
      this._retryEnded = false;
      this.lastFailure = '';
    }
    const token = ++this._session;
    this._manualDisconnect = false;
    this._lastDeviceId = deviceId;
    this._lastDeviceName = deviceName;
    this._scanToken = (this._scanToken || 0) + 1;
    this._removeScanListener();
    const task = this._openLink(deviceId, deviceName, token, automatic).finally(() => {
      if (this._connecting === task) this._connecting = null;
    });
    this._connecting = task;
    return task;
  }

  async _openLink(deviceId, deviceName, token, automatic) {
    let step = 1;
    const progress = next => {
      step = next;
      this._log('connectStep', { step });
      this._emit({ type: 'connectStep', deviceId, step });
    };
    const guard = () => {
      if (token !== this._session || this._manualDisconnect || this._adapterOff) throw new Error('连接已取消');
    };
    const call = (name, options, timeout = 4000) => new Promise((resolve, reject) => {
      guard();
      const timer = setTimeout(() => reject(Object.assign(new Error(name + ' 超时'), { api: name })), timeout);
      wx[name]({ ...options,
        success: result => { clearTimeout(timer); resolve(result); },
        fail: err => {
          clearTimeout(timer);
          reject(Object.assign(new Error(err.errMsg || name + ' 失败'), { api: name, errCode: err.errCode }));
        },
      });
    }).then(result => { guard(); return result; });
    this.connected = false;
    this.mode = 'idle';
    this._stopRssiPolling();
    if (this._simTimer) clearInterval(this._simTimer);
    this._simTimer = null;
    this._resetStream('disconnected');
    this._watchAdapterState();
    this._bindBleEvents();
    this._log('dial');
    try {
      await this.openAdapter();
      await call('stopBluetoothDevicesDiscovery', {}, 1200).catch(() => {});
      await this._sleep(260);
      const queryLink = async () => {
        if (!wx.getConnectedBluetoothDevices) return null;
        const state = await call('getConnectedBluetoothDevices', { services: [SERVICE_UUID] }, 800).catch(() => null);
        guard();
        return state && state.devices.some(d => d.deviceId === deviceId);
      };
      if (this.pendingDeviceId === deviceId && await queryLink() === false) {
        this.pendingDeviceId = '';
        this._emit({ type: 'setupCleared' });
      }
      // 订阅失败后重试时复用已建立的连接，避免在 Android 上叠加连接实例。
      if (this.pendingDeviceId !== deviceId) {
        let linked = false;
        let lastDialErr = null;
        for (let attempt = 0; attempt < 2 && !linked; attempt++) {
          if (attempt > 0) {
            // Android GATT 133 / 10003 瞬态失败时先清理僵尸连接句柄并停顿 350ms 再自动重试一次
            wx.closeBLEConnection({ deviceId, complete() {} });
            await this._sleep(350);
            guard();
          }
          try {
            await call('createBLEConnection', { deviceId, timeout: attempt === 0 ? 6000 : 7500 }, attempt === 0 ? 6800 : 8500);
            linked = true;
          } catch (err) {
            guard();
            if (/already connect/i.test(err.message) || (await queryLink())) {
              this._log('linkRecovered', { message: err.message, attempt });
              linked = true;
            } else {
              lastDialErr = err;
            }
          }
        }
        if (!linked && lastDialErr) throw lastDialErr;
      }
      guard();
      this.pendingDeviceId = deviceId;
      this.deviceId = deviceId;
      this.deviceName = deviceName;
      this.stats.mtu = null;
      this.stats.batteryMv = 0;
      progress(2);
      if (wx.setBLEMTU && wx.getSystemInfoSync().platform === 'android') {
        await this._sleep(180);
        await call('setBLEMTU', { deviceId, mtu: 247 }, 1200).catch(() => {});
      }
      let service;
      for (let i = 0; i < 3 && !service; i++) {
        await this._sleep(i ? 420 : 350);
        const res = await call('getBLEDeviceServices', { deviceId });
        service = res.services.find(s => s.uuid.toLowerCase().startsWith(SERVICE_UUID.slice(0, 8)));
      }
      if (!service) throw new Error('未找到 AAW sEMG 服务，请确认设备处于 BLE 直连模式');
      const serviceId = this.serviceId = service.uuid;
      const res = await call('getBLEDeviceCharacteristics', { deviceId, serviceId });
      const find = id => res.characteristics.find(c => c.uuid.toLowerCase().startsWith(id.slice(0, 8)));
      const data = find(DATA_UUID);
      if (!data) throw new Error('未找到肌电数据通道');
      this.dataCharId = data.uuid;
      this.ctrlCharId = (find(CTRL_UUID) || {}).uuid || '';
      progress(3);
      await this._sleep(150);
      await call('notifyBLECharacteristicValueChange', {
        deviceId, serviceId, characteristicId: data.uuid, state: true,
      });
      guard();
      this.pendingDeviceId = '';
      this.connected = true;
      this.mode = 'ble';
      this.placementReady = true;
      this._saveLastDevice(deviceId, deviceName);
      this._startRawWatch();
      this._startRssiPolling();
      this._log('subscribed');
      setTimeout(() => {
        if (token === this._session && this.connected) this.writeControl('status').catch(() => {});
      }, 1200);
      setTimeout(() => {
        if (token === this._session && this.connected && !this.stats.batteryMv) {
          this.writeControl('status').catch(() => {});
        }
      }, 4500);
      this._emit({ type: 'connection', connected: true, mode: 'ble', deviceId, deviceName,
        reconnected: automatic });
    } catch (err) {
      if (token === this._session) {
        err.step = step;
        this._log('dialFailed', { step, api: err.api, errCode: err.errCode, message: err.message });
        // 清理半连接残留，防止 Android/iOS 僵尸 GATT 连接卡死后续重连
        if (this.pendingDeviceId) {
          const staleId = this.pendingDeviceId;
          this.pendingDeviceId = '';
          wx.closeBLEConnection({ deviceId: staleId, complete() {} });
          this._emit({ type: 'setupCleared' });
        }
        this.deviceId = this.deviceName = '';
      }
      throw err;
    }
  }

  _updateCharging(pkt) {
    const now = Date.now();
    // 有一个包类型报告充电就记录原始充电状态；仅当开启 blockWhileCharging 配置项时才拦截校准和训练
    if (pkt.flags & FLAG_CHARGING) this._chargingSources.add(pkt.type);
    else this._chargingSources.delete(pkt.type);
    const rawCharging = this._chargingSources.size > 0;
    this._rawCharging = rawCharging;
    if (!this.blockWhileCharging) {
      this.stats.charging = false;
      return;
    }
    const charging = rawCharging;
    if (charging) this._chargeClearSince = null;
    if (!charging && this.stats.charging) {
      if (this._chargeClearSince == null) this._chargeClearSince = now;
      if (now - this._chargeClearSince < 1000 || pkt.type !== 'raw') return;
    }
    const previous = this.stats.charging;
    if (charging === previous) return;
    this.stats.charging = charging;
    if (previous === null && !charging) return;
    this._log(charging ? 'charging' : 'chargingCleared', { source: pkt.type });
    this._receivedPair = false;
    this.stats.rmsMv = this.stats.rawRmsMv = 0;
    this.stats.leadOff = false;
    this.processor = new EmgSignalProcessor({
      notch50Hz: this.processor.notch50Hz, sampleRateHz: this.processor.sampleRateHz,
    });
    this.resetBaseline(charging ? 'charging' : 'chargingCleared');
  }

  _bindBleEvents() {
    if (this._bleBound) return;
    this._bleBound = true;

    wx.onBLEConnectionStateChange((res) => {
      if (!res.connected && this.pendingDeviceId === res.deviceId) {
        this.pendingDeviceId = '';
        this._emit({ type: 'setupCleared' });
      }
      if (res.deviceId !== this.deviceId) return;
      if (!res.connected) this._verifyLink(true);
    });

    wx.onBLECharacteristicValueChange((res) => {
      if (res.deviceId !== this.deviceId || !this.connected || this.mode !== 'ble' || this._background) return;
      if (res.characteristicId && this.dataCharId &&
          res.characteristicId.toLowerCase() !== this.dataCharId.toLowerCase()) return;
      // 在解码和滤波之前记录到达，区分无通知、包无效和处理阻塞。
      const receivedAt = this._lastNotifyAt = Date.now();
      this._notifyCount++;
      this._missingLink = false;
      const pkt = decodePacket(res.value);
      if (!pkt.ok) {
        this.stats.parseDrops++;
        if (pkt.reason === 'truncated_raw') this._truncated++;
        if (!this._parseAt || Date.now() - this._parseAt >= 1000) {
          this._parseAt = Date.now();
          this._log('parse', { reason: pkt.reason });
        }
        // 不用非肌电包或截断回调推算缺样，等下一条完整 RAW 的起始索引确认。
        return;
      }

      this._updateCharging(pkt);
      if (pkt.type === 'raw') {
        this._lastVerifiedId = res.deviceId;
        this._handleRaw(pkt);
        this._callbackPeakMs = Math.max(this._callbackPeakMs, Date.now() - receivedAt);
      } else if (pkt.type === 'imu') {
        this.stats.imuPackets += 1;
        this.stats.latestImu = pkt.latestSample;
        this._imuAt = Date.now();
        if (pkt.motion) this._motionUntil = this._imuAt + 300;
      } else if (pkt.type === 'status') {
        this.stats.statusPackets += 1;
        this.stats.uptimeMs = pkt.uptimeMs;
        if (this._deviceDrops != null && pkt.rawNotifyDrop > this._deviceDrops) {
          this._log('deviceDrop', { delta: (pkt.rawNotifyDrop - this._deviceDrops) >>> 0 });
        }
        this._deviceDrops = pkt.rawNotifyDrop;
        if (pkt.batteryMv > 0 && pkt.batteryMv !== 65535) {
          this.stats.batteryMv = pkt.batteryMv;
          this.lastBattery = { deviceId: res.deviceId, mv: pkt.batteryMv, at: Date.now() };
        }
        this.stats.mtu = pkt.mtu;
        this._emit({ type: 'status', status: pkt, stats: { ...this.stats } });
      }
    });
  }

  writeControl(text) {
    if (!this.connected || this.mode !== 'ble' || !this.ctrlCharId) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      wx.writeBLECharacteristicValue({
        deviceId: this.deviceId,
        serviceId: this.serviceId,
        characteristicId: this.ctrlCharId,
        writeType: 'writeNoResponse',
        value: encodeCtrlCommand(text),
        success: resolve,
        fail: reject,
      });
    });
  }

  _log(kind, extra = {}) {
    const now = Date.now();
    const s = this.stats;
    this._diagnostics.push({
      at: now, kind, session: this._session, connected: this.connected, charging: this.stats.charging,
      silenceMs: this._lastRawAt ? now - this._lastRawAt : null,
      notifySilenceMs: this._lastNotifyAt ? now - this._lastNotifyAt : null,
      notifications: this._notifyCount, notch: this.processor.notch50Hz,
      filterPeakMs: this._filterPeakMs, callbackPeakMs: this._callbackPeakMs,
      packets: s.rawPackets, missing: s.missingSamples, repeats: s.duplicates,
      delays: s.delays, parseDrops: s.parseDrops, deviceDrops: this._deviceDrops,
      uptimeMs: s.uptimeMs, mtu: s.mtu, rssi: s.rssi, batteryMv: s.batteryMv,
      ...extra,
    });
    this._filterPeakMs = this._callbackPeakMs = 0;
    while (this._diagnostics.length > 240 || this._diagnostics[0].at < now - 60000) {
      this._diagnostics.shift();
    }
  }

  batteryPercent(mvInput) {
    const rawIn = Number(mvInput);
    const mv = (Number.isFinite(rawIn) && rawIn > 0)
      ? rawIn
      : Number(this.stats.batteryMv || (this.lastBattery && this.lastBattery.mv) || 0);
    if (!Number.isFinite(mv) || mv < 2500) return null;
    // Standard 3.7V single-cell LiPo piecewise discharge curve (3350mV = 0% .. 4180mV = 100%)
    const curve = [
      [3350, 0],
      [3550, 10],
      [3650, 20],
      [3710, 30],
      [3750, 40],
      [3790, 50],
      [3840, 60],
      [3900, 70],
      [3980, 80],
      [4080, 90],
      [4180, 100],
    ];
    if (mv <= curve[0][0]) return 0;
    if (mv >= curve[curve.length - 1][0]) return 100;
    for (let i = 1; i < curve.length; i++) {
      const [v0, p0] = curve[i - 1];
      const [v1, p1] = curve[i];
      if (mv <= v1) {
        return Math.round(p0 + ((mv - v0) / (v1 - v0)) * (p1 - p0));
      }
    }
    return 100;
  }

  // 结合标准单节锂电池 CC-CV 充电曲线与实时回升速率，预估充满剩余时间
  chargeEtaLabel(mvInput) {
    if (!this._rawCharging) {
      this._chgStartAt = 0;
      this._chgStartPct = null;
      return '';
    }
    const pct = this.batteryPercent(mvInput);
    if (pct === null) return '预计约 45 分钟充满';
    if (pct >= 99) return '已充满';

    const now = Date.now();
    if (!this._chgStartAt || this._chgStartPct === null || pct < this._chgStartPct) {
      this._chgStartAt = now;
      this._chgStartPct = pct;
    }

    // 标准 CC-CV 估算：80% 前 ~0.75 分钟/1%，80% 后恒压涓流 ~1.35 分钟/1%
    const ccRemain = pct < 80 ? (80 - pct) * 0.75 : 0;
    const cvRemain = (100 - Math.max(80, pct)) * 1.35;
    let estMin = ccRemain + cvRemain;

    // 若已持续充电 >= 60 秒且电量上升 >= 2%，融合实测充电速度平滑修正
    const elapsedMin = (now - this._chgStartAt) / 60000;
    const gainedPct = pct - this._chgStartPct;
    if (elapsedMin >= 1 && gainedPct >= 2) {
      const obsMinPerPct = Math.max(0.35, Math.min(2.5, elapsedMin / gainedPct));
      const obsRemain = (100 - pct) * obsMinPerPct * (pct < 80 ? 1.15 : 1.0);
      estMin = estMin * 0.55 + obsRemain * 0.45;
    }

    const mins = Math.max(1, Math.min(150, Math.round(estMin)));
    if (mins <= 3) return '即将充满';
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m > 0 ? `约 ${h} 小时 ${m} 分钟充满` : `约 ${h} 小时充满`;
    }
    return `约 ${mins} 分钟充满`;
  }

  batteryLabel() {
    const last = this.lastBattery;
    if (this.mode === 'simulator') return '';
    if (!last || last.deviceId !== (this._lastDeviceId || this.deviceId)) {
      return this.connected ? '电量读取中' : '';
    }
    const pct = this.batteryPercent(last.mv);
    const pctTxt = pct != null ? `约 ${pct}% · ` : '';
    return pctTxt + (last.mv / 1000).toFixed(2) + 'V';
  }

  diagnostics() {
    return this._diagnostics.filter(row => Date.now() - row.at <= 60000).map(row => ({ ...row }));
  }

  pauseLink() {
    this._background = true;
    this._log('background');
    this._cancelAutoReconnect();
    this.cancelCalibration();
    this._stopRssiPolling();
    this._stopRawWatch();
  }

  _resumeLink() {
    const returning = this._background;
    this._background = false;
    this._log('foreground');
    if (!returning || this._manualDisconnect) return;
    if (this.connected && this.mode === 'ble') {
      this._lastRawAt = this._stableAt = this._repairAt = 0;
      this._lastNotifyAt = 0;
      this.streamStalled = this._missingLink = false;
      this._receivedPair = false;
      this._expectedIndex = null;
      this._startRawWatch();
      this._startRssiPolling();
      this._verifyLink(false);
    } else if (!this.connected && !this._connecting) this._startAutoReconnect();
  }

  getPersonalForce(patientId = 'default') {
    if (this.personalForce) return this.personalForce;
    try {
      const saved = wx.getStorageSync(`aaw_personal_force_${patientId || 'default'}`);
      if (saved && saved.peakMv > 0) {
        this.personalForce = saved;
        return saved;
      }
    } catch (e) {}
    return null;
  }

  setPersonalForce(patientId = 'default', { restMv = 0, peakMv = 35 } = {}) {
    const cleanRest = Number(Math.max(0, Number(restMv) || 0).toFixed(1));
    const cleanPeak = Number(Math.max(8, Number(peakMv) || 25).toFixed(1));
    const trigMv = Math.max(8, Math.round(cleanPeak * 0.45));
    const relMv = Math.max(5, Math.min(trigMv - 3, Math.round(cleanPeak * 0.24)));
    const record = {
      restMv: cleanRest,
      peakMv: cleanPeak,
      trigMv,
      relMv,
      updatedAt: Date.now(),
    };
    this.personalForce = record;
    this.controlPeak = cleanPeak;
    if (cleanRest > 0) {
      this.processor.commitBaseline(cleanRest);
      this.stats.baselineMv = cleanRest;
      this.stats.calibrated = true;
      this.placementReady = true;
    }
    try {
      wx.setStorageSync(`aaw_personal_force_${patientId || 'default'}`, record);
    } catch (e) {}
    return record;
  }

  _saveLastDevice(deviceId, name) {
    if (!deviceId) return;
    try {
      wx.setStorageSync('aaw_last_ble_device', {
        deviceId,
        name: name || 'AAWLab sEMG',
        savedAt: Date.now(),
      });
    } catch (e) {}
  }

  getSavedDevice() {
    try {
      const d = wx.getStorageSync('aaw_last_ble_device');
      return d && d.deviceId ? d : null;
    } catch (e) {
      return null;
    }
  }

  clearSavedDevice() {
    try { wx.removeStorageSync('aaw_last_ble_device'); } catch (e) {}
  }

  async autoConnectSaved() {
    if (this.connected || this._connecting || this._manualDisconnect) return false;
    try {
      const sys = wx.getSystemInfoSync();
      if (sys && sys.platform === 'devtools') return false;
    } catch (e) {}
    const saved = this.getSavedDevice();
    if (!saved || !saved.deviceId) return false;
    try {
      await this.openAdapter();
      await this.connect(saved.deviceId, saved.name || 'AAWLab sEMG', true);
      return true;
    } catch (e) {
      return false;
    }
  }

  // 全自动配对：直接开启低功耗扫描，发现上次已配对或信号最强的 AAW 传感器立刻免点击自动配对（iOS/Android 双端通用，避免未扫描直连超时卡死）
  async autoPairNearby() {
    if (this.connected || this._connecting || this._manualDisconnect || this._autoPairing) return false;
    try {
      const sys = wx.getSystemInfoSync();
      if (sys && sys.platform === 'devtools') return false;
    } catch (e) {}
    this._autoPairing = true;
    try {
      const saved = this.getSavedDevice();
      let picked = false;
      await this.startScan((devices) => {
        if (picked || this.connected || this._connecting || this._manualDisconnect) return;
        if (!devices || !devices.length) return;
        // 优先匹配上次设备，否则自动选信号最强（RSSI 最高）的 AAW 传感器
        const sorted = [...devices].sort((a, b) => (b.RSSI || -100) - (a.RSSI || -100));
        const target = (saved && sorted.find((d) => d.deviceId === saved.deviceId)) || sorted[0];
        if (!target || !target.deviceId) return;
        picked = true;
        this.connect(target.deviceId, target.name || 'AAWLab sEMG', true).catch(() => {
          picked = false;
        });
      });
      return false;
    } catch (e) {
      return false;
    } finally {
      this._autoPairing = false;
    }
  }

  _verifyLink(disconnectEvent) {
    if (!this.connected || this.mode !== 'ble') return;
    // 仅响应系统底层真正的断开事件，绝不因为肌电包短暂静音或轮询空列表而自动断开蓝牙！
    if (!disconnectEvent) return;
    this._loseLink('disconnected');
  }

  _loseLink(reason) {
    if (this._manualDisconnect || !this.connected) return;
    this.lastFailure = reason;
    this._log(reason, { lastContact: this.processor.leadOffReason || 'ok' });
    ++this._session;
    this._connecting = null;
    this.connected = false;
    this.mode = 'idle';
    this._stopRssiPolling();
    this._resetStream('disconnected');
    this._emit({ type: 'connection', connected: false, mode: 'idle', reason,
      autoReconnecting: this._retries < 2 && !this._background && !this._adapterOff });
    this._startAutoReconnect();
  }

  _stopRawWatch() {
    if (this._rawWatch != null) clearInterval(this._rawWatch);
    this._rawWatch = null;
  }

  _startRawWatch() {
    if (this._background || this._rawWatch != null) return;
    this._streamStart = Date.now();
    this._repairAt = this._truncated = 0;
    let lastTick = this._streamStart;
    let nextCheck = 0;
    this._rawWatch = setInterval(() => {
      const now = Date.now();
      const lag = now - lastTick - 100;
      lastTick = now;
      if (lag >= 250) this._log('eventLoopLag', { lag });
      const silent = now - (this._lastRawAt || this._streamStart);
      if (!this._lastLog || now - this._lastLog >= 1000) {
        this._lastLog = now;
        this._log('sample');
      }
      if (silent <= 500) return;
      if (!this._interrupted) {
        this._interrupted = true;
        this._stableAt = 0;
        this.stats.rmsMv = 0;
        this._log('stale');
        this._emit({ type: 'rawStale' });
      }
      if (silent < 2000) return;
      if (this._repairAt) {
        // 永不自动断开连接，也不反复轰炸 notify 订阅避免拥塞断链
        if (now < nextCheck) return;
        nextCheck = now + 8000;
        if (!this.connected) return;
        if (!this.streamStalled) {
          this.streamStalled = true;
          this._log('streamStalled', { truncated: this._truncated });
          this._emit({ type: 'streamStalled', truncated: this._truncated >= 3 });
        }
        return;
      }
      this._repairAt = now;
      nextCheck = now + 5000;
      if (!this.connected) return;
      this._log('subscribeAgain', { truncated: this._truncated });
      this._emit({ type: 'repair', truncated: this._truncated >= 3 });
    }, 100);
  }

  _cancelAutoReconnect() {
    if (this._reconnTimer != null) clearTimeout(this._reconnTimer);
    this._reconnTimer = null;
  }

  _startAutoReconnect() {
    // 只有已建立的连接发生掉线才重连。首次建连失败后回前台不能抢占扫描。
    if (!this.lastFailure || this._manualDisconnect || this._background || this._adapterOff || this._connecting ||
        this._reconnTimer != null || !this._lastDeviceId || this.connected) return;
    if (this._retries >= 5) {
      if (this._retryEnded) return;
      this._retryEnded = true;
      this._emit({ type: 'connection', connected: false, mode: 'idle', reason: 'reconnect_failed' });
      return;
    }
    const token = this._session;
    this._reconnTimer = setTimeout(async () => {
      this._reconnTimer = null;
      if (token !== this._session || this._background || this._manualDisconnect || this.connected) return;
      this._retries++;
      try {
        if (this._retries === 1) {
          await this.connect(this._lastDeviceId, this._lastDeviceName, true);
        } else {
          // 第2次起改用扫描发现再连接，兼容 iOS 断链后需重新发现才能连上的特性
          await this.autoPairNearby();
        }
      } catch (err) {
        if (token + 1 === this._session || token === this._session) this._startAutoReconnect();
      }
    }, this._retries ? 2500 : 1200);
  }

  _stopRssiPolling() {
    if (this._rssiTimer) {
      clearInterval(this._rssiTimer);
      this._rssiTimer = null;
    }
    this.stats.rssi = null;
    this.stats.rssiLevel = 0;
    this.stats.rssiText = '';
  }

  _startRssiPolling() {
    this._stopRssiPolling();
    if (this._background) return;
    const token = this._session;
    let pollCount = 0;
    const poll = () => {
      if (token !== this._session || this._background) return;
      if (!this.connected || this.mode !== 'ble' || !this.deviceId || !wx.getBLEDeviceRSSI) return;
      pollCount += 1;
      // 每 30 秒顺带刷新一次 status 电量包，让充电/放电百分比实时更新
      if (pollCount % 2 === 0 || !this.stats.batteryMv) {
        this.writeControl('status').catch(() => {});
      }
      wx.getBLEDeviceRSSI({
        deviceId: this.deviceId,
        success: (res) => {
          if (token !== this._session || !this.connected || this.mode !== 'ble' || this._background) return;
          const rssi = typeof res.RSSI === 'number' ? res.RSSI : -70;
          const rssiLevel = rssi >= -58 ? 4 : (rssi >= -68 ? 3 : (rssi >= -82 ? 2 : 1));
          const rssiText = rssiLevel >= 3 ? '顺畅' : (rssiLevel === 2 ? '良好' : '差');
          this.stats.rssi = rssi;
          this.stats.rssiLevel = rssiLevel;
          this.stats.rssiText = rssiText;
          this._emit({ type: 'rssi', rssi, rssiLevel, rssiText, stats: { ...this.stats } });
        },
        fail() {},
      });
    };
    setTimeout(poll, 2500);
    this._rssiTimer = setInterval(poll, 15000);
  }

  disconnect() {
    const target = this.mode === 'ble' ? this.deviceId :
      this.pendingDeviceId || (this._connecting && this._lastDeviceId);
    if (this.pendingDeviceId) {
      this.pendingDeviceId = '';
      this._emit({ type: 'setupCleared' });
    }
    ++this._session;
    this._connecting = null;
    this._log('manual');
    this._resetStream('disconnected');
    this._manualDisconnect = true;
    this._cancelAutoReconnect();
    this._stopRssiPolling();
    if (this._simTimer) {
      clearInterval(this._simTimer);
      this._simTimer = null;
    }
    // 仅用户点击断开或取消配对时关闭物理连接。
    if (target) wx.closeBLEConnection({ deviceId: target, complete() {} });
    const wasConnected = this.connected;
    this.connected = false;
    this.mode = 'idle';
    this.deviceId = '';
    this.deviceName = '';
    if (wasConnected) {
      this._emit({ type: 'connection', connected: false, mode: 'idle', reason: 'manual' });
    }
  }
}

module.exports = new BleManager();
