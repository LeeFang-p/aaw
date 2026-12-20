'use strict';

/**
 * AAW sEMG Core BLE Direct Protocol Decoder & Signal Processor
 * Matches official AAWLab/sEMG-oss (examples/aawlab-semg-core-ble-direct)
 */

const SERVICE_UUID = '9f9a0001-2e8f-4b70-9f5d-7c4d1c000001';
const DATA_UUID = '9f9a0002-2e8f-4b70-9f5d-7c4d1c000001';
const CTRL_UUID = '9f9a0003-2e8f-4b70-9f5d-7c4d1c000001';
const DEVICE_NAME_PREFIX = 'AAWLab';

const MAGIC = 0xe3c3;
const PKT_RAW = 0x10;
const PKT_IMU = 0x11;
const PKT_STATUS = 0x12;

// Core 官方解码示例：所有包共用 flags，bit 1 表示正在充电，不能据此判定 USB 已拔。
const FLAG_CHARGING = 1 << 1;
const HEADER_LEN = 20;
const IMU_SAMPLE_LEN = 14;
const STATUS_LEN = 30;
const GYRO_DPS_PER_LSB = 0.0175;
const ACCEL_G_PER_LSB = 0.000122;

function decodePacket(arrayBuffer) {
  if (!arrayBuffer || arrayBuffer.byteLength < HEADER_LEN) {
    return { ok: false, reason: 'short_packet' };
  }
  const dv = new DataView(arrayBuffer);
  const magic = dv.getUint16(0, true);
  if (magic !== MAGIC) {
    return { ok: false, reason: 'bad_magic', magic };
  }

  const type = dv.getUint8(2);
  const flags = dv.getUint8(3);

  if (type === PKT_RAW) {
    const sequence = dv.getUint32(4, true);
    const firstSampleIndex = dv.getUint32(8, true);
    const startUs = dv.getUint32(12, true);
    const sampleRateHz = dv.getUint16(16, true) || 1600;
    const sampleCount = dv.getUint8(18);
    const deviceId = dv.getUint8(19);
    const expectedLen = HEADER_LEN + sampleCount * 2;
    if (sampleCount < 1 || dv.byteLength < expectedLen) {
      return { ok: false, reason: 'truncated_raw' };
    }
    const samplesMv = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      samplesMv[i] = dv.getInt16(HEADER_LEN + i * 2, true);
    }
    return {
      ok: true,
      type: 'raw',
      deviceId,
      flags,
      sequence,
      firstSampleIndex,
      startUs,
      sampleRateHz,
      sampleCount,
      samplesMv,
    };
  }

  if (type === PKT_IMU) {
    const sequence = dv.getUint32(4, true);
    const firstSampleIndex = dv.getUint32(8, true);
    const startUs = dv.getUint32(12, true);
    const sampleRateHz = dv.getUint16(16, true) || 120;
    const sampleCount = dv.getUint8(18);
    const deviceId = dv.getUint8(19);
    const expectedLen = HEADER_LEN + sampleCount * IMU_SAMPLE_LEN;
    if (sampleCount < 1 || dv.byteLength < expectedLen) {
      return { ok: false, reason: 'truncated_imu' };
    }
    const off = HEADER_LEN + (sampleCount - 1) * IMU_SAMPLE_LEN;
    // IMU 批次中间的短暂运动也要参与自检，避免仅查看最后一个采样。
    let motion = false;
    for (let pos = HEADER_LEN; pos <= off; pos += IMU_SAMPLE_LEN) {
      const norm = (i) => Math.hypot(dv.getInt16(i, true), dv.getInt16(i + 2, true), dv.getInt16(i + 4, true));
      if (norm(pos) * GYRO_DPS_PER_LSB > 30 || Math.abs(norm(pos + 6) * ACCEL_G_PER_LSB - 1) > 0.18) {
        motion = true;
        break;
      }
    }
    const latestSample = {
      gxDps: Number((dv.getInt16(off, true) * GYRO_DPS_PER_LSB).toFixed(2)),
      gyDps: Number((dv.getInt16(off + 2, true) * GYRO_DPS_PER_LSB).toFixed(2)),
      gzDps: Number((dv.getInt16(off + 4, true) * GYRO_DPS_PER_LSB).toFixed(2)),
      axG: Number((dv.getInt16(off + 6, true) * ACCEL_G_PER_LSB).toFixed(4)),
      ayG: Number((dv.getInt16(off + 8, true) * ACCEL_G_PER_LSB).toFixed(4)),
      azG: Number((dv.getInt16(off + 10, true) * ACCEL_G_PER_LSB).toFixed(4)),
      status: dv.getUint8(off + 12),
    };
    return {
      ok: true,
      type: 'imu',
      deviceId,
      flags,
      sequence,
      firstSampleIndex,
      startUs,
      sampleRateHz,
      sampleCount,
      latestSample,
      motion,
    };
  }

  if (type === PKT_STATUS) {
    if (dv.byteLength < STATUS_LEN) {
      return { ok: false, reason: 'truncated_status' };
    }
    return {
      ok: true,
      type: 'status',
      flags,
      uptimeMs: dv.getUint32(4, true),
      rawSeq: dv.getUint32(8, true),
      imuSeq: dv.getUint32(12, true),
      rawNotifyDrop: dv.getUint32(16, true),
      imuNotifyDrop: dv.getUint32(20, true),
      batteryMv: dv.getUint16(24, true),
      mtu: dv.getUint16(26, true),
      deviceId: dv.getUint8(28),
    };
  }

  return { ok: false, reason: 'unknown_type', type };
}

