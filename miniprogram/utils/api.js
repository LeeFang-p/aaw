'use strict';

const STORAGE_KEYS = {
  API_BASE: 'aawlab_api_base',
  PATIENT_ID: 'aawlab_patient_id',
  PROFILE: 'aawlab_patient_profile',
  CONFIG: 'aawlab_threshold_config',
  LOCAL_ALERTS: 'aawlab_local_alerts',
};

const DEFAULT_API_BASE = 'https://pcatest.tuoren.com/aawLab';

const FALLBACK_CONFIG = {
  patientId: 'P001',
  label: '标准耐力 · 慢肌稳控（本地缓存）',
  unit: 'mV',
  recommendedGame: 'cruise',
  targetMinMv: 30,
  releaseThresholdMv: 18,
  warningThresholdMv: 180,
  dangerThresholdMv: 260,
  maxDisplayMv: 350,
  workSec: 5,
  restSec: 5,
  sessionGoalSec: 120,
  sustainDurationMs: 300,
  cooldownMs: 2500,
  autoPauseOnDanger: false,
  alertAudio: true,
  alertVibrate: true,
  notch50Hz: true,
  difficultyRampEnabled: true,
  difficultyMaxScale: 1.6,
  difficultyRampSec: 90,
  battleEnabled: true,
  defaultAction: 'plantar',
  beatParams: {
    defaultSpeed: 0.8,
    defaultBgm: 'calm',
    perfectWindowMs: 250,
    greatWindowMs: 500,
    star1Pct: 30,
    star2Pct: 62,
    star3Pct: 88,
    feverCombo: 30,
  },
};

function getApiBase() {
  try {
    return wx.getStorageSync(STORAGE_KEYS.API_BASE) || DEFAULT_API_BASE;
  } catch (e) {
    return DEFAULT_API_BASE;
  }
}

function setApiBase(url) {
  const clean = String(url || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  wx.setStorageSync(STORAGE_KEYS.API_BASE, clean);
  return clean;
}

function getPatientId() {
  try {
    const saved = wx.getStorageSync(STORAGE_KEYS.PATIENT_ID);
    if (saved) return saved;
    const guestId = `G${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    wx.setStorageSync(STORAGE_KEYS.PATIENT_ID, guestId);
    return guestId;
  } catch (e) {
    return 'default';
  }
}

function setPatientId(pid) {
  const clean = String(pid || '').trim().toUpperCase();
  if (!clean || clean === 'DEFAULT') {
    wx.removeStorageSync(STORAGE_KEYS.PATIENT_ID);
    return getPatientId();
  }
  wx.setStorageSync(STORAGE_KEYS.PATIENT_ID, clean);
  return clean;
}

function clearPatientSession() {
  try {
    wx.removeStorageSync(STORAGE_KEYS.PROFILE);
    wx.removeStorageSync(STORAGE_KEYS.PATIENT_ID);
  } catch (e) {}
  return getPatientId();
}

function getCachedConfig() {
  try {
    return wx.getStorageSync(STORAGE_KEYS.CONFIG) || { ...FALLBACK_CONFIG };
  } catch (e) {
    return { ...FALLBACK_CONFIG };
  }
}

function request(method, path, data) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${getApiBase()}${path}`,
      method,
      data,
      timeout: 5000,
      header: { 'Content-Type': 'application/json' },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          reject(new Error((res.data && res.data.error) || `HTTP ${res.statusCode}`));
        }
      },
      fail(err) {
        reject(new Error(err.errMsg || '网络请求失败'));
      },
    });
  });
}

async function fetchConfig(patientId) {
  const pid = patientId || getPatientId();
  try {
    const res = await request('GET', `/api/config?patientId=${encodeURIComponent(pid)}`);
    if (res && res.ok && res.config) {
      wx.setStorageSync(STORAGE_KEYS.CONFIG, res.config);
      return { ok: true, fromServer: true, config: res.config, patient: res.patient || null };
    }
  } catch (err) {
    return { ok: false, fromServer: false, error: err.message, config: getCachedConfig(), patient: null };
  }
  return { ok: false, fromServer: false, config: getCachedConfig(), patient: null };
}

