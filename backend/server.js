'use strict';

const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const db = require('./db');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'store.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const WX_APPID = String(process.env.WX_APPID || '').trim();
const WX_SECRET = String(process.env.WX_SECRET || '').trim();

function fetchWxSession(code) {
  return new Promise((resolve, reject) => {
    const qs = new URLSearchParams({
      appid: WX_APPID,
      secret: WX_SECRET,
      js_code: code,
      grant_type: 'authorization_code',
    });
    const req = https.get(`https://api.weixin.qq.com/sns/jscode2session?${qs.toString()}`, { timeout: 6000 }, (resp) => {
      let raw = '';
      resp.on('data', (chunk) => { raw += chunk; });
      resp.on('end', () => {
        try {
          resolve(JSON.parse(raw));
        } catch (e) {
          reject(new Error('微信接口返回格式异常'));
        }
      });
    });
    req.on('error', (err) => reject(err));
    req.on('timeout', () => { req.destroy(); reject(new Error('微信接口请求超时')); });
  });
}

const PRESETS = {
  early_wakeup: {
    id: 'early_wakeup',
    name: '术后早期 · 轻柔唤醒',
    stage: '术后 1–3 周',
    desc: '低负荷平稳等长收缩，严防伤口拉扯与代偿发力',
    recommendedGame: 'cruise',
    targetMinMv: 20,
    releaseThresholdMv: 12,
    warningThresholdMv: 140,
    dangerThresholdMv: 190,
    maxDisplayMv: 260,
    workSec: 3,
    restSec: 5,
    sessionGoalSec: 90,
    sustainDurationMs: 250,
    cooldownMs: 2500,
    autoPauseOnDanger: true,
    alertAudio: true,
    alertVibrate: true,
    notch50Hz: true,
    difficultyRampEnabled: false,
    difficultyMaxScale: 1.2,
    difficultyRampSec: 120,
    battleEnabled: false,
  },
  mid_endurance: {
    id: 'mid_endurance',
    name: '术后中期 · 慢肌耐力',
    stage: '术后 3–6 周',
    desc: '延长目标区保持时间，重建 I 型慢肌抗疲劳能力',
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
  },
  late_power: {
    id: 'late_power',
    name: '术后后期 · 快肌反应',
    stage: '术后 6 周以上',
    desc: '快速募集与迅速放松切换，提升 II 型快肌爆发反应',
    recommendedGame: 'dino',
    targetMinMv: 45,
    releaseThresholdMv: 26,
    warningThresholdMv: 230,
    dangerThresholdMv: 310,
    maxDisplayMv: 400,
    workSec: 2,
    restSec: 4,
    sessionGoalSec: 120,
    sustainDurationMs: 300,
    cooldownMs: 2200,
    autoPauseOnDanger: false,
    alertAudio: true,
    alertVibrate: true,
    notch50Hz: true,
    difficultyRampEnabled: true,
    difficultyMaxScale: 2.0,
    difficultyRampSec: 60,
    battleEnabled: true,
  },
};

const DEFAULT_DICTIONARIES = {
  muscles: [
    '足踝肌群 (小腿前侧)',
    '胫骨前肌 (踝关节术后)',
    '股四头肌 (膝关节术后)',
    '前臂屈腕肌群 (腕部术后)',
    '肩袖与三角肌 (肩部术后)',
    '手部抓握肌群 (手外术后)',
    '腰背核心肌群',
  ],
  stages: [
    { id: 'early_wakeup', short: '术后早期', stage: '术后早期 1–3 周', desc: '1–3 周 · 低负荷唤醒', presetId: 'early_wakeup' },
    { id: 'mid_endurance', short: '术后中期', stage: '术后中期 3–6 周', desc: '3–6 周 · 慢肌耐力', presetId: 'mid_endurance' },
    { id: 'late_power', short: '术后后期', stage: '术后后期 6 周以上', desc: '6 周以上 · 快肌反应', presetId: 'late_power' },
  ],
};

const DEFAULT_ENABLED_GAMES = {
  raiden: true,
  dino: true,
  cruise: true,
  inflate: true,
  slice: true,
};

const DEFAULT_GAME_PARAMS = {
  initialLives: 5,
  baseSpeedScale: 1.0,
  bombEnabled: true,
  showGuideOnStart: true,
  raidenBossSec: 18,
  sliceBombRate: 16,
};

const DEFAULT_BEAT_PARAMS = {
  defaultSpeed: 0.8,
  defaultBgm: 'calm',
  perfectWindowMs: 250,
  greatWindowMs: 500,
  star1Pct: 30,
  star2Pct: 62,
  star3Pct: 88,
  feverCombo: 30,
};

const DEFAULT_CHECKIN_SLOTS = [9, 13, 17, 21];

const LEGACY_SLOT_KEYS = {
  9: 'morning',
  13: 'noon',
  17: 'afternoon',
  21: 'evening',
};

function sanitizeCheckinSlots(raw, fallback = DEFAULT_CHECKIN_SLOTS) {
  const src = Array.isArray(raw) ? raw : fallback;
  const set = new Set();
  for (const item of src) {
    const rawHour = typeof item === 'object' && item !== null ? item.hour : item;
    const h = Number(rawHour);
    if (Number.isFinite(h)) {
      set.add(Math.max(0, Math.min(23, Math.round(h))));
    }
  }
  const sorted = Array.from(set).sort((a, b) => a - b).slice(0, 6);
  return sorted.length ? sorted : [...DEFAULT_CHECKIN_SLOTS];
}

function buildCheckinSlotDefs(hours) {
  const list = sanitizeCheckinSlots(hours);
  return list.map((h) => ({
    key: LEGACY_SLOT_KEYS[h] || ('h' + String(h).padStart(2, '0')),
    label: String(h).padStart(2, '0') + ':00',
    hour: h,
  }));
}

const DEFAULT_CONFIG = {
  patientId: 'default',
  deviceId: 'default',
  presetId: 'mid_endurance',
  label: '全局默认安全康复方案',
  unit: 'mV',
  recommendedGame: 'cruise',
  targetMinMv: 70,
  releaseThresholdMv: 45,
  warningThresholdMv: 180,
  dangerThresholdMv: 260,
  redlineEnabled: true,
  lowerBoundPct: 70,
  upperBoundPct: 130,
  calibrationReps: 3,
  defaultAction: 'plantar',
  targetReps: 20,
  holdSec: 5,
  relaxSec: 4,
  minInRangeRatio: 60,
  relaxBoundPct: 30,
  rampGraceMs: 500,
  inactiveWarnDays: 2,
  checkinSlots: [...DEFAULT_CHECKIN_SLOTS],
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
  blockWhileCharging: false,
  difficultyRampEnabled: true,
  difficultyMaxScale: 1.6,
  difficultyRampSec: 90,
  battleEnabled: true,
  enabledGames: { ...DEFAULT_ENABLED_GAMES },
  gameParams: { ...DEFAULT_GAME_PARAMS },
  beatParams: { ...DEFAULT_BEAT_PARAMS },
  updatedAt: new Date().toISOString(),
};

function buildInitialStore() {
  const now = Date.now();
  const makeCurve = (peak, redline, spike) => {
    const pts = [];
    for (let i = 0; i < 48; i++) {
      const cycle = i % 10;
      let val = cycle < 5 ? peak * (0.78 + 0.22 * Math.sin(cycle)) : 22 + (i % 3) * 5;
      if (spike && i === 23) val = redline + 24;
      pts.push(Math.round(val));
    }
    return pts;
  };

  return {
    schemaVersion: 2,
    configs: {
      default: { ...DEFAULT_CONFIG },
      P001: { ...DEFAULT_CONFIG, ...PRESETS.mid_endurance, patientId: 'P001', label: '林女士 · ACL 术后中期方案', updatedAt: new Date(now - 3600 * 1000).toISOString() },
      P002: { ...DEFAULT_CONFIG, ...PRESETS.early_wakeup, patientId: 'P002', label: '陈先生 · 术后早期唤醒方案', updatedAt: new Date(now - 7200 * 1000).toISOString() },
    },
    patients: [
      {
        id: 'P001',
        name: '林女士',
        muscle: '右腿股四头肌 (VMO)',
        stage: '膝关节 ACL 术后第 4 周',
        presetId: 'mid_endurance',
        createdAt: new Date(now - 5 * 86400000).toISOString(),
      },
      {
        id: 'P002',
        name: '陈先生',
        muscle: '右前臂屈腕肌群',
        stage: '腕部肌腱修复术后第 2 周',
        presetId: 'early_wakeup',
        createdAt: new Date(now - 2 * 86400000).toISOString(),
      },
    ],
    alerts: [
      {
        id: 'alt_demo_1',
        patientId: 'P001',
        patientName: '林女士',
        deviceId: 'AAW-CORE-01',
        deviceName: 'AAWLab sEMG',
        level: 'danger',
        rmsMv: 284.2,
        peakMv: 284.2,
        thresholdMv: 260,
        sustainMs: 420,
        source: 'ble',
        acknowledged: false,
        createdAt: new Date(now - 1800 * 1000).toISOString(),
      },
    ],
    sessions: [
      {
        id: 'ses_demo_1',
        patientId: 'P001',
        patientName: '林女士',
        deviceId: 'AAW-CORE-01',
        gameMode: 'cruise',
        score: 420,
        complianceRate: 86,
        durationSec: 120,
        maxRmsMv: 284.2,
        avgRmsMv: 118.4,
        baselineMv: 18.5,
        alertCount: 1,
        targetMinMv: 70,
        dangerThresholdMv: 260,
        envelopeCurve: makeCurve(150, 260, true),
        source: 'ble',
        createdAt: new Date(now - 1500 * 1000).toISOString(),
      },
      {
        id: 'ses_demo_2',
        patientId: 'P002',
        patientName: '陈先生',
        deviceId: 'AAW-CORE-02',
        gameMode: 'cruise',
        score: 360,
        complianceRate: 92,
        durationSec: 90,
        maxRmsMv: 132.0,
        avgRmsMv: 74.6,
        baselineMv: 14.2,
        alertCount: 0,
        targetMinMv: 45,
        dangerThresholdMv: 190,
        envelopeCurve: makeCurve(105, 190, false),
        source: 'ble',
        createdAt: new Date(now - 5400 * 1000).toISOString(),
      },
    ],
  };
}

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify(buildInitialStore(), null, 2), 'utf8');
    return;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (parsed.schemaVersion !== 2) {
      const fresh = buildInitialStore();
      if (parsed.configs && parsed.configs.default) {
        fresh.configs.default = { ...DEFAULT_CONFIG, ...parsed.configs.default };
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(fresh, null, 2), 'utf8');
    }
  } catch (e) {
    fs.writeFileSync(DB_FILE, JSON.stringify(buildInitialStore(), null, 2), 'utf8');
  }
}

const adminSessions = new Map();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function hashPassword(password, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 32);
  const target = Buffer.from(keyHex, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function sanitizeAdminUser(u) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName || u.username,
    role: u.role || 'operator',
    enabled: u.enabled !== false,
    isDefault: Boolean(u.isDefault || u.username === 'admin'),
    createdAt: u.createdAt || '',
    lastLoginAt: u.lastLoginAt || '',
  };
}

function ensureAdminUsers(store) {
  if (!Array.isArray(store.adminUsers) || store.adminUsers.length === 0) {
    store.adminUsers = [
      {
        id: 'adm_default_admin',
        username: 'admin',
        displayName: '系统管理员',
        role: 'admin',
        enabled: true,
        isDefault: true,
        passwordHash: hashPassword('!Aa123456.'),
        createdAt: new Date().toISOString(),
        lastLoginAt: '',
      },
    ];
    writeStore(store);
  }
  return store;
}

function getAuthSession(req) {
  const auth = String(req.headers.authorization || '').trim();
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  const sess = adminSessions.get(token);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    adminSessions.delete(token);
    return null;
  }
  const store = readStore();
  const user = (store.adminUsers || []).find((u) => u.id === sess.userId && u.enabled !== false);
  if (!user) {
    adminSessions.delete(token);
    return null;
  }
  return { token, user };
}

let memStore = null;

function readStoreFromFile() {
  ensureStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return ensureAdminUsers(parsed);
  } catch (e) {
    return ensureAdminUsers(buildInitialStore());
  }
}

function readStore() {
  if (memStore) return ensureAdminUsers(memStore);
  memStore = readStoreFromFile();
  return memStore;
}

