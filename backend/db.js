'use strict';

const fs = require('fs');
const path = require('path');

// Load optional .env / .env.local without overriding existing process.env
(function loadEnvFiles() {
  const candidates = [
    path.join(__dirname, '.env.local'),
    path.join(__dirname, '.env'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq <= 0) continue;
        const key = trimmed.slice(0, eq).trim();
        const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    } catch (_) {}
  }
})();

let mysql = null;
try {
  mysql = require('mysql2/promise');
} catch (e) {
  mysql = null;
}

const USE_MYSQL = process.env.USE_MYSQL !== '0';
const DB_CONFIG = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD !== undefined ? process.env.DB_PASSWORD : 'root',
  database: process.env.DB_NAME || 'aawlab',
  charset: 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
  allowPublicKeyRetrieval: true,
};

let pool = null;
let enabled = false;
let writeChain = Promise.resolve();

function toMysqlDt(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace('T', ' ');
}

function fromMysqlDt(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const p = (n, w = 2) => String(n).padStart(w, '0');
    const s = `${val.getFullYear()}-${p(val.getMonth() + 1)}-${p(val.getDate())}T${p(val.getHours())}:${p(val.getMinutes())}:${p(val.getSeconds())}.${p(val.getMilliseconds(), 3)}Z`;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? val.toISOString() : d.toISOString();
  }
  const s = String(val).trim();
  if (!s) return '';
  if (s.includes('T')) return s;
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

function formatMysqlDateOnly(val) {
  if (!val) return '';
  if (val instanceof Date) {
    const p = (n) => String(n).padStart(2, '0');
    return `${val.getFullYear()}-${p(val.getMonth() + 1)}-${p(val.getDate())}`;
  }
  return String(val).slice(0, 10);
}

async function ensureSchemaColumns() {
  if (!pool) return;
  const addColIfMissing = async (table, col, ddl) => {
    const [rows] = await pool.query(`SHOW COLUMNS FROM ${table} LIKE ?`, [col]);
    if (!rows || rows.length === 0) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
    }
  };
  try {
    await addColIfMissing('training_sessions', 'target_min_mv', 'DECIMAL(8,2) DEFAULT NULL');
    await addColIfMissing('training_sessions', 'danger_threshold_mv', 'DECIMAL(8,2) DEFAULT NULL');
    await addColIfMissing('training_sessions', 'action', "VARCHAR(16) DEFAULT 'plantar'");
    await addColIfMissing('ankle_checkins', 'action', "VARCHAR(16) DEFAULT 'plantar'");
    await addColIfMissing('ankle_user_settings', 'target_sets', 'INT DEFAULT 20');
    await addColIfMissing('ankle_user_settings', 'action', "VARCHAR(16) DEFAULT 'plantar'");
    await pool.query('ALTER TABLE dictionaries MODIFY COLUMN label VARCHAR(512) NOT NULL');
  } catch (e) {
    console.warn('[MySQL] ensureSchemaColumns warning:', e.message);
  }
}

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(String(val));
  } catch (e) {
    return fallback;
  }
}