async function saveConfig(partial = {}) {
  const pid = getPatientId();
  const prev = getCachedConfig();
  const next = { ...prev, ...partial, patientId: pid, deviceId: pid };
  if (next.dangerThresholdMv !== undefined) {
    const d = Math.max(120, Math.min(400, Number(next.dangerThresholdMv) || 260));
    next.dangerThresholdMv = Math.round(d);
    next.warningThresholdMv = Math.max((next.targetMinMv || 70) + 15, Math.round(d * 0.72));
    next.maxDisplayMv = Math.max(350, Math.round(d * 1.25));
  }
  wx.setStorageSync(STORAGE_KEYS.CONFIG, next);
  if (!pid || pid === 'default' || /^G[A-Z0-9]+$/i.test(pid)) {
    return { ok: true, fromServer: false, config: next };
  }
  try {
    const res = await request('PUT', `/api/config?patientId=${encodeURIComponent(pid)}`, next);
    if (res && res.ok && res.config) {
      wx.setStorageSync(STORAGE_KEYS.CONFIG, res.config);
      return { ok: true, fromServer: true, config: res.config };
    }
  } catch (err) {
    return { ok: true, fromServer: false, config: next, error: err.message };
  }
  return { ok: true, fromServer: false, config: next };
}

async function reportAlert(alertPayload) {
  const payload = {
    patientId: getPatientId(),
    ...alertPayload,
  };
  try {
    const list = wx.getStorageSync(STORAGE_KEYS.LOCAL_ALERTS) || [];
    list.unshift({ ...payload, synced: false });
    if (list.length > 100) list.length = 100;
    wx.setStorageSync(STORAGE_KEYS.LOCAL_ALERTS, list);
  } catch (e) {}

  try {
    const res = await request('POST', '/api/alerts', payload);
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function reportSession(sessionPayload) {
  const payload = {
    patientId: getPatientId(),
    ...sessionPayload,
  };
  try {
    const res = await request('POST', '/api/sessions', payload);
    return { ok: true, data: res };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function fetchAlerts(opts = 50) {
  const pid = getPatientId();
  const isObj = opts && typeof opts === 'object';
  const qs = isObj
    ? `patientId=${encodeURIComponent(pid)}&page=${Number(opts.page || 1)}&pageSize=${Number(opts.pageSize || 10)}`
    : `patientId=${encodeURIComponent(pid)}&limit=${Number(opts || 50)}`;
  try {
    const res = await request('GET', `/api/alerts?${qs}`);
    if (res && res.ok) {
      return {
        ok: true,
        alerts: res.alerts || [],
        total: Number(res.total || 0),
        page: Number(res.page || 1),
        pageSize: Number(res.pageSize || 10),
        totalPages: Number(res.totalPages || 1),
      };
    }
  } catch (err) {
    const local = wx.getStorageSync(STORAGE_KEYS.LOCAL_ALERTS) || [];
    return { ok: false, alerts: local.slice(0, 10), total: local.length, page: 1, pageSize: 10, totalPages: Math.max(1, Math.ceil(local.length / 10)), error: err.message };
  }
  return { ok: false, alerts: [], total: 0, page: 1, pageSize: 10, totalPages: 1 };
}

async function fetchSessions(opts = 20) {
  const pid = getPatientId();
  const isObj = opts && typeof opts === 'object';
  let qs;
  if (isObj) {
    const gm = opts.gameMode && opts.gameMode !== 'all' ? `&gameMode=${encodeURIComponent(opts.gameMode)}` : '';
    qs = `patientId=${encodeURIComponent(pid)}&page=${Number(opts.page || 1)}&pageSize=${Number(opts.pageSize || 10)}${gm}`;
  } else {
    qs = `patientId=${encodeURIComponent(pid)}&limit=${Number(opts || 20)}`;
  }
  try {
    const res = await request('GET', `/api/sessions?${qs}`);
    if (res && res.ok) {
      return {
        ok: true,
        sessions: res.sessions || [],
        total: Number(res.total || 0),
        page: Number(res.page || 1),
        pageSize: Number(res.pageSize || 10),
        totalPages: Number(res.totalPages || 1),
      };
    }
  } catch (err) {
    return { ok: false, sessions: [], total: 0, page: 1, pageSize: 10, totalPages: 1, error: err.message };
  }
  return { ok: false, sessions: [], total: 0, page: 1, pageSize: 10, totalPages: 1 };
}

async function fetchComplianceSummary(opts) {
  const pid = getPatientId();
  const isObj = opts && typeof opts === 'object';
  const qs = isObj
    ? `patientId=${encodeURIComponent(pid)}&page=${Number(opts.page || 1)}&pageSize=${Number(opts.pageSize || 10)}`
    : `patientId=${encodeURIComponent(pid)}`;
  try {
    const res = await request('GET', `/api/compliance-summary?${qs}`);
    if (res && res.ok && res.summary) return { ok: true, summary: res.summary };
  } catch (err) {
    return { ok: false, summary: null, error: err.message };
  }
  return { ok: false, summary: null };
}

async function fetchBattleRank() {
  const pid = getPatientId();
  try {
    const res = await request('GET', `/api/battle/rank?patientId=${encodeURIComponent(pid)}`);
    if (res && res.ok && res.rank) return { ok: true, rank: res.rank };
  } catch (e) {}
  return { ok: false, rank: { wins: 0, total: 0, stars: 0, tier: '青铜段位' } };
}

async function battleMatch(payload) {
  return request('POST', '/api/battle/match', { patientId: getPatientId(), ...payload });
}

async function battleCreateRoom(payload) {
  return request('POST', '/api/battle/room/create', { patientId: getPatientId(), ...payload });
}

async function battleJoinRoom(payload) {
  return request('POST', '/api/battle/room/join', { patientId: getPatientId(), ...payload });
}

async function battleSync(payload) {
  return request('POST', '/api/battle/sync', { patientId: getPatientId(), ...payload });
}

async function battleFinish(payload) {
  try {
    return await request('POST', '/api/battle/finish', { patientId: getPatientId(), ...payload });
  } catch (e) {
    return { ok: false };
  }
}

async function fetchDictionaries() {
  try {
    const res = await request('GET', '/api/dictionaries');
    if (res && res.ok && Array.isArray(res.muscles) && Array.isArray(res.stages)) {
      wx.setStorageSync('aawlab_dictionaries', { muscles: res.muscles, stages: res.stages });
      return { ok: true, muscles: res.muscles, stages: res.stages, fromServer: true };
    }
  } catch (e) {}
  try {
    const cached = wx.getStorageSync('aawlab_dictionaries');
    if (cached && cached.muscles && cached.stages) {
      return { ok: true, muscles: cached.muscles, stages: cached.stages, fromServer: false };
    }
  } catch (e) {}
  return { ok: false, muscles: null, stages: null };
}

function getLocalProfile() {
  try {
    return wx.getStorageSync(STORAGE_KEYS.PROFILE) || null;
  } catch (e) {
    return null;
  }
}

// 本机记录按佩戴侧和采集环境隔离。旧版缺少设备信息的档案仅供查看。
function sameFit(a, b) {
  return a.muscle === b.muscle && (a.side || 0) === (b.side || 0) &&
    a.deviceId === b.deviceId && a.rate === b.rate && a.notch === b.notch;
}

function getEffortHabit(profile = getLocalProfile(), fit) {
  if (!profile) return null;
  return (profile.effortHabits || []).find(h => h.patientId === profile.id &&
    h.muscle === profile.muscle && (!fit || sameFit(h, fit))) || null;
}

function fitHistory(profile, fit) {
  if (!profile) return [];
  return (profile.fitHistory || []).filter(h => h.patientId === profile.id &&
    h.muscle === profile.muscle && (!fit || sameFit(h, fit)));
}

function saveEffortHabit(expected, event, fit) {
  const profile = getLocalProfile();
  if (!profile || !expected || !fit || profile.id !== expected.id ||
      profile.muscle !== expected.muscle || fit.muscle !== profile.muscle ||
      event.mode !== 'ble' || event.stage !== 'done' || !Array.isArray(event.efforts)) return null;
  const existing = getEffortHabit(profile, fit);
  const efforts = event.efforts;
  if (efforts.length !== (existing ? 1 : 3)) return null;
  const typical = key => efforts.map(e => e[key]).sort((a, b) => a-b)[Math.floor(efforts.length / 2)];
  const summary = {
    ...fit, patientId: profile.id, recordedAt: Date.now(),
    baselineMv: event.candidateMv, noiseMadMv: event.noiseMadMv,
    peakMv: typical('peakMv'), durationMs: typical('durationMs'),
    riseMs: typical('riseMs'), releaseMs: typical('releaseMs'),
  };
  const habit = existing || { ...summary, efforts };
  const others = (profile.effortHabits || []).filter(h => !sameFit(h, fit));
  const recent = fitHistory(profile, fit).slice(0, 4);
  const rest = (profile.fitHistory || []).filter(h => !sameFit(h, fit));
  try {
    wx.setStorageSync(STORAGE_KEYS.PROFILE, {
      ...profile, effortHabits: [habit, ...others], fitHistory: [summary, ...recent, ...rest],
    });
    return habit;
  } catch (err) {
    return null;
  }
}

function setLocalProfile(profile, previousId) {
  if (!profile) {
    wx.removeStorageSync(STORAGE_KEYS.PROFILE);
    return null;
  }
  const previous = getLocalProfile();
  // 离线建档首次同步后，服务端为同一人分配正式编号。
  const upgraded = previous && previous.id === previousId && /^LOCAL-/.test(previousId);
  const retain = key => previous && (previous.id === profile.id || upgraded)
    ? (previous[key] || []).map(h => ({ ...h, patientId: profile.id })) : [];
  wx.setStorageSync(STORAGE_KEYS.PROFILE, {
    ...profile, effortHabits: retain('effortHabits'), fitHistory: retain('fitHistory'),
  });
  if (profile.id) setPatientId(profile.id);
  return profile;
}

async function registerPatient(payload) {
  try {
    const res = await request('POST', '/api/patients/register', payload);
    if (res && res.ok && res.patient) {
      setLocalProfile(res.patient, payload.patientId);
      if (res.config) wx.setStorageSync(STORAGE_KEYS.CONFIG, res.config);
      return { ok: true, fromServer: true, patient: res.patient, config: res.config };
    }
    return { ok: false, error: (res && res.error) || '提交失败' };
  } catch (err) {
    // Offline fallback: save profile locally so patient can still train offline
    const localProfile = {
      id: payload.patientId || `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      name: payload.realName || payload.nickName || '训练用户',
      nickName: payload.nickName || '',
      avatarUrl: payload.avatarUrl || '',
      muscle: payload.muscle || '目标训练肌群',
      stage: payload.stage || '标准耐力',
      presetId: payload.presetId || 'mid_endurance',
    };
    setLocalProfile(localProfile);
    return { ok: true, fromServer: false, patient: localProfile, config: getCachedConfig(), error: err.message };
  }
}

async function fetchAnkleCheckin(patientId) {
  const pid = patientId || getPatientId();
  const cacheKey = `aawlab_ankle_${pid}`;
  try {
    const res = await request('GET', `/api/ankle/checkin?patientId=${encodeURIComponent(pid)}`);
    if (res && res.ok) {
      wx.setStorageSync(cacheKey, res);
      return res;
    }
  } catch (e) {}
  try {
    const cached = wx.getStorageSync(cacheKey);
    if (cached && cached.ok) return cached;
  } catch (e) {}
  const now = new Date();
  const dk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const slots = [
    { key: 'morning', label: '早 9 点', sets: 0, targetSets: 20, status: 'pending' },
    { key: 'noon', label: '午 13 点', sets: 0, targetSets: 20, status: 'pending' },
    { key: 'afternoon', label: '下午 17 点', sets: 0, targetSets: 20, status: 'pending' },
    { key: 'evening', label: '晚上 21 点', sets: 0, targetSets: 20, status: 'pending' },
  ];
  return {
    ok: true,
    patientId: pid,
    todayKey: dk,
    currentSlot: 'morning',
    settings: { foot: 'left', action: 'plantar', targetSets: 20, holdSec: 4, includeCircle: true },
    today: { dayIndex: 1, date: dk, isToday: true, doneCount: 0, totalSlots: 4, dayStatus: 'pending', slots },
    days: [{ dayIndex: 1, date: dk, isToday: true, doneCount: 0, totalSlots: 4, dayStatus: 'pending', slots }],
  };
}

async function saveAnkleCheckin(payload) {
  const pid = (payload && payload.patientId) || getPatientId();
  const cacheKey = `aawlab_ankle_${pid}`;
  try {
    const res = await request('POST', '/api/ankle/checkin', { ...payload, patientId: pid });
    if (res && res.ok) {
      wx.setStorageSync(cacheKey, res);
      return res;
    }
  } catch (e) {}
  return fetchAnkleCheckin(pid);
}

async function wxLogin() {
  return new Promise((resolve) => {
    wx.login({
      success: async (loginRes) => {
        if (!loginRes || !loginRes.code) {
          resolve({ ok: false, error: '未获取到微信登录凭证' });
          return;
        }
        try {
          const res = await request('POST', '/api/wx/login', { code: loginRes.code });
          if (res && res.ok && res.patientId) {
            setPatientId(res.patientId);
            if (res.config) wx.setStorageSync(STORAGE_KEYS.CONFIG, res.config);
            if (res.patient && res.patient.id) {
              const cur = getLocalProfile() || {};
              setLocalProfile({
                ...cur,
                id: res.patient.id,
                name: cur.name || res.patient.name,
                ward: cur.ward !== undefined ? cur.ward : (res.patient.ward || ''),
                nickName: cur.nickName || res.patient.nickName,
                avatarUrl: cur.avatarUrl || res.patient.avatarUrl,
                openid: res.openid || cur.openid || '',
              });
            }
            resolve(res);
            return;
          }
          resolve({ ok: false, error: (res && res.error) || '登录失败' });
        } catch (err) {
          resolve({ ok: false, error: err.message || '网络异常' });
        }
      },
      fail: (err) => resolve({ ok: false, error: (err && err.errMsg) || 'wx.login 失败' }),
    });
  });
}

module.exports = {
  DEFAULT_API_BASE,
  FALLBACK_CONFIG,
  getApiBase,
  setApiBase,
  getPatientId,
  setPatientId,
  clearPatientSession,
  wxLogin,
  getLocalProfile,
  getEffortHabit,
  saveEffortHabit,
  fitHistory,
  sameFit,
  setLocalProfile,
  getCachedConfig,
  fetchConfig,
  saveConfig,
  registerPatient,
  reportAlert,
  reportSession,
  fetchAlerts,
  fetchSessions,
  fetchComplianceSummary,
  fetchDictionaries,
  fetchBattleRank,
  battleMatch,
  battleCreateRoom,
  battleJoinRoom,
  battleSync,
  battleFinish,
  fetchAnkleCheckin,
  saveAnkleCheckin,
};
