'use strict';

const STORAGE_KEY = 'aawlab_sound_muted';

const SFX_PATHS = {
  tap: '/assets/audio/sfx_tap.wav',
  star: '/assets/audio/sfx_star.wav',
  jump: '/assets/audio/sfx_jump.wav',
  dino_jump: '/assets/audio/sfx_dino_jump.wav',
  laser: '/assets/audio/sfx_laser.wav',
  boom: '/assets/audio/sfx_boom.wav',
  slice: '/assets/audio/sfx_slice.wav',
  inflate_ok: '/assets/audio/sfx_inflate_ok.wav',
  error: '/assets/audio/sfx_error.wav',
  warn: '/assets/audio/sfx_warn.wav',
  win: '/assets/audio/sfx_win.wav',
};

const BGM_PATHS = {
  raiden: '/assets/audio/bgm_raiden.wav',
  dino: '/assets/audio/bgm_dino.wav',
  cruise: '/assets/audio/bgm_cruise.wav',
  inflate: '/assets/audio/bgm_inflate.wav',
  slice: '/assets/audio/bgm_slice.wav',
};

class SoundManager {
  constructor() {
    this.muted = false;
    try {
      this.muted = Boolean(wx.getStorageSync(STORAGE_KEY));
    } catch (e) {}
    this._bgm = null;
    this._bgmMode = 'cruise';
    this._bgmPlaying = false;
    this._sfxPool = {};
    this._lastSfxAt = {};
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      wx.setStorageSync(STORAGE_KEY, this.muted);
    } catch (e) {}
    if (this.muted) {
      this.pauseBgm();
    } else if (this._bgmPlaying) {
      this.startBgm(this._bgmMode);
    }
    return this.muted;
  }

  startBgm(mode) {
    const targetMode = (mode && BGM_PATHS[mode]) ? mode : (this._bgmMode || 'cruise');
    const targetSrc = BGM_PATHS[targetMode] || BGM_PATHS.cruise;
    this._bgmMode = targetMode;
    this._bgmPlaying = true;
    if (this.muted || !wx.createInnerAudioContext) return;
    try {
      if (!this._bgm) {
        this._bgm = wx.createInnerAudioContext();
        this._bgm.loop = true;
        this._bgm.volume = 0.28;
        this._bgm.onError(() => {});
      }
      if (this._bgm.src !== targetSrc) {
        this._bgm.stop();
        this._bgm.src = targetSrc;
      }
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

    // Defer native InnerAudioContext IPC off the Canvas2D render frame to eliminate 15-40ms frame hitches!
    setTimeout(() => {
      if (this.muted) return;
      try {
        let pair = this._sfxPool[name];
        if (!pair) {
          const mk = () => {
            const c = wx.createInnerAudioContext();
            c.src = SFX_PATHS[name];
            c.volume = name === 'warn' ? 0.75 : name === 'laser' ? 0.42 : 0.6;
            c.onError(() => {});
            return c;
          };
          // 2-slot voice pool avoids expensive stop()+decode reset on rapid coins/jumps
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