async function loadStoreFromMysql() {
  const [adminRows] = await pool.query('SELECT * FROM admin_users ORDER BY created_at ASC');
  const [patientRows] = await pool.query('SELECT * FROM patients ORDER BY created_at DESC');
  const [configRows] = await pool.query('SELECT * FROM threshold_configs');
  const [sessionRows] = await pool.query('SELECT * FROM training_sessions ORDER BY created_at DESC LIMIT 1000');
  const [alertRows] = await pool.query('SELECT * FROM safety_alerts ORDER BY created_at DESC LIMIT 500');
  const [checkinRows] = await pool.query('SELECT * FROM ankle_checkins ORDER BY checkin_date DESC');
  const [ankleSetRows] = await pool.query('SELECT * FROM ankle_user_settings');
  const [dictRows] = await pool.query('SELECT * FROM dictionaries WHERE enabled = 1 ORDER BY sort_order ASC, id ASC');
  const [compRows] = await pool.query('SELECT * FROM compliance_summary');

  const adminUsers = adminRows.map((r) => ({
    id: r.id,
    username: r.username,
    displayName: r.display_name || r.username,
    role: r.role || 'viewer',
    passwordHash: r.password_hash,
    enabled: Boolean(r.enabled),
    isDefault: r.username === 'admin',
    lastLoginAt: fromMysqlDt(r.last_login_at),
    createdAt: fromMysqlDt(r.created_at),
  }));

  const patients = patientRows.map((r) => ({
    id: r.id,
    name: r.name,
    ward: r.ward || '',
    nickName: r.nick_name || '',
    avatarUrl: r.avatar_url || '',
    wxOpenId: r.wx_open_id || undefined,
    wxCode: r.wx_code || '',
    muscle: r.muscle || '足踝肌群 (小腿前侧)',
    stage: r.stage || '',
    presetId: r.preset_id || 'mid_endurance',
    lastLoginAt: fromMysqlDt(r.last_login_at) || undefined,
    createdAt: fromMysqlDt(r.created_at),
    updatedAt: fromMysqlDt(r.updated_at) || undefined,
  }));

  const configs = {};
  for (const r of configRows) {
    const gp = parseJsonSafe(r.game_params_json, {});
    const eg = parseJsonSafe(r.enabled_games_json, {});
    configs[r.patient_id] = {
      patientId: r.patient_id,
      deviceId: r.device_id || r.patient_id,
      presetId: r.preset_id || 'mid_endurance',
      label: r.label || '全局默认安全康复方案',
      unit: r.unit || 'mV',
      recommendedGame: r.recommended_game || 'cruise',
      targetMinMv: Number(r.target_min_mv),
      releaseThresholdMv: Number(r.release_threshold_mv),
      warningThresholdMv: Number(r.warning_threshold_mv),
      dangerThresholdMv: Number(r.danger_threshold_mv),
      maxDisplayMv: Number(r.max_display_mv),
      lowerBoundPct: Number(r.lower_bound_pct),
      upperBoundPct: Number(r.upper_bound_pct),
      calibrationReps: Number(r.calibration_reps),
      targetReps: Number(r.target_reps),
      holdSec: Number(r.hold_sec),
      relaxSec: Number(r.rest_sec || 4),
      minInRangeRatio: Number(r.min_in_range_ratio !== undefined ? r.min_in_range_ratio : 60),
      relaxBoundPct: Number(r.relax_bound_pct !== undefined ? r.relax_bound_pct : 30),
      rampGraceMs: Number(r.ramp_grace_ms !== undefined ? r.ramp_grace_ms : 500),
      inactiveWarnDays: Number(r.inactive_warn_days !== undefined ? r.inactive_warn_days : 2),
      workSec: Number(r.work_sec),
      restSec: Number(r.rest_sec),
      sessionGoalSec: Number(r.session_goal_sec),
      sustainDurationMs: Number(r.sustain_duration_ms),
      cooldownMs: Number(r.cooldown_ms),
      autoPauseOnDanger: Boolean(r.auto_pause_on_danger),
      alertAudio: Boolean(r.alert_audio),
      alertVibrate: Boolean(r.alert_vibrate),
      notch50Hz: Boolean(r.notch_50hz),
      blockWhileCharging: Boolean(r.block_while_charging),
      redlineEnabled: Boolean(r.redline_enabled),
      difficultyRampEnabled: Boolean(r.difficulty_ramp_enabled),
      difficultyMaxScale: Number(r.difficulty_max_scale),
      difficultyRampSec: Number(r.difficulty_ramp_sec),
      battleEnabled: Boolean(r.battle_enabled),
      enabledGames: eg,
      gameParams: gp.gameParams || gp,
      beatParams: gp.beatParams || undefined,
      perGame: gp.perGame || undefined,
      checkinSlots: Array.isArray(gp.checkinSlots) ? gp.checkinSlots : undefined,
      defaultAction: ['plantar', 'dorsi', 'both'].includes(gp.defaultAction) ? gp.defaultAction : 'plantar',
      updatedAt: fromMysqlDt(r.updated_at),
    };
  }

  const sessions = sessionRows.map((r) => {
    const pCfg = configs[r.patient_id] || configs.default || {};
    const rMin = r.range_min_mv !== null && r.range_min_mv !== undefined ? Number(r.range_min_mv) : undefined;
    const rMax = r.range_max_mv !== null && r.range_max_mv !== undefined ? Number(r.range_max_mv) : undefined;
    const tMin = r.target_min_mv !== null && r.target_min_mv !== undefined
      ? Number(r.target_min_mv)
      : (rMin !== undefined ? rMin : Number(pCfg.targetMinMv || 70));
    const dLine = r.danger_threshold_mv !== null && r.danger_threshold_mv !== undefined
      ? Number(r.danger_threshold_mv)
      : Number(pCfg.dangerThresholdMv || 260);
    return {
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name || '',
      ward: r.ward || '',
      deviceId: r.device_id || '',
      gameMode: r.game_mode || 'cruise',
      gameTitle: r.game_title || '',
      foot: r.foot || undefined,
      action: r.action || undefined,
      posture: r.posture || undefined,
      score: Number(r.score || 0),
      qualifiedReps: Number(r.qualified_reps || 0),
      completedReps: Number(r.completed_reps || 0),
      underReps: Number(r.under_reps || 0),
      overReps: Number(r.over_reps || 0),
      relaxFailReps: Number(r.relax_fail_reps || 0),
      targetReps: Number(r.target_reps || 0),
      complianceRate: Number(r.compliance_rate || 0),
      durationSec: Number(r.duration_sec || 0),
      maxRmsMv: Number(r.max_rms_mv || 0),
      avgRmsMv: Number(r.avg_rms_mv || 0),
      baselineMv: Number(r.baseline_mv || 0),
      rangeMinMv: rMin,
      rangeMaxMv: rMax,
      targetMinMv: tMin,
      dangerThresholdMv: dLine,
      alertCount: Number(r.alert_count || 0),
      source: r.source === 'simulator' ? 'simulator' : 'ble',
      envelopeCurve: parseJsonSafe(r.envelope_curve, []),
      createdAt: fromMysqlDt(r.created_at),
    };
  });

  const alerts = alertRows.map((r) => {
    const ackIso = fromMysqlDt(r.ack_at) || undefined;
    return {
      id: r.id,
      patientId: r.patient_id,
      patientName: r.patient_name || '',
      deviceId: r.device_id || '',
      deviceName: r.device_name || '',
      level: r.level || 'danger',
      rmsMv: Number(r.rms_mv || 0),
      peakMv: Number(r.peak_mv || 0),
      thresholdMv: Number(r.threshold_mv || 0),
      sustainMs: Number(r.sustain_ms || 0),
      source: r.source === 'simulator' ? 'simulator' : 'ble',
      acknowledged: Boolean(r.acknowledged),
      note: r.note || '',
      createdAt: fromMysqlDt(r.created_at),
      ackAt: ackIso,
      ackedAt: ackIso,
    };
  });

  const ankleCheckins = {};
  for (const r of ankleSetRows) {
    ankleCheckins[r.patient_id] = {
      startDate: '',
      settings: {
        foot: r.foot === 'right' ? 'right' : 'left',
        action: ['plantar', 'dorsi', 'both'].includes(r.action) ? r.action : 'plantar',
        posture: r.posture === 'standing' ? 'standing' : 'lying',
        targetSets: Number(r.target_sets || 20),
        holdSec: Number(r.hold_sec || 6),
        personalBaseMv: r.personal_base_mv !== null ? Number(r.personal_base_mv) : 0,
        rangeMinMv: r.range_min_mv !== null ? Number(r.range_min_mv) : 0,
        rangeMaxMv: r.range_max_mv !== null ? Number(r.range_max_mv) : 0,
      },
      days: {},
    };
  }
  for (const r of checkinRows) {
    const pid = r.patient_id;
    if (!ankleCheckins[pid]) {
      ankleCheckins[pid] = { startDate: '', settings: {}, days: {} };
    }
    const dk = formatMysqlDateOnly(r.checkin_date);
    if (!ankleCheckins[pid].days[dk]) ankleCheckins[pid].days[dk] = {};
    ankleCheckins[pid].days[dk][r.slot_key] = {
      sets: Number(r.sets_completed || 0),
      qualifiedReps: Number(r.qualified_reps || 0),
      targetSets: Number(r.target_sets || 20),
      foot: r.foot || 'left',
      action: r.action || 'plantar',
      posture: r.posture || 'lying',
      mode: r.mode || 'keep',
      avgRmsMv: Number(r.avg_rms_mv || 0),
      baselineMv: Number(r.baseline_mv || 0),
      rangeMinMv: Number(r.range_min_mv || 0),
      rangeMaxMv: Number(r.range_max_mv || 0),
      complianceRate: Number(r.compliance_rate || 0),
      updatedAt: fromMysqlDt(r.updated_at),
    };
    if (!ankleCheckins[pid].startDate || dk < ankleCheckins[pid].startDate) {
      ankleCheckins[pid].startDate = dk;
    }
  }

  const muscles = [];
  const stages = [];
  for (const r of dictRows) {
    if (r.category === 'muscle') {
      muscles.push(r.label);
    } else if (r.category === 'stage') {
      const parsed = parseJsonSafe(r.label, null);
      if (parsed && parsed.short) {
        stages.push(parsed);
      } else {
        stages.push({
          id: `stage_${r.id}`,
          short: r.label,
          stage: r.label,
          desc: '',
          presetId: r.sort_order === 1 ? 'early_wakeup' : (r.sort_order === 3 ? 'late_power' : 'mid_endurance'),
        });
      }
    }
  }

  const complianceSummary = {};
  for (const r of compRows) {
    complianceSummary[r.patient_id] = {
      patientId: r.patient_id,
      totalSessions: Number(r.total_sessions || 0),
      avgCompliance: Number(r.avg_compliance || 0),
      totalDurationSec: Number(r.total_duration_sec || 0),
      totalAlerts: Number(r.total_alerts || 0),
      maxRmsMv: Number(r.max_rms_mv || 0),
      rows: parseJsonSafe(r.rows_json, []),
      updatedAt: fromMysqlDt(r.updated_at),
    };
  }

  return {
    schemaVersion: 2,
    adminUsers,
    patients,
    configs,
    sessions,
    alerts,
    ankleCheckins,
    dictionaries: muscles.length ? { muscles, stages } : undefined,
    complianceSummary,
  };
}