function encodeCtrlCommand(text) {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0xff;
  }
  return bytes.buffer;
}

/**
 * sEMG Signal Processor:
 * 20Hz Butterworth HPF -> 450Hz LPF -> 50Hz Comb + 50Hz Notch -> Lead-Off (No-Skin) Gate -> Sliding RMS + EMA
 */
function makeBiquad() {
  return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 };
}

function stepBiquad(f, x) {
  const y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
  f.x2 = f.x1;
  f.x1 = x;
  f.y2 = f.y1;
  f.y1 = y;
  return y;
}

function strongMains(ring, next, count, fs, preRms) {
  // 50 Hz 附近的大幅窄带干扰可能与其他噪声叠加，不能只看陷波后剩余多少。
  // 最多观察最近 100 ms，避免摘下电极前的旧信号稀释工频占比。
  if (preRms <= 90 || count < Math.ceil(fs * 0.04)) return false;
  const len = Math.min(count, Math.round(fs * 0.1));
  const c = 2 * Math.cos(2 * Math.PI * 50 / fs);
  let a = 0, b = 0, sumSq = 0;
  for (let i = 0; i < len; i++) {
    const v = ring[(next + ring.length - len + i) % ring.length];
    sumSq += v * v;
    const y = v + c * a - b;
    b = a;
    a = y;
  }
  const power = 2 * (a * a + b * b - c * a * b);
  return sumSq > 0 && power >= 0.55 * len * sumSq;
}

