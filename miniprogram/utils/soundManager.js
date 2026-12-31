'use strict';

const api = require('./api');

const STORAGE_KEY = 'aawlab_sound_muted';
const VOICE_STORAGE_KEY = 'aawlab_voice_enabled';

const SFX_PATHS = {
  tap: '/assets/audio/sfx_tap.mp3',
  hit: '/assets/audio/sfx_hit.mp3',
  star: '/assets/audio/sfx_star.mp3',
  jump: '/assets/audio/sfx_jump.mp3',
  dino_jump: '/assets/audio/sfx_dino_jump.mp3',
  laser: '/assets/audio/sfx_laser.mp3',
  boom: '/assets/audio/sfx_boom.mp3',
  slice: '/assets/audio/sfx_slice.mp3',
  inflate_ok: '/assets/audio/sfx_inflate_ok.mp3',
  error: '/assets/audio/sfx_error.mp3',
  warn: '/assets/audio/sfx_warn.mp3',
  win: '/assets/audio/sfx_win.mp3',
};

// Dedicated studio-synthesized local BGM loops (instant 0ms playback, zero 404 risk!)
const LOCAL_BGM_PATHS = {
  raiden: '/assets/audio/bgm_edm.mp3',
  dino: '/assets/audio/bgm_arcade.mp3',
  cruise: '/assets/audio/bgm_calm.mp3',
  inflate: '/assets/audio/bgm_city.mp3',
  slice: '/assets/audio/bgm_arcade.mp3',
  keep: '/assets/audio/bgm_calm.mp3',
  calm: '/assets/audio/bgm_calm.mp3',
  city: '/assets/audio/bgm_city.mp3',
  edm: '/assets/audio/bgm_edm.mp3',
  beat: '/assets/audio/bgm_edm.mp3',
  arcade: '/assets/audio/bgm_arcade.mp3',
};

// Full-length commercial studio MP3 streams served from backend /h5/assets/audio/
const REMOTE_BGM_FILES = {
  keep: 'bgm_calm.mp3',
  calm: 'bgm_calm.mp3',
  cruise: 'bgm_calm.mp3',
  city: 'bgm_city.mp3',
  inflate: 'bgm_city.mp3',
  edm: 'bgm_edm.mp3',
  beat: 'bgm_edm.mp3',
  raiden: 'bgm_edm.mp3',
  arcade: 'bgm_arcade.mp3',
  dino: 'bgm_arcade.mp3',
  slice: 'bgm_arcade.mp3',
};

const VOICE_PATHS = {
  ready: '/assets/voice/v_ready.mp3',
  countdown: '/assets/voice/v_countdown.mp3',
  cal_start: '/assets/voice/v_cal_start.mp3',
  cal_dorsi: '/assets/voice/v_cal_dorsi.mp3',
  cal_done: '/assets/voice/v_cal_done.mp3',
  press: '/assets/voice/v_press.mp3',
  press_hold: '/assets/voice/v_press_hold.mp3',
  dorsi: '/assets/voice/v_dorsi.mp3',
  dorsi_hold: '/assets/voice/v_dorsi_hold.mp3',
  relax: '/assets/voice/v_relax.mp3',
  relax_soft: '/assets/voice/v_relax_soft.mp3',
  good: '/assets/voice/v_good.mp3',
  great: '/assets/voice/v_great.mp3',
  under: '/assets/voice/v_under.mp3',
  over: '/assets/voice/v_over.mp3',
  redline: '/assets/voice/v_redline.mp3',
  relax_warn: '/assets/voice/v_relax_warn.mp3',
  half: '/assets/voice/v_half.mp3',
  last3: '/assets/voice/v_last3.mp3',
  done_great: '/assets/voice/v_done_great.mp3',
  done_ok: '/assets/voice/v_done_ok.mp3',
};

class SoundManager {
  constructor() {
    this.muted = false;
    this.voiceEnabled = true;
    try {
      this.muted = Boolean(wx.getStorageSync(STORAGE_KEY));
      const v = wx.getStorageSync(VOICE_STORAGE_KEY);
      if (v === false) this.voiceEnabled = false;
    } catch (e) {}
    this._bgm = null;
    this._bgmMode = 'cruise';
    this._bgmBaseVolume = 0.26;
    this._bgmPlaying = false;
    this._sfxPool = {};
    this._lastSfxAt = {};
    this._voiceCtx = null;
    this._lastVoiceAt = 0;
    this._duckTimer = null;
  }

  isMuted() {
    return this.muted;
  }

  isVoiceEnabled() {
    return this.voiceEnabled;
  }