async function persistStoreToMysql(store) {
  if (!enabled || !pool) return;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. admin_users
    if (Array.isArray(store.adminUsers)) {
      const keepIds = [];
      for (const u of store.adminUsers) {
        keepIds.push(u.id);
        await conn.query(
          `INSERT INTO admin_users (id, username, display_name, role, password_hash, enabled, last_login_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             username=VALUES(username), display_name=VALUES(display_name), role=VALUES(role),
             password_hash=VALUES(password_hash), enabled=VALUES(enabled), last_login_at=VALUES(last_login_at)`,
          [
            u.id,
            u.username,
            u.displayName || u.username,
            u.role || 'viewer',
            u.passwordHash || '',
            u.enabled !== false ? 1 : 0,
            toMysqlDt(u.lastLoginAt),
            toMysqlDt(u.createdAt) || toMysqlDt(new Date().toISOString()),
          ]
        );
      }
      if (keepIds.length) {
        await conn.query(`DELETE FROM admin_users WHERE id NOT IN (${keepIds.map(() => '?').join(',')})`, keepIds);
      }
    }

    // 2. patients
    if (Array.isArray(store.patients)) {
      for (const p of store.patients) {
        await conn.query(
          `INSERT INTO patients (id, name, ward, nick_name, avatar_url, wx_open_id, wx_code, muscle, stage, preset_id, last_login_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name=VALUES(name), ward=VALUES(ward), nick_name=VALUES(nick_name), avatar_url=VALUES(avatar_url),
             wx_open_id=COALESCE(VALUES(wx_open_id), wx_open_id), wx_code=VALUES(wx_code),
             muscle=VALUES(muscle), stage=VALUES(stage), preset_id=VALUES(preset_id), last_login_at=VALUES(last_login_at)`,
          [
            p.id,
            p.name || p.id,
            p.ward || '',
            p.nickName || '',
            p.avatarUrl || '',
            p.wxOpenId || null,
            p.wxCode || '',
            p.muscle || '足踝肌群 (小腿前侧)',
            p.stage || '',
            p.presetId || 'mid_endurance',
            toMysqlDt(p.lastLoginAt),
            toMysqlDt(p.createdAt) || toMysqlDt(new Date().toISOString()),
          ]
        );
      }
    }

    // 3. threshold_configs
    if (store.configs && typeof store.configs === 'object') {
      for (const [pid, c] of Object.entries(store.configs)) {
        const gpPayload = {
          gameParams: c.gameParams || {},
          beatParams: c.beatParams || undefined,
          perGame: c.perGame || undefined,
          checkinSlots: Array.isArray(c.checkinSlots) ? c.checkinSlots : undefined,
          defaultAction: ['plantar', 'dorsi', 'both'].includes(c.defaultAction) ? c.defaultAction : 'plantar',
        };
        await conn.query(
          `INSERT INTO threshold_configs (
             patient_id, device_id, preset_id, label, unit, recommended_game,
             target_min_mv, release_threshold_mv, warning_threshold_mv, danger_threshold_mv, max_display_mv,
             lower_bound_pct, upper_bound_pct, calibration_reps, target_reps, hold_sec,
             min_in_range_ratio, relax_bound_pct, ramp_grace_ms, inactive_warn_days,
             work_sec, rest_sec, session_goal_sec, sustain_duration_ms, cooldown_ms,
             auto_pause_on_danger, alert_audio, alert_vibrate, notch_50hz, block_while_charging,
             redline_enabled, difficulty_ramp_enabled, difficulty_max_scale, difficulty_ramp_sec,
             battle_enabled, enabled_games_json, game_params_json
           ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             device_id=VALUES(device_id), preset_id=VALUES(preset_id), label=VALUES(label),
             recommended_game=VALUES(recommended_game), target_min_mv=VALUES(target_min_mv),
             release_threshold_mv=VALUES(release_threshold_mv), warning_threshold_mv=VALUES(warning_threshold_mv),
             danger_threshold_mv=VALUES(danger_threshold_mv), max_display_mv=VALUES(max_display_mv),
             lower_bound_pct=VALUES(lower_bound_pct), upper_bound_pct=VALUES(upper_bound_pct),
             calibration_reps=VALUES(calibration_reps), target_reps=VALUES(target_reps), hold_sec=VALUES(hold_sec),
             min_in_range_ratio=VALUES(min_in_range_ratio), relax_bound_pct=VALUES(relax_bound_pct),
             ramp_grace_ms=VALUES(ramp_grace_ms), inactive_warn_days=VALUES(inactive_warn_days),
             work_sec=VALUES(work_sec), rest_sec=VALUES(rest_sec), session_goal_sec=VALUES(session_goal_sec),
             sustain_duration_ms=VALUES(sustain_duration_ms), cooldown_ms=VALUES(cooldown_ms),
             auto_pause_on_danger=VALUES(auto_pause_on_danger), alert_audio=VALUES(alert_audio),
             alert_vibrate=VALUES(alert_vibrate), notch_50hz=VALUES(notch_50hz),
             block_while_charging=VALUES(block_while_charging), redline_enabled=VALUES(redline_enabled),
             difficulty_ramp_enabled=VALUES(difficulty_ramp_enabled), difficulty_max_scale=VALUES(difficulty_max_scale),
             difficulty_ramp_sec=VALUES(difficulty_ramp_sec), battle_enabled=VALUES(battle_enabled),
             enabled_games_json=VALUES(enabled_games_json), game_params_json=VALUES(game_params_json)`,
          [
            pid,
            c.deviceId || pid,
            c.presetId || 'mid_endurance',
            c.label || '全局默认安全康复方案',
            c.unit || 'mV',
            c.recommendedGame || 'cruise',
            Number(c.targetMinMv || 70),
            Number(c.releaseThresholdMv || 45),
            Number(c.warningThresholdMv || 180),
            Number(c.dangerThresholdMv || 260),
            Number(c.maxDisplayMv || 350),
            Number(c.lowerBoundPct || 70),
            Number(c.upperBoundPct || 130),
            Number(c.calibrationReps || 3),
            Number(c.targetReps || 20),
            Number(c.holdSec || 6),
            Number(c.minInRangeRatio !== undefined ? c.minInRangeRatio : 60),
            Number(c.relaxBoundPct !== undefined ? c.relaxBoundPct : 30),
            Number(c.rampGraceMs !== undefined ? c.rampGraceMs : 500),
            Number(c.inactiveWarnDays !== undefined ? c.inactiveWarnDays : 2),
            Number(c.workSec || 5),
            Number(c.relaxSec !== undefined ? c.relaxSec : (c.restSec || 4)),
            Number(c.sessionGoalSec || 120),
            Number(c.sustainDurationMs || 300),
            Number(c.cooldownMs || 2500),
            c.autoPauseOnDanger ? 1 : 0,
            c.alertAudio !== false ? 1 : 0,
            c.alertVibrate !== false ? 1 : 0,
            c.notch50Hz !== false ? 1 : 0,
            c.blockWhileCharging ? 1 : 0,
            c.redlineEnabled !== false ? 1 : 0,
            c.difficultyRampEnabled !== false ? 1 : 0,
            Number(c.difficultyMaxScale || 1.6),
            Number(c.difficultyRampSec || 90),
            c.battleEnabled !== false ? 1 : 0,
            JSON.stringify(c.enabledGames || {}),
            JSON.stringify(gpPayload),
          ]
        );
      }
    }

    // 4. training_sessions
    if (Array.isArray(store.sessions)) {
      for (const s of store.sessions) {
        await conn.query(
          `INSERT INTO training_sessions (
             id, patient_id, patient_name, ward, device_id, game_mode, game_title, foot, action, posture,
             score, qualified_reps, completed_reps, under_reps, over_reps, relax_fail_reps, target_reps,
             compliance_rate, duration_sec, max_rms_mv, avg_rms_mv, baseline_mv, range_min_mv, range_max_mv,
             target_min_mv, danger_threshold_mv, alert_count, source, envelope_curve, created_at
           ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             patient_name=VALUES(patient_name), ward=VALUES(ward), game_title=VALUES(game_title),
             action=COALESCE(VALUES(action), action),
             score=VALUES(score), qualified_reps=VALUES(qualified_reps), completed_reps=VALUES(completed_reps),
             under_reps=VALUES(under_reps), over_reps=VALUES(over_reps), relax_fail_reps=VALUES(relax_fail_reps),
             compliance_rate=VALUES(compliance_rate), duration_sec=VALUES(duration_sec),
             max_rms_mv=VALUES(max_rms_mv), avg_rms_mv=VALUES(avg_rms_mv), baseline_mv=VALUES(baseline_mv),
             range_min_mv=COALESCE(VALUES(range_min_mv), range_min_mv),
             range_max_mv=COALESCE(VALUES(range_max_mv), range_max_mv),
             target_min_mv=COALESCE(VALUES(target_min_mv), target_min_mv),
             danger_threshold_mv=COALESCE(VALUES(danger_threshold_mv), danger_threshold_mv),
             alert_count=VALUES(alert_count), source=VALUES(source), envelope_curve=VALUES(envelope_curve)`,
          [
            s.id,
            s.patientId || 'default',
            s.patientName || '',
            s.ward || '',
            s.deviceId || '',
            s.gameMode || 'cruise',
            s.gameTitle || '',
            s.foot || null,
            s.action || 'plantar',
            s.posture || null,
            Number(s.score || 0),
            Number(s.qualifiedReps || 0),
            Number(s.completedReps || 0),
            Number(s.underReps || 0),
            Number(s.overReps || 0),
            Number(s.relaxFailReps || 0),
            Number(s.targetReps || 0),
            Number(s.complianceRate || 0),
            Number(s.durationSec || 0),
            Number(s.maxRmsMv || 0),
            Number(s.avgRmsMv || 0),
            Number(s.baselineMv || 0),
            s.rangeMinMv !== undefined && s.rangeMinMv !== null ? Number(s.rangeMinMv) : null,
            s.rangeMaxMv !== undefined && s.rangeMaxMv !== null ? Number(s.rangeMaxMv) : null,
            s.targetMinMv !== undefined && s.targetMinMv !== null ? Number(s.targetMinMv) : null,
            s.dangerThresholdMv !== undefined && s.dangerThresholdMv !== null ? Number(s.dangerThresholdMv) : null,
            Number(s.alertCount || 0),
            (s.source || s.sourceMode) === 'simulator' ? 'simulator' : 'ble',
            JSON.stringify(Array.isArray(s.envelopeCurve) ? s.envelopeCurve : []),
            toMysqlDt(s.createdAt) || toMysqlDt(new Date().toISOString()),
          ]
        );
      }
    }

    // 5. safety_alerts
    if (Array.isArray(store.alerts)) {
      if (store.alerts.length === 0) {
        await conn.query('DELETE FROM safety_alerts');
      } else {
        const keepAlertIds = [];
        for (const a of store.alerts) {
          keepAlertIds.push(a.id);
          await conn.query(
            `INSERT INTO safety_alerts (
               id, patient_id, patient_name, device_id, device_name, level,
               rms_mv, peak_mv, threshold_mv, sustain_ms, source, acknowledged, note, created_at, ack_at
             ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE
               acknowledged=VALUES(acknowledged), note=VALUES(note), ack_at=VALUES(ack_at)`,
            [
              a.id,
              a.patientId || 'default',
              a.patientName || '',
              a.deviceId || '',
              a.deviceName || '',
              a.level || 'danger',
              Number(a.rmsMv || 0),
              Number(a.peakMv || a.rmsMv || 0),
              Number(a.thresholdMv || 0),
              Number(a.sustainMs || 0),
              a.source === 'simulator' ? 'simulator' : 'ble',
              a.acknowledged ? 1 : 0,
              a.note || '',
              toMysqlDt(a.createdAt) || toMysqlDt(new Date().toISOString()),
              toMysqlDt(a.ackedAt || a.ackAt),
            ]
          );
        }
        await conn.query(`DELETE FROM safety_alerts WHERE id NOT IN (${keepAlertIds.map(() => '?').join(',')})`, keepAlertIds);
      }
    }

    // 6. ankle_checkins & ankle_user_settings
    if (store.ankleCheckins && typeof store.ankleCheckins === 'object') {
      for (const [pid, rec] of Object.entries(store.ankleCheckins)) {
        const st = rec.settings || {};
        await conn.query(
          `INSERT INTO ankle_user_settings (patient_id, foot, action, posture, target_sets, hold_sec, personal_base_mv, range_min_mv, range_max_mv)
           VALUES (?,?,?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             foot=VALUES(foot), action=VALUES(action), posture=VALUES(posture), target_sets=VALUES(target_sets), hold_sec=VALUES(hold_sec),
             personal_base_mv=COALESCE(VALUES(personal_base_mv), personal_base_mv),
             range_min_mv=COALESCE(VALUES(range_min_mv), range_min_mv),
             range_max_mv=COALESCE(VALUES(range_max_mv), range_max_mv)`,
          [
            pid,
            st.foot === 'right' ? 'right' : 'left',
            ['plantar', 'dorsi', 'both'].includes(st.action) ? st.action : 'plantar',
            st.posture === 'standing' ? 'standing' : 'lying',
            Number(st.targetSets || 20),
            Number(st.holdSec || 6),
            st.personalBaseMv ? Number(st.personalBaseMv) : null,
            st.rangeMinMv ? Number(st.rangeMinMv) : null,
            st.rangeMaxMv ? Number(st.rangeMaxMv) : null,
          ]
        );
        const days = rec.days || {};
        for (const [dk, slotMap] of Object.entries(days)) {
          if (!slotMap || typeof slotMap !== 'object') continue;
          for (const [slotKey, sr] of Object.entries(slotMap)) {
            const sets = Number(sr.sets || 0);
            const target = Number(sr.targetSets || 20);
            const status = sets >= target ? 'done' : (sets > 0 ? 'partial' : 'none');
            await conn.query(
              `INSERT INTO ankle_checkins (
                 patient_id, checkin_date, slot_key, foot, action, posture, mode,
                 sets_completed, qualified_reps, target_sets, avg_rms_mv, baseline_mv,
                 range_min_mv, range_max_mv, compliance_rate, status
               ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
               ON DUPLICATE KEY UPDATE
                 foot=VALUES(foot), action=VALUES(action), posture=VALUES(posture), mode=VALUES(mode),
                 sets_completed=VALUES(sets_completed), qualified_reps=VALUES(qualified_reps),
                 target_sets=VALUES(target_sets), avg_rms_mv=VALUES(avg_rms_mv),
                 baseline_mv=VALUES(baseline_mv), range_min_mv=VALUES(range_min_mv),
                 range_max_mv=VALUES(range_max_mv), compliance_rate=VALUES(compliance_rate),
                 status=VALUES(status)`,
              [
                pid,
                dk,
                slotKey,
                sr.foot === 'right' ? 'right' : 'left',
                ['plantar', 'dorsi', 'both'].includes(sr.action) ? sr.action : 'plantar',
                sr.posture === 'standing' ? 'standing' : 'lying',
                sr.mode === 'beat' ? 'beat' : 'keep',
                sets,
                Number(sr.qualifiedReps || 0),
                target,
                Number(sr.avgRmsMv || 0),
                Number(sr.baselineMv || 0),
                Number(sr.rangeMinMv || 0),
                Number(sr.rangeMaxMv || 0),
                Number(sr.complianceRate || 0),
                status,
              ]
            );
          }
        }
      }
    }

    // 7. compliance_summary
    if (store.complianceSummary && typeof store.complianceSummary === 'object') {
      for (const [pid, cs] of Object.entries(store.complianceSummary)) {
        await conn.query(
          `INSERT INTO compliance_summary (patient_id, total_sessions, avg_compliance, total_duration_sec, total_alerts, max_rms_mv, rows_json)
           VALUES (?,?,?,?,?,?,?)
           ON DUPLICATE KEY UPDATE
             total_sessions=VALUES(total_sessions), avg_compliance=VALUES(avg_compliance),
             total_duration_sec=VALUES(total_duration_sec), total_alerts=VALUES(total_alerts),
             max_rms_mv=VALUES(max_rms_mv), rows_json=VALUES(rows_json)`,
          [
            pid,
            Number(cs.totalSessions || 0),
            Number(cs.avgCompliance || 0),
            Number(cs.totalDurationSec || 0),
            Number(cs.totalAlerts || 0),
            Number(cs.maxRmsMv || 0),
            JSON.stringify(cs.rows || []),
          ]
        );
      }
    }

    // 8. dictionaries
    if (store.dictionaries && typeof store.dictionaries === 'object') {
      const dMuscles = Array.isArray(store.dictionaries.muscles) ? store.dictionaries.muscles : [];
      const dStages = Array.isArray(store.dictionaries.stages) ? store.dictionaries.stages : [];
      if (dMuscles.length || dStages.length) {
        await conn.query('DELETE FROM dictionaries');
        const nowDt = toMysqlDt(new Date().toISOString());
        for (let i = 0; i < dMuscles.length; i++) {
          const lbl = String(dMuscles[i] || '').trim().slice(0, 120);
          if (!lbl) continue;
          await conn.query(
            'INSERT INTO dictionaries (category, label, sort_order, enabled, updated_at) VALUES (?, ?, ?, 1, ?)',
            ['muscle', lbl, i + 1, nowDt]
          );
        }
        for (let i = 0; i < dStages.length; i++) {
          const stObj = dStages[i];
          if (!stObj) continue;
          const lbl = typeof stObj === 'object' ? JSON.stringify(stObj).slice(0, 500) : String(stObj).slice(0, 120);
          await conn.query(
            'INSERT INTO dictionaries (category, label, sort_order, enabled, updated_at) VALUES (?, ?, ?, 1, ?)',
            ['stage', lbl, i + 1, nowDt]
          );
        }
      }
    }

    await conn.commit();
  } catch (err) {
    try { await conn.rollback(); } catch (e) {}
    console.error('[MySQL] persistStore error:', err.message);
  } finally {
    conn.release();
  }
}