class EmgSignalProcessor {
  constructor(options = {}) {
    this.sampleRateHz = options.sampleRateHz || 1600;
    this.notch50Hz = options.notch50Hz !== false;
    this.windowSize = options.windowSize || 160; // 100ms @ 1600Hz (fast, responsive sEMG envelope)
    this.attackAlpha = options.attackAlpha || 0.48; // Snappy rise on fist clench
    this.releaseAlpha = options.releaseAlpha || 0.22; // Crisp relaxation recovery so consecutive jumps re-arm fast
    this.waveformSize = options.waveformSize || 90;

    this.ring = new Float32Array(this.windowSize);
    this.hpfRing = new Float32Array(this.windowSize);
    this.ringIdx = 0;
    this.ringCount = 0;

    // 50Hz All-Harmonic IIR Comb Notch Filter (nulls 0, 50, 100, 150, 200, 250, 300, 350, 400... Hz!)
    this._initComb(this.sampleRateHz);

    this.waveform = new Array(this.waveformSize).fill(0);
    this.smoothedRmsMv = 0;
    this.rawRmsMv = 0;
    this.baselineMv = 0;

    this.leadOff = false;
    this.leadOffReason = '';
    this._leadOffBadStreak = 0;
    this._leadOffGoodStreak = 0;
    this._highAirStreak = 0;

    this._initFilters(this.sampleRateHz);
  }

  _initComb(fs) {
    const safeFs = Math.max(200, Number(fs) || 1600);
    this.combN = Math.max(4, Math.round(safeFs / 50)); // 32 samples @ 1600Hz
    // Pole radius alpha directly = 0.90 (NOT r^32 = 0.138!), keeping notches razor-narrow at 50/100/150...Hz
    // so 95%+ of real broadband muscle sEMG passes through with zero loss!
    this.combRN = 0.90;
    this.combG = (1 + this.combRN) * 0.5;
    this.combX = new Float32Array(this.combN);
    this.combY = new Float32Array(this.combN);
    this.combIdx = 0;
  }

  _stepComb(x) {
    const p = this.combIdx;
    const y = this.combG * (x - this.combX[p]) + this.combRN * this.combY[p];
    this.combX[p] = x;
    this.combY[p] = y;
    this.combIdx = (p + 1) % this.combN;
    return y;
  }

  _initFilters(fs) {
    const safeFs = Math.max(200, Number(fs) || 1600);
    this._initComb(safeFs);

    // 1. 20Hz 2nd-order Butterworth High-Pass Filter (kills DC offset & electrode motion drift)
    this.hpf = makeBiquad();
    {
      const w0 = (2 * Math.PI * 20) / safeFs;
      const cosW0 = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 0.70710678);
      const a0 = 1 + alpha;
      this.hpf.b0 = (1 + cosW0) / 2 / a0;
      this.hpf.b1 = -(1 + cosW0) / a0;
      this.hpf.b2 = (1 + cosW0) / 2 / a0;
      this.hpf.a1 = (-2 * cosW0) / a0;
      this.hpf.a2 = (1 - alpha) / a0;
    }