  setVoiceEnabled(on) {
    this.voiceEnabled = Boolean(on);
    try {
      wx.setStorageSync(VOICE_STORAGE_KEY, this.voiceEnabled);
    } catch (e) {}
    if (!this.voiceEnabled && this._voiceCtx) {
      try { this._voiceCtx.stop(); } catch (e) {}
    }
    return this.voiceEnabled;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      wx.setStorageSync(STORAGE_KEY, this.muted);
    } catch (e) {}
    if (this.muted) {
      this.pauseBgm();
      if (this._voiceCtx) try { this._voiceCtx.stop(); } catch (e) {}
    } else if (this._bgmPlaying) {
      this.startBgm(this._bgmMode);
    }
    return this.muted;
  }

  _resolveBgmSrc(mode, preferLocal = false) {
    const localSrc = LOCAL_BGM_PATHS[mode] || LOCAL_BGM_PATHS.cruise;
    if (preferLocal) return localSrc;
    const remoteFile = REMOTE_BGM_FILES[mode];
    const base = api && typeof api.getApiBase === 'function' ? api.getApiBase() : '';
    if (remoteFile && base && /^https?:\/\//i.test(base)) {
      return `${base}/h5/assets/audio/${remoteFile}`;
    }
    return localSrc;
  }

  startBgm(mode) {
    const targetMode = (mode && LOCAL_BGM_PATHS[mode]) ? mode : (this._bgmMode || 'edm');
    const localSrc = LOCAL_BGM_PATHS[targetMode] || LOCAL_BGM_PATHS.edm;
    const isRhythm = ['edm', 'arcade', 'city', 'calm', 'beat'].includes(targetMode);
    this._bgmBaseVolume = isRhythm ? (targetMode === 'calm' ? 0.58 : 0.72) : 0.30;
    this._bgmMode = targetMode;
    this._bgmPlaying = true;
    if (this.muted || !wx.createInnerAudioContext) return;
    try {
      if (!this._bgm) {
        this._bgm = wx.createInnerAudioContext();
        this._bgm.loop = true;
        this._bgm.obeyMuteSwitch = false;
      }
      if (this._bgm.src !== localSrc) {
        this._bgm.stop();
        this._bgm.src = localSrc;
      }
      this._bgm.volume = this._bgmBaseVolume;
      this._bgm.play();
    } catch (e) {}
  }

  pauseBgm() {
    if (this._bgm) {
      try {
        this._bgm.pause();
      } catch (e) {}
    }
  }

  stopBgm() {
    this._bgmPlaying = false;
    if (this._bgm) {
      try {
        this._bgm.stop();
      } catch (e) {}
    }
  }

  getBgmTime() {
    if (this._bgm && this._bgmPlaying && !this.muted) {
      const t = Number(this._bgm.currentTime);
      if (Number.isFinite(t) && t >= 0) return t;
    }
    return -1;
  }

  /**
   * Play natural Mandarin rehab coach voice cue with smooth Keep-style BGM ducking.
   */
  playVoice(key, opts = {}) {
    if (this.muted || !this.voiceEnabled || !VOICE_PATHS[key] || !wx.createInnerAudioContext) return;
    const now = Date.now();
    const minGap = opts.priority ? 350 : (opts.minIntervalMs || 900);
    if (now - this._lastVoiceAt < minGap) return;
    this._lastVoiceAt = now;

    setTimeout(() => {
      if (this.muted || !this.voiceEnabled) return;
      try {
        if (!this._voiceCtx) {
          this._voiceCtx = wx.createInnerAudioContext();
          this._voiceCtx.volume = 0.96;
          this._voiceCtx.onEnded(() => this._restoreBgmVolume());
          this._voiceCtx.onStop(() => this._restoreBgmVolume());
          this._voiceCtx.onError(() => this._restoreBgmVolume());
        }
        // Duck BGM smoothly while coach speaks
        if (this._bgm && this._bgmPlaying) {
          this._bgm.volume = Math.max(0.08, this._bgmBaseVolume * 0.42);
        }
        if (this._duckTimer) clearTimeout(this._duckTimer);
        this._duckTimer = setTimeout(() => this._restoreBgmVolume(), 4200);

        this._voiceCtx.stop();
        this._voiceCtx.src = VOICE_PATHS[key];
        this._voiceCtx.play();
      } catch (e) {}
    }, 0);
  }

  _restoreBgmVolume() {
    if (this._duckTimer) {
      clearTimeout(this._duckTimer);
      this._duckTimer = null;
    }
    if (this._bgm && this._bgmPlaying && !this.muted) {
      try { this._bgm.volume = this._bgmBaseVolume; } catch (e) {}
    }
  }

  playError(vibrate = true) {
    this.playSfx('error', 180);
    if (vibrate && wx.vibrateShort) {
      wx.vibrateShort({ type: 'heavy', fail() {} });
    }
  }

  playSfx(name, minIntervalMs = 70) {
    if (this.muted || !SFX_PATHS[name] || !wx.createInnerAudioContext) return;
    const now = Date.now();
    if (this._lastSfxAt[name] && now - this._lastSfxAt[name] < minIntervalMs) return;
    this._lastSfxAt[name] = now;

    setTimeout(() => {
      if (this.muted) return;
      try {
        let pair = this._sfxPool[name];
        if (!pair) {
          const mk = () => {
            const c = wx.createInnerAudioContext();
            c.src = SFX_PATHS[name];
            c.volume = name === 'warn' ? 0.72 : name === 'laser' ? 0.40 : 0.58;
            c.onError(() => {});
            return c;
          };
          pair = { list: [mk(), mk()], idx: 0 };
          this._sfxPool[name] = pair;
        }
        const ctx = pair.list[pair.idx];
        pair.idx = (pair.idx + 1) % pair.list.length;
        if (typeof ctx.seek === 'function') ctx.seek(0);
        ctx.play();
      } catch (e) {}
    }, 0);
  }
}

module.exports = new SoundManager();