function writeStore(store) {
  memStore = store;
  ensureStore();
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (e) {
    console.warn('[Store] write json backup failed:', e.message);
  }
  if (db.isMysqlEnabled()) {
    db.queueSync(store);
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString('utf8');
      if (body.length > 2 * 1024 * 1024) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeConfig(input, existing = DEFAULT_CONFIG) {
  const num = (v, fb) => Number(v !== undefined ? v : fb);
  const dangerThresholdMv = num(input.dangerThresholdMv, existing.dangerThresholdMv || 260);
  if (!Number.isFinite(dangerThresholdMv) || dangerThresholdMv < 80) {
    throw new Error('红色安全上限 (dangerThresholdMv) 必须 >= 80 mV');
  }
  let targetMinMv = num(input.targetMinMv, existing.targetMinMv || 30);
  if (!Number.isFinite(targetMinMv) || targetMinMv < 5) {
    throw new Error('有效激活下限 (targetMinMv) 必须 >= 5 mV');
  }
  if (targetMinMv >= dangerThresholdMv - 20) {
    targetMinMv = Math.max(5, Math.round(dangerThresholdMv * 0.35));
  }
  const releaseThresholdMv = num(input.releaseThresholdMv, existing.releaseThresholdMv || Math.round(targetMinMv * 0.65));
  let warningThresholdMv = num(input.warningThresholdMv, existing.warningThresholdMv || Math.round(dangerThresholdMv * 0.75));
  if (!Number.isFinite(warningThresholdMv) || warningThresholdMv <= targetMinMv || warningThresholdMv >= dangerThresholdMv) {
    warningThresholdMv = Math.max(targetMinMv + 10, Math.min(dangerThresholdMv - 10, Math.round(dangerThresholdMv * 0.75)));
  }
  let maxDisplayMv = num(input.maxDisplayMv, existing.maxDisplayMv || Math.round(dangerThresholdMv * 1.25));
  if (!Number.isFinite(maxDisplayMv) || maxDisplayMv < dangerThresholdMv) {
    maxDisplayMv = Math.max(Math.round(dangerThresholdMv * 1.25), dangerThresholdMv + 40);
  }
  const workSec = num(input.workSec, existing.workSec || 5);
  const restSec = num(input.restSec, existing.restSec || 5);
  const sessionGoalSec = num(input.sessionGoalSec, existing.sessionGoalSec || 120);
  const sustainDurationMs = num(input.sustainDurationMs, existing.sustainDurationMs);
  const cooldownMs = num(input.cooldownMs, existing.cooldownMs);
  const difficultyMaxScale = num(input.difficultyMaxScale, existing.difficultyMaxScale || 1.6);
  const difficultyRampSec = num(input.difficultyRampSec, existing.difficultyRampSec || 90);

  if (!Number.isFinite(sustainDurationMs) || sustainDurationMs < 0 || sustainDurationMs > 10000) {
    throw new Error('防抖时长需在 0–10000 ms 之间');
  }
  if (!Number.isFinite(cooldownMs) || cooldownMs < 200 || cooldownMs > 60000) {
    throw new Error('告警冷却间隔需在 200–60000 ms 之间');
  }

  const prevGames = { ...DEFAULT_ENABLED_GAMES, ...(existing.enabledGames || {}) };
  const inGames = input.enabledGames && typeof input.enabledGames === 'object' ? input.enabledGames : {};
  const enabledGames = {
    raiden: inGames.raiden !== undefined ? Boolean(inGames.raiden) : Boolean(prevGames.raiden),
    dino: inGames.dino !== undefined ? Boolean(inGames.dino) : Boolean(prevGames.dino),
    cruise: inGames.cruise !== undefined ? Boolean(inGames.cruise) : Boolean(prevGames.cruise),
    inflate: inGames.inflate !== undefined ? Boolean(inGames.inflate) : Boolean(prevGames.inflate),
    slice: inGames.slice !== undefined ? Boolean(inGames.slice) : Boolean(prevGames.slice),
  };

  const prevGp = { ...DEFAULT_GAME_PARAMS, ...(existing.gameParams || {}) };
  const inGp = input.gameParams && typeof input.gameParams === 'object' ? input.gameParams : {};
  const gpNum = (k, fb, min, max, dec = 0) => {
    const raw = Number(inGp[k] !== undefined ? inGp[k] : prevGp[k]);
    const val = Number.isFinite(raw) ? raw : fb;
    const clamped = Math.max(min, Math.min(max, val));
    return dec > 0 ? Math.round(clamped * Math.pow(10, dec)) / Math.pow(10, dec) : Math.round(clamped);
  };
  const gameParams = {
    initialLives: gpNum('initialLives', 5, 1, 5),
    baseSpeedScale: gpNum('baseSpeedScale', 1.0, 0.6, 1.8, 1),
    bombEnabled: inGp.bombEnabled !== undefined ? Boolean(inGp.bombEnabled) : Boolean(prevGp.bombEnabled),
    showGuideOnStart: inGp.showGuideOnStart !== undefined ? Boolean(inGp.showGuideOnStart) : Boolean(prevGp.showGuideOnStart),
    raidenBossSec: gpNum('raidenBossSec', 18, 8, 60),
    sliceBombRate: gpNum('sliceBombRate', 16, 0, 40),
  };

  const clampNum = (v, fb, min, max, dec = 0) => {
    const raw = Number(v !== undefined ? v : fb);
    const val = Number.isFinite(raw) ? raw : fb;
    const c = Math.max(min, Math.min(max, val));
    return dec > 0 ? Math.round(c * Math.pow(10, dec)) / Math.pow(10, dec) : Math.round(c);
  };
  const prevPg = existing.perGame && typeof existing.perGame === 'object' ? existing.perGame : {};
  const inPg = input.perGame && typeof input.perGame === 'object' ? input.perGame : {};
  const makeGameCfg = (id, defaults, extra) => {
    const p = { ...defaults, ...(prevPg[id] || {}) };
    const i = inPg[id] && typeof inPg[id] === 'object' ? inPg[id] : {};
    const out = {
      enabled: i.enabled !== undefined ? Boolean(i.enabled) : Boolean(enabledGames[id]),
      initialLives: clampNum(i.initialLives, p.initialLives, 1, 5),
      baseSpeedScale: clampNum(i.baseSpeedScale, p.baseSpeedScale, 0.6, 1.8, 1),
      rampEnabled: i.rampEnabled !== undefined ? Boolean(i.rampEnabled) : Boolean(p.rampEnabled),
      maxScale: clampNum(i.maxScale, p.maxScale, 1.0, 2.5, 1),
      rampSec: clampNum(i.rampSec, p.rampSec, 15, 300),
      showGuideOnStart: i.showGuideOnStart !== undefined ? Boolean(i.showGuideOnStart) : Boolean(p.showGuideOnStart),
    };
    if (extra) Object.assign(out, extra(i, p));
    enabledGames[id] = out.enabled;
    return out;
  };
  const baseDef = {
    initialLives: gameParams.initialLives,
    baseSpeedScale: gameParams.baseSpeedScale,
    rampEnabled: input.difficultyRampEnabled !== undefined ? Boolean(input.difficultyRampEnabled) : existing.difficultyRampEnabled !== false,
    maxScale: clampNum(difficultyMaxScale, 1.6, 1.0, 2.5, 1),
    rampSec: clampNum(difficultyRampSec, 90, 15, 300),
    showGuideOnStart: gameParams.showGuideOnStart,
  };
  const perGame = {
    raiden: makeGameCfg('raiden', { ...baseDef, bossIntervalSec: gameParams.raidenBossSec, eliteRate: 35 }, (i, p) => ({
      bossIntervalSec: clampNum(i.bossIntervalSec, p.bossIntervalSec, 8, 60),
      eliteRate: clampNum(i.eliteRate, p.eliteRate, 10, 70),
    })),
    dino: makeGameCfg('dino', { ...baseDef, birdRate: 34, hazardDamage: gameParams.bombEnabled }, (i, p) => ({
      birdRate: clampNum(i.birdRate, p.birdRate, 0, 60),
      hazardDamage: i.hazardDamage !== undefined ? Boolean(i.hazardDamage) : Boolean(p.hazardDamage),
    })),
    cruise: makeGameCfg('cruise', { ...baseDef, birdRate: 34, boostRingRate: 28 }, (i, p) => ({
      birdRate: clampNum(i.birdRate, p.birdRate, 0, 60),
      boostRingRate: clampNum(i.boostRingRate, p.boostRingRate, 10, 60),
    })),
    inflate: makeGameCfg('inflate', { ...baseDef, lockSec: 0.9, chestRate: 35 }, (i, p) => ({
      lockSec: clampNum(i.lockSec, p.lockSec, 0.4, 2.0, 1),
      chestRate: clampNum(i.chestRate, p.chestRate, 10, 60),
    })),
    slice: makeGameCfg('slice', { ...baseDef, bombRate: gameParams.sliceBombRate, bombEnabled: gameParams.bombEnabled }, (i, p) => ({
      bombRate: clampNum(i.bombRate, p.bombRate, 0, 40),
      bombEnabled: i.bombEnabled !== undefined ? Boolean(i.bombEnabled) : Boolean(p.bombEnabled),
    })),
  };

  const prevBp = { ...DEFAULT_BEAT_PARAMS, ...(existing.beatParams || {}) };
  const inBp = input.beatParams && typeof input.beatParams === 'object' ? input.beatParams : {};
  const rawSp = Number(inBp.defaultSpeed !== undefined ? inBp.defaultSpeed : prevBp.defaultSpeed);
  const perfectWindowMs = clampNum(inBp.perfectWindowMs, prevBp.perfectWindowMs, 120, 500);
  const greatWindowMs = Math.max(perfectWindowMs + 100, clampNum(inBp.greatWindowMs, prevBp.greatWindowMs, 250, 900));
  const star1Pct = clampNum(inBp.star1Pct, prevBp.star1Pct, 10, 60);
  const star2Pct = Math.max(star1Pct + 10, clampNum(inBp.star2Pct, prevBp.star2Pct, 30, 85));
  const star3Pct = Math.max(star2Pct + 10, clampNum(inBp.star3Pct, prevBp.star3Pct, 50, 100));
  const beatParams = {
    defaultSpeed: [0.8, 1, 1.25].includes(rawSp) ? rawSp : 0.8,
    defaultBgm: ['calm', 'city', 'edm', 'arcade'].includes(inBp.defaultBgm)
      ? inBp.defaultBgm
      : (['calm', 'city', 'edm', 'arcade'].includes(prevBp.defaultBgm) ? prevBp.defaultBgm : 'calm'),
    perfectWindowMs,
    greatWindowMs,
    star1Pct,
    star2Pct,
    star3Pct,
    feverCombo: clampNum(inBp.feverCombo, prevBp.feverCombo, 5, 100),
  };

  const key = String(input.patientId || input.deviceId || existing.patientId || 'default').trim() || 'default';
  return {
    patientId: key,
    deviceId: key,
    presetId: String(input.presetId || existing.presetId || 'custom'),
    label: String(input.label !== undefined ? input.label : existing.label || '康复安全方案').slice(0, 60),
    unit: 'mV',
    recommendedGame: ['cruise', 'raiden', 'dino', 'inflate', 'slice', 'runner'].includes(input.recommendedGame)
      ? input.recommendedGame
      : 'cruise',
    targetMinMv: Math.round(targetMinMv * 10) / 10,
    releaseThresholdMv: Math.max(5, Math.min(targetMinMv, Math.round(releaseThresholdMv * 10) / 10)),
    warningThresholdMv: Math.round(warningThresholdMv * 10) / 10,
    dangerThresholdMv: Math.round(dangerThresholdMv * 10) / 10,
    redlineEnabled: input.redlineEnabled !== undefined ? Boolean(input.redlineEnabled) : (existing.redlineEnabled !== false),
    lowerBoundPct: clampNum(input.lowerBoundPct, existing.lowerBoundPct !== undefined ? existing.lowerBoundPct : 70, 40, 95),
    upperBoundPct: clampNum(input.upperBoundPct, existing.upperBoundPct !== undefined ? existing.upperBoundPct : 130, 105, 200),
    calibrationReps: clampNum(input.calibrationReps, existing.calibrationReps !== undefined ? existing.calibrationReps : 3, 2, 5),
    defaultAction: ['plantar', 'dorsi', 'both'].includes(input.defaultAction)
      ? input.defaultAction
      : (['plantar', 'dorsi', 'both'].includes(existing.defaultAction) ? existing.defaultAction : 'plantar'),
    targetReps: clampNum(input.targetReps, existing.targetReps !== undefined ? existing.targetReps : 20, 5, 50),
    holdSec: clampNum(input.holdSec, existing.holdSec !== undefined ? existing.holdSec : 5, 3, 8),
    relaxSec: clampNum(input.relaxSec, existing.relaxSec !== undefined ? existing.relaxSec : 4, 3, 8),
    minInRangeRatio: clampNum(input.minInRangeRatio, existing.minInRangeRatio !== undefined ? existing.minInRangeRatio : 60, 30, 90),
    relaxBoundPct: clampNum(input.relaxBoundPct, existing.relaxBoundPct !== undefined ? existing.relaxBoundPct : 30, 15, 60),
    rampGraceMs: clampNum(input.rampGraceMs, existing.rampGraceMs !== undefined ? existing.rampGraceMs : 500, 0, 1500),
    inactiveWarnDays: clampNum(input.inactiveWarnDays, existing.inactiveWarnDays !== undefined ? existing.inactiveWarnDays : 2, 1, 14),
    maxDisplayMv: Math.round(maxDisplayMv * 10) / 10,
    workSec: Math.max(1, Math.min(20, Math.round(workSec))),
    restSec: Math.max(1, Math.min(20, Math.round(restSec))),
    sessionGoalSec: Math.max(30, Math.min(900, Math.round(sessionGoalSec))),
    sustainDurationMs: Math.round(sustainDurationMs),
    cooldownMs: Math.round(cooldownMs),
    autoPauseOnDanger: Boolean(
      input.autoPauseOnDanger !== undefined ? input.autoPauseOnDanger : existing.autoPauseOnDanger
    ),
    alertAudio: Boolean(input.alertAudio !== undefined ? input.alertAudio : existing.alertAudio),
    alertVibrate: Boolean(input.alertVibrate !== undefined ? input.alertVibrate : existing.alertVibrate),
    notch50Hz: Boolean(input.notch50Hz !== undefined ? input.notch50Hz : existing.notch50Hz),
    blockWhileCharging: Boolean(
      input.blockWhileCharging !== undefined ? input.blockWhileCharging : existing.blockWhileCharging
    ),
    difficultyRampEnabled: Boolean(
      input.difficultyRampEnabled !== undefined
        ? input.difficultyRampEnabled
        : existing.difficultyRampEnabled !== false
    ),
    difficultyMaxScale: Math.max(1.0, Math.min(2.5, Math.round(difficultyMaxScale * 10) / 10)),
    difficultyRampSec: Math.max(15, Math.min(300, Math.round(difficultyRampSec))),
    battleEnabled: Boolean(input.battleEnabled !== undefined ? input.battleEnabled : existing.battleEnabled !== false),
    enabledGames,
    gameParams,
    beatParams,
    perGame,
    checkinSlots: sanitizeCheckinSlots(
      input.checkinSlots !== undefined ? input.checkinSlots : existing.checkinSlots,
      DEFAULT_CHECKIN_SLOTS
    ),
    updatedAt: new Date().toISOString(),
  };
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

function serveStatic(req, res, pathname) {
  if (pathname === '/h5') {
    const qIdx = (req.url || '').indexOf('?');
    const qs = qIdx >= 0 ? req.url.slice(qIdx) : '';
    res.writeHead(302, { Location: `h5/${qs}`, 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  let filePath = pathname === '/' ? '/index.html' : pathname;
  if (filePath === '/h5/') filePath = '/h5/index.html';
  filePath = path.normalize(filePath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, filePath);
  if (!fullPath.startsWith(PUBLIC_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
}

// =================== Real-Time 1v1 Battle Room State ===================
const battleRooms = new Map();
const BATTLE_DURATION_SEC = 60;

function makeBattlePlayer(playerId, name, avatarUrl, isAi = false, aiTier = 'normal') {
  return {
    playerId,
    name: name || (isAi ? '梅花小医生 AI' : '康复选手'),
    avatarUrl: avatarUrl || '',
    isAi,
    aiTier,
    normPower: 0,
    score: 0,
    combo: 0,
    posNorm: 0.5,
    overheated: false,
    actionTick: 0,
    lastEvent: null,
    updatedAt: Date.now(),
  };
}

function createBattleRoom({ gameMode, isQuickMatch, aiTier }) {
  const roomId = `btl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const code = String(1000 + Math.floor(Math.random() * 9000));
  const room = {
    roomId,
    code,
    gameMode,
    isQuickMatch: Boolean(isQuickMatch),
    aiTier: aiTier || 'normal',
    phase: 'waiting',
    durationSec: BATTLE_DURATION_SEC,
    createdAt: Date.now(),
    startedAt: 0,
    lastStepAt: Date.now(),
    lastActiveAt: Date.now(),
    ropePos: 0, // -100 (P2 win) to +100 (P1 win)
    players: [],
  };
  battleRooms.set(roomId, room);
  return room;
}

function stepBattleRoom(room, now) {
  if (room.phase !== 'playing' || !room.startedAt) return;
  const dt = Math.min(1.0, Math.max(0.05, (now - room.lastStepAt) / 1000));
  room.lastStepAt = now;
  const elapsedSec = (now - room.startedAt) / 1000;
  const frenzyMult = elapsedSec >= room.durationSec - 15 ? 2.0 : 1.0;

  // Smart dynamic rubber-band AI for Tug-of-War (avoids mindless overheat & adapts to player lead)
  for (const p of room.players) {
    if (!p.isAi) continue;
    const human = room.players.find((x) => !x.isAi);
    const baseSkill = p.aiTier === 'hard' ? 0.74 : (p.aiTier === 'easy' ? 0.44 : 0.60);
    if (room.gameMode === 'tug') {
      const behind = human ? Math.max(-1, Math.min(1, room.ropePos / 60)) : 0; // >0 means AI is behind
      const adaptive = Math.max(0.28, Math.min(0.92, baseSkill + behind * 0.22 + 0.12 * Math.sin(elapsedSec * 1.4)));
      // AI occasionally pushes too hard only on easy/normal when way behind
      p.overheated = (p.aiTier !== 'hard') && behind > 0.55 && Math.sin(elapsedSec * 0.9) > 0.92;
      p.normPower = p.overheated ? 0 : adaptive;
      if (!p.overheated) {
        p.score = Math.round(p.score + dt * (8 + p.normPower * 14) * frenzyMult);
      }
    }
    p.updatedAt = now;
  }

  // Update Tug-of-War rope physics (-100..+100)
  if (room.gameMode === 'tug' && room.players.length === 2) {
    const p1 = room.players[0];
    const p2 = room.players[1];
    const f1 = p1.overheated ? -0.25 : p1.normPower;
    const f2 = p2.overheated ? -0.25 : p2.normPower;
    room.ropePos = Math.max(-100, Math.min(100, room.ropePos + (f1 - f2) * 26 * frenzyMult * dt));
    if (Math.abs(room.ropePos) >= 99.5) {
      room.phase = 'finished';
    }
  }

  if (elapsedSec >= room.durationSec) {
    room.phase = 'finished';
  }
}

function serializeBattleRoom(room, viewerId) {
  const meIdx = room.players.findIndex((p) => p.playerId === viewerId);
  const me = meIdx >= 0 ? room.players[meIdx] : room.players[0] || null;
  const opp = room.players.find((p) => p !== me) || null;
  const elapsedSec = room.startedAt ? Math.max(0, (Date.now() - room.startedAt) / 1000) : 0;
  const remainSec = Math.max(0, Math.ceil(room.durationSec - elapsedSec));
  // Normalize ropePos from viewer's perspective (+100 = viewer winning)
  const viewerRopePos = meIdx === 1 ? -room.ropePos : room.ropePos;
  return {
    roomId: room.roomId,
    code: room.code,
    gameMode: room.gameMode,
    phase: room.phase,
    remainSec,
    frenzy: room.phase === 'playing' && remainSec <= 15,
    ropePos: Math.round(viewerRopePos * 10) / 10,
    me,
    opponent: opp,
  };
}

function cleanupBattleRooms() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [id, rm] of battleRooms.entries()) {
    if (rm.lastActiveAt < cutoff) battleRooms.delete(id);
  }
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = urlObj;

  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'aawlab-rehab-backend',
        storage: db.isMysqlEnabled() ? 'mysql' : 'json',
        time: new Date().toISOString(),
      });
    }

    // ==================== Admin Auth & User Management ====================
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (!username || !password) {
        return sendJson(res, 400, { ok: false, error: '请输入账号和密码' });
      }
      const store = readStore();
      const user = (store.adminUsers || []).find((u) => u.username.toLowerCase() === username.toLowerCase());
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { ok: false, error: '账号或密码错误' });
      }
      if (user.enabled === false) {
        return sendJson(res, 403, { ok: false, error: '该账号已被停用，请联系管理员' });
      }
      user.lastLoginAt = new Date().toISOString();
      writeStore(store);
      const token = crypto.randomBytes(24).toString('hex');
      adminSessions.set(token, { userId: user.id, expiresAt: Date.now() + SESSION_TTL_MS });
      return sendJson(res, 200, { ok: true, token, user: sanitizeAdminUser(user) });
    }

    if (pathname === '/api/auth/me' && req.method === 'GET') {
      const sess = getAuthSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: '未登录或登录已过期' });
      return sendJson(res, 200, { ok: true, user: sanitizeAdminUser(sess.user) });
    }

    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      const sess = getAuthSession(req);
      if (sess) adminSessions.delete(sess.token);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/auth/change-password' && req.method === 'POST') {
      const sess = getAuthSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const body = await readJsonBody(req);
      const oldPassword = String(body.oldPassword || '');
      const newPassword = String(body.newPassword || '');
      if (newPassword.length < 6) {
        return sendJson(res, 400, { ok: false, error: '新密码长度不能少于 6 位' });
      }
      const store = readStore();
      const target = store.adminUsers.find((u) => u.id === sess.user.id);
      if (!target || !verifyPassword(oldPassword, target.passwordHash)) {
        return sendJson(res, 400, { ok: false, error: '当前密码不正确' });
      }
      target.passwordHash = hashPassword(newPassword);
      writeStore(store);
      return sendJson(res, 200, { ok: true });
    }

    if (pathname === '/api/admin-users' && req.method === 'GET') {
      const sess = getAuthSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const store = readStore();
      return sendJson(res, 200, { ok: true, users: (store.adminUsers || []).map(sanitizeAdminUser) });
    }

    if (pathname === '/api/admin-users' && req.method === 'POST') {
      const sess = getAuthSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const displayName = String(body.displayName || username).trim().slice(0, 30);
      const role = body.role === 'admin' ? 'admin' : 'operator';
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
        return sendJson(res, 400, { ok: false, error: '账号需为 3-32 位字母、数字或下划线' });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { ok: false, error: '密码长度不能少于 6 位' });
      }
      const store = readStore();
      if (store.adminUsers.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
        return sendJson(res, 409, { ok: false, error: '该账号名已存在' });
      }
      const item = {
        id: 'adm_' + crypto.randomBytes(6).toString('hex'),
        username,
        displayName: displayName || username,
        role,
        enabled: body.enabled !== false,
        isDefault: false,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
        lastLoginAt: '',
      };
      store.adminUsers.push(item);
      writeStore(store);
      return sendJson(res, 201, { ok: true, user: sanitizeAdminUser(item) });
    }

    if (pathname.startsWith('/api/admin-users/') && req.method === 'PUT') {
      const sess = getAuthSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const uid = decodeURIComponent(pathname.slice('/api/admin-users/'.length));
      const body = await readJsonBody(req);
      const store = readStore();
      const target = store.adminUsers.find((u) => u.id === uid);
      if (!target) return sendJson(res, 404, { ok: false, error: '账号不存在' });
      if (body.displayName !== undefined) {
        target.displayName = String(body.displayName || target.username).trim().slice(0, 30);
      }
      if (body.role !== undefined && !target.isDefault) {
        target.role = body.role === 'admin' ? 'admin' : 'operator';
      }
      if (body.enabled !== undefined) {
        if (target.isDefault && body.enabled === false) {
          return sendJson(res, 400, { ok: false, error: '默认超级管理员账号不可停用' });
        }
        target.enabled = Boolean(body.enabled);
      }
      if (body.password) {
        if (String(body.password).length < 6) {
          return sendJson(res, 400, { ok: false, error: '重置密码长度不能少于 6 位' });
        }
        target.passwordHash = hashPassword(body.password);
      }
      writeStore(store);
      return sendJson(res, 200, { ok: true, user: sanitizeAdminUser(target) });
    }

    if (pathname.startsWith('/api/admin-users/') && req.method === 'DELETE') {
      const sess = getAuthSession(req);
      if (!sess) return sendJson(res, 401, { ok: false, error: '请先登录' });
      const uid = decodeURIComponent(pathname.slice('/api/admin-users/'.length));
      const store = readStore();
      const idx = store.adminUsers.findIndex((u) => u.id === uid);
      if (idx < 0) return sendJson(res, 404, { ok: false, error: '账号不存在' });
      if (store.adminUsers[idx].isDefault || store.adminUsers[idx].username === 'admin') {
        return sendJson(res, 400, { ok: false, error: '默认超级管理员账号不可删除' });
      }
      if (store.adminUsers[idx].id === sess.user.id) {
        return sendJson(res, 400, { ok: false, error: '不能删除当前正在登录的账号' });
      }
      store.adminUsers.splice(idx, 1);
      writeStore(store);
      return sendJson(res, 200, { ok: true });
    }

    const VALID_MAX_RMS_MV = 900;
    const VALID_MIN_DURATION_SEC = 5;
    const isValidSession = (s) =>
      Number(s.durationSec || 0) >= VALID_MIN_DURATION_SEC &&
      Number(s.maxRmsMv || 0) > 0 &&
      Number(s.maxRmsMv || 0) < VALID_MAX_RMS_MV;

    const toCnDateStr = (isoOrMs) => {
      const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs || '');
      if (!Number.isFinite(ms)) return '';
      return new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);
    };
    const allocatePatientId = (store) => {
      let idx = (store.patients || []).length + 1;
      let nextId = `P${String(idx).padStart(3, '0')}`;
      while ((store.patients || []).some((p) => p.id === nextId)) {
        idx += 1;
        nextId = `P${String(idx).padStart(3, '0')}`;
      }
      return nextId;
    };

    // Overview KPIs for Admin Dashboard (filters out invalid/air-noise empty sessions, aligned to UTC+8 Beijing date)
    if (pathname === '/api/overview' && req.method === 'GET') {
      const store = readStore();
      const validSessions = store.sessions.filter(isValidSession);
      const todayPrefix = toCnDateStr(Date.now());
      const todaySessions = validSessions.filter((s) => toCnDateStr(s.createdAt) === todayPrefix).length;
      const avgCompliance = validSessions.length
        ? Math.round(validSessions.reduce((sum, s) => sum + Number(s.complianceRate || 0), 0) / validSessions.length)
        : 0;
      const unackAlerts = store.alerts.filter((a) => !a.acknowledged).length;

      // 7-day trend (UTC+8 Beijing date)
      const dailyTrend = [];
      for (let d = 6; d >= 0; d--) {
        const key = toCnDateStr(Date.now() - d * 86400000);
        const daySessions = validSessions.filter((s) => toCnDateStr(s.createdAt) === key);
        const dayAlerts = store.alerts.filter((a) => toCnDateStr(a.createdAt) === key);
        dailyTrend.push({
          date: key.slice(5),
          sessions: daySessions.length,
          alerts: dayAlerts.length,
          avgCompliance: daySessions.length
            ? Math.round(daySessions.reduce((a, b) => a + Number(b.complianceRate || 0), 0) / daySessions.length)
            : 0,
        });
      }

      return sendJson(res, 200, {
        ok: true,
        metrics: {
          patientCount: store.patients.length,
          totalSessions: store.sessions.length,
          todaySessions,
          avgCompliance,
          unackAlerts,
          totalAlerts: store.alerts.length,
        },
        dailyTrend,
        presets: Object.values(PRESETS),
      });
    }

    // Presets
    if (pathname === '/api/presets' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, presets: Object.values(PRESETS) });
    }

    // Dictionaries: Rehabilitation Muscles & Post-op Stages (Admin Maintained)
    if (pathname === '/api/dictionaries' && req.method === 'GET') {
      const store = readStore();
      const dict = store.dictionaries || {};
      const muscles = Array.isArray(dict.muscles) && dict.muscles.length ? dict.muscles : DEFAULT_DICTIONARIES.muscles;
      const stages = Array.isArray(dict.stages) && dict.stages.length ? dict.stages : DEFAULT_DICTIONARIES.stages;
      return sendJson(res, 200, { ok: true, muscles, stages });
    }

    if (pathname === '/api/dictionaries' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const store = readStore();
      const muscles = Array.isArray(body.muscles)
        ? body.muscles.map((s) => String(s || '').trim().slice(0, 40)).filter(Boolean)
        : DEFAULT_DICTIONARIES.muscles;
      if (!muscles.length) throw new Error('至少保留 1 个康复部位选项');

      const stages = Array.isArray(body.stages)
        ? body.stages
            .map((st, idx) => {
              const short = String(st.short || st.name || '').trim().slice(0, 12);
              if (!short) return null;
              const presetId = PRESETS[st.presetId] ? st.presetId : (PRESETS[st.id] ? st.id : 'mid_endurance');
              const desc = String(st.desc || '').trim().slice(0, 30);
              const stage = String(st.stage || `${short} ${desc}`).trim().slice(0, 40);
              const id = String(st.id || `stage_${idx + 1}`).trim().slice(0, 32);
              return { id, short, stage, desc, presetId };
            })
            .filter(Boolean)
        : DEFAULT_DICTIONARIES.stages;
      if (!stages.length) throw new Error('至少保留 1 个术后阶段选项');

      store.dictionaries = { muscles, stages, updatedAt: new Date().toISOString() };
      writeStore(store);
      return sendJson(res, 200, { ok: true, muscles, stages });
    }

    // Patients CRUD
    if (pathname === '/api/patients' && req.method === 'GET') {
      const store = readStore();
      const list = store.patients.map((p) => {
        const pSessions = store.sessions.filter((s) => s.patientId === p.id);
        const pAlerts = store.alerts.filter((a) => a.patientId === p.id);
        const cfg = store.configs[p.id] || store.configs.default;
        return {
          ...p,
          sessionCount: pSessions.length,
          alertCount: pAlerts.length,
          avgCompliance: pSessions.length
            ? Math.round(pSessions.reduce((a, b) => a + Number(b.complianceRate || 0), 0) / pSessions.length)
            : 0,
          lastSessionAt: pSessions[0] ? pSessions[0].createdAt : null,
          dangerThresholdMv: cfg.dangerThresholdMv,
          targetMinMv: cfg.targetMinMv,
        };
      });
      return sendJson(res, 200, { ok: true, patients: list });
    }

    if (pathname === '/api/patients' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const store = readStore();
      const id = String(body.id || allocatePatientId(store)).trim().toUpperCase();
      if (!body.name || !String(body.name).trim()) throw new Error('请填写患者姓名或昵称');
      if (store.patients.some((p) => p.id === id)) throw new Error(`患者编号 ${id} 已存在`);

      const preset = PRESETS[body.presetId] || PRESETS.mid_endurance;
      const patient = {
        id,
        name: String(body.name).trim().slice(0, 30),
        ward: String(body.ward || '').trim().slice(0, 40),
        muscle: String(body.muscle || '足踝肌群 (小腿前侧)').trim().slice(0, 40),
        stage: String(body.stage || preset.stage).trim().slice(0, 40),
        presetId: preset.id,
        createdAt: new Date().toISOString(),
      };
      store.patients.unshift(patient);
      store.configs[id] = sanitizeConfig(
        { ...preset, patientId: id, label: `${patient.name} · ${preset.name}` },
        DEFAULT_CONFIG
      );
      writeStore(store);
      return sendJson(res, 201, { ok: true, patient, config: store.configs[id] });
    }

    const editPatientMatch = pathname.match(/^\/api\/patients\/([^/]+)$/);
    if (editPatientMatch && req.method === 'PUT') {
      const pid = decodeURIComponent(editPatientMatch[1]).trim();
      const body = await readJsonBody(req);
      const store = readStore();
      const patient = store.patients.find((p) => p.id === pid);
      if (!patient) return sendJson(res, 404, { ok: false, error: '未找到该患者档案' });
      if (body.name !== undefined) {
        const nextName = String(body.name || '').trim().slice(0, 30);
        if (!nextName) return sendJson(res, 400, { ok: false, error: '患者姓名不能为空' });
        patient.name = nextName;
      }
      if (body.muscle !== undefined) {
        patient.muscle = String(body.muscle || '').trim().slice(0, 40) || '足踝肌群';
      }
      if (body.stage !== undefined) {
        patient.stage = String(body.stage || '').trim().slice(0, 40);
      }
      writeStore(store);
      return sendJson(res, 200, { ok: true, patient });
    }

    // WeChat Mini Program silent login (jscode2session -> unique patientId by openid)
    if (pathname === '/api/wx/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim();
      if (!code) throw new Error('缺少微信登录凭证 code');
      if (!WX_APPID || !WX_SECRET) {
        return sendJson(res, 503, { ok: false, error: '服务端未配置 WX_APPID / WX_SECRET' });
      }
      const wxRes = await fetchWxSession(code);
      if (!wxRes || !wxRes.openid || wxRes.errcode) {
        return sendJson(res, 400, {
          ok: false,
          error: (wxRes && wxRes.errmsg) || '微信登录失败',
          errcode: (wxRes && wxRes.errcode) || -1,
        });
      }
      const openid = String(wxRes.openid);
      const store = readStore();
      let patient = store.patients.find((p) => p.wxOpenId === openid);
      let isNew = false;
      if (!patient) {
        isNew = true;
        const newId = allocatePatientId(store);
        const preset = PRESETS.mid_endurance;
        const tail = openid.slice(-4).toUpperCase();
        patient = {
          id: newId,
          name: `微信用户_${tail}`,
          ward: '',
          nickName: `微信用户_${tail}`,
          avatarUrl: '',
          wxOpenId: openid,
          muscle: '足踝肌群 (小腿前侧)',
          stage: preset.stage,
          presetId: preset.id,
          createdAt: new Date().toISOString(),
        };
        store.patients.unshift(patient);
        store.configs[newId] = sanitizeConfig(
          { ...preset, patientId: newId, label: `${patient.name} · ${preset.name}` },
          DEFAULT_CONFIG
        );
        writeStore(store);
      } else {
        patient.lastLoginAt = new Date().toISOString();
        writeStore(store);
      }
      const rawCfg = store.configs[patient.id] || store.configs.default || DEFAULT_CONFIG;
      return sendJson(res, 200, {
        ok: true,
        isNew,
        openid,
        patientId: patient.id,
        patient: {
          id: patient.id,
          name: patient.name,
          ward: patient.ward || '',
          nickName: patient.nickName || patient.name,
          avatarUrl: patient.avatarUrl || '',
          muscle: patient.muscle || '',
          stage: patient.stage || '',
          presetId: patient.presetId || 'mid_endurance',
        },
        config: { ...DEFAULT_CONFIG, ...rawCfg, patientId: patient.id },
      });
    }

    // Patient self-registration / WeChat profile binding from Mini Program
    if (pathname === '/api/patients/register' && req.method === 'POST') {
      const body = await readJsonBody(req);
      if (!body.agreedPrivacy) {
        throw new Error('请先阅读并勾选同意用户隐私保护指引');
      }
      const store = readStore();
      const displayName = String(body.realName || body.nickName || '').trim().slice(0, 30);
      if (!displayName) throw new Error('请填写姓名或微信昵称');

      const preset = PRESETS[body.presetId] || PRESETS.mid_endurance;
      let existing = null;
      if (body.patientId && body.patientId !== 'default') {
        existing = store.patients.find((p) => p.id === String(body.patientId).trim().toUpperCase());
      }

      if (existing) {
        existing.name = displayName;
        if (body.ward !== undefined) existing.ward = String(body.ward || '').trim().slice(0, 40);
        existing.nickName = String(body.nickName || existing.nickName || '').slice(0, 30);
        existing.avatarUrl = String(body.avatarUrl || existing.avatarUrl || '').slice(0, 500);
        existing.muscle = String(body.muscle || existing.muscle || '足踝肌群 (小腿前侧)').slice(0, 40);
        if (body.stage && !existing.stage) {
          existing.stage = String(body.stage).slice(0, 40);
        }
        if (body.presetId && PRESETS[body.presetId] && !existing.presetId) {
          existing.presetId = PRESETS[body.presetId].id;
        }
        existing.updatedAt = new Date().toISOString();
        if (!store.configs[existing.id]) {
          store.configs[existing.id] = sanitizeConfig(
            { ...preset, patientId: existing.id, label: `${existing.name} · ${preset.name}` },
            DEFAULT_CONFIG
          );
        }
        writeStore(store);
        return sendJson(res, 200, { ok: true, patient: existing, config: store.configs[existing.id] });
      }

      const newId = allocatePatientId(store);
      const patient = {
        id: newId,
        name: displayName,
        ward: String(body.ward || '').trim().slice(0, 40),
        nickName: String(body.nickName || displayName).slice(0, 30),
        avatarUrl: String(body.avatarUrl || '').slice(0, 500),
        wxCode: String(body.wxCode || '').slice(0, 64),
        muscle: String(body.muscle || '目标康复肌群').trim().slice(0, 40),
        stage: String(body.stage || preset.stage).trim().slice(0, 40),
        presetId: preset.id,
        createdAt: new Date().toISOString(),
      };
      store.patients.unshift(patient);
      store.configs[newId] = sanitizeConfig(
        { ...preset, patientId: newId, label: `${patient.name} · ${preset.name}` },
        DEFAULT_CONFIG
      );
      writeStore(store);
      return sendJson(res, 201, { ok: true, patient, config: store.configs[newId] });
    }

    // Config GET / PUT (supports ?patientId=P001 or ?deviceId=default)
    if (pathname === '/api/config' && req.method === 'GET') {
      const store = readStore();
      const key = searchParams.get('patientId') || searchParams.get('deviceId') || 'default';
      const rawCfg = store.configs[key] || store.configs.default || DEFAULT_CONFIG;
      const config = {
        ...DEFAULT_CONFIG,
        ...rawCfg,
        enabledGames: { ...DEFAULT_ENABLED_GAMES, ...(rawCfg.enabledGames || {}) },
        gameParams: { ...DEFAULT_GAME_PARAMS, ...(rawCfg.gameParams || {}) },
        beatParams: { ...DEFAULT_BEAT_PARAMS, ...(rawCfg.beatParams || {}) },
      };
      const patient = store.patients.find((p) => p.id === key) || null;
      return sendJson(res, 200, {
        ok: true,
        config,
        patient,
        allKeys: Object.keys(store.configs),
      });
    }

    if (pathname === '/api/config' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      const store = readStore();
      const key = String(body.patientId || body.deviceId || 'default').trim() || 'default';
      const existing = store.configs[key] || store.configs.default || DEFAULT_CONFIG;
      const updated = sanitizeConfig({ ...body, patientId: key }, existing);
      store.configs[key] = updated;
      const patient = store.patients.find((p) => p.id === key);
      if (patient && body.presetId) patient.presetId = body.presetId;
      writeStore(store);
      return sendJson(res, 200, { ok: true, config: updated });
    }

    // Alerts GET / POST / DELETE / ACK (supports server-side pagination: ?page=1&pageSize=10)
    if (pathname === '/api/alerts' && req.method === 'GET') {
      const store = readStore();
      const patientId = searchParams.get('patientId');
      let list = store.alerts;
      if (patientId && patientId !== 'all') {
        list = list.filter((a) => a.patientId === patientId);
      }
      const total = list.length;
      const hasPage = searchParams.has('page');
      const pageSize = Math.max(1, Math.min(Number(searchParams.get('pageSize') || searchParams.get('limit') || (hasPage ? 10 : 100)), 500));
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const page = hasPage ? Math.max(1, Math.min(Number(searchParams.get('page') || 1), totalPages)) : 1;
      const offset = (page - 1) * pageSize;
      const sliced = list.slice(offset, offset + pageSize);
      const maxPeakMv = list.reduce((m, item) => Math.max(m, Number(item.peakMv || 0)), 0);
      return sendJson(res, 200, {
        ok: true,
        total,
        page,
        pageSize,
        totalPages,
        unackCount: list.filter((a) => !a.acknowledged).length,
        maxPeakMv: Math.round(maxPeakMv * 10) / 10,
        alerts: sliced,
      });
    }

    if (pathname === '/api/alerts' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const rmsMv = Number(body.rmsMv || 0);
      const peakMv = Number(body.peakMv || rmsMv || 0);
      // 与小程序一致：过滤掉空气悬空/饱和尖峰（<=0 或 >=900 mV）的无效告警
      if (!Number.isFinite(peakMv) || peakMv <= 0 || peakMv >= VALID_MAX_RMS_MV || rmsMv >= VALID_MAX_RMS_MV) {
        return sendJson(res, 200, { ok: true, ignored: true, reason: 'invalid_signal' });
      }
      const store = readStore();
      const pid = String(body.patientId || 'default');
      const patient = store.patients.find((p) => p.id === pid);
      const record = {
        id: `alt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        patientId: pid,
        patientName: String(body.patientName || (patient ? patient.name : '未绑定患者')),
        deviceId: String(body.deviceId || 'default'),
        deviceName: String(body.deviceName || 'AAWLab sEMG'),
        level: body.level === 'warning' ? 'warning' : 'danger',
        rmsMv: Number(body.rmsMv || 0),
        peakMv: Number(body.peakMv || body.rmsMv || 0),
        thresholdMv: Number(body.thresholdMv || 0),
        sustainMs: Number(body.sustainMs || 0),
        source: body.source === 'simulator' ? 'simulator' : 'ble',
        acknowledged: false,
        createdAt: body.createdAt || new Date().toISOString(),
      };
      store.alerts.unshift(record);
      if (store.alerts.length > 1000) store.alerts.length = 1000;
      writeStore(store);
      return sendJson(res, 201, { ok: true, alert: record });
    }

    if (pathname.startsWith('/api/alerts/') && pathname.endsWith('/ack') && req.method === 'PUT') {
      const alertId = pathname.split('/')[3];
      const store = readStore();
      const item = store.alerts.find((a) => a.id === alertId);
      if (!item) return sendJson(res, 404, { ok: false, error: 'Alert not found' });
      item.acknowledged = true;
      item.ackedAt = new Date().toISOString();
      item.ackAt = item.ackedAt;
      writeStore(store);
      return sendJson(res, 200, { ok: true, alert: item });
    }

    if (pathname === '/api/alerts' && req.method === 'DELETE') {
      const store = readStore();
      store.alerts = [];
      writeStore(store);
      return sendJson(res, 200, { ok: true });
    }

    // Sessions GET / POST / Export CSV
    const GAME_NAMES = {
      ankle_keep: '足踝训练 · 锻炼模式',
      ankle_beat: '足踝训练 · 节奏模式',
      raiden: '雷电战机',
      dino: '快跑小恐龙',
      cruise: '晴空热气球',
      inflate: '活力投篮王',
      slice: '极速切水果',
      tug: '双人能量拔河',
      runner: '快跑小恐龙',
    };

    const rebuildComplianceSummary = (store, pid) => {
      if (!store.complianceSummary || typeof store.complianceSummary !== 'object') {
        store.complianceSummary = {};
      }
      const list = store.sessions.filter((s) =>
        (!pid || pid === 'all' || s.patientId === pid) && isValidSession(s)
      );
      const alertList = store.alerts.filter((a) => !pid || pid === 'all' || a.patientId === pid);
      const byGameMap = {};
      let sumComp = 0;
      let totalDurationSec = 0;
      let maxRmsMv = 0;
      for (const s of list) {
        const gm = s.gameMode === 'runner' ? 'dino' : (s.gameMode || 'cruise');
        const rate = Math.max(0, Math.min(100, Number(s.complianceRate || 0)));
        const dur = Number(s.durationSec || 0);
        const rms = Number(s.maxRmsMv || 0);
        const alc = Number(s.alertCount || 0);
        sumComp += rate;
        totalDurationSec += dur;
        if (rms > maxRmsMv) maxRmsMv = rms;
        if (!byGameMap[gm]) {
          byGameMap[gm] = {
            gameMode: gm,
            gameName: GAME_NAMES[gm] || gm,
            sessions: 0,
            sumComp: 0,
            totalDurationSec: 0,
            maxRmsMv: 0,
            alertCount: 0,
          };
        }
        const g = byGameMap[gm];
        g.sessions += 1;
        g.sumComp += rate;
        g.totalDurationSec += dur;
        if (rms > g.maxRmsMv) g.maxRmsMv = rms;
        g.alertCount += alc;
      }
      const rows = Object.values(byGameMap).map((g) => ({
        gameMode: g.gameMode,
        gameName: g.gameName,
        sessions: g.sessions,
        avgCompliance: g.sessions ? Math.round(g.sumComp / g.sessions) : 0,
        totalDurationSec: g.totalDurationSec,
        maxRmsMv: Math.round(g.maxRmsMv * 10) / 10,
        alertCount: g.alertCount,
      })).sort((a, b) => b.sessions - a.sessions);

      const entry = {
        patientId: pid || 'all',
        totalSessions: list.length,
        avgCompliance: list.length ? Math.round(sumComp / list.length) : 0,
        totalDurationSec,
        totalAlerts: alertList.length,
        maxRmsMv: Math.round(maxRmsMv * 10) / 10,
        rows,
        updatedAt: new Date().toISOString(),
      };
      store.complianceSummary[pid || 'all'] = entry;
      return entry;
    };

    if (pathname === '/api/compliance-summary' && req.method === 'GET') {
      const store = readStore();
      const pid = searchParams.get('patientId') || 'all';
      const cached = store.complianceSummary && store.complianceSummary[pid];
      const entry = cached || rebuildComplianceSummary(store, pid);
      if (!cached) writeStore(store);
      const allRows = entry.rows || [];
      const totalRows = allRows.length;
      const hasPage = searchParams.has('page');
      const pageSize = Math.max(1, Math.min(Number(searchParams.get('pageSize') || (hasPage ? 10 : Math.max(10, totalRows))), 100));
      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
      const page = hasPage ? Math.max(1, Math.min(Number(searchParams.get('page') || 1), totalPages)) : 1;
      const offset = (page - 1) * pageSize;
      const pagedSummary = {
        ...entry,
        rows: hasPage ? allRows.slice(offset, offset + pageSize) : allRows,
        totalRows,
        page,
        pageSize,
        totalPages,
      };
      return sendJson(res, 200, { ok: true, summary: pagedSummary });
    }

    if (pathname === '/api/sessions/export.csv' && req.method === 'GET') {
      const store = readStore();
      const csvCell = (v) => {
        const s = String(v ?? '');
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const header = '时间,患者编号,患者姓名,训练模式,得分,达标率(%),时长(s),平均RMS(mV),峰值RMS(mV),安全红线(mV),告警次数,数据来源';
      const ACT_NAMES = { plantar: '脚尖下压', dorsi: '向上勾脚', both: '上下往复' };
      const fmtModeCell = (s) => {
        const base = GAME_NAMES[s.gameMode] || '足踝训练';
        if (s.gameMode === 'ankle_keep' || s.gameMode === 'ankle_beat') {
          const footTxt = s.foot === 'right' ? '右脚' : (s.foot === 'left' ? '左脚' : '');
          const actTxt = ACT_NAMES[s.action || 'plantar'] || '脚尖下压';
          return footTxt ? `${base}（${footTxt}·${actTxt}）` : `${base}（${actTxt}）`;
        }
        return base;
      };
      const rows = store.sessions.map((s) =>
        [
          csvCell(s.createdAt),
          csvCell(s.patientId || 'default'),
          csvCell(s.patientName || ''),
          csvCell(fmtModeCell(s)),
          s.score ?? 0,
          s.complianceRate ?? 0,
          s.durationSec ?? 0,
          s.avgRmsMv ?? 0,
          s.maxRmsMv ?? 0,
          s.dangerThresholdMv ?? 260,
          s.alertCount ?? 0,
          csvCell(s.source || 'ble'),
        ].join(',')
      );
      setCorsHeaders(res);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="aawlab-rehab-sessions.csv"',
      });
      res.end('\uFEFF' + [header, ...rows].join('\n'));
      return;
    }

    if (pathname === '/api/sessions' && req.method === 'GET') {
      const store = readStore();
      const patientId = searchParams.get('patientId');
      const gameMode = searchParams.get('gameMode');
      let list = store.sessions;
      if (patientId && patientId !== 'all') {
        list = list.filter((s) => s.patientId === patientId);
      }
      if (gameMode && gameMode !== 'all') {
        const targetMode = gameMode === 'runner' ? 'dino' : gameMode;
        list = list.filter((s) => (s.gameMode === 'runner' ? 'dino' : s.gameMode) === targetMode);
      }
      const total = list.length;
      const hasPage = searchParams.has('page');
      const pageSize = Math.max(1, Math.min(Number(searchParams.get('pageSize') || searchParams.get('limit') || (hasPage ? 10 : 50)), 200));
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const page = hasPage ? Math.max(1, Math.min(Number(searchParams.get('page') || 1), totalPages)) : 1;
      const offset = (page - 1) * pageSize;
      return sendJson(res, 200, {
        ok: true,
        total,
        page,
        pageSize,
        totalPages,
        sessions: list.slice(offset, offset + pageSize),
      });
    }

    if (pathname === '/api/sessions' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const store = readStore();
      const pid = String(body.patientId || 'default');
      const patient = store.patients.find((p) => p.id === pid);
      // 与小程序一致：清洗悬空/饱和异常尖峰（过滤 <0 或 >=900 mV 的无效信号点）
      const curve = Array.isArray(body.envelopeCurve)
        ? body.envelopeCurve.slice(0, 120).map((n) => {
            const v = Number(n || 0);
            return (!Number.isFinite(v) || v < 0 || v >= VALID_MAX_RMS_MV) ? 0 : Math.round(v * 10) / 10;
          })
        : [];
      const cleanMax = Number(body.maxRmsMv || 0) >= VALID_MAX_RMS_MV ? 0 : Number(body.maxRmsMv || 0);
      const cleanAvg = Number(body.avgRmsMv || 0) >= VALID_MAX_RMS_MV ? 0 : Number(body.avgRmsMv || 0);
      const session = {
        id: `ses_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        patientId: pid,
        patientName: String(body.patientName || (patient ? patient.name : '未绑定患者')),
        deviceId: String(body.deviceId || 'default'),
        gameMode: ['ankle_keep', 'ankle_beat', 'cruise', 'raiden', 'dino', 'inflate', 'slice', 'tug', 'runner'].includes(body.gameMode)
          ? body.gameMode
          : 'cruise',
        gameTitle: String(body.gameTitle || GAME_NAMES[body.gameMode] || ''),
        foot: body.foot === 'right' ? 'right' : (body.foot === 'left' ? 'left' : undefined),
        action: ['plantar', 'dorsi', 'both'].includes(body.action) ? body.action : undefined,
        posture: body.posture === 'standing' ? 'standing' : (body.posture === 'lying' ? 'lying' : undefined),
        score: Number(body.score || 0),
        qualifiedReps: Number(body.qualifiedReps || 0),
        completedReps: Number(body.completedReps || 0),
        underReps: Number(body.underReps || 0),
        overReps: Number(body.overReps || 0),
        relaxFailReps: Number(body.relaxFailReps || 0),
        targetReps: Number(body.targetReps || 0),
        complianceRate: Math.max(0, Math.min(100, Math.round(Number(body.complianceRate || 0)))),
        durationSec: Number(body.durationSec || 0),
        maxRmsMv: cleanMax,
        avgRmsMv: cleanAvg,
        baselineMv: Number(body.baselineMv || 0),
        rangeMinMv: body.rangeMinMv !== undefined ? Number(body.rangeMinMv) : undefined,
        rangeMaxMv: body.rangeMaxMv !== undefined ? Number(body.rangeMaxMv) : undefined,
        alertCount: Number(body.alertCount || 0),
        targetMinMv: Number(body.targetMinMv || 70),
        dangerThresholdMv: Number(body.dangerThresholdMv || 260),
        envelopeCurve: curve,
        source: (body.source || body.sourceMode) === 'simulator' ? 'simulator' : 'ble',
        createdAt: new Date().toISOString(),
      };
      store.sessions.unshift(session);
      if (store.sessions.length > 500) store.sessions.length = 500;
      rebuildComplianceSummary(store, pid);
      rebuildComplianceSummary(store, 'all');
      writeStore(store);
      return sendJson(res, 201, { ok: true, session });
    }

    // =================== Real-Time 1v1 Same-Screen Battle Engine ===================
    if (pathname === '/api/battle/rank' && req.method === 'GET') {
      const store = readStore();
      const pid = searchParams.get('patientId') || 'default';
      const stats = (store.battleStats && store.battleStats[pid]) || { wins: 0, total: 0, stars: 0 };
      const tier = stats.stars >= 12 ? '康复达人' : (stats.stars >= 6 ? '黄金段位' : (stats.stars >= 2 ? '白银段位' : '青铜段位'));
      return sendJson(res, 200, { ok: true, rank: { ...stats, tier } });
    }

    if (pathname === '/api/battle/match' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pid = String(body.patientId || 'default');
      const name = String(body.playerName || '康复选手').slice(0, 20);
      const avatarUrl = String(body.avatarUrl || '');
      const gameMode = ['tug', 'raiden', 'dino', 'cruise', 'inflate', 'slice'].includes(body.gameMode) ? body.gameMode : 'tug';
      const aiTier = ['easy', 'normal', 'hard'].includes(body.aiTier) ? body.aiTier : 'normal';
      const forceAi = Boolean(body.forceAi);

      cleanupBattleRooms();
      // Try joining an existing open matchmaking room of same gameMode
      if (!forceAi) {
        for (const rm of battleRooms.values()) {
          if (rm.isQuickMatch && rm.phase === 'waiting' && rm.gameMode === gameMode && rm.players.length === 1 && rm.players[0].playerId !== pid) {
            rm.players.push(makeBattlePlayer(pid, name, avatarUrl, false));
            rm.phase = 'playing';
            rm.startedAt = Date.now();
            return sendJson(res, 200, { ok: true, room: serializeBattleRoom(rm, pid) });
          }
        }
      }

      const room = createBattleRoom({ gameMode, isQuickMatch: !forceAi, aiTier });
      room.players.push(makeBattlePlayer(pid, name, avatarUrl, false));
      if (forceAi) {
        const aiName = aiTier === 'hard' ? '梅花小医生 · 高阶' : (aiTier === 'easy' ? '梅花小医生 · 轻柔' : '梅花小医生 · 标准');
        room.players.push(makeBattlePlayer('AI_MASCOT', aiName, '', true, aiTier));
        room.phase = 'playing';
        room.startedAt = Date.now();
      }
      return sendJson(res, 200, { ok: true, room: serializeBattleRoom(room, pid) });
    }

    if (pathname === '/api/battle/room/create' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pid = String(body.patientId || 'default');
      const name = String(body.playerName || '房主').slice(0, 20);
      const avatarUrl = String(body.avatarUrl || '');
      const gameMode = ['tug', 'raiden', 'dino', 'cruise', 'inflate', 'slice'].includes(body.gameMode) ? body.gameMode : 'tug';
      cleanupBattleRooms();
      const room = createBattleRoom({ gameMode, isQuickMatch: false, aiTier: 'normal' });
      room.players.push(makeBattlePlayer(pid, name, avatarUrl, false));
      return sendJson(res, 201, { ok: true, room: serializeBattleRoom(room, pid) });
    }

    if (pathname === '/api/battle/room/join' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const code = String(body.code || '').trim();
      const pid = String(body.patientId || 'default');
      const name = String(body.playerName || '挑战者').slice(0, 20);
      const avatarUrl = String(body.avatarUrl || '');
      cleanupBattleRooms();
      let found = null;
      for (const rm of battleRooms.values()) {
        if (rm.code === code) { found = rm; break; }
      }
      if (!found) return sendJson(res, 404, { ok: false, error: '房间号不存在或已过期' });
      if (found.players.length >= 2 && !found.players.some((p) => p.playerId === pid)) {
        return sendJson(res, 400, { ok: false, error: '房间人数已满' });
      }
      if (!found.players.some((p) => p.playerId === pid)) {
        found.players.push(makeBattlePlayer(pid, name, avatarUrl, false));
        found.phase = 'playing';
        found.startedAt = Date.now();
      }
      return sendJson(res, 200, { ok: true, room: serializeBattleRoom(found, pid) });
    }

    if (pathname === '/api/battle/sync' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const room = battleRooms.get(String(body.roomId || ''));
      if (!room) return sendJson(res, 404, { ok: false, error: '对战房间已结束' });
      const pid = String(body.patientId || 'default');
      const now = Date.now();
      room.lastActiveAt = now;

      // Auto-fill AI after 3s if quick-match still waiting
      if (room.phase === 'waiting' && room.isQuickMatch && body.allowAiFill && now - room.createdAt >= 2800 && room.players.length === 1) {
        const aiName = room.aiTier === 'hard' ? '梅花小医生 · 高阶' : (room.aiTier === 'easy' ? '梅花小医生 · 轻柔' : '梅花小医生 · 标准');
        room.players.push(makeBattlePlayer('AI_MASCOT', aiName, '', true, room.aiTier));
        room.phase = 'playing';
        room.startedAt = now;
      }

      const me = room.players.find((p) => p.playerId === pid);
      if (me) {
        me.normPower = Math.max(0, Math.min(1, Number(body.normPower || 0)));
        me.score = Math.max(0, Number(body.score || 0));
        me.combo = Math.max(0, Number(body.combo || 0));
        me.posNorm = Math.max(0, Math.min(1, Number(body.posNorm !== undefined ? body.posNorm : 0.5)));
        me.overheated = Boolean(body.overheated);
        me.actionTick = Number(body.actionTick || 0);
        if (body.lastEvent && typeof body.lastEvent === 'object') {
          me.lastEvent = body.lastEvent;
        }
        me.updatedAt = now;
      }
      // Allow scene-aware local AI score sync on non-tug games so server & screen stay 100% identical
      const aiOpp = room.players.find((p) => p.isAi);
      if (aiOpp && room.gameMode !== 'tug' && body.aiState && typeof body.aiState === 'object') {
        aiOpp.score = Math.max(0, Number(body.aiState.score || aiOpp.score));
        aiOpp.posNorm = Math.max(0, Math.min(1, Number(body.aiState.posNorm !== undefined ? body.aiState.posNorm : aiOpp.posNorm)));
        aiOpp.overheated = Boolean(body.aiState.overheated);
        aiOpp.normPower = Math.max(0, Math.min(1, Number(body.aiState.normPower || aiOpp.normPower)));
      }

      stepBattleRoom(room, now);
      return sendJson(res, 200, { ok: true, room: serializeBattleRoom(room, pid) });
    }

    if (pathname === '/api/battle/finish' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const store = readStore();
      const pid = String(body.patientId || 'default');
      const won = Boolean(body.won);
      const draw = Boolean(body.draw);
      const zeroAlert = Number(body.alertCount || 0) === 0;
      if (!store.battleStats || typeof store.battleStats !== 'object') store.battleStats = {};
      const st = store.battleStats[pid] || { wins: 0, total: 0, stars: 0 };
      st.total += 1;
      if (won) { st.wins += 1; st.stars += 2; }
      else if (draw) { st.stars += 1; }
      else if (zeroAlert) { st.stars += 1; }
      store.battleStats[pid] = st;
      writeStore(store);
      const tier = st.stars >= 12 ? '康复达人' : (st.stars >= 6 ? '黄金段位' : (st.stars >= 2 ? '白银段位' : '青铜段位'));
      return sendJson(res, 200, { ok: true, rank: { ...st, tier } });
    }

    // =================== Single-Foot Ankle 7-Day × Configurable-Slot Check-in API ===================
    const getConfiguredSlots = (store, pid) => {
      const cfgs = (store && store.configs) || {};
      const patCfg = cfgs[pid] || {};
      const defCfg = cfgs.default || {};
      const hours = Array.isArray(patCfg.checkinSlots) && patCfg.checkinSlots.length
        ? patCfg.checkinSlots
        : (Array.isArray(defCfg.checkinSlots) && defCfg.checkinSlots.length ? defCfg.checkinSlots : DEFAULT_CHECKIN_SLOTS);
      return buildCheckinSlotDefs(hours);
    };
    const getCnNow = () => new Date(Date.now() + 8 * 3600 * 1000);
    const getCnDateKey = (offsetDays = 0) => {
      const d = new Date(Date.now() + (8 * 3600 + offsetDays * 86400) * 1000);
      return d.toISOString().slice(0, 10);
    };
    const detectAnkleSlot = (slotDefs) => {
      const defs = Array.isArray(slotDefs) && slotDefs.length ? slotDefs : buildCheckinSlotDefs(DEFAULT_CHECKIN_SLOTS);
      if (defs.length === 1) return defs[0].key;
      const h = getCnNow().getUTCHours() + getCnNow().getUTCMinutes() / 60;
      let bestKey = defs[0].key;
      let bestDist = Infinity;
      for (const s of defs) {
        const diff = Math.abs(h - s.hour);
        const circDist = Math.min(diff, 24 - diff);
        if (circDist < bestDist) {
          bestDist = circDist;
          bestKey = s.key;
        }
      }
      return bestKey;
    };
    const buildAnklePayload = (store, pid) => {
      const activeSlots = getConfiguredSlots(store, pid);
      const totalSlots = activeSlots.length;
      const map = (store.ankleCheckins && store.ankleCheckins[pid]) || {};
      const settings = {
        foot: map.settings && map.settings.foot === 'right' ? 'right' : 'left',
        action: map.settings && ['plantar', 'dorsi', 'both'].includes(map.settings.action) ? map.settings.action : 'plantar',
        targetSets: Math.max(5, Math.min(50, Number((map.settings && map.settings.targetSets) || 20))),
        holdSec: Math.max(3, Math.min(8, Number((map.settings && map.settings.holdSec) || 6))),
        includeCircle: map.settings ? map.settings.includeCircle !== false : true,
      };
      const daysMap = (map.days && typeof map.days === 'object') ? map.days : {};
      const todayKey = getCnDateKey(0);
      const startKey = map.startDate || todayKey;
      // Build 7-day schedule anchored to startKey (rolling if today > startKey + 6)
      const startMs = Date.parse(startKey + 'T00:00:00Z') || Date.parse(todayKey + 'T00:00:00Z');
      const todayMs = Date.parse(todayKey + 'T00:00:00Z');
      const diffDays = Math.floor((todayMs - startMs) / 86400000);
      const baseMs = diffDays >= 7 || diffDays < 0 ? todayMs : startMs;
      const days = [];
      for (let i = 0; i < 7; i++) {
        const dk = new Date(baseMs + i * 86400000).toISOString().slice(0, 10);
        const rec = daysMap[dk] || {};
        const slots = activeSlots.map((s) => {
          const sr = rec[s.key] || {};
          const sets = Number(sr.sets || 0);
          const target = Number(sr.targetSets || settings.targetSets);
          const status = sets >= target ? 'done' : (sets > 0 ? 'partial' : 'pending');
          return {
            key: s.key,
            label: s.label,
            hour: s.hour,
            sets,
            targetSets: target,
            status,
            foot: sr.foot || settings.foot,
            action: sr.action || settings.action || 'plantar',
            mode: sr.mode || '',
            complianceRate: Number(sr.complianceRate || 0),
            updatedAt: sr.updatedAt || '',
          };
        });
        const doneCount = slots.filter((x) => x.status === 'done').length;
        const anySets = slots.some((x) => x.sets > 0);
        days.push({
          dayIndex: i + 1,
          date: dk,
          isToday: dk === todayKey,
          doneCount,
          totalSlots,
          dayStatus: doneCount >= totalSlots ? 'done' : (anySets ? 'partial' : 'pending'),
          slots,
        });
      }
      const today = days.find((d) => d.isToday) || days[0];
      return {
        patientId: pid,
        todayKey,
        currentSlot: detectAnkleSlot(activeSlots),
        checkinSlots: activeSlots.map((s) => s.hour),
        settings,
        today,
        days,
      };
    };

    if (pathname === '/api/ankle/checkin' && req.method === 'GET') {
      const pid = String(searchParams.get('patientId') || 'default').trim();
      const store = readStore();
      return sendJson(res, 200, { ok: true, ...buildAnklePayload(store, pid) });
    }

    if (pathname === '/api/ankle/checkin' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const pid = String(body.patientId || 'default').trim();
      const store = readStore();
      if (!store.ankleCheckins || typeof store.ankleCheckins !== 'object') store.ankleCheckins = {};
      if (!store.ankleCheckins[pid]) {
        store.ankleCheckins[pid] = { startDate: getCnDateKey(0), settings: {}, days: {} };
      }
      const userRec = store.ankleCheckins[pid];
      if (!userRec.startDate) userRec.startDate = getCnDateKey(0);
      if (!userRec.days || typeof userRec.days !== 'object') userRec.days = {};
      if (!userRec.settings || typeof userRec.settings !== 'object') userRec.settings = {};

      if (body.foot === 'left' || body.foot === 'right') userRec.settings.foot = body.foot;
      if (['plantar', 'dorsi', 'both'].includes(body.action)) userRec.settings.action = body.action;
      if (body.posture === 'lying' || body.posture === 'standing') userRec.settings.posture = body.posture;
      if (body.targetSets) userRec.settings.targetSets = Math.max(5, Math.min(50, Number(body.targetSets)));
      if (body.holdSec) userRec.settings.holdSec = Math.max(3, Math.min(8, Number(body.holdSec)));
      if (body.includeCircle !== undefined) userRec.settings.includeCircle = Boolean(body.includeCircle);
      if (Number(body.baselineMv) > 0) userRec.settings.personalBaseMv = Number(body.baselineMv);
      if (Number(body.rangeMinMv) > 0) userRec.settings.rangeMinMv = Number(body.rangeMinMv);
      if (Number(body.rangeMaxMv) > 0) userRec.settings.rangeMaxMv = Number(body.rangeMaxMv);

      const setsAdded = Math.max(0, Number(body.setsCompleted || body.completedReps || 0));
      const qualifiedReps = Math.max(0, Number(body.qualifiedReps !== undefined ? body.qualifiedReps : setsAdded));
      const underReps = Math.max(0, Number(body.underReps || 0));
      const overReps = Math.max(0, Number(body.overReps || 0));
      const relaxFailReps = Math.max(0, Number(body.relaxFailReps || 0));
      const targetReps = Math.max(5, Math.min(50, Number(body.targetReps || body.targetSets || userRec.settings.targetSets || 20)));
      const calcRate = body.qualifiedReps !== undefined && targetReps > 0
        ? Math.min(100, Math.round((qualifiedReps / targetReps) * 100))
        : Math.max(0, Math.min(100, Math.round(Number(body.complianceRate || 0))));
      const activeSlots = getConfiguredSlots(store, pid);
      const slotKey = activeSlots.some((s) => s.key === body.slot) ? body.slot : detectAnkleSlot(activeSlots);
      const todayKey = getCnDateKey(0);
      if (setsAdded > 0) {
        if (!userRec.days[todayKey]) userRec.days[todayKey] = {};
        const prev = userRec.days[todayKey][slotKey] || { sets: 0, qualifiedReps: 0 };
        const totalSets = Number(prev.sets || 0) + setsAdded;
        const slotAction = ['plantar', 'dorsi', 'both'].includes(body.action)
          ? body.action
          : (userRec.settings.action || 'plantar');
        userRec.days[todayKey][slotKey] = {
          sets: totalSets,
          qualifiedReps: Number(prev.qualifiedReps || 0) + qualifiedReps,
          targetSets: targetReps,
          foot: userRec.settings.foot || 'left',
          action: slotAction,
          posture: body.posture === 'standing' ? 'standing' : 'lying',
          mode: body.mode === 'keep' ? 'keep' : 'beat',
          avgRmsMv: Number(body.avgRmsMv || 0),
          baselineMv: Number(body.baselineMv || 0),
          rangeMinMv: Number(body.rangeMinMv || 0),
          rangeMaxMv: Number(body.rangeMaxMv || 0),
          complianceRate: calcRate,
          updatedAt: new Date().toISOString(),
        };

        // Also log into sessions for unified dashboard analytics
        const dur = Math.max(0, Number(body.durationSec || 0));
        if (dur >= 5) {
          const footTxt = (userRec.settings.foot || 'left') === 'right' ? '右脚' : '左脚';
          const actTxt = slotAction === 'dorsi' ? '勾脚' : (slotAction === 'both' ? '往复' : '下压');
          const modeTxt = body.mode === 'keep' ? 'Keep跟练' : '节奏律动';
          const pRec = store.patients.find((p) => p.id === pid);
          const cleanCurve = Array.isArray(body.envelopeCurve)
            ? body.envelopeCurve.slice(0, 120).map((n) => {
                const v = Number(n || 0);
                return (!Number.isFinite(v) || v < 0 || v >= VALID_MAX_RMS_MV) ? 0 : Math.round(v * 10) / 10;
              })
            : [];
          const normalizedSource = (body.source || body.sourceMode) === 'simulator' ? 'simulator' : 'ble';
          const pCfg = (store.configs && (store.configs[pid] || store.configs.default)) || DEFAULT_CONFIG;
          const dangerThresholdMv = Math.max(120, Number(body.dangerThresholdMv || pCfg.dangerThresholdMv || 260));
          const realScore = Number(body.score) > 0
            ? Math.round(Number(body.score))
            : Math.round(qualifiedReps * 10 + calcRate);
          store.sessions.unshift({
            id: `ank_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            patientId: pid,
            patientName: String(body.patientName || (pRec ? pRec.name : '未绑定患者')),
            ward: String(body.ward || (pRec && pRec.ward) || '').slice(0, 40),
            deviceId: String(body.deviceId || (normalizedSource === 'ble' ? 'AAW-CORE' : 'SIMULATOR')),
            gameMode: body.mode === 'keep' ? 'ankle_keep' : 'ankle_beat',
            gameTitle: `足踝训练 · ${modeTxt}（${footTxt}·${actTxt}）`,
            foot: userRec.settings.foot || 'left',
            action: slotAction,
            posture: body.posture === 'standing' ? 'standing' : 'lying',
            score: realScore,
            durationSec: Math.round(dur),
            targetReps,
            completedReps: setsAdded,
            qualifiedReps,
            underReps,
            overReps,
            relaxFailReps,
            baselineMv: Number(body.baselineMv || 0),
            targetMinMv: Number(body.rangeMinMv || 0),
            rangeMinMv: Number(body.rangeMinMv || 0),
            rangeMaxMv: Number(body.rangeMaxMv || 0),
            dangerThresholdMv,
            complianceRate: calcRate,
            avgRmsMv: Number(body.avgRmsMv || 0),
            maxRmsMv: Number(body.maxRmsMv || body.avgRmsMv || 0),
            alertCount: Number(body.alertCount || 0),
            envelopeCurve: cleanCurve,
            source: normalizedSource,
            sourceMode: normalizedSource,
            createdAt: new Date().toISOString(),
          });
          if (store.sessions.length > 500) store.sessions.length = 500;
          rebuildComplianceSummary(store, pid);
          rebuildComplianceSummary(store, 'all');
        }
      }
      writeStore(store);
      return sendJson(res, 200, { ok: true, ...buildAnklePayload(store, pid) });
    }

    // =================== Personal Recovery Analytics (Doctor Dashboard) ===================
    const computePatientRecovery = (store, patient, opts = {}) => {
      const days = Math.max(1, Math.min(90, Number(opts.days || 7)));
      const sourceFilter = opts.source || 'ble'; // 'ble' | 'all' | 'simulator'
      const cfg = store.configs[patient.id] || store.configs.default || DEFAULT_CONFIG;
      const inactiveWarnDays = Number(cfg.inactiveWarnDays || 2);
      const nowMs = Date.now();
      const windowStartMs = nowMs - days * 86400 * 1000;
      const prevStartMs = nowMs - days * 2 * 86400 * 1000;

      const matchSrc = (item) => {
        const s = (item.source || item.sourceMode) === 'simulator' ? 'simulator' : 'ble';
        return sourceFilter === 'all' || s === sourceFilter;
      };

      const allPSessions = store.sessions
        .filter((s) => s.patientId === patient.id && isValidSession(s) && matchSrc(s))
        .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

      const curSessions = allPSessions.filter((s) => Date.parse(s.createdAt || 0) >= windowStartMs);
      const prevSessions = allPSessions.filter((s) => {
        const t = Date.parse(s.createdAt || 0);
        return t >= prevStartMs && t < windowStartMs;
      });

      const curAlerts = store.alerts.filter(
        (a) => a.patientId === patient.id && matchSrc(a) && Date.parse(a.createdAt || 0) >= windowStartMs
      );
      const unackAlerts = curAlerts.filter((a) => !a.acknowledged).length;

      // Active days & weighted compliance
      const daySet = new Set();
      let weightedSum = 0;
      let weightTotal = 0;
      let totalDurationSec = 0;
      let totalQualifiedReps = 0;
      let totalTargetReps = 0;
      let underReps = 0;
      let overReps = 0;
      let relaxFailReps = 0;
      let maxRmsMv = 0;

      for (const s of curSessions) {
        const dk = new Date(Date.parse(s.createdAt || 0) + 8 * 3600 * 1000).toISOString().slice(0, 10);
        daySet.add(dk);
        const w = Math.max(10, Number(s.durationSec || 0));
        weightedSum += Number(s.complianceRate || 0) * w;
        weightTotal += w;
        totalDurationSec += Number(s.durationSec || 0);
        totalQualifiedReps += Number(s.qualifiedReps || 0);
        totalTargetReps += Number(s.targetReps || 0);
        underReps += Number(s.underReps || 0);
        overReps += Number(s.overReps || 0);
        relaxFailReps += Number(s.relaxFailReps || 0);
        if (Number(s.maxRmsMv || 0) > maxRmsMv) maxRmsMv = Number(s.maxRmsMv || 0);
      }

      const avgCompliance = weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 0;

      // Delta comparison: previous window, or first half vs recent half within current window
      let prevAvgCompliance = null;
      if (prevSessions.length > 0) {
        prevAvgCompliance = Math.round(
          prevSessions.reduce((acc, s) => acc + Number(s.complianceRate || 0), 0) / prevSessions.length
        );
      } else if (curSessions.length >= 2) {
        const asc = [...curSessions].reverse();
        const mid = Math.floor(asc.length / 2);
        const early = asc.slice(0, mid);
        const late = asc.slice(mid);
        const earlyAvg = early.reduce((a, s) => a + Number(s.complianceRate || 0), 0) / early.length;
        const lateAvg = late.reduce((a, s) => a + Number(s.complianceRate || 0), 0) / late.length;
        prevAvgCompliance = Math.round(earlyAvg);
        // keep delta = lateAvg - earlyAvg
        curSessions._lateAvg = Math.round(lateAvg);
      }
      const complianceDelta = prevAvgCompliance === null
        ? 0
        : ((curSessions._lateAvg !== undefined ? curSessions._lateAvg : avgCompliance) - prevAvgCompliance);

      // Baseline / muscle recruitment trend (compare within the SAME action group so plantar & dorsi baselines never skew delta!)
      const withBase = allPSessions.filter((s) => Number(s.baselineMv || s.avgRmsMv || 0) > 0);
      const actGroupOf = (s) => ((s && (s.action === 'dorsi' || s.action === 'both')) ? 'dorsi' : 'plantar');
      const plantarBases = withBase.filter((s) => actGroupOf(s) === 'plantar');
      const dorsiBases = withBase.filter((s) => actGroupOf(s) === 'dorsi');
      const actionBaselines = {
        plantar: plantarBases.length ? Math.round(Number(plantarBases[0].baselineMv || plantarBases[0].avgRmsMv) * 10) / 10 : 0,
        dorsi: dorsiBases.length ? Math.round(Number(dorsiBases[0].baselineMv || dorsiBases[0].avgRmsMv) * 10) / 10 : 0,
      };
      const primaryGroup = withBase.length ? actGroupOf(withBase[0]) : 'plantar';
      const sameGroupBases = primaryGroup === 'dorsi' ? dorsiBases : plantarBases;
      const latestBaselineMv = sameGroupBases.length ? Math.round(Number(sameGroupBases[0].baselineMv || sameGroupBases[0].avgRmsMv) * 10) / 10 : 0;
      const firstBaselineMv = sameGroupBases.length ? Math.round(Number(sameGroupBases[sameGroupBases.length - 1].baselineMv || sameGroupBases[sameGroupBases.length - 1].avgRmsMv) * 10) / 10 : 0;
      const baselineDelta = sameGroupBases.length >= 2 ? Math.round((latestBaselineMv - firstBaselineMv) * 10) / 10 : 0;

      // Ankle configurable-slot checkins in window (compatible with historical slot keys after config changes)
      const activeSlots = getConfiguredSlots(store, patient.id);
      const ankleRec = (store.ankleCheckins && store.ankleCheckins[patient.id]) || {};
      const ankleDaysMap = ankleRec.days || {};
      let checkinDoneSlots = 0;
      let checkinExpectedSlots = Math.min(days, 7) * activeSlots.length;
      for (let i = 0; i < Math.min(days, 7); i++) {
        const dk = getCnDateKey(-i);
        const dayObj = ankleDaysMap[dk] || {};
        let dayDone = 0;
        for (const sr of Object.values(dayObj)) {
          if (sr && typeof sr === 'object' && Number(sr.sets || 0) >= Number(sr.targetSets || 20)) {
            dayDone += 1;
          }
        }
        checkinDoneSlots += Math.min(activeSlots.length, dayDone);
      }
      const checkinRate = checkinExpectedSlots > 0 ? Math.round((checkinDoneSlots / checkinExpectedSlots) * 100) : 0;

      // Days since last session
      const lastSessionAt = allPSessions[0] ? allPSessions[0].createdAt : null;
      const daysSinceLast = lastSessionAt ? Math.floor((nowMs - Date.parse(lastSessionAt)) / 86400000) : 999;

      // Composite recovery score (0-100)
      const targetActiveDays = Math.max(1, Math.round((days * 5) / 7));
      const adherenceScore = Math.min(100, Math.round(Math.max(
        (daySet.size / targetActiveDays) * 100,
        checkinRate
      )));
      const progressScore = curSessions.length === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round(60 + complianceDelta * 1.5 + (baselineDelta > 0 ? Math.min(20, baselineDelta) : 0))));
      const safetyScore = Math.max(0, 100 - curAlerts.length * 18);
      const recoveryScore = curSessions.length === 0
        ? 0
        : Math.round(avgCompliance * 0.40 + adherenceScore * 0.30 + progressScore * 0.15 + safetyScore * 0.15);

      // Clinical triage tag
      let statusKey = 'steady';
      let statusLabel = '稳步恢复';
      let statusType = 'primary';
      let priority = 3;

      if (curSessions.length > 0 && (curAlerts.length >= 3 || complianceDelta <= -15 || avgCompliance < 60)) {
        statusKey = 'need_attention';
        statusLabel = '需重点关注';
        statusType = 'danger';
        priority = 1;
      } else if (curSessions.length === 0 || daysSinceLast >= inactiveWarnDays) {
        statusKey = 'inactive';
        statusLabel = '久未训练';
        statusType = 'warning';
        priority = 2;
      } else if (avgCompliance >= 85 && curAlerts.length === 0 && complianceDelta >= 0) {
        statusKey = 'improving';
        statusLabel = '进步明显';
        statusType = 'success';
        priority = 4;
      }

      // One-sentence clinical summary for doctor
      let summaryText = '';
      if (curSessions.length === 0) {
        summaryText = `近 ${days} 天暂无有效训练记录，建议提醒患者按时开始康复训练。`;
      } else {
        const parts = [
          `近 ${days} 天训练 ${curSessions.length} 次（活跃 ${daySet.size} 天），加权合格率 ${avgCompliance}%`,
        ];
        if (complianceDelta >= 5) parts.push(`较前期提升 ${complianceDelta}%`);
        else if (complianceDelta <= -5) parts.push(`较前期下降 ${Math.abs(complianceDelta)}%`);
        if (baselineDelta >= 5) parts.push(`个人肌力基准提升 +${baselineDelta} mV`);
        if (curAlerts.length > 0) parts.push(`触发红线告警 ${curAlerts.length} 次，注意防代偿`);
        else if (statusKey === 'improving') parts.push('零告警且表现稳定，可评估进入下一阶段');
        const mainIssue = [
          { k: '发力偏低', n: underReps },
          { k: '用力过猛', n: overReps },
          { k: '放松不彻底', n: relaxFailReps },
        ].sort((a, b) => b.n - a.n)[0];
        if (mainIssue && mainIssue.n > 0) {
          parts.push(`主要失误为「${mainIssue.k}」(${mainIssue.n}次)`);
        }
        summaryText = parts.join('，') + '。';
      }

      return {
        patientId: patient.id,
        name: patient.name,
        ward: patient.ward || '',
        muscle: patient.muscle || '',
        stage: patient.stage || '',
        presetId: patient.presetId || 'mid_endurance',
        recoveryScore,
        statusKey,
        statusLabel,
        statusType,
        priority,
        summaryText,
        sessionCount: curSessions.length,
        activeDays: daySet.size,
        totalDurationSec,
        totalQualifiedReps,
        totalTargetReps,
        avgCompliance,
        complianceDelta,
        latestBaselineMv,
        firstBaselineMv,
        baselineDelta,
        actionBaselines,
        checkinDoneSlots,
        checkinExpectedSlots,
        checkinRate,
        alertCount: curAlerts.length,
        unackAlerts,
        maxRmsMv: Math.round(maxRmsMv * 10) / 10,
        lastSessionAt,
        daysSinceLast: daysSinceLast >= 999 ? null : daysSinceLast,
        mistakes: {
          qualified: totalQualifiedReps,
          under: underReps,
          over: overReps,
          relaxFail: relaxFailReps,
        },
      };
    };

    if (pathname === '/api/analytics/patients' && req.method === 'GET') {
      const store = readStore();
      const days = Math.max(1, Math.min(90, Number(searchParams.get('days') || 7)));
      const source = searchParams.get('source') || 'ble';
      const ward = String(searchParams.get('ward') || '').trim();
      const stage = String(searchParams.get('stage') || '').trim();

      let patients = store.patients || [];
      if (ward && ward !== 'all') patients = patients.filter((p) => (p.ward || '') === ward);
      if (stage && stage !== 'all') patients = patients.filter((p) => (p.stage || '').includes(stage));

      const items = patients
        .map((p) => computePatientRecovery(store, p, { days, source }))
        .sort((a, b) => a.priority - b.priority || b.recoveryScore - a.recoveryScore);

      const summary = {
        totalPatients: items.length,
        needAttentionCount: items.filter((x) => x.statusKey === 'need_attention').length,
        inactiveCount: items.filter((x) => x.statusKey === 'inactive').length,
        improvingCount: items.filter((x) => x.statusKey === 'improving').length,
        avgRecoveryScore: items.length
          ? Math.round(items.reduce((a, b) => a + b.recoveryScore, 0) / items.length)
          : 0,
      };
      return sendJson(res, 200, { ok: true, days, source, summary, items });
    }

    if (pathname.startsWith('/api/analytics/patients/') && req.method === 'GET') {
      const pid = decodeURIComponent(pathname.slice('/api/analytics/patients/'.length)).trim();
      const store = readStore();
      const patient = store.patients.find((p) => p.id === pid);
      if (!patient) return sendJson(res, 404, { ok: false, error: '未找到该患者档案' });

      const days = Math.max(7, Math.min(90, Number(searchParams.get('days') || 14)));
      const source = searchParams.get('source') || 'ble';
      const overview = computePatientRecovery(store, patient, { days, source });

      const matchSrc = (item) => {
        const s = (item.source || item.sourceMode) === 'simulator' ? 'simulator' : 'ble';
        return source === 'all' || s === source;
      };
      const allSessions = store.sessions
        .filter((s) => s.patientId === pid && isValidSession(s) && matchSrc(s))
        .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));

      const actGroupOf = (s) => ((s && (s.action === 'dorsi' || s.action === 'both')) ? 'dorsi' : 'plantar');
      const primaryActGroup = allSessions.length ? actGroupOf(allSessions[0]) : 'plantar';

      const dailySeries = [];
      for (let d = days - 1; d >= 0; d--) {
        const dk = getCnDateKey(-d);
        const ds = allSessions.filter((s) => {
          const sk = new Date(Date.parse(s.createdAt || 0) + 8 * 3600 * 1000).toISOString().slice(0, 10);
          return sk === dk;
        });
        const da = store.alerts.filter((a) => {
          if (a.patientId !== pid || !matchSrc(a)) return false;
          const ak = new Date(Date.parse(a.createdAt || 0) + 8 * 3600 * 1000).toISOString().slice(0, 10);
          return ak === dk;
        });
        const avgComp = ds.length
          ? Math.round(ds.reduce((acc, s) => acc + Number(s.complianceRate || 0), 0) / ds.length)
          : null;
        const sameGroupDs = ds.filter((s) => actGroupOf(s) === primaryActGroup);
        const basePool = sameGroupDs.length ? sameGroupDs : ds;
        const rmsVals = basePool.map((s) => Number(s.baselineMv || s.avgRmsMv || 0)).filter((v) => v > 0);
        const avgBase = rmsVals.length
          ? Math.round((rmsVals.reduce((a, b) => a + b, 0) / rmsVals.length) * 10) / 10
          : null;
        dailySeries.push({
          date: dk.slice(5),
          fullDate: dk,
          sessions: ds.length,
          avgCompliance: avgComp,
          avgBaselineMv: avgBase,
          alerts: da.length,
        });
      }

      const withCurve = allSessions.filter((s) => Array.isArray(s.envelopeCurve) && s.envelopeCurve.length >= 4);
      const latestCurveSes = withCurve[0] || null;
      const sameActCurves = latestCurveSes
        ? withCurve.filter((s) => actGroupOf(s) === actGroupOf(latestCurveSes))
        : [];
      const firstCurveSes = sameActCurves.length >= 2
        ? sameActCurves[sameActCurves.length - 1]
        : (withCurve.length >= 2 ? withCurve[withCurve.length - 1] : null);
      const curveCompare = {
        latest: latestCurveSes ? { id: latestCurveSes.id, action: latestCurveSes.action || 'plantar', createdAt: latestCurveSes.createdAt, complianceRate: latestCurveSes.complianceRate, curve: latestCurveSes.envelopeCurve } : null,
        first: firstCurveSes ? { id: firstCurveSes.id, action: firstCurveSes.action || 'plantar', createdAt: firstCurveSes.createdAt, complianceRate: firstCurveSes.complianceRate, curve: firstCurveSes.envelopeCurve } : null,
      };

      return sendJson(res, 200, {
        ok: true,
        days,
        source,
        overview,
        dailySeries,
        ankleMatrix: buildAnklePayload(store, pid),
        curveCompare,
        recentSessions: allSessions.slice(0, 10),
      });
    }

    if (req.method === 'GET' && !pathname.startsWith('/api/')) {
      return serveStatic(req, res, pathname);
    }

    return sendJson(res, 404, { ok: false, error: 'Route not found' });
  } catch (err) {
    return sendJson(res, 400, { ok: false, error: err.message || 'Bad Request' });
  }
});

if (require.main === module) {
  (async () => {
    const seed = readStoreFromFile();
    const initRes = await db.init(seed);
    memStore = ensureAdminUsers(initRes.store || seed);
    server.listen(PORT, HOST, () => {
      console.log(`[AAWLab Rehab Backend] Running at http://localhost:${PORT} (storage: ${initRes.storage})`);
      console.log(`[AAWLab Rehab Backend] Apple-Style Admin Console: http://localhost:${PORT}/`);
    });
  })();
}

module.exports = { server, sanitizeConfig, DEFAULT_CONFIG, PRESETS };