    // 2. 450Hz 2nd-order Butterworth Low-Pass Filter (kills high-freq RF noise)
    this.lpf = makeBiquad();
    {
      const fc = Math.min(450, safeFs * 0.42);
      const w0 = (2 * Math.PI * fc) / safeFs;
      const cosW0 = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 0.70710678);
      const a0 = 1 + alpha;
      this.lpf.b0 = (1 - cosW0) / 2 / a0;
      this.lpf.b1 = (1 - cosW0) / a0;
      this.lpf.b2 = (1 - cosW0) / 2 / a0;
      this.lpf.a1 = (-2 * cosW0) / a0;
      this.lpf.a2 = (1 - alpha) / a0;
    }

    // 3. 50Hz Notch Filter (Q=8 to robustly reject real 49-51Hz AC mains hum)
    this.notch1 = makeBiquad();
    {
      const w0 = (2 * Math.PI * 50) / safeFs;
      const cosW0 = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 8);
      const a0 = 1 + alpha;
      this.notch1.b0 = 1 / a0;
      this.notch1.b1 = (-2 * cosW0) / a0;
      this.notch1.b2 = 1 / a0;
      this.notch1.a1 = (-2 * cosW0) / a0;
      this.notch1.a2 = (1 - alpha) / a0;
    }

    // 4. 100Hz 2nd-Harmonic Mains Notch Filter (Q=12)
    this.notch2 = makeBiquad();
    {
      const w0 = (2 * Math.PI * 100) / safeFs;
      const cosW0 = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 12);
      const a0 = 1 + alpha;
      this.notch2.b0 = 1 / a0;
      this.notch2.b1 = (-2 * cosW0) / a0;
      this.notch2.b2 = 1 / a0;
      this.notch2.a1 = (-2 * cosW0) / a0;
      this.notch2.a2 = (1 - alpha) / a0;
    }

    // 5. 150Hz 3rd-Harmonic Mains Notch Filter (Q=12, suppresses laptop/charger SMPS harmonics)
    this.notch3 = makeBiquad();
    {
      const w0 = (2 * Math.PI * 150) / safeFs;
      const cosW0 = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * 12);
      const a0 = 1 + alpha;
      this.notch3.b0 = 1 / a0;
      this.notch3.b1 = (-2 * cosW0) / a0;
      this.notch3.b2 = 1 / a0;
      this.notch3.a1 = (-2 * cosW0) / a0;
      this.notch3.a2 = (1 - alpha) / a0;
    }
  }

  setNotch50Hz(enabled) {
    this.notch50Hz = Boolean(enabled);
  }

  commitBaseline(mv) {
    this.baselineMv = mv;
    this.smoothedRmsMv = 0;
  }

  pushSamples(samplesMv, sampleRateHz, options = {}) {
    const isSimulated = Boolean(options.simulated);
    if (sampleRateHz && sampleRateHz !== this.sampleRateHz) {
      this.sampleRateHz = sampleRateHz;
      this._initFilters(sampleRateHz);
    }

    const n = samplesMv.length;
    let sumAbsBatch = 0;
    let clipCount = 0;
    let flatCount = 0;
    let prevRaw = n > 0 ? samplesMv[0] : 0;

    for (let i = 0; i < n; i++) {
      const raw = samplesMv[i];
      if (Math.abs(raw) >= 4500) clipCount++;
      if (i > 0 && Math.abs(raw - prevRaw) < 0.01) flatCount++;
      prevRaw = raw;

      // 20Hz HPF -> 450Hz LPF
      let hp = stepBiquad(this.hpf, raw);
      hp = stepBiquad(this.lpf, hp);
      this.hpfRing[this.ringIdx] = hp;

      let x = hp;
      if (this.notch50Hz) {
        // First suppress all 50Hz harmonics (50/100/150/200/250/300/350/400Hz) via periodic comb notch,
        // then polish fundamental 50Hz with biquad notch — eliminates 600+ mV dry-electrode harmonic hum!
        x = this._stepComb(x);
        x = stepBiquad(this.notch1, x);
      }

      if (options.check) {
        options.check.sample(raw, hp, x, this.sampleRateHz, options.moving, this.leadOffReason);
      }
      this.ring[this.ringIdx] = x;
      this.ringIdx = (this.ringIdx + 1) % this.windowSize;
      if (this.ringCount < this.windowSize) this.ringCount++;
      sumAbsBatch += Math.abs(x);
    }

    // Remove residual window DC mean & compute RMS of both pre-notch (20-450Hz) and post-comb-notch signals
    let meanClean = 0;
    let meanHpf = 0;
    const cnt = Math.max(1, this.ringCount);
    for (let i = 0; i < this.ringCount; i++) {
      meanClean += this.ring[i];
      meanHpf += this.hpfRing[i];
    }
    meanClean /= cnt;
    meanHpf /= cnt;

    let sqClean = 0;
    let sqHpf = 0;
    for (let i = 0; i < this.ringCount; i++) {
      const v = this.ring[i] - meanClean;
      const vh = this.hpfRing[i] - meanHpf;
      sqClean += v * v;
      sqHpf += vh * vh;
    }
    const rawRms = Math.sqrt(sqClean / cnt);
    const hpfRms = Math.sqrt(sqHpf / cnt);
    this.rawRmsMv = Number(rawRms.toFixed(1));

    // Lead-Off / Floating-Electrode Detection (real BLE hardware only)
    const preNotchRmsMv = Number(hpfRms.toFixed(1));
    let reason = '';
    if (!isSimulated && n > 0) {
      const clipRatio = clipCount / n;
      const flatRatio = flatCount / Math.max(1, n - 1);
      const linePickup = strongMains(this.hpfRing, this.ringIdx, cnt, this.sampleRateHz, hpfRms);
      const mainsDominated = linePickup || (this.notch50Hz && hpfRms > 90 && rawRms < 0.16 * hpfRms);
      const saturated = clipRatio > 0.18 || hpfRms > 1600 || rawRms > 1000;
      const stuckFlat = flatRatio > 0.72 && hpfRms < 1.8;

      if (mainsDominated) reason = 'mains_hum';
      else if (saturated) reason = 'saturated';
      else if (stuckFlat) reason = 'flatline';

      const isBad = Boolean(reason);

      if (isBad) {
        this._leadOffBadStreak += 1;
        this._leadOffGoodStreak = 0;
        if (linePickup || saturated || this._leadOffBadStreak >= 2) {
          this.leadOff = true;
          this.leadOffReason = reason;
        }
      } else {
        this._leadOffGoodStreak += 1;
        this._leadOffBadStreak = 0;
        if (this._leadOffGoodStreak >= 6) {
          this.leadOff = false;
          this.leadOffReason = '';
        }
      }
    } else {
      this.leadOff = false;
      this.leadOffReason = '';
      this._highAirStreak = 0;
    }

    if (this.leadOff) {
      // Hard-gate floating-air garbage waveform to 0 so games & alerts never false-trigger!
      this.smoothedRmsMv = 0;
      this.waveform.push(0);
      if (this.waveform.length > this.waveformSize) this.waveform.shift();
      return {
        rawRmsMv: 0,
        diagRawMv: this.rawRmsMv,
        preNotchRmsMv,
        rmsMv: 0,
        baselineMv: this.baselineMv,
        leadOff: true,
        leadOffReason: this.leadOffReason,
        contactQuality: 'lead_off',
        waveform: this.waveform,
      };
    }

    const floor = this.baselineMv > 0 ? this.baselineMv : (isSimulated ? 0 : 4);
    const rawCal = Math.max(0, rawRms - floor);
    const calibrated = (!isSimulated && rawCal < 2.5) ? 0 : rawCal;
    const alpha = calibrated >= this.smoothedRmsMv ? this.attackAlpha : this.releaseAlpha;
    this.smoothedRmsMv = Number(
      (alpha * calibrated + (1 - alpha) * this.smoothedRmsMv).toFixed(1)
    );

    const batchPoint = Number((sumAbsBatch / Math.max(1, n)).toFixed(1));
    this.waveform.push(batchPoint);
    if (this.waveform.length > this.waveformSize) {
      this.waveform.shift();
    }

    const contactQuality = (!isSimulated && (hpfRms - rawRms > 90 || rawRms > 450)) ? 'fair' : 'good';

    return {
      rawRmsMv: this.rawRmsMv,
      diagRawMv: this.rawRmsMv,
      preNotchRmsMv,
      rmsMv: this.smoothedRmsMv,
      baselineMv: this.baselineMv,
      leadOff: false,
      leadOffReason: '',
      contactQuality,
      waveform: this.waveform,
    };
  }
}

module.exports = {
  SERVICE_UUID,
  DATA_UUID,
  CTRL_UUID,
  DEVICE_NAME_PREFIX,
  MAGIC,
  PKT_RAW,
  PKT_IMU,
  PKT_STATUS,
  HEADER_LEN,
  FLAG_CHARGING,
  IMU_SAMPLE_LEN,
  STATUS_LEN,
  decodePacket,
  encodeCtrlCommand,
  EmgSignalProcessor,
};