async function init(seedStore) {
  if (!USE_MYSQL || !mysql) {
    enabled = false;
    return { ok: false, storage: 'json', store: seedStore };
  }
  try {
    pool = mysql.createPool(DB_CONFIG);
    await pool.query('SELECT 1');
    await ensureSchemaColumns();
    enabled = true;

    const loaded = await loadStoreFromMysql();
    const isEmpty = loaded.patients.length === 0 && loaded.adminUsers.length === 0;
    if (isEmpty && seedStore) {
      await persistStoreToMysql(seedStore);
      const reloaded = await loadStoreFromMysql();
      // Preserve dictionaries from seedStore if stages in MySQL are plain text
      if (seedStore.dictionaries && (!reloaded.dictionaries || !reloaded.dictionaries.stages.length)) {
        reloaded.dictionaries = seedStore.dictionaries;
      }
      console.log(`[MySQL] Seeded ${reloaded.patients.length} patients & ${reloaded.sessions.length} sessions into ${DB_CONFIG.database}`);
      return { ok: true, storage: 'mysql', store: reloaded };
    }
    console.log(`[MySQL] Connected to ${DB_CONFIG.host}:${DB_CONFIG.port}/${DB_CONFIG.database} (${loaded.patients.length} patients, ${loaded.sessions.length} sessions)`);
    return { ok: true, storage: 'mysql', store: loaded };
  } catch (err) {
    console.warn(`[MySQL] Unavailable (${err.message}), falling back to local store.json`);
    enabled = false;
    pool = null;
    return { ok: false, storage: 'json', store: seedStore };
  }
}

function queueSync(store) {
  if (!enabled) return;
  const snapshot = JSON.parse(JSON.stringify(store));
  writeChain = writeChain.then(() => persistStoreToMysql(snapshot));
  return writeChain;
}

function isMysqlEnabled() {
  return enabled;
}

module.exports = {
  init,
  queueSync,
  isMysqlEnabled,
  getPool: () => pool,
};
