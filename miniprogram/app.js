'use strict';

const api = require('./utils/api');
const bleManager = require('./utils/bleManager');

const SYNC_INTERVAL_MS = 5 * 60 * 1000; // 每 5 分钟自动后台同步一次

App({
  globalData: {
    config: api.getCachedConfig(),
    lastSyncAt: 0,
  },

  onLaunch() {
    this.ensureWxLogin();
    this._startAutoSync();
  },

  async ensureWxLogin() {
    const res = await api.wxLogin();
    if (res && res.ok && res.config) {
      this.globalData.config = res.config;
      this.globalData.lastSyncAt = Date.now();
      this.globalData.openid = res.openid || '';
      try {
        const pages = getCurrentPages();
        const top = pages && pages[pages.length - 1];
        if (top && typeof top._applySyncedConfig === 'function') {
          top._applySyncedConfig({ ok: true, config: res.config, patient: res.patient });
        }
      } catch (e) {}
      return res;
    }
    return this.refreshConfig();
  },

  onShow() {
    bleManager.beginVisit();
    this._startAutoSync();
    if (Date.now() - (this.globalData.lastSyncAt || 0) >= SYNC_INTERVAL_MS) {
      this.refreshConfig();
    }
  },

  onHide() {
    bleManager.pauseLink();
    this._stopAutoSync();
  },

  _startAutoSync() {
    this._stopAutoSync();
    this._syncTimer = setInterval(() => {
      this.refreshConfig();
    }, SYNC_INTERVAL_MS);
  },

  _stopAutoSync() {
    if (this._syncTimer) {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
    }
  },

  async refreshConfig(patientId) {
    const pid = patientId || api.getPatientId();
    const res = await api.fetchConfig(pid);
    this.globalData.config = res.config;
    this.globalData.lastSyncAt = Date.now();
    // 同步完成后若首页处于激活状态，静默更新页面配置
    try {
      const pages = getCurrentPages();
      const top = pages && pages[pages.length - 1];
      if (top && typeof top._applySyncedConfig === 'function') {
        top._applySyncedConfig(res);
      }
    } catch (e) {}
    return res;
  },
});
