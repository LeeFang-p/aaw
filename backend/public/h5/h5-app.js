'use strict';

(function () {
  const SERVICE_UUID = '9f9a0001-2e8f-4b70-9f5d-7c4d1c000001';
  const DATA_UUID = '9f9a0002-2e8f-4b70-9f5d-7c4d1c000001';
  const CTRL_UUID = '9f9a0003-2e8f-4b70-9f5d-7c4d1c000001';
  const MAGIC = 0xe3c3;
  const PKT_RAW = 0x10;
  const PKT_STATUS = 0x12;
  const FLAG_CHARGING = 1 << 1;
  const HEADER_LEN = 20;
  const STATUS_LEN = 30;
  const SYNC_INTERVAL_MS = 5 * 60 * 1000;
  // 自动兼容 `/h5/` 与反代子路径 `/aawLab/h5/`
  const H5_ROOT = window.location.pathname.replace(/\/h5(?:\/.*)?$/, '').replace(/\/+$/, '');
  const _origH5Fetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      input = H5_ROOT + input;
    }
    return _origH5Fetch(input, init);
  };
  const IMG_BASE = `${H5_ROOT}/h5/assets/images/`;
  const AUD_BASE = `${H5_ROOT}/h5/assets/audio/`;

  // Clinical-Grade H5 sEMG Processor: 20-450Hz Band-Pass + 50/100Hz Dual Notch + Lead-Off Gate + Asymmetric Envelope
  function makeBiquad() { return { b0: 1, b1: 0, b2: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 }; }
  function stepBiquad(f, x) {
    const y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2;
    f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y;
    return y;
  }
  class H5EmgProcessor {
    constructor() {
      this.fs = 1600;
      this.win = 240; // 150ms @ 1600Hz
      this.ring = new Float32Array(this.win);
      this.hpfRing = new Float32Array(this.win);
      this.idx = 0; this.cnt = 0;
      this.smoothed = 0; this.leadOff = false;
      this._bad = 0; this._good = 0;
      this.init(1600);
    }
    init(fs) {
      const sfs = Math.max(200, fs || 1600);
      this.fs = sfs;
      const setHPF = (f, fc) => {
        const w0 = (2 * Math.PI * fc) / sfs, c = Math.cos(w0), a = Math.sin(w0) / (2 * 0.70710678), a0 = 1 + a;
        f.b0 = (1 + c) / 2 / a0; f.b1 = -(1 + c) / a0; f.b2 = (1 + c) / 2 / a0; f.a1 = (-2 * c) / a0; f.a2 = (1 - a) / a0;
      };
      const setLPF = (f, fc) => {
        const w0 = (2 * Math.PI * Math.min(fc, sfs * 0.42)) / sfs, c = Math.cos(w0), a = Math.sin(w0) / (2 * 0.70710678), a0 = 1 + a;
        f.b0 = (1 - c) / 2 / a0; f.b1 = (1 - c) / a0; f.b2 = (1 - c) / 2 / a0; f.a1 = (-2 * c) / a0; f.a2 = (1 - a) / a0;
      };
      const setNotch = (f, f0, Q) => {
        const w0 = (2 * Math.PI * f0) / sfs, c = Math.cos(w0), a = Math.sin(w0) / (2 * Q), a0 = 1 + a;
        f.b0 = 1 / a0; f.b1 = (-2 * c) / a0; f.b2 = 1 / a0; f.a1 = (-2 * c) / a0; f.a2 = (1 - a) / a0;
      };
      this.hpf = makeBiquad(); setHPF(this.hpf, 20);
      this.lpf = makeBiquad(); setLPF(this.lpf, 450);
      this.n1 = makeBiquad(); setNotch(this.n1, 50, 8);
      this.combN = Math.max(4, Math.round(sfs / 50));
      this.combRN = 0.90;
      this.combG = (1 + this.combRN) * 0.5;
      this.combX = new Float32Array(this.combN);
      this.combY = new Float32Array(this.combN);
      this.combIdx = 0;
    }
    stepComb(x) {
      const p = this.combIdx;
      const y = this.combG * (x - this.combX[p]) + this.combRN * this.combY[p];
      this.combX[p] = x; this.combY[p] = y;
      this.combIdx = (p + 1) % this.combN;
      return y;
    }
    push(samples, fs) {
      if (fs && fs !== this.fs) this.init(fs);
      const n = samples.length;
      let clip = 0, flat = 0, prev = n > 0 ? samples[0] : 0;
      for (let i = 0; i < n; i++) {
        const raw = samples[i];
        if (Math.abs(raw) >= 4500) clip++;
        if (i > 0 && Math.abs(raw - prev) < 0.01) flat++;
        prev = raw;
        let hp = stepBiquad(this.lpf, stepBiquad(this.hpf, raw));
        this.hpfRing[this.idx] = hp;
        const x = stepBiquad(this.n1, this.stepComb(hp));
        this.ring[this.idx] = x;
        this.idx = (this.idx + 1) % this.win;
        if (this.cnt < this.win) this.cnt++;
      }
      const cnt = Math.max(1, this.cnt);
      let mC = 0, mH = 0;
      for (let i = 0; i < this.cnt; i++) { mC += this.ring[i]; mH += this.hpfRing[i]; }
      mC /= cnt; mH /= cnt;
      let sqC = 0, sqH = 0;
      for (let i = 0; i < this.cnt; i++) { const vc = this.ring[i] - mC, vh = this.hpfRing[i] - mH; sqC += vc * vc; sqH += vh * vh; }
      const rawRms = Math.sqrt(sqC / cnt);
      const hpfRms = Math.sqrt(sqH / cnt);
      // 与小程序/后端 100% 一致的空气悬空过滤标准（>90mV 工频占比、饱和 >1000mV、平直死线、2.5mV 死区）
      const mainsDom = hpfRms > 90 && rawRms / Math.max(1, hpfRms) < 0.16;
      const sat = (clip / Math.max(1, n) > 0.18) || hpfRms > 1600 || rawRms > 1000;
      const flatLine = (flat / Math.max(1, n - 1) > 0.72) && hpfRms < 1.8;
      const bad = mainsDom || sat || flatLine;
      if (bad) { this._bad++; this._good = 0; if (sat || this._bad >= 2) this.leadOff = true; }
      else { this._good++; this._bad = 0; if (this._good >= 6) this.leadOff = false; }
      if (this.leadOff) { this.smoothed = 0; return { rmsMv: 0, leadOff: true }; }
      const rawCal = Math.max(0, rawRms - 4);
      const cal = rawCal < 2.5 ? 0 : rawCal;
      const a = cal >= this.smoothed ? 0.44 : 0.20;
      this.smoothed = Math.round((a * cal + (1 - a) * this.smoothed) * 10) / 10;
      return { rmsMv: this.smoothed, leadOff: false };
    }
  }
  const emgProc = new H5EmgProcessor();

  const GAMES = [
    {
      id: 'raiden', name: '雷电战机', tag: '空战协调', badgeClass: 'b-blue', cover: IMG_BASE + 'cover_raiden.jpg',
      tiles: [
        { img: IMG_BASE + 'raiden_jet.png', label: '控力走位', sub: '发力移位自动开火' },
        { img: IMG_BASE + 'star_gold.png', label: '拾取强化', sub: '击落敌机连击加分' },
        { img: IMG_BASE + 'ks_boss_core.png', label: '击溃母舰', sub: '勿超红线防过热' },
      ],
    },
    {
      id: 'dino', name: '快跑小恐龙', tag: '轻重大小跳 · 弹簧云桥 · 狂热撞飞', badgeClass: 'b-green', cover: IMG_BASE + 'cover_dino.jpg',
      tiles: [
        { img: IMG_BASE + 'sp_dino.png', label: '轻重大小跳', sub: '轻握小跳·重握高跳' },
        { img: IMG_BASE + 'kd_spring1.png', label: '弹簧上云桥', sub: '飞上高台放松吃钻' },
        { img: IMG_BASE + 'kd_gem.png', label: '5连狂热冲刺', sub: '金身无敌撞飞障碍' },
      ],
    },
    {
      id: 'cruise', name: '晴空热气球', tag: '慢肌耐力', badgeClass: 'b-amber', cover: IMG_BASE + 'cover_cruise.jpg',
      tiles: [
        { img: IMG_BASE + 'balloon_mascot_hero.png', label: '乘风巡航', sub: '平稳发力收集金星' },
        { img: IMG_BASE + 'sp_ptero.png', label: '绕开飞鸟', sub: '精准控高防擦碰' },
        { img: IMG_BASE + 'storm_cloud.png', label: '避开雷云', sub: '勿超顶部安全红线' },
      ],
    },
    {
      id: 'inflate', name: '活力投篮王', tag: '多点三分赛 · 花球火力全开', badgeClass: 'b-teal', cover: IMG_BASE + 'cover_inflate.jpg',
      tiles: [
        { img: IMG_BASE + 'kb_moneyball.png', label: '弧槽甜点', sub: '多点跑位瞄绿区松手' },
        { img: IMG_BASE + 'sp_target.png', label: '花球与金板', sub: '双倍暴击·3连中无限火球' },
        { img: IMG_BASE + 'kd_spring1.png', label: '弹簧空接', sub: '轻抛踩弹簧高弧入网' },
      ],
    },
    {
      id: 'slice', name: '极速切水果', tag: '抛物线飞果 · 霸王连斩', badgeClass: 'b-coral', cover: IMG_BASE + 'cover_slice.jpg', wide: true,
      tiles: [
        { img: IMG_BASE + 'sp_gold_boss.png', label: '霸王巨果连斩', sub: '5连快斩爆星晋级道场' },
        { img: IMG_BASE + 'sp_katana.png', label: '飞果入圈即斩', sub: '多果齐发一刀双斩暴击' },
        { img: IMG_BASE + 'sp_bomb.png', label: '见雷保持放松', sub: '铁雷过圈不发力加分' },
      ],
    },
  ];

  // Preload all real Mini Program sprites for HTML5 Canvas
  const SPRITES = {};
  [
    ['jet', 'raiden_jet.png'],
    ['ksWingman', 'ks_wingman.png'],
    ['ksEnemy1', 'ks_enemy1.png'],
    ['ksEnemy2', 'ks_enemy2.png'],
    ['ksBossCore', 'ks_boss_core.png'],
    ['ksBossWing', 'ks_boss_wing.png'],
    ['ksTurret', 'ks_turret.png'],
    ['ksMeteor1', 'ks_meteor1.png'],
    ['ksOrbitalBg', 'ks_orbital_bg.jpg'],
    ['ringGold', 'sp_ring_gold.png'],
    ['slingshot', 'sp_slingshot.png'],
    ['target', 'sp_target.png'],
    ['kbShooter', 'kb_shooter_sheet.png'],
    ['kbDefender', 'kb_defender_sheet.png'],
    ['kbMoneyball', 'kb_moneyball.png'],
    ['kdSpring0', 'kd_spring0.png'],
    ['kdSpring1', 'kd_spring1.png'],
    ['katana', 'sp_katana.png'],
    ['board', 'sp_board.png'],
    ['dino', 'sp_dino.png'],
    ['dinoSheet', 'kd_dino_sheet.png'],
    ['kdWasp', 'kd_wasp_sheet.png'],
    ['kdSandMid', 'kd_sand_mid.png'],
    ['kdSandCtr', 'kd_sand_ctr.png'],
    ['kdPyramid', 'kd_pyramid.png'],
    ['cactus', 'sp_cactus.png'],
    ['ptero', 'sp_ptero.png'],
    ['pteroWback', 'sp_ptero_wback.png'],
    ['pteroBody', 'sp_ptero_body.png'],
    ['pteroWfront', 'sp_ptero_wfront.png'],
    ['balloon', 'balloon_mascot_hero.png'],
    ['crCanopy', 'cr_canopy.png'],
    ['crBasket', 'cr_basket.png'],
    ['crBlimp', 'cr_blimp.png'],
    ['crSkyChest', 'cr_sky_chest.png'],
    ['crIslandMill', 'cr_island_mill.png'],
    ['crIslandTree', 'cr_island_tree.png'],
    ['crCloud', 'cr_cloud.png'],
    ['crStorm', 'cr_storm.png'],
    ['storm', 'storm_cloud.png'],
    ['melon', 'sp_melon.png'],
    ['melonHalf', 'sp_melon_half.png'],
    ['orange', 'sp_orange.png'],
    ['orangeHalf', 'sp_orange_half.png'],
    ['kiwi', 'sp_kiwi.png'],
    ['kiwiHalf', 'sp_kiwi_half.png'],
    ['dragon', 'sp_dragon.png'],
    ['dragonHalf', 'sp_dragon_half.png'],
    ['goldBoss', 'sp_gold_boss.png'],
    ['freeze', 'sp_freeze.png'],
    ['bomb', 'sp_bomb.png'],
    ['msPilot', 'ms_pilot.png'],
    ['msKnight', 'ms_knight.png'],
    ['msCaptain', 'ms_captain.png'],
    ['msCheer', 'ms_cheer.png'],
    ['msSamurai', 'ms_samurai.png'],
    ['star', 'star_gold.png'],
    ['mascot', 'mascot_xyeyy.png'],
    ['sky', 'sky_bg.jpg'],
  ].forEach(([k, file]) => {
    const im = new Image();
    im.src = IMG_BASE + file;
    SPRITES[k] = im;
  });

  // Real .wav BGM + SFX Audio Engine (same files as Mini Program)
  let bgmAudio = null;
  const sfxCache = {};
  let muted = false;
  function playSfx(name) {
    if (muted) return;
    try {
      const a = sfxCache[name] || (sfxCache[name] = new Audio(AUD_BASE + 'sfx_' + name + '.wav'));
      a.currentTime = 0;
      a.volume = 0.65;
      a.play().catch(() => {});
    } catch (e) {}
  }
  function startBgm(mode) {
    stopBgm();
    if (muted) return;
    try {
      bgmAudio = new Audio(AUD_BASE + 'bgm_' + (mode === 'runner' ? 'dino' : mode) + '.wav');
      bgmAudio.loop = true;
      bgmAudio.volume = 0.35;
      bgmAudio.play().catch(() => {});
    } catch (e) {}
  }
  function stopBgm() {
    if (bgmAudio) {
      bgmAudio.pause();
      bgmAudio = null;
    }
  }

  const USER_STORAGE_KEY = 'aaw_h5_user_v1';
  function initUniqueUser() {
    const urlPid = (new URLSearchParams(location.search).get('patientId') || '').trim();
    if (urlPid && urlPid !== 'default') {
      return { id: urlPid, name: urlPid, locked: true };
    }
    try {
      const saved = JSON.parse(localStorage.getItem(USER_STORAGE_KEY) || 'null');
      if (saved && saved.id && saved.id !== 'default') {
        return { id: String(saved.id), name: String(saved.name || '训练伙伴'), locked: false };
      }
    } catch (e) {}
    const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
    const fresh = { id: 'H5' + rand, name: '训练伙伴', locked: false };
    try { localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ id: fresh.id, name: fresh.name })); } catch (e) {}
    return fresh;
  }
  const uniqueUser = initUniqueUser();

  const state = {
    patientId: uniqueUser.id,
    userName: uniqueUser.name,
    userLockedByUrl: uniqueUser.locked,
    patients: [],
    config: {
      targetMinMv: 70,
      releaseThresholdMv: 45,
      warningThresholdMv: 180,
      dangerThresholdMv: 260,
      maxDisplayMv: 350,
      difficultyRampEnabled: true,
      difficultyMaxScale: 1.6,
      difficultyRampSec: 90,
      sustainDurationMs: 300,
      cooldownMs: 2500,
      autoPauseOnDanger: false,
      enabledGames: { raiden: true, dino: true, cruise: true, inflate: true, slice: true },
      gameParams: { initialLives: 5, baseSpeedScale: 1.0, bombEnabled: true, showGuideOnStart: true, raidenBossSec: 18, sliceBombRate: 16 },
    },
    sourceMode: 'simulator',
    bleConnected: false,
    bleDeviceName: '',
    bleDevice: null,
    bleStage: 'idle',
    blePktsWindow: 0,
    bleSignalText: '良好',
    leadOff: false,
    rmsMv: 0,
    manualHold: false,
    surgeUntil: 0,
    simPhase: 0,
    lastSyncAt: 0,
  };

  const $ = (id) => document.getElementById(id);
  const lobbyView = $('lobbyView');
  const gameView = $('gameView');
  const canvas = $('h5Canvas');
  const ctx = canvas.getContext('2d');

  function renderUserIdentity() {
    if ($('userDisplayName')) {
      $('userDisplayName').textContent = state.userName || '训练伙伴';
    }
  }

  async function loadPatientsAndConfig() {
    renderUserIdentity();
    try {
      const sRes = await fetch(`/api/sessions?patientId=${encodeURIComponent(state.patientId)}&limit=50`).then((r) => r.json());
      if (sRes.ok && sRes.sessions && $('totalScoreVal')) {
        const sum = sRes.sessions.reduce((acc, x) => acc + Number(x.score || 0), 0);
        $('totalScoreVal').textContent = sum;
      }
    } catch (e) {}
    await fetchConfig();
  }

  async function fetchConfig() {
    try {
      const res = await fetch(`/api/config?patientId=${encodeURIComponent(state.patientId)}`).then((r) => r.json());
      if (res.ok && res.config) state.config = res.config;
      if (res.ok && res.patient && res.patient.name) {
        state.userName = res.patient.name;
        if (!state.userLockedByUrl) {
          try { localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ id: state.patientId, name: state.userName })); } catch (e) {}
        }
        renderUserIdentity();
      }
      state.lastSyncAt = Date.now();
    } catch (e) {}
    updateSummaryLine();
    renderGameGrid();
  }

  function renderGameGrid() {
    const enabled = state.config.enabledGames || {};
    const openGames = GAMES.filter((g) => enabled[g.id] !== false);
    $('openCountText').textContent = `已开放 ${openGames.length} 款`;
    const grid = $('gameGrid');
    if (!openGames.length) {
      grid.innerHTML = '<div class="empty-box">暂未开放任何训练模式，请在后台开启。</div>';
      return;
    }
    grid.innerHTML = openGames.map((g) => `
      <div class="cartridge ${g.wide ? 'wide' : ''}" data-mode="${g.id}">
        <img class="cart-art" src="${g.cover}" alt="${g.name}" />
        <div class="cart-shade"></div>
        <div class="cart-badge ${g.badgeClass}">${g.tag}</div>
        <div class="cart-bottom">
          <div>
            <div class="cart-name">${g.name}</div>
            <div class="star-row">
              <img src="${IMG_BASE}star_gold.png" alt="" />
              <img src="${IMG_BASE}star_gold.png" alt="" />
              <img src="${IMG_BASE}star_gold.png" alt="" />
            </div>
          </div>
          <div class="go-btn">${g.wide ? '立即开玩' : '开玩'}</div>
        </div>
      </div>
    `).join('');
    grid.querySelectorAll('.cartridge').forEach((card) => {
      card.addEventListener('click', () => {
        playSfx('tap');
        enterGame(card.dataset.mode);
      });
    });
  }

  function openProfileModal() {
    if (!$('profileModal')) return;
    $('profIdVal').textContent = state.patientId;
    $('profNameInput').value = state.userName || '';
    if ($('profWardInput')) $('profWardInput').value = state.userWard || '';
    $('profileModal').classList.add('show');
  }
  function closeProfileModal() {
    if ($('profileModal')) $('profileModal').classList.remove('show');
  }
  async function saveUserProfile() {
    const name = String(($('profNameInput') && $('profNameInput').value) || '').trim().slice(0, 20);
    const ward = String(($('profWardInput') && $('profWardInput').value) || '').trim().slice(0, 30);
    if (!name) return;
    state.userName = name;
    state.userWard = ward;
    renderUserIdentity();
    try {
      const r = await fetch('/api/patients/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: state.patientId,
          realName: name,
          nickName: name,
          ward,
          agreedPrivacy: true,
        }),
      }).then((x) => x.json());
      if (r.ok && r.patient && r.patient.id) {
        state.patientId = r.patient.id;
        state.userName = r.patient.name || name;
        state.userWard = r.patient.ward || ward;
      }
    } catch (e) {}
    if (!state.userLockedByUrl) {
      try { localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({ id: state.patientId, name: state.userName, ward: state.userWard })); } catch (e) {}
    }
    renderUserIdentity();
    closeProfileModal();
    loadPatientsAndConfig();
  }
  if ($('userProfileBtn')) $('userProfileBtn').addEventListener('click', openProfileModal);
  if ($('profMask')) $('profMask').addEventListener('click', closeProfileModal);
  if ($('profCloseBtn')) $('profCloseBtn').addEventListener('click', closeProfileModal);
  if ($('profSaveBtn')) $('profSaveBtn').addEventListener('click', saveUserProfile);

  function updateGuidePrecheck() {
    const box = $('precheckBox');
    const startBtn = $('guideStartBtn');
    if (!box || !startBtn) return;
    if (state.sourceMode !== 'ble') {
      box.style.display = 'none';
      startBtn.classList.remove('is-locked');
      startBtn.textContent = '开始挑战';
      return;
    }
    box.style.display = 'block';
    const dot = $('pcDot'), title = $('pcTitle'), right = $('pcRight'), steps = $('pcSteps');
    if (!state.bleConnected) {
      box.className = 'precheck-box is-off';
      dot.className = 'pc-dot d-off';
      title.textContent = '传感器蓝牙已断开';
      right.textContent = '一键重连';
      steps.style.display = 'none';
      startBtn.classList.add('is-locked');
      startBtn.textContent = '请先重连传感器';
    } else if (state.leadOff) {
      box.className = 'precheck-box is-warn';
      dot.className = 'pc-dot d-warn';
      title.textContent = '电极未贴紧皮肤';
      right.textContent = '检测中';
      steps.style.display = 'flex';
      startBtn.classList.add('is-locked');
      startBtn.textContent = '请先贴紧电极片';
    } else {
      box.className = 'precheck-box';
      dot.className = 'pc-dot d-ok';
      title.textContent = '电极已紧密贴合皮肤';
      right.textContent = `${state.rmsMv.toFixed(1)} mV`;
      steps.style.display = 'none';
      startBtn.classList.remove('is-locked');
      startBtn.textContent = '开始挑战';
    }
  }
  $('pcRight').addEventListener('click', () => { if (state.sourceMode === 'ble' && !state.bleConnected) openBleModal(); });

  function calcBatteryPct(mv) {
    const v = Number(mv);
    if (!Number.isFinite(v) || v < 2500) return null;
    const curve = [[3350,0],[3550,10],[3650,20],[3710,30],[3750,40],[3790,50],[3840,60],[3900,70],[3980,80],[4080,90],[4180,100]];
    if (v <= 3350) return 0; if (v >= 4180) return 100;
    for (let i = 1; i < curve.length; i++) {
      const [v0, p0] = curve[i - 1], [v1, p1] = curve[i];
      if (v <= v1) return Math.round(p0 + ((v - v0) / (v1 - v0)) * (p1 - p0));
    }
    return 100;
  }

  function calcChargeEta(pct) {
    if (!state.rawCharging) { state._chgStartAt = 0; state._chgStartPct = null; return ''; }
    if (pct === null) return '预计约 45 分钟充满';
    if (pct >= 99) return '已充满';
    const now = Date.now();
    if (!state._chgStartAt || state._chgStartPct === null || pct < state._chgStartPct) {
      state._chgStartAt = now; state._chgStartPct = pct;
    }
    const cc = pct < 80 ? (80 - pct) * 0.75 : 0;
    const cv = (100 - Math.max(80, pct)) * 1.35;
    let est = cc + cv;
    const elMin = (now - state._chgStartAt) / 60000;
    const gain = pct - state._chgStartPct;
    if (elMin >= 1 && gain >= 2) {
      const obs = (100 - pct) * Math.max(0.35, Math.min(2.5, elMin / gain));
      est = est * 0.55 + obs * 0.45;
    }
    const mins = Math.max(1, Math.min(150, Math.round(est)));
    if (mins <= 3) return '即将充满';
    if (mins >= 60) {
      const h = Math.floor(mins / 60), m = mins % 60;
      return m > 0 ? `约 ${h} 小时 ${m} 分钟充满` : `约 ${h} 小时充满`;
    }
    return `约 ${mins} 分钟充满`;
  }

  function getSavedPersonalForce() {
    try {
      const raw = localStorage.getItem(`aaw_h5_pf_${state.patientId || 'default'}`);
      const p = raw ? JSON.parse(raw) : null;
      return p && p.peakMv > 0 ? p : null;
    } catch (e) { return null; }
  }

  function updateSummaryLine() {
    const cfg = state.config || {};
    const rlOn = cfg.redlineEnabled !== false;
    const dangerMv = Math.max(120, Number(cfg.dangerThresholdMv || 260));
    const maxDisp = Math.max(dangerMv * 1.25, Number(cfg.maxDisplayMv || 350));
    const isAirOff = state.sourceMode === 'ble' && state.leadOff;
    const cleanRms = isAirOff ? 0 : Number(state.rmsMv || 0);
    const fillPct = isAirOff ? 0 : Math.max(0, Math.min(100, Math.round((cleanRms / maxDisp) * 100)));
    const markerPct = Math.max(45, Math.min(90, Math.round((dangerMv / maxDisp) * 100)));
    let zone = 'safe';
    if (!isAirOff && rlOn && cleanRms >= dangerMv) zone = 'danger';
    else if (!isAirOff && rlOn && cleanRms >= dangerMv * 0.8) zone = 'warn';

    if ($('h5RlFill')) {
      $('h5RlFill').style.width = `${fillPct}%`;
      $('h5RlFill').className = `h5-rl-fill${zone !== 'safe' ? (' is-' + zone) : ''}`;
      $('h5RlDangerZone').style.display = rlOn ? 'block' : 'none';
      $('h5RlDangerZone').style.left = `${markerPct}%`;
      $('h5RlMarker').style.display = rlOn ? 'block' : 'none';
      $('h5RlMarker').style.left = `${markerPct}%`;
    }
    if ($('h5PlayerCard')) $('h5PlayerCard').classList.toggle('is-redline', zone === 'danger');
    if ($('h5RlBreachBanner')) {
      $('h5RlBreachBanner').style.display = (zone === 'danger' && !G.active) ? 'flex' : 'none';
      if (zone === 'danger') {
        $('h5RlBreachTxt').textContent = `超过安全红线 · 请立即放松（${cleanRms.toFixed(0)} / ${dangerMv} mV）`;
        if (navigator.vibrate && Date.now() - (state._lastHomeVib || 0) >= 1800) {
          state._lastHomeVib = Date.now();
          try { navigator.vibrate([200, 80, 200]); } catch (e) {}
        }
      }
    }

    // Top pill battery + charging bar
    const batPct = state.sourceMode === 'simulator' ? 90 : calcBatteryPct(state.batteryMv);
    const eta = calcChargeEta(batPct);
    const showBat = state.bleConnected || state.sourceMode === 'simulator';
    if ($('h5TopBatWrap')) {
      $('h5TopBatWrap').style.display = showBat ? 'inline-flex' : 'none';
      $('h5TopBatFill').style.width = `${batPct !== null ? batPct : 50}%`;
      $('h5TopBatPct').textContent = batPct !== null ? `${batPct}%` : '--%';
      $('h5TopBatPct').classList.toggle('is-chg', Boolean(state.rawCharging));
      $('h5TopBat').className = `h5-ios-bat${(!state.rawCharging && batPct !== null && batPct <= 20) ? ' is-low' : (state.rawCharging ? ' is-chg' : '')}`;
      $('h5TopBatShine').style.display = state.rawCharging ? 'block' : 'none';
      $('h5TopChgBolt').style.display = state.rawCharging ? 'inline' : 'none';
    }
    if ($('h5ChgBar')) {
      $('h5ChgBar').style.display = (state.bleConnected && state.rawCharging) ? 'flex' : 'none';
      if (state.rawCharging) {
        $('h5BarBatFill').style.width = `${batPct !== null ? batPct : 65}%`;
        $('h5ChgBarTitle').textContent = `正在充电${batPct !== null ? (' · ' + batPct + '%') : ''}`;
        $('h5ChgBarEta').textContent = eta || '预计约 45 分钟充满';
      }
    }

    if (isAirOff) {
      $('cfgSummary').textContent = '电极未贴合皮肤 · 已自动过滤悬空干扰';
    } else {
      $('cfgSummary').textContent = `肌电 ${cleanRms.toFixed(1)} mV · ${rlOn ? ('安全红线 ' + dangerMv + ' mV ›') : '红线已关闭 ›'}`;
    }
    if ($('bleModal').classList.contains('show') && state.bleConnected) {
      const card = $('bleConnCard');
      card.style.display = 'flex';
      card.classList.toggle('is-warn', state.leadOff);
      $('bleConnName').textContent = state.bleDeviceName || 'AAWLab sEMG';
      const batTxt = batPct !== null ? ` · 电量 ${batPct}%` : '';
      const chgTxt = state.rawCharging && eta ? ` · ${eta}` : '';
      $('bleConnSub').textContent = state.leadOff
        ? `未贴合皮肤 · 信号${state.bleSignalText}${batTxt}`
        : `实时 ${cleanRms.toFixed(1)} mV · 信号${state.bleSignalText}${batTxt}${chgTxt}`;
    }
    updateGuidePrecheck();
  }

  function setBleStage(stage, title, sub) {
    state.bleStage = stage;
    const el = $('bleStage');
    el.className = `ble-stage is-${stage}`;
    if (title) $('bleStageTitle').textContent = title;
    if (sub) $('bleStageSub').textContent = sub;
    const btn = $('bleActionBtn');
    if (stage === 'connecting') {
      btn.textContent = '正在握手配对...';
      btn.className = 'ble-btn ghost';
    } else if (stage === 'paired') {
      btn.textContent = '配对成功';
      btn.className = 'ble-btn primary';
    } else {
      btn.textContent = state.bleConnected ? '重新搜索传感器' : '搜索并配对 AAW sEMG Core';
      btn.className = 'ble-btn primary';
    }
  }

  function openBleModal() {
    $('bleModal').classList.add('show');
    $('bleConnCard').style.display = state.bleConnected ? 'flex' : 'none';
    if ($('bleReconnectBtn')) {
      $('bleReconnectBtn').style.display = (!state.bleConnected && state.bleDevice) ? 'block' : 'none';
    }
    setBleStage(
      'idle',
      state.bleConnected ? '传感器已连接' : '准备连接 AAW sEMG Core',
      state.bleConnected ? `实时 ${state.rmsMv.toFixed(1)} mV · 信号链路正常` : '支持 Chrome / Edge 浏览器低功耗蓝牙直连'
    );
  }
  function closeBleModal() { $('bleModal').classList.remove('show'); }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let bleConnecting = false;

  function onBleDataPacket(ev) {
    const dv = ev.target && ev.target.value;
    if (!dv || dv.byteLength < HEADER_LEN) return;
    const magic = dv.getUint16(0, true);
    const type = dv.getUint8(2);
    const flags = dv.getUint8(3);
    if (magic !== MAGIC) return;
    state.rawCharging = Boolean(flags & FLAG_CHARGING);
    if (type === PKT_RAW) {
      state.blePktsWindow += 1;
      const fs = dv.getUint16(16, true) || 1600;
      const cnt = dv.getUint8(18);
      if (cnt >= 1 && dv.byteLength >= HEADER_LEN + cnt * 2) {
        const samples = new Float32Array(cnt);
        for (let i = 0; i < cnt; i++) samples[i] = dv.getInt16(HEADER_LEN + i * 2, true);
        const res = emgProc.push(samples, fs);
        state.rmsMv = res.rmsMv;
        state.leadOff = res.leadOff;
      }
    } else if (type === PKT_STATUS && dv.byteLength >= STATUS_LEN) {
      const mv = dv.getUint16(24, true);
      if (mv > 0 && mv !== 65535) state.batteryMv = mv;
    }
  }

  async function safeWriteCtrl(ctrlChar, text) {
    if (!ctrlChar) return;
    const cmd = new TextEncoder().encode(text);
    try {
      if (ctrlChar.properties && ctrlChar.properties.writeWithoutResponse && ctrlChar.writeValueWithoutResponse) {
        await ctrlChar.writeValueWithoutResponse(cmd);
      } else if (ctrlChar.writeValueWithResponse) {
        await ctrlChar.writeValueWithResponse(cmd);
      } else if (ctrlChar.writeValue) {
        await ctrlChar.writeValue(cmd);
      }
    } catch (e) {}
  }

  function releaseBleDevice(dev) {
    if (state._statusTimer) { clearInterval(state._statusTimer); state._statusTimer = null; }
    state.ctrlChar = null;
    if (state.dataChar) {
      try { state.dataChar.removeEventListener('characteristicvaluechanged', onBleDataPacket); } catch (e) {}
      state.dataChar = null;
    }
    const target = dev || state.bleDevice;
    if (target && target.gatt && target.gatt.connected) {
      try { target.gatt.disconnect(); } catch (e) {}
    }
  }

  async function connectDeviceGatt(dev, maxAttempts = 3) {
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        if (attempt > 1) {
          setBleStage('connecting', `正在配对 ${dev.name || 'AAW sEMG Core'}`, `第 ${attempt}/${maxAttempts} 次握手重试...`);
          releaseBleDevice(dev);
          await sleep(450);
        }
        const server = dev.gatt.connected ? dev.gatt : await dev.gatt.connect();
        // Windows WinRT BLE 需要短暂稳定时间，否则 getPrimaryService/startNotifications 易报 GATT 错误
        await sleep(300);
        if (!server.connected) throw new Error('GATT 连接刚建立即断开，正在重试');
        const service = await server.getPrimaryService(SERVICE_UUID);
        const dataChar = await service.getCharacteristic(DATA_UUID);
        try { dataChar.removeEventListener('characteristicvaluechanged', onBleDataPacket); } catch (e) {}
        dataChar.addEventListener('characteristicvaluechanged', onBleDataPacket);
        await dataChar.startNotifications();
        state.dataChar = dataChar;

        // 连接成功后主动请求一次 status 电量包（非致命）
        try {
          const ctrlChar = await service.getCharacteristic(CTRL_UUID);
          state.ctrlChar = ctrlChar;
          setTimeout(() => { safeWriteCtrl(ctrlChar, 'status'); }, 800);
          if (state._statusTimer) clearInterval(state._statusTimer);
          state._statusTimer = setInterval(() => {
            if (state.bleConnected && state.ctrlChar) safeWriteCtrl(state.ctrlChar, 'status');
          }, 30000);
        } catch (e) {}

        if (!dev._aawBound) {
          dev._aawBound = true;
          dev.addEventListener('gattserverdisconnected', async () => {
            if (state._statusTimer) { clearInterval(state._statusTimer); state._statusTimer = null; }
            state.bleConnected = false;
            $('bleBtn').classList.remove('active');
            if (state.manualDisc) {
              $('bleLabel').textContent = state.sourceMode === 'simulator' ? '模拟信号' : '未连接';
              updateSummaryLine();
              return;
            }
            $('bleLabel').textContent = '重连中...';
            if (G.active) syncReadiness();
            try {
              await sleep(1200);
              if (state.manualDisc) return;
              await connectDeviceGatt(dev, 2);
              state.bleConnected = true;
              $('bleBtn').classList.add('active');
              $('bleLabel').textContent = 'BLE 已连';
              if (G.active) syncReadiness();
              updateSummaryLine();
            } catch (e) {
              releaseBleDevice(dev);
              $('bleLabel').textContent = '已断开';
              updateSummaryLine();
              if (!G.active) {
                openBleModal();
                setBleStage('idle', '蓝牙连接已中断', '已释放链路。可点「直接重连上次设备」或重新搜索');
              }
            }
          });
        }
        return true;
      } catch (err) {
        lastErr = err;
        // 关键：每次失败立即主动 disconnect，防止浏览器死占 GATT 导致设备停止广播、第二次搜不到！
        releaseBleDevice(dev);
      }
    }
    throw lastErr || new Error('GATT 握手失败');
  }

  async function finishBleConnected(dev) {
    state.manualDisc = false;
    state.bleDevice = dev;
    state.bleDeviceName = dev.name || 'AAWLab sEMG';
    state.bleConnected = true;
    state.sourceMode = 'ble';
    $('bleBtn').classList.add('active');
    $('bleLabel').textContent = 'BLE 已连';
    if ($('bleReconnectBtn')) $('bleReconnectBtn').style.display = 'none';
    playSfx('star');
    setBleStage('paired', '蓝牙配对成功', '已建立低功耗肌电直连，即将返回大厅...');
    setTimeout(() => { closeBleModal(); updateSummaryLine(); }, 950);
  }

  async function connectWebBle(opts) {
    if (bleConnecting) return;
    if (!navigator.bluetooth) {
      setBleStage('idle', '当前浏览器不支持 Web 蓝牙', '请使用桌面 Chrome / Edge 或安卓 Chrome，或点击下方模拟体验');
      return;
    }
    const acceptAll = Boolean(opts && opts.acceptAll);
    bleConnecting = true;
    let pickedDev = null;
    try {
      // 关键：重新搜索前先彻底断开旧设备，确保传感器恢复广播可见
      if (state.bleDevice) {
        state.manualDisc = true;
        releaseBleDevice(state.bleDevice);
        state.bleConnected = false;
        await sleep(250);
      }
      setBleStage(
        'scanning',
        acceptAll ? '正在扫描附近全部蓝牙...' : '正在搜索附近传感器...',
        '请在浏览器弹出的设备列表中选择 AAWLab sEMG（请先退出手机小程序连接）'
      );
      const reqOpts = acceptAll
        ? { acceptAllDevices: true, optionalServices: [SERVICE_UUID] }
        : {
            filters: [
              { services: [SERVICE_UUID] },
              { namePrefix: 'AAW' },
              { namePrefix: 'aaw' },
              { namePrefix: 'CH' },
              { namePrefix: 'Ch' },
              { namePrefix: 'ch' },
              { namePrefix: 'ESP32' },
              { namePrefix: 'Esp32' },
              { namePrefix: 'esp32' },
            ],
            optionalServices: [SERVICE_UUID],
          };
      pickedDev = await navigator.bluetooth.requestDevice(reqOpts);
      state.bleDevice = pickedDev;
      state.manualDisc = false;
      setBleStage('connecting', `正在配对 ${pickedDev.name || 'AAW sEMG Core'}`, '建立链路 › 发现服务 › 开启肌电通道');
      await connectDeviceGatt(pickedDev, 3);
      await finishBleConnected(pickedDev);
    } catch (err) {
      // 关键：任何异常都立刻断开残留 GATT，确保传感器恢复广播，第二次立刻能搜到
      if (pickedDev) {
        state.manualDisc = true;
        releaseBleDevice(pickedDev);
      }
      if ($('bleReconnectBtn')) {
        $('bleReconnectBtn').style.display = (!state.bleConnected && state.bleDevice) ? 'block' : 'none';
      }
      if (err && err.name === 'NotFoundError') {
        setBleStage('idle', '未选择设备', '若列表里没看到，请关闭手机小程序蓝牙占用或点下方「扫描附近全部蓝牙」');
      } else {
        const msg = (err && err.message) || '';
        setBleStage(
          'idle',
          '配对未完成（已释放蓝牙）',
          `${msg ? msg + ' · ' : ''}传感器已恢复广播，请等待 2 秒后直接点「直接重连上次设备」或重试`
        );
      }
    } finally {
      bleConnecting = false;
    }
  }

  async function reconnectLastBle() {
    if (bleConnecting || !state.bleDevice) return;
    bleConnecting = true;
    try {
      state.manualDisc = false;
      setBleStage('connecting', `正在重连 ${state.bleDevice.name || 'AAW sEMG Core'}`, '直接握手 › 恢复肌电数据通道');
      await connectDeviceGatt(state.bleDevice, 3);
      await finishBleConnected(state.bleDevice);
    } catch (err) {
      state.manualDisc = true;
      releaseBleDevice(state.bleDevice);
      setBleStage('idle', '重连失败（已释放蓝牙）', (err && err.message) || '请确认传感器已开机，稍候再试');
    } finally {
      bleConnecting = false;
    }
  }

  $('bleBtn').addEventListener('click', openBleModal);
  $('bleMask').addEventListener('click', closeBleModal);
  $('bleCloseBtn').addEventListener('click', closeBleModal);
  $('bleActionBtn').addEventListener('click', () => connectWebBle({ acceptAll: false }));
  if ($('bleAllBtn')) $('bleAllBtn').addEventListener('click', () => connectWebBle({ acceptAll: true }));
  if ($('bleReconnectBtn')) $('bleReconnectBtn').addEventListener('click', reconnectLastBle);
  $('bleSimBtn').addEventListener('click', () => {
    state.manualDisc = true;
    releaseBleDevice(state.bleDevice);
    state.sourceMode = 'simulator'; state.bleConnected = false; state.leadOff = false;
    $('bleBtn').classList.remove('active'); $('bleLabel').textContent = '模拟信号';
    closeBleModal();
  });
  $('bleDiscBtn').addEventListener('click', () => {
    state.manualDisc = true;
    releaseBleDevice(state.bleDevice);
    state.bleConnected = false; state.sourceMode = 'simulator'; state.leadOff = false;
    $('bleBtn').classList.remove('active'); $('bleLabel').textContent = '连传感器';
    $('bleConnCard').style.display = 'none';
    if ($('bleReconnectBtn') && state.bleDevice) $('bleReconnectBtn').style.display = 'block';
    setBleStage('idle', '已断开传感器', '已释放蓝牙链路，可点击直接重连或重新搜索');
  });
  window.addEventListener('pagehide', () => { state.manualDisc = true; releaseBleDevice(state.bleDevice); });
  window.addEventListener('beforeunload', () => { state.manualDisc = true; releaseBleDevice(state.bleDevice); });

  // H5 BLE Link Signal Quality Estimator (updates every 2s from packet stream rate)
  setInterval(() => {
    if (state.sourceMode === 'ble' && state.bleConnected) {
      const pps = state.blePktsWindow / 2;
      state.blePktsWindow = 0;
      state.bleSignalText = pps >= 20 ? '顺畅' : (pps >= 8 ? '良好' : '差');
      $('bleLabel').textContent = `BLE · ${state.bleSignalText}`;
    }
  }, 2000);

  // Auto-sync config every 5 minutes + on page visibility restore
  setInterval(() => {
    if (document.visibilityState === 'visible') fetchConfig();
  }, SYNC_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - state.lastSyncAt >= SYNC_INTERVAL_MS) {
      fetchConfig();
    }
  });

  setInterval(() => {
    if (state.sourceMode !== 'ble') {
      const now = Date.now();
      if (G.hitStop > 0) {
      G.hitStop -= 1;
      return;
    }

    const cfg = state.config;
      if (now < state.surgeUntil) {
        state.rmsMv = Number(cfg.dangerThresholdMv || 260) + 55 + Math.random() * 20;
      } else if (state.manualHold) {
        const target = (Number(cfg.targetMinMv || 70) + Number(cfg.warningThresholdMv || 180)) * 0.56;
        state.rmsMv = state.rmsMv * 0.65 + (target + (Math.random() - 0.5) * 14) * 0.35;
      } else {
        state.simPhase += 0.04;
        const wave = Math.sin(state.simPhase) > 0.15
          ? Number(cfg.targetMinMv || 70) + 35 + Math.sin(state.simPhase * 2) * 28
          : 22 + Math.random() * 12;
        state.rmsMv = state.rmsMv * 0.72 + wave * 0.28;
      }
      state.rmsMv = Math.max(0, Math.round(state.rmsMv * 10) / 10);
    }
    if (!G.active) updateSummaryLine();
  }, 25);

  // ---- Sprite-Based 5-Game Engine ----
  const G = {
    active: false, paused: true, mode: 'cruise', rafId: 0, w: 390, h: 640,
    score: 0, lives: 5, maxLives: 5, combo: 0, elapsed: 0, startedAt: 0,
    maxRms: 0, sumRms: 0, rmsSamples: 0, inTargetFrames: 0, totalFrames: 0,
    alerts: 0, dangerStartAt: 0, lastAlertAt: 0, curve: [], lastCurveAt: 0,
    shake: 0, alertFlash: 0, tick: 0, spawnTick: 0,
    jetX: 195, bullets: [], enemies: [], boss: null, nextBossSec: 18,
    dinoY: 0, dinoVy: 0, obstacles: [], armed: true, lastTrigAt: 0,
    balloonY: 360, stars: [], birds: [],
    targetY: 220, targetVy: 1.8, lockProg: 0,
    fruits: [], halves: [], blade: [], freezeTimer: 0,
    floats: [], hitBoxes: [],
  };

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 2);
    G.w = rect.width || Math.min(460, window.innerWidth);
    G.h = rect.height || (window.innerHeight - 56);
    canvas.width = G.w * dpr;
    canvas.height = G.h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', () => { if (G.active) resizeCanvas(); });

  function resetRun() {
    const gp = state.config.gameParams || {};
    G.maxLives = 5;
    G.lives = G.maxLives;
    G.score = 0; G.combo = 0; G.elapsed = 0; G.startedAt = Date.now();
    G.maxRms = 0; G.sumRms = 0; G.rmsSamples = 0;
    G.inTargetFrames = 0; G.totalFrames = 0;
    G.alerts = 0; G.dangerStartAt = 0; G.lastAlertAt = 0;
    G.curve = []; G.lastCurveAt = 0; G.shake = 0; G.alertFlash = 0;
    G.tick = 0; G.spawnTick = 0; G.floats = [];
    G.jetX = G.w * 0.5; G.bullets = []; G.enemies = []; G.boss = null;
    G.nextBossSec = Math.max(8, Number(gp.raidenBossSec || 18));
    G.dinoY = 0; G.dinoVy = 0; G.obstacles = []; G.armed = true; G.lastTrigAt = 0; G.relaxStreak = 0;
    G.balloonY = G.h * 0.6; G.stars = []; G.birds = [];
    G.targetY = G.h * 0.42; G.targetVy = 1.8; G.lockProg = 0;
    G.pullNorm = 0; G.pullPeak = 0; G.pullHold = 0; G.inflateRelax = 0;
    G.bird = null; G.birdTrail = []; G.balls = []; G.blocks = []; G.pigs = []; G.debris = [];
    G.wave = 0; G.theme = 0; G.wind = 0; G.blocker = null; G.enemyShots = []; G.flyCoins = []; G.bannerTimer = 0; G.bannerText = '';
    G.spotIdx = 0; G.shooterX = 0; G.shooterTargetX = 0; G.shooterJump = 0; G.followThrough = 0; G.reloadCd = 0;
    G.onFireTimer = 0; G.bankTargetTimer = 0; G.springPad = null; G.crowdFlashes = []; G.hitStop = 0; G.advancePending = false; G.skyOrb = null;
    G.touchCharging = false; G.touchChargeP = 0; G.touchDir = 1; G.touchHoldTicks = 0; G.sweetLockTicks = 0; G.sweetLockP = 0; G.sweetDwell = 0; G.camZoom = 1; G.spotPulse = 0;
    G.fruits = []; G.halves = []; G.blade = []; G.freezeTimer = 0; G.katanaSide = -1; G.slashAnim = null;
    G.waitReason = ''; G.resumeCd = 0; G.lastCdSec = 0;
  }

  function checkDualTrigger(now, rms, cfg) {
    const trigMv = Number(cfg.targetMinMv || 70);
    const relMv = Math.min(trigMv - 12, Number(cfg.releaseThresholdMv || Math.round(trigMv * 0.6)));
    if (!G.armed) {
      if (rms <= relMv) {
        G.relaxStreak = (G.relaxStreak || 0) + 1;
        if (G.relaxStreak >= 5) { G.armed = true; G.relaxStreak = 0; }
      } else {
        G.relaxStreak = 0;
      }
      return false;
    }
    if (rms >= trigMv && now - G.lastTrigAt >= 450) {
      G.armed = false; G.relaxStreak = 0; G.lastTrigAt = now;
      return true;
    }
    return false;
  }

  function syncReadiness(initialCheck = false) {
    if (state.sourceMode !== 'ble') { G.waitReason = ''; G.resumeCd = 0; return; }
    const next = !state.bleConnected ? 'ble' : (state.leadOff ? 'skin' : '');
    if (next) {
      if (!G.waitReason) stopBgm();
      G.waitReason = next;
      G.resumeCd = 0;
    } else if (G.waitReason) {
      G.waitReason = '';
      if (!initialCheck) {
        G.resumeCd = 180;
        G.lastCdSec = 3;
        playSfx('tap');
      }
    }
  }

  function enterGame(mode) {
    const info = GAMES.find((x) => x.id === mode) || GAMES[2];
    G.mode = info.id;
    G.active = true;
    lobbyView.style.display = 'none';
    gameView.classList.add('active');
    resizeCanvas();
    resetRun();

    const gp = state.config.gameParams || {};
    $('guideBg').src = info.cover;
    $('resultBg').src = info.cover;
    const mustGuide = (state.sourceMode === 'ble' && (!state.bleConnected || state.leadOff)) || (gp.showGuideOnStart !== false);
    if (mustGuide) {
      G.paused = true;
      $('guideTitle').textContent = info.name;
      $('guideCover').src = info.cover;
      $('guideTag').textContent = `湘雅二院 · ${info.tag}`;
      $('guideTiles').innerHTML = info.tiles.map((t) => `
        <div class="mech-card">
          <img src="${t.img}" alt="${t.label}" />
          <div class="mech-title">${t.label}</div>
          <div class="mech-sub">${t.sub}</div>
        </div>
      `).join('');
      $('erGood').textContent = `有效区 ≥${state.config.targetMinMv}mV`;
      $('erDanger').textContent = `红线 ${state.config.dangerThresholdMv}mV`;
      updateGuidePrecheck();
      $('guideModal').classList.add('show');
    } else {
      G.paused = false;
      $('guideModal').classList.remove('show');
      startBgm(G.mode);
    }
    startLoop();
  }

  function exitToLobby() {
    G.active = false;
    G.paused = true;
    stopBgm();
    cancelAnimationFrame(G.rafId);
    $('guideModal').classList.remove('show');
    $('resultModal').classList.remove('show');
    gameView.classList.remove('active');
    lobbyView.style.display = 'block';
    loadPatientsAndConfig();
  }

  function damagePlayer(msg) {
    if (G.lives <= 0 || G.paused) return;
    const gp = state.config.gameParams || {};
    if (gp.bombEnabled === false) {
      G.floats.push({ x: G.w / 2, y: G.h * 0.45, text: `${msg}（保护免扣心）`, life: 1, color: '#38bdf8' });
      return;
    }
    G.combo = 0;
    G.lives = Math.max(0, G.lives - 1);
    G.shake = 12;
    playSfx('error');
    if (G.lives <= 0) {
      G.floats.push({ x: G.w / 2, y: G.h * 0.45, text: `${msg} · 生命耗尽!`, life: 1.2, color: '#ff3b30' });
      setTimeout(() => { if (!G.paused) finishSession(); }, 420);
    } else {
      G.floats.push({ x: G.w / 2, y: G.h * 0.45, text: `${msg} -1心`, life: 1, color: '#ff3b30' });
    }
  }

  function triggerAlert(rms, now) {
    G.alerts += 1;
    G.lastAlertAt = now;
    G.alertFlash = 1;
    G.shake = 14;
    playSfx('warn');
    if (state.config.autoPauseOnDanger) G.paused = true;
    fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: state.patientId, rmsMv: rms, peakMv: rms,
        thresholdMv: state.config.dangerThresholdMv,
        sustainMs: state.config.sustainDurationMs || 300,
        source: state.sourceMode,
      }),
    }).catch(() => {});
  }

  function finishSession() {
    if ($('resultModal').classList.contains('show')) return;
    G.paused = true;
    stopBgm();
    playSfx('win');

    const dur = Math.max(1, Math.round((Date.now() - G.startedAt) / 1000));
    const avgRms = G.rmsSamples ? Math.round((G.sumRms / G.rmsSamples) * 10) / 10 : 0;
    const rate = G.totalFrames > 10 ? Math.round((G.inTargetFrames / G.totalFrames) * 100) : 100;
    let stars = 1;
    if (rate >= 75 && G.alerts <= 1 && G.lives >= 2) stars = 3;
    else if (rate >= 50) stars = 2;

    const zeroRedlineBadge = (state.config.redlineEnabled !== false) && G.alerts === 0 && dur >= 5;
    if (zeroRedlineBadge) G.score += 30;

    $('resultRibbon').textContent = stars === 3 ? '完美三星!' : '挑战完成!';
    $('star1').className = 'v-star' + (stars >= 1 ? '' : ' dim');
    $('star2').className = 'v-star big' + (stars >= 2 ? '' : ' dim');
    $('star3').className = 'v-star' + (stars >= 3 ? '' : ' dim');
    $('resScore').textContent = G.score;
    if ($('h5GuardBadge')) $('h5GuardBadge').style.display = zeroRedlineBadge ? 'inline-block' : 'none';
    $('resRate').textContent = `${rate}%`;
    $('resDur').textContent = `${dur}s`;
    $('resPeak').textContent = `${G.maxRms.toFixed(1)} mV`;
    $('resAlerts').textContent = `${G.alerts}`;
    $('resLives').textContent = `${G.lives}/${G.maxLives}`;
    $('resultModal').classList.add('show');

    fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId: state.patientId,
        deviceId: state.sourceMode === 'ble' ? 'web-ble' : 'h5-sim',
        gameMode: G.mode, score: G.score, complianceRate: rate, durationSec: dur,
        maxRmsMv: Math.round(G.maxRms * 10) / 10, avgRmsMv: avgRms, alertCount: G.alerts,
        targetMinMv: state.config.targetMinMv || 70, dangerThresholdMv: state.config.dangerThresholdMv || 260,
        envelopeCurve: G.curve, source: state.sourceMode,
      }),
    }).catch(() => {});
  }

  function updateFrame() {
    syncReadiness();
    if (G.waitReason) { G.tick += 1; return; }
    if (G.resumeCd > 0) {
      G.tick += 1;
      G.resumeCd -= 1;
      const sec = Math.ceil(G.resumeCd / 60);
      if (sec > 0 && sec !== G.lastCdSec) { G.lastCdSec = sec; playSfx('tap'); }
      if (G.resumeCd === 0) { startBgm(G.mode); playSfx('star'); }
      return;
    }

    if (G.hitStop > 0) {
      G.hitStop -= 1;
      return;
    }

    const cfg = state.config;
    const gp = cfg.gameParams || {};
    const now = Date.now();
    const rms = state.rmsMv;

    G.elapsed += 1 / 60;
    G.tick += 1;
    G.totalFrames += 1;
    const validSig = !(state.sourceMode === 'ble' && state.leadOff) && rms < 900;
    if (validSig) {
      G.maxRms = Math.max(G.maxRms, rms);
      G.sumRms += rms;
      G.rmsSamples += 1;
      if (rms >= cfg.targetMinMv && rms < cfg.dangerThresholdMv) G.inTargetFrames += 1;
      if (now - G.lastCurveAt >= 1500 && G.curve.length < 120) { G.lastCurveAt = now; G.curve.push(rms); }
    }

    const rlOn = cfg.redlineEnabled !== false;
    if (validSig && rlOn && rms >= cfg.dangerThresholdMv) {
      if (!G.dangerStartAt) G.dangerStartAt = now;
      if (now - G.dangerStartAt >= (cfg.sustainDurationMs || 300) && now - G.lastAlertAt >= (cfg.cooldownMs || 2500)) {
        triggerAlert(rms, now);
      }
    } else G.dangerStartAt = 0;

    const baseSpeed = Math.max(0.6, Math.min(1.8, Number(gp.baseSpeedScale || 1.0)));
    const rampOn = cfg.difficultyRampEnabled !== false;
    const maxScale = Math.max(1.0, Math.min(2.5, Number(cfg.difficultyMaxScale || 1.6)));
    const rampSec = Math.max(15, Number(cfg.difficultyRampSec || 90));
    const extraSec = Math.max(0, G.elapsed - rampSec);
    const endlessTail = Math.min(0.6, (extraSec / 60) * 0.08);
    const diff = (rampOn ? (1 + Math.min(1, G.elapsed / rampSec) * (maxScale - 1) + endlessTail) : 1.0) * baseSpeed;

    const w = G.w, h = G.h;
    const ratio = Math.max(0, Math.min(1, rms / Math.max(100, cfg.maxDisplayMv || 350)));

    if (G.mode === 'raiden') {
      const spanMv = Math.max(100, Number(cfg.warningThresholdMv || 180) * 0.9);
      const posR = Math.max(0, Math.min(1, rms / spanMv));
      const nextX = 40 + posR * (w - 80);
      G.jetVx = (nextX - G.jetX) * 0.18;
      G.jetX += G.jetVx;
      const inEff = rms >= Number(cfg.targetMinMv || 30) && rms < Number(cfg.dangerThresholdMv || 260);
      G.wingDeploy = Math.max(0, Math.min(1, (G.wingDeploy || 0) + (inEff ? 0.12 : -0.07)));
      if (inEff) G.overdrive = Math.min(100, (G.overdrive || 0) + 0.3);
      if ((G.overdrive || 0) >= 100) {
        G.overdrive = 0; G.shake = 10; playSfx('inflate_ok');
        G.floats.push({ x: w * 0.5, y: h * 0.42, text: '超载 EMP 全屏清屏!', life: 1.2, color: '#38bdf8' });
        G.enemies.forEach((e) => { G.score += 20; });
        G.enemies = [];
        if (G.boss) G.boss.hp = Math.max(1, G.boss.hp - 6);
      }
      // 方案 A：全程常驻自动开火 + 握拳展开双侧浮游僚机升阶
      const fireInt = inEff ? 6 : 9;
      if (G.tick % fireInt === 0) {
        G.muzzle = 3;
        G.bullets.push({ x: G.jetX - 13, y: h - 108, hi: inEff }, { x: G.jetX + 13, y: h - 108, hi: inEff });
        if ((G.wingDeploy || 0) > 0.65) {
          const off = 42 * G.wingDeploy;
          G.bullets.push({ x: G.jetX - off, y: h - 92, hi: false }, { x: G.jetX + off, y: h - 92, hi: false });
        }
        playSfx('laser');
      }
      if (G.muzzle > 0) G.muzzle -= 1;
      if (++G.spawnTick >= Math.max(24, Math.round(48 / diff))) {
        G.spawnTick = 0;
        const roll = (G.waveIdx = ((G.waveIdx || 0) + 1) % 3);
        if (roll === 0) {
          const cx = 70 + Math.random() * (w - 140);
          for (const [dx, dy] of [[0, 0], [-38, -28], [38, -28]]) {
            G.enemies.push({ kind: 'scout', x: cx + dx, baseX: cx + dx, y: -26 + dy, r: 21, hp: 2, vy: 2.6 * diff });
          }
        } else if (roll === 1) {
          const sx = 64 + Math.random() * (w - 128);
          G.enemies.push({ kind: 'ufo', x: sx, baseX: sx, y: -30, r: 23, hp: 3, phase: 0, vy: 2.2 * diff });
        } else {
          G.enemies.push({ kind: 'elite', x: 56 + Math.random() * (w - 112), y: -32, r: 26, hp: 4, vy: 1.8 * diff });
        }
      }
      if (!G.boss && G.elapsed >= G.nextBossSec) {
        G.boss = { x: w / 2, y: 116, vx: 1.85 * diff, hp: 26, maxHp: 26 };
      }
      G.bullets.forEach((b) => { b.y -= 12.2; });
      G.bullets = G.bullets.filter((b) => b.y > -24);
      G.enemies.forEach((e) => {
        e.y += e.vy;
        if (e.kind === 'ufo') { e.phase = (e.phase || 0) + 0.065; e.x = Math.max(38, Math.min(w - 38, e.baseX + Math.sin(e.phase) * 56)); }
        if (e.flash > 0) e.flash -= 1;
      });
      if (G.boss) {
        G.boss.x += G.boss.vx;
        if (G.boss.x < 76 || G.boss.x > w - 76) G.boss.vx *= -1;
        if (G.boss.flash > 0) G.boss.flash -= 1;
      }
      for (let bi = G.bullets.length - 1; bi >= 0; bi--) {
        const b = G.bullets[bi];
        let hit = false;
        const dmg = b.hi ? 1.5 : 1;
        if (G.boss && Math.abs(b.x - G.boss.x) < 64 && Math.abs(b.y - G.boss.y) < 36) {
          G.boss.hp -= dmg; G.boss.flash = 3; hit = true;
          if (G.boss.hp <= 0) {
            G.score += 180;
            G.sector = ((G.sector || 0) + 1) % 2;
            G.floats.push({ x: G.boss.x, y: G.boss.y, text: '母舰击毁 +180!', life: 1.3, color: '#4ade80' });
            G.boss = null;
            G.nextBossSec = G.elapsed + Math.max(12, Number(gp.raidenBossSec || 18));
            playSfx('boom');
          }
        }
        for (let ei = G.enemies.length - 1; ei >= 0 && !hit; ei--) {
          const e = G.enemies[ei];
          if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 9) {
            e.hp = (e.hp || 1) - dmg; e.flash = 3; hit = true;
            if (e.hp <= 0) {
              const pts = e.kind === 'elite' ? 30 : 15;
              G.enemies.splice(ei, 1); G.score += pts; G.combo += 1;
              G.overdrive = Math.min(100, (G.overdrive || 0) + 6);
              G.floats.push({ x: e.x, y: e.y, text: `+${pts}`, life: 0.85, color: '#fde047' });
              playSfx('boom');
            }
          }
        }
        if (hit) G.bullets.splice(bi, 1);
      }
      for (let ei = G.enemies.length - 1; ei >= 0; ei--) {
        const e = G.enemies[ei];
        if (Math.hypot(e.x - G.jetX, e.y - (h - 90)) < e.r + 22) { G.enemies.splice(ei, 1); damagePlayer('敌机碰撞'); }
        else if (e.y > h + 36) G.enemies.splice(ei, 1);
      }
    } else if (G.mode === 'dino') {
      if (checkDualTrigger(now, rms, cfg) && G.dinoY === 0) {
        G.dinoVy = 14; playSfx('dino_jump');
      }
      G.dinoY = Math.max(0, G.dinoY + G.dinoVy);
      G.dinoVy = G.dinoY > 0 ? G.dinoVy - 0.68 : 0;
      if (++G.spawnTick >= Math.max(40, Math.round(76 / diff))) {
        G.spawnTick = 0;
        const isBird = Math.random() < 0.35;
        G.obstacles.push({ x: w + 32, isBird, yOff: isBird ? (108 + Math.random() * 14) : 0, scored: false });
      }
      G.obstacles.forEach((o) => { o.x -= (o.isBird ? 5.9 : 4.6) * diff; });
      G.obstacles.forEach((o) => {
        if (!o.scored && o.x < 70) { o.scored = true; G.score += 20; G.floats.push({ x: 96, y: h - 150, text: '+20 ★', life: 0.85, color: '#facc15' }); playSfx('star'); }
        if (Math.abs(o.x - 84) < 24) {
          const hit = o.isBird ? G.dinoY > 46 : G.dinoY < 34;
          if (hit) { o.x = -999; damagePlayer(o.isBird ? '误跳碰翼龙' : '碰到仙人掌'); }
        }
      });
      G.obstacles = G.obstacles.filter((o) => o.x > -60);
    } else if (G.mode === 'cruise') {
      if (G.rainbowTimer > 0) G.rainbowTimer -= 1;
      const rbOn = (G.rainbowTimer || 0) > 0;
      const spdM = (rbOn ? 1.55 : 1.0) * diff;
      G.cruiseDist = (G.cruiseDist || 0) + 2.6 * spdM;
      const cycle = 10, phase = G.elapsed % cycle, isRest = phase >= 5;
      G.isRest = isRest;
      const guideR = isRest ? 0.24 : 0.56;
      const effR = (isRest || rbOn) ? Math.max(guideR, ratio) : ratio;
      G.balloonHeat = (G.balloonHeat || 0) * 0.88 + effR * 0.12;
      let desY = h - 88 - G.balloonHeat * (h - 196);
      const guideY = h - 88 - guideR * (h - 196);
      if (Math.abs(desY - guideY) < 46) desY = desY * 0.72 + guideY * 0.28;
      G.balloonVy = (G.balloonVy || 0) * 0.80 + (desY - G.balloonY) * 0.034;
      G.balloonY = Math.max(92, Math.min(h - 86, G.balloonY + G.balloonVy));
      G.basketAng = ((G.basketAng || 0) * 0.86) + Math.max(-0.22, Math.min(0.22, -G.balloonVy * 0.035)) * 0.14;

      if (++G.spawnTick >= Math.max(24, Math.round(44 / diff))) {
        G.spawnTick = 0;
        if (!G.rings) G.rings = [];
        if (Math.random() < 0.28) G.rings.push({ x: w + 34, y: guideY });
        else G.stars.push({ x: w + 26, y: guideY + (Math.random() - 0.5) * 26 });
        if (Math.random() < 0.26) {
          const offY = guideY > h * 0.5 ? guideY - 104 : guideY + 104;
          G.birds.push({ x: w + 46, y: Math.max(105, Math.min(h - 115, offY)), isBlimp: Math.random() < 0.55 });
        }
      }
      G.stars.forEach((s) => {
        if (rbOn && Math.hypot(s.x - 105, s.y - G.balloonY) < 185) { s.x += (105 - s.x) * 0.22; s.y += (G.balloonY - s.y) * 0.22; }
        else s.x -= 2.8 * spdM;
      });
      (G.rings || []).forEach((r) => { r.x -= 2.8 * spdM; });
      G.birds.forEach((b) => { b.x -= 3.2 * spdM; });
      for (let i = (G.rings || []).length - 1; i >= 0; i--) {
        const r = G.rings[i];
        if (Math.hypot(r.x - 105, r.y - G.balloonY) < 48) {
          G.rings.splice(i, 1); G.score += 40; G.ringStreak = ((G.ringStreak || 0) + 1);
          playSfx('inflate_ok');
          if (G.ringStreak >= 3) {
            G.ringStreak = 0; G.rainbowTimer = 240;
            G.floats.push({ x: w * 0.5, y: h * 0.34, text: '三环连穿 · 彩虹乘风暴走!', life: 1.25, color: '#fef08a' });
          } else {
            G.floats.push({ x: 115, y: G.balloonY - 30, text: `穿环加速 +40 (${G.ringStreak}/3)`, life: 0.95, color: '#fde047' });
          }
        } else if (r.x < -40) { G.ringStreak = 0; G.rings.splice(i, 1); }
      }
      for (let i = G.stars.length - 1; i >= 0; i--) {
        const s = G.stars[i];
        if (Math.hypot(s.x - 105, s.y - G.balloonY) < 44) {
          G.stars.splice(i, 1); const pts = rbOn ? 30 : 15; G.score += pts;
          G.floats.push({ x: 110, y: G.balloonY - 30, text: `+${pts}`, life: 0.85, color: '#facc15' });
          playSfx('star');
        } else if (s.x < -30) G.stars.splice(i, 1);
      }
      for (let i = G.birds.length - 1; i >= 0; i--) {
        const b = G.birds[i];
        if (Math.hypot(b.x - 105, b.y - G.balloonY) < 38) {
          G.birds.splice(i, 1);
          if (rbOn) { G.score += 35; playSfx('star'); }
          else { G.ringStreak = 0; damagePlayer(b.isBlimp ? '擦碰发条小飞艇' : '惊扰高空白鸽'); }
        } else if (b.x < -60) G.birds.splice(i, 1);
      }
    } else if (G.mode === 'inflate') {
      const groundY = h - 104;
      const courtNames = ['阳光街球场', '落日海滩场', '霓虹夜赛场', '全明星总决赛'];
      const spawnCourtStage = () => {
        G.wave = (G.wave || 0) + 1;
        G.theme = (G.wave - 1) % 4;
        G.baskets = 0;
        G.balls = [];
        G.bird = null;
        G.hoopPhase = 0;
        G.hoopBaseX = w - 78;
        G.hoopBaseY = Math.max(185, groundY - 208);
        G.hoopX = G.hoopBaseX;
        G.hoopY = G.hoopBaseY;
        G.shotClockMax = Math.max(13, 19 - Math.min(5, G.wave));
        G.shotClock = G.shotClockMax;
        G.netSplash = 0; G.netSway = 0; G.boardFlash = 0;
        G.bankTargetTimer = G.wave >= 2 ? 320 : 0;
        G.wind = G.wave >= 3 ? (Math.random() < 0.5 ? -0.7 : 0.7) : 0;
        G.spotIdx = (G.wave - 1) % 3;
        const spotsInit = [Math.round(w * 0.24), Math.round(w * 0.14), Math.round(w * 0.34)];
        if (!G.shooterX) G.shooterX = spotsInit[G.spotIdx];
        G.shooterTargetX = spotsInit[G.spotIdx];
        const hasBk = G.theme === 3;
        G.springPad = (G.wave % 2 === 0) ? { x: Math.round(w * (hasBk ? 0.45 : 0.52)), y: groundY + 4, popTicks: 0 } : null;
        G.blocker = hasBk ? { x: G.hoopBaseX - 36, y: groundY - 54, jumpOffset: 0, r: 22, phase: 0, spd: 0.045, isLeaping: false } : null;
        G.skyOrb = G.wave >= 2 ? { x: (spotsInit[G.spotIdx] + G.hoopBaseX) * 0.54, y: G.hoopBaseY - 62, phase: 0 } : null;
        G.bannerText = `第 ${G.wave} 关 · ${courtNames[G.theme]}`;
        G.bannerTimer = 85;
      };
      if (!G.wave) spawnCourtStage();

      if (G.bannerTimer > 0) G.bannerTimer -= 1;
      if (G.reloadCd > 0) G.reloadCd -= 1;
      if (G.onFireTimer > 0) G.onFireTimer -= 1;
      if (G.bankTargetTimer > 0) G.bankTargetTimer -= 1;
      else if (G.tick % 480 === 0) G.bankTargetTimer = 320;
      if (G.followThrough > 0) G.followThrough -= 1;
      if (G.shooterJump > 0) G.shooterJump = Math.max(0, G.shooterJump - 0.9);
      if (G.boardFlash > 0) G.boardFlash = Math.max(0, G.boardFlash - 0.06);
      if (G.netSplash > 0) G.netSplash = Math.max(0, G.netSplash - 0.045);
      G.netSway = (G.netSway || 0) * 0.9;
      if (G.springPad && G.springPad.popTicks > 0) G.springPad.popTicks -= 1;
      for (let i = (G.crowdFlashes || []).length - 1; i >= 0; i--) {
        G.crowdFlashes[i].life -= 0.06;
        if (G.crowdFlashes[i].life <= 0) G.crowdFlashes.splice(i, 1);
      }
      const spawnFlyCoins = (x, y, count = 4, pts = 12) => {
        for (let i = 0; i < count; i++) {
          G.flyCoins.push({ x, y, cx: (x + w - 65) * 0.5, cy: Math.min(y, 30) - 40, tx: w - 65, ty: 30, t: -i * 0.06, pts });
        }
      };

      const spots = [Math.round(w * 0.24), Math.round(w * 0.14), Math.round(w * 0.34)];
      G.shooterTargetX = spots[G.spotIdx || 0];
      if (!G.shooterX) G.shooterX = G.shooterTargetX;
      const moveDx = G.shooterTargetX - G.shooterX;
      const isRunningSpot = Math.abs(moveDx) > 2.2;
      if (isRunningSpot && G.followThrough <= 4) G.shooterX += Math.sign(moveDx) * Math.min(Math.abs(moveDx), 3.4);
      else if (!isRunningSpot) G.shooterX = G.shooterTargetX;
      const sx = G.shooterX;

      G.hoopPhase = (G.hoopPhase || 0) + 0.026 * Math.min(1.45, diff);
      const baseHX = G.hoopBaseX || (w - 78), baseHY = G.hoopBaseY || Math.max(185, groundY - 208);
      G.hoopX = G.wave <= 2 ? baseHX : (baseHX - 12 + Math.cos(G.hoopPhase * 0.8) * 20);
      G.hoopY = G.wave === 1 ? baseHY : (baseHY + Math.sin(G.hoopPhase * 1.05) * 28);
      const hoopX = G.hoopX, hoopY = G.hoopY, rimR = 23, boardX = hoopX + rimR + 7;

      if (G.skyOrb) {
        G.skyOrb.phase += 0.06;
        G.skyOrb.x = (sx + hoopX) * 0.54;
        G.skyOrb.y = Math.min(groundY - 230, hoopY - 62) + Math.sin(G.skyOrb.phase) * 16;
      }
      if (G.blocker) {
        G.blocker.phase += G.blocker.spd * Math.min(1.35, diff);
        const lw = Math.max(0, Math.sin(G.blocker.phase));
        G.blocker.x = hoopX - 56;
        G.blocker.jumpOffset = Math.pow(lw, 0.85) * Math.max(85, (groundY - 54) - (hoopY + 6));
        G.blocker.y = (groundY - 54) - G.blocker.jumpOffset;
        G.blocker.isLeaping = lw > 0.35;
      }

      G.balls = G.balls || [];
      const activeUnscored = G.balls.some((bl) => !bl.scored && !bl.missed);
      if (G.bannerTimer <= 20 && !activeUnscored) {
        G.shotClock = Math.max(0, (G.shotClock || 18) - 1 / 60);
        if (G.shotClock <= 0) { G.shotClock = G.shotClockMax || 16; G.streak = 0; G.onFireTimer = 0; damagePlayer('24秒进攻超时'); }
      }
      for (let i = G.flyCoins.length - 1; i >= 0; i--) {
        G.flyCoins[i].t += 0.048;
        if (G.flyCoins[i].t >= 1) { G.score += G.flyCoins[i].pts; playSfx('star'); G.flyCoins.splice(i, 1); }
      }

      const startX = sx + 16, startY = groundY - 82, grav = 0.34, Tref = 46;
      const refDx = Math.max(110, baseHX - (spots[0] + 16));
      const curDx = Math.max(85, hoopX - startX), curDy = hoopY - startY;
      const spotSweetMap = [0.56, 0.70, 0.43];
      const baseSweet = spotSweetMap[G.spotIdx || 0] || 0.56;
      const distAdjust = ((hoopX - baseHX) / refDx) * 0.16 - ((hoopY - baseHY) * 0.0008);
      const sweetP = Math.max(0.34, Math.min(0.82, baseSweet + distAdjust));
      G.sweetP = sweetP;

      const vxExact = (curDx - 0.5 * ((G.wind || 0) * 0.022) * Tref * Tref) / Tref;
      const vyExact = (curDy - 0.5 * grav * Tref * Tref) / Tref;
      G.vxExact = vxExact; G.vyExact = vyExact;

      const fireH5Basketball = (powerP) => {
        let effP = powerP;
        if (Math.abs(effP - sweetP) <= 0.085) effP = effP * 0.32 + sweetP * 0.68;
        const sc = 0.54 + ((effP / Math.max(0.25, sweetP)) * 0.46);
        const isMoney = (G.baskets === 2) || (G.onFireTimer > 0);
        const isBuzzer = (G.shotClock || 18) <= 3.2;
        G.shooterJump = 16; G.followThrough = 28; G.reloadCd = G.onFireTimer > 0 ? 16 : 10;
        G.balls.push({
          x: startX, y: startY - effP * 10, prevY: startY - effP * 10,
          vx: vxExact * sc, vy: vyExact * sc, rot: 0, age: 0,
          isMoney, isBuzzer, isThreePt: G.spotIdx === 1, springBoosted: false,
          touchedRim: false, touchedBoard: false, hitGoldBank: false, scored: false, trail: [],
        });
        G.pullPeak = 0; G.pullHold = 0; G.pullNorm = 0; G.inflateRelax = 0; G.sweetLockTicks = 0;
        playSfx('dino_jump');
      };
      G._fireH5Basketball = fireH5Basketball;

      if (G.camZoom && G.camZoom > 1.0005) G.camZoom = 1 + (G.camZoom - 1) * 0.88;
      else G.camZoom = 1;
      if (G.spotPulse > 0) G.spotPulse = Math.max(0, G.spotPulse - 0.028);
      if (G.sweetLockTicks > 0) G.sweetLockTicks -= 1;

      const rel = Math.min(25, Number(cfg.releaseThresholdMv || 18));
      const maxPullMv = Math.max(rel + 45, Number(cfg.warningThresholdMv || 180) * 1.12);
      const rawP = Math.max(0, Math.min(1, (rms - rel) / (maxPullMv - rel)));
      const canShootNow = !isRunningSpot && G.reloadCd <= 0 && (G.onFireTimer > 0 ? G.balls.length < 3 : !activeUnscored);

      if (canShootNow) {
        if (G.touchCharging) {
          G.touchHoldTicks = (G.touchHoldTicks || 0) + 1;
          const inSw = Math.abs(G.touchChargeP - sweetP) <= 0.085;
          G.touchChargeP += (inSw ? 0.012 : 0.020) * (G.touchDir || 1);
          if (G.touchChargeP >= 0.95) { G.touchChargeP = 0.95; G.touchDir = -1; }
          else if (G.touchChargeP <= 0.10) { G.touchChargeP = 0.10; G.touchDir = 1; }
          G.pullNorm = G.touchChargeP; G.pullPeak = G.touchChargeP;
        } else {
          G.pullNorm = G.pullNorm * 0.75 + rawP * 0.25;
          if (rms >= Math.min(Number(cfg.targetMinMv || 30), 36) && rms < Number(cfg.dangerThresholdMv || 260)) {
            G.pullPeak = Math.max(G.pullPeak, G.pullNorm); G.pullHold += 1;
          }
        }
        const aimP = G.touchCharging ? G.touchChargeP : (G.pullPeak >= 0.12 ? G.pullPeak : G.pullNorm);
        if (Math.abs(aimP - sweetP) <= 0.085 && aimP > 0.14) {
          G.sweetDwell = (G.sweetDwell || 0) + 1;
          if (G.sweetDwell >= 3) { G.sweetLockTicks = 24; G.sweetLockP = aimP; }
        } else {
          G.sweetDwell = 0;
        }
        const previewP = (!G.touchCharging && G.sweetLockTicks > 0 && aimP < sweetP) ? G.sweetLockP : aimP;
        const sc = 0.54 + ((previewP / Math.max(0.25, sweetP)) * 0.46);
        G.aimShot = { x: startX, y: startY - previewP * 10, vx: vxExact * sc, vy: vyExact * sc, p: previewP };
        if (!G.touchCharging) {
          if (G.pullPeak >= 0.14 && (rms <= rel + 8 || G.pullNorm <= G.pullPeak * 0.58)) G.inflateRelax = (G.inflateRelax || 0) + 1;
          else G.inflateRelax = 0;
          if ((G.pullPeak >= 0.14 && G.inflateRelax >= 2) || (G.pullPeak >= 0.22 && G.pullHold >= 84)) {
            fireH5Basketball(G.sweetLockTicks > 0 ? G.sweetLockP : G.pullPeak);
          }
        }
      } else {
        G.aimShot = null;
      }

      const ballR = 14;
      for (let bIdx = G.balls.length - 1; bIdx >= 0; bIdx--) {
        const b = G.balls[bIdx];
        b.age += 1; b.prevY = b.y; b.vx += (G.wind || 0) * 0.022; b.x += b.vx; b.y += b.vy; b.vy += grav; b.rot += b.vx * 0.048;
        if (b.age % 2 === 0) { b.trail.push({ x: b.x, y: b.y }); if (b.trail.length > 16) b.trail.shift(); }

        if (G.skyOrb && Math.hypot(b.x - G.skyOrb.x, b.y - G.skyOrb.y) < 30) {
          G.score += 40; playSfx('star');
          G.floats.push({ x: G.skyOrb.x, y: G.skyOrb.y - 14, text: '空中摘星 +40!', life: 1.0, color: '#fde047' });
          G.skyOrb = null;
        }
        if (G.springPad && !b.springBoosted && !b.scored && b.vy > 0 && Math.abs(b.x - G.springPad.x) <= 26 && b.y + ballR >= G.springPad.y - 14) {
          b.springBoosted = true; G.springPad.popTicks = 18;
          const Ts = 34;
          b.y = G.springPad.y - 16 - ballR;
          b.vx = ((hoopX - b.x) - 0.5 * ((G.wind || 0) * 0.022) * Ts * Ts) / Ts;
          b.vy = ((hoopY - b.y) - 0.5 * grav * Ts * Ts) / Ts;
          G.score += 45; playSfx('dino_jump');
          G.floats.push({ x: G.springPad.x, y: G.springPad.y - 36, text: '弹簧空接高抛 +45!', life: 1.1, color: '#fde047' });
        }
        if (G.blocker && G.blocker.isLeaping && !b.blocked && !b.scored && Math.hypot(b.x - G.blocker.x, b.y - (G.blocker.y - 8)) < ballR + G.blocker.r) {
          b.blocked = true; b.missed = true; b.vx = -Math.abs(b.vx) * 0.58; b.vy = -4.0;
          G.streak = 0; G.onFireTimer = 0; playSfx('tap'); G.shake = 8;
          G.floats.push({ x: G.blocker.x - 14, y: G.blocker.y - 34, text: '惨遭机械封盖!', life: 1.0, color: '#fb7185' });
        }
        if (!b.scored && b.vx > 0 && b.x + ballR >= boardX && b.x - ballR <= boardX + 16 && b.y >= hoopY - 82 && b.y <= hoopY + 18) {
          b.x = boardX - ballR; b.vx = -Math.abs(b.vx) * 0.50; b.vy *= 0.84; b.touchedBoard = true;
          if (G.bankTargetTimer > 0 && b.y >= hoopY - 46 && b.y <= hoopY - 2) b.hitGoldBank = true;
          G.boardFlash = 1; playSfx('tap');
        }
        for (const rm of [{ rx: hoopX - rimR, ry: hoopY }, { rx: hoopX + rimR, ry: hoopY }]) {
          const dx = b.x - rm.rx, dy = b.y - rm.ry, dist = Math.hypot(dx, dy), minD = ballR + 4.0;
          if (dist > 0 && dist < minD) {
            const nx = dx / dist, ny = dy / dist;
            b.x = rm.rx + nx * minD; b.y = rm.ry + ny * minD;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) { b.vx -= 1.54 * vn * nx; b.vy -= 1.54 * vn * ny; if (!b.touchedRim) playSfx('tap'); b.touchedRim = true; }
          }
        }
        if (!b.scored && b.vy > 0 && b.prevY <= hoopY + 5 && b.y >= hoopY - 3 && Math.abs(b.x - hoopX) <= rimR - 3.5) {
          b.scored = true; b.vx *= 0.25; G.netSplash = 1; G.netSway = (b.x - hoopX) * 0.45;
          G.streak = (G.streak || 0) + 1; G.combo += 1; G.baskets = (G.baskets || 0) + 1;
          G.shotClock = Math.min(24, (G.shotClockMax || 16) + (b.hitGoldBank ? 4 : 0));
          const swish = !b.touchedRim && !b.touchedBoard;
          const bank = b.touchedBoard && !b.touchedRim;
          if (swish || b.isBuzzer) {
            G.hitStop = 3;
            G.camZoom = 1.038;
            G.crowdFlashes = G.crowdFlashes || [];
            for (let cf = 0; cf < 8; cf++) G.crowdFlashes.push({ x: 24 + Math.random() * (w - 48), y: groundY - 30 - Math.random() * 26, r: 5 + Math.random() * 7, life: 1 });
          }
          if (G.streak >= 3 && G.onFireTimer <= 0) {
            G.onFireTimer = 480;
            G.floats.push({ x: w * 0.5, y: hoopY - 70, text: 'ON FIRE · 8秒无限连发开启!', life: 1.35, color: '#fb923c' });
          }
          let basePts = swish ? (b.isThreePt ? 95 : 80) : (bank ? 65 : 50);
          if (b.hitGoldBank) basePts *= 2;
          if (b.isMoney) basePts = Math.round(basePts * 1.8);
          if (b.isBuzzer) basePts += 70;
          const pts = basePts + Math.min(35, G.combo * 5);
          G.score += pts; playSfx('inflate_ok'); G.shake = (swish || b.isBuzzer) ? 11 : 6;
          spawnFlyCoins(hoopX, hoopY + 10, (b.isMoney || b.isBuzzer) ? 7 : 4, 12);
          let lbl = swish ? (b.isThreePt ? `三分空心 +${pts}!` : `空心入网 +${pts}!`) : (bank ? `打板入筐 +${pts}!` : `颠筐命中 +${pts}!`);
          if (b.hitGoldBank) lbl = `黄金打板暴击 +${pts} (+4s)!`;
          else if (b.isBuzzer) lbl = `压哨绝杀 +${pts}!`;
          else if (b.isMoney) lbl = `花球双倍 +${pts}!`;
          G.floats.push({ x: hoopX - 30, y: hoopY - 36, text: lbl, life: 1.25, color: '#fde047' });
          G.spotIdx = ((G.spotIdx || 0) + 1) % 3;
          G.spotPulse = 1.0;
          if (G.baskets >= 3) {
            G.score += 120;
            G.floats.push({ x: w * 0.5, y: h * 0.34, text: '连进3球 · 晋级新球场 +120!', life: 1.35, color: '#fde047' });
            G.advancePending = true;
          }
        }
        if (b.y >= groundY - ballR) {
          b.y = groundY - ballR; b.vy *= -0.46; b.vx *= 0.72;
          if (!b.scored && !b.missed) {
            b.missed = true; G.streak = 0;
            const hint = b.touchedRim ? '刷筐而出 · 差一点!' : (b.touchedBoard ? '力度偏重 · 收一点力 ↓' : (b.x < hoopX - 8 ? '力度偏轻 · 多发一点力 ↑' : '弧度偏出'));
            G.floats.push({ x: Math.max(64, Math.min(w - 84, b.x)), y: groundY - 36, text: hint, life: 0.95, color: '#cbd5e1' });
          }
        }
        if ((b.scored && b.y > hoopY + 92) || b.x > w + 48 || b.x < -38 || b.age > 115 || (Math.abs(b.vy) < 0.8 && b.y >= groundY - ballR - 2 && b.age > 34)) {
          G.balls.splice(bIdx, 1);
        }
      }
      if (G.balls.length === 0 && G.advancePending) {
        G.advancePending = false;
        spawnCourtStage();
      } else if (!G.skyOrb && G.balls.length === 0 && G.wave >= 2 && Math.random() < 0.04) {
        G.skyOrb = { x: (sx + hoopX) * 0.54, y: hoopY - 62, phase: 0 };
      }
    } else if (G.mode === 'slice') {
      if (G.freezeTimer > 0) G.freezeTimer -= 1;
      if (G.bannerTimer > 0) G.bannerTimer -= 1;
      const slow = G.freezeTimer > 0 ? 0.52 : 1;
      const cx = w * 0.5, cy = h * 0.48;
      if (checkDualTrigger(now, rms, cfg) && !G.slashAnim) {
        triggerBoardSlash();
      }
      if (G.slashAnim) {
        G.slashAnim.t += 0.17;
        if (G.slashAnim.t >= 1) G.slashAnim = null;
      }
      if (G.sliceBoss) {
        const bs = G.sliceBoss;
        bs.phase += 0.12;
        bs.y += (bs.targetY - bs.y) * 0.14;
        if (bs.scale > 1) bs.scale = Math.max(1, bs.scale - 0.028);
        bs.timer -= slow;
        if (bs.timer <= 0) {
          G.floats.push({ x: cx, y: cy - 40, text: '霸王巨果溜走啦!', life: 1.0, color: '#cbd5e1' });
          G.sliceBoss = null;
          G.sliceWaveCd = 32;
        }
      } else {
        if ((G.sliceCount || 0) >= 8 && G.fruits.length === 0) {
          G.sliceCount = 0;
          G.sliceBoss = { x: cx, y: -64, targetY: cy, hp: 5, maxHp: 5, timer: 240, maxTimer: 240, scale: 1, phase: 0, scars: [] };
          G.bannerText = '霸王巨果降临 · 连续发力5连斩!';
          G.bannerTimer = 135;
          playSfx('star');
        } else {
          G.sliceWaveCd = (G.sliceWaveCd || 0) - slow;
          if (G.sliceWaveCd <= 0 && G.fruits.length === 0) {
            const bombProb = gp.bombEnabled === false ? 0 : Math.min(0.32, Number(gp.sliceBombRate ?? 16) / 100);
            const isBombWave = Math.random() < bombProb;
            const T = Math.max(40, Math.round(56 / Math.sqrt(diff)));
            const startY = h + 28;
            const spawnArc = (side, txOff, tyOff, isBomb) => {
              const startX = side < 0 ? -24 : w + 24;
              const tx = cx + txOff, ty = cy + tyOff;
              const g = (2 * (startY - ty)) / (T * T);
              const vy = -g * T, vx = (tx - startX) / T;
              const kinds = ['melon', 'orange', 'kiwi', 'dragon', 'freeze'];
              const kind = isBomb ? 'bomb' : (Math.random() < 0.14 ? 'freeze' : kinds[Math.floor(Math.random() * 4)]);
              G.fruits.push({ x: startX, y: startY, vx, vy, g, r: 32, isBomb, kind, rot: 0, vrot: side < 0 ? 0.055 : -0.055, dodged: false, passedApex: false });
            };
            if (isBombWave) {
              spawnArc(Math.random() < 0.5 ? -1 : 1, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 12, true);
              G.sliceWaveCd = Math.round(T * 1.45);
            } else {
              const r = Math.random();
              const cnt = r < 0.14 ? 3 : (r < 0.44 ? 2 : 1);
              if (cnt === 1) spawnArc(Math.random() < 0.5 ? -1 : 1, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 14, false);
              else if (cnt === 2) { spawnArc(-1, -22, -8, false); spawnArc(1, 22, 8, false); }
              else { spawnArc(-1, -28, 6, false); spawnArc(1, 28, 6, false); spawnArc(1, 0, -22, false); }
              G.sliceWaveCd = Math.round(T * 1.38);
            }
          }
        }
      }
      G.fruits.forEach((f) => {
        f.x += f.vx * slow;
        f.y += f.vy * slow;
        f.vy += f.g * slow;
        f.rot += f.vrot * slow;
        if (f.vy > 0) f.passedApex = true;
        if (f.isBomb && !f.dodged && f.passedApex && f.y > cy + 78) {
          f.dodged = true; G.score += 15; playSfx('star');
          G.floats.push({ x: cx, y: cy - 42, text: '冷静躲雷 +15', life: 0.9, color: '#4ade80' });
        }
      });
      G.fruits = G.fruits.filter((f) => f.y < h + 76 && f.x > -76 && f.x < w + 76);
      G.halves.forEach((hf) => { hf.x += hf.vx * slow; hf.y += hf.vy * slow; hf.vy += 0.28 * slow; hf.rot += hf.vrot * slow; });
      G.halves = G.halves.filter((hf) => hf.y < h + 70);
    }

    G.floats.forEach((ft) => { ft.y -= 1.2; ft.life -= 0.022; });
    G.floats = G.floats.filter((ft) => ft.life > 0);
    if (G.shake > 0) G.shake -= 1;
    if (G.alertFlash > 0) G.alertFlash = Math.max(0, G.alertFlash - 0.04);
  }

  const H5_DOJOS = [
    { name: '晨光竹林道场', bgTop: '#6b3a1d', bgMid: '#582e16', bgBot: '#3d1e0d', accent: '#4ade80' },
    { name: '落樱夕阳道场', bgTop: '#6e2528', bgMid: '#521a24', bgBot: '#340f19', accent: '#fda4af' },
    { name: '月下霜雪道场', bgTop: '#1e293b', bgMid: '#172033', bgBot: '#0f172a', accent: '#38bdf8' },
    { name: '黄金宗师道场', bgTop: '#572808', bgMid: '#3f1a05', bgBot: '#240d02', accent: '#facc15' },
  ];

  function slashH5Boss() {
    const bs = G.sliceBoss;
    if (!bs || bs.hp <= 0) return;
    const cx = G.w * 0.5, cy = G.h * 0.48;
    bs.hp -= 1;
    bs.scale = 1.2;
    bs.scars.push({ ang: -0.7 + Math.random() * 1.4, ox: (Math.random() - 0.5) * 18, oy: (Math.random() - 0.5) * 18 });
    G.combo = (G.combo || 0) + 1;
    G.score += 25;
    G.shake = 8;
    playSfx('star');
    if (bs.hp <= 0) {
      G.score += 150;
      G.sliceDojo = ((G.sliceDojo || 0) + 1) % H5_DOJOS.length;
      G.bannerText = `霸王斩破 +150 · 晋级${H5_DOJOS[G.sliceDojo].name}`;
      G.bannerTimer = 140;
      G.floats.push({ x: cx, y: cy - 46, text: '霸王巨果爆星 +150!', life: 1.3, color: '#fde047' });
      G.sliceBoss = null;
      G.sliceWaveCd = 38;
    } else {
      G.floats.push({ x: cx, y: cy - 42, text: `霸王连斩 ${bs.maxHp - bs.hp}/${bs.maxHp} +25!`, life: 0.9, color: '#fde047' });
    }
  }

  function triggerBoardSlash() {
    if (G.slashAnim) return;
    const cx = G.w * 0.5, cy = G.h * 0.48;
    G.slashDir = -(G.slashDir || 1);
    G.slashAnim = { t: 0, dir: G.slashDir };
    playSfx('slice');
    if (G.sliceBoss && G.sliceBoss.y >= cy - 55) { slashH5Boss(); return; }
    const hits = [];
    for (let i = G.fruits.length - 1; i >= 0; i--) {
      const f = G.fruits[i];
      const dist = Math.hypot(f.x - cx, f.y - cy);
      if (dist <= 94) hits.push({ idx: i, f, dist });
    }
    if (!hits.length) return;
    for (let k = 0; k < hits.length; k++) {
      if (hits[k].f.isBomb) { G.fruits.splice(hits[k].idx, 1); damagePlayer('误切铁炸弹'); return; }
    }
    let totalPts = 0;
    hits.forEach(({ idx, f, dist }) => {
      G.fruits.splice(idx, 1);
      G.combo = (G.combo || 0) + 1;
      G.sliceCount = (G.sliceCount || 0) + 1;
      const perfect = dist <= 38;
      totalPts += perfect ? 35 : 20;
      if (f.kind === 'freeze') G.freezeTimer = 240;
      const halfMap = { melon: 'melonHalf', orange: 'orangeHalf', kiwi: 'kiwiHalf', dragon: 'dragonHalf' };
      const hk = halfMap[f.kind];
      if (hk) {
        G.halves.push(
          { x: f.x - 10, y: f.y, vx: -3.2, vy: -3.4, rot: -0.3, vrot: -0.1, sp: hk },
          { x: f.x + 10, y: f.y, vx: 3.2, vy: -3.4, rot: 0.3, vrot: 0.1, sp: hk }
        );
      }
    });
    if (hits.length >= 2) {
      totalPts += hits.length * 25;
      playSfx('star');
      G.floats.push({ x: cx, y: cy - 40, text: `${hits.length}连斩暴击 +${totalPts}!`, life: 1.15, color: '#fde047' });
    } else {
      G.floats.push({ x: cx, y: cy - 36, text: `PERFECT +${totalPts}!`, life: 0.95, color: '#fde047' });
    }
    G.score += totalPts;
  }

  function checkSliceAt(x, y, extra = 18) {
    if (G.sliceBoss && !G.slashAnim && Math.hypot(G.sliceBoss.x - x, G.sliceBoss.y - y) <= 72) {
      G.slashDir = -(G.slashDir || 1);
      G.slashAnim = { t: 0, dir: G.slashDir };
      slashH5Boss();
      return;
    }
    const halfMap = { melon: 'melonHalf', orange: 'orangeHalf', kiwi: 'kiwiHalf', dragon: 'dragonHalf' };
    for (let i = G.fruits.length - 1; i >= 0; i--) {
      const f = G.fruits[i];
      if (Math.hypot(f.x - x, f.y - y) < f.r + extra) {
        G.fruits.splice(i, 1);
        if (f.isBomb) damagePlayer('切中炸弹');
        else {
          G.sliceCount = (G.sliceCount || 0) + 1;
          G.combo = (G.combo || 0) + 1;
          G.score += f.kind === 'freeze' ? 25 : 18;
          if (f.kind === 'freeze') G.freezeTimer = 220;
          const hk = halfMap[f.kind];
          if (hk) {
            G.halves.push(
              { x: f.x - 10, y: f.y, vx: -2.6, vy: -3.2, rot: -0.3, vrot: -0.09, sp: hk },
              { x: f.x + 10, y: f.y, vx: 2.6, vy: -3.2, rot: 0.3, vrot: 0.09, sp: hk }
            );
          }
          G.floats.push({ x: f.x, y: f.y, text: f.kind === 'freeze' ? '寒冰慢放 +25!' : '+18', life: 0.9, color: '#fde047' });
          playSfx('slice');
        }
      }
    }
  }

  function drawSprite(key, x, y, w, h, rot = 0) {
    const im = SPRITES[key];
    if (!im || !im.complete || !im.naturalWidth) return false;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(im, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }

  function drawRigLayer(key, pivotX, pivotY, rotRad, scaleY, dx, dy) {
    const im = SPRITES[key];
    if (!im || !im.complete || !im.naturalWidth) return;
    ctx.save();
    ctx.translate(pivotX + dx, pivotY + dy);
    if (rotRad) ctx.rotate(rotRad);
    if (scaleY !== 1) ctx.scale(1, scaleY);
    ctx.drawImage(im, -pivotX, -pivotY, 136, 136);
    ctx.restore();
  }

  function drawAnimatedPtero(x, y, phase, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(24 * scale, -7 * scale); ctx.lineTo(42 * scale, -7 * scale); ctx.moveTo(28 * scale, 3 * scale); ctx.lineTo(46 * scale, 3 * scale); ctx.stroke();
    const pb = SPRITES.pteroBody;
    if (pb && pb.complete && pb.naturalWidth) {
      const s = (66 / 136) * scale;
      ctx.scale(s, s);
      ctx.translate(-68, -68);
      const flap = Math.cos(phase);
      const sy = flap >= 0 ? (0.12 + 0.88 * flap) : (-0.10 + 0.78 * flap);
      const bob = -flap * 4.5;
      const tilt = Math.sin(phase) * 0.08;
      drawRigLayer('pteroWback', 36, 48, tilt - (1 - flap) * 0.12, sy, 0, bob);
      drawRigLayer('pteroBody', 60, 68, tilt, 1, 0, bob);
      drawRigLayer('pteroWfront', 71, 71, tilt + (1 - flap) * 0.14, sy, 0, bob);
    } else {
      drawSprite('ptero', 0, 0, 60 * scale, 52 * scale);
    }
    ctx.restore();
  }

  function drawAnimatedDino(x, y, phase, isJumping, vy) {
    ctx.save();
    ctx.translate(x, y);
    const rBob = isJumping ? -3 : Math.abs(Math.sin(phase * 0.78)) * -3;
    drawSprite('msKnight', -15, -60 + rBob, 42, 54, isJumping ? 0.14 : (0.06 + Math.sin(phase * 0.78) * 0.05));
    const sh = SPRITES.dinoSheet;
    if (sh && sh.complete && sh.naturalWidth) {
      let frameIdx;
      if (isJumping) {
        if (vy > 9) frameIdx = 9;
        else if (vy > 3) frameIdx = 10;
        else if (vy > -3) frameIdx = 11;
        else if (vy > -9) frameIdx = 12;
        else frameIdx = 13;
      } else {
        frameIdx = Math.floor(Math.max(0, phase)) % 8;
      }
      const col = frameIdx % 4, row = Math.floor(frameIdx / 4);
      ctx.drawImage(sh, col * 112, row * 112, 112, 112, -49, -96, 100, 100);
    } else {
      drawSprite('dino', 0, -44, 88, 88);
    }
    ctx.strokeStyle = '#92400e'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-19, -43 + rBob * 0.4); ctx.quadraticCurveTo(-9, -37 + rBob * 0.4, -2, -45 + rBob * 0.4); ctx.stroke();
    ctx.strokeStyle = '#d97706'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-10, -54 + rBob); ctx.quadraticCurveTo(-2, -48 + rBob * 0.5, 4, -53); ctx.stroke();
    ctx.restore();
  }

  function renderFrame() {
    const w = G.w, h = G.h;
    if (G.hitStop > 0) {
      G.hitStop -= 1;
      return;
    }

    const cfg = state.config;
    ctx.save();
    if (G.shake > 0) ctx.translate((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (G.mode === 'raiden') { bg.addColorStop(0, '#071022'); bg.addColorStop(1, '#0f2e42'); }
    else if (G.mode === 'slice') { bg.addColorStop(0, '#78350f'); bg.addColorStop(1, '#451a03'); }
    else if (G.mode === 'dino') { bg.addColorStop(0, '#38bdf8'); bg.addColorStop(0.75, '#fef08a'); }
    else { bg.addColorStop(0, '#49b6ff'); bg.addColorStop(1, '#e6f7ff'); }
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    if (G.mode === 'raiden') {
      const bgOrb = SPRITES.ksOrbitalBg;
      if (bgOrb && bgOrb.complete && bgOrb.naturalWidth) {
        ctx.drawImage(bgOrb, -8, -16 + Math.sin(G.tick * 0.008) * 12, w + 16, h + 32);
      }
      if (G.boss) {
        const hoverY = Math.sin(G.tick * 0.08) * 5;
        const bx = G.boss.x, by = G.boss.y + hoverY;
        ctx.fillStyle = `rgba(56, 189, 248, ${0.24 + Math.sin(G.tick * 0.16) * 0.08})`;
        ctx.beginPath(); ctx.arc(bx, by, 78, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.translate(bx - 45, by + 7); ctx.scale(-1, 1); drawSprite('ksBossWing', 0, 0, 50, 118); ctx.restore();
        drawSprite('ksBossWing', bx + 45, by + 7, 50, 118);
        drawSprite('ksBossCore', bx, by, 82, 138);
        ctx.fillStyle = '#020617'; ctx.fillRect(bx - 56, by - 78, 112, 7);
        ctx.fillStyle = '#38bdf8'; ctx.fillRect(bx - 56, by - 78, 112 * Math.max(0, G.boss.hp / G.boss.maxHp), 7);
      }
      G.bullets.forEach((b) => {
        ctx.fillStyle = b.hi ? 'rgba(56, 189, 248, 0.45)' : 'rgba(125, 211, 252, 0.35)';
        ctx.fillRect(b.x - 5, b.y - 18, 10, 32);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(b.x - 1.5, b.y - 16, 3, 24);
      });
      G.enemies.forEach((e) => {
        const spKey = e.kind === 'elite' ? 'ksEnemy2' : 'ksEnemy1';
        const rot = e.kind === 'ufo' ? Math.cos(e.phase || 0) * -0.24 : 0;
        drawSprite(spKey, e.x, e.y, e.kind === 'elite' ? 66 : 54, e.kind === 'elite' ? 61 : 51, rot);
      });
      const bank = Math.max(-0.24, Math.min(0.24, (G.jetVx || 0) * 0.032));
      if ((G.wingDeploy || 0) > 0.05) {
        const dep = G.wingDeploy;
        for (const dir of [-1, 1]) {
          ctx.save(); ctx.globalAlpha = dep;
          drawSprite('ksWingman', G.jetX + dir * 50 * dep, h - 82 + Math.sin(G.tick * 0.18) * 3, 44, 37, bank * 0.8);
          ctx.restore();
        }
      }
      const flameH = 22 + Math.sin(G.tick * 0.9) * 5;
      for (const nx of [-10, 10]) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.moveTo(G.jetX + nx - 5, h - 64); ctx.lineTo(G.jetX + nx, h - 64 + flameH); ctx.lineTo(G.jetX + nx + 5, h - 64); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.moveTo(G.jetX + nx - 2, h - 64); ctx.lineTo(G.jetX + nx, h - 64 + flameH * 0.5); ctx.lineTo(G.jetX + nx + 2, h - 64); ctx.closePath(); ctx.fill();
      }
      drawSprite('jet', G.jetX, h - 94, 78, 71, bank);
      if (SPRITES.msPilot && SPRITES.msPilot.complete) {
        const hx = w - 76, hy = h - 178, hw = 64, hh = 74;
        ctx.save();
        ctx.translate(hx, hy);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
        ctx.beginPath(); ctx.roundRect(0, 0, hw, hh, 14); ctx.fill();
        ctx.strokeStyle = 'rgba(94, 234, 212, 0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.drawImage(SPRITES.msPilot, 6, 3 + Math.sin(G.tick * 0.14) * 2, 52, 60);
        ctx.fillStyle = '#5eead4'; ctx.font = '700 9px -apple-system, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('领航中', hw * 0.5, hh - 6);
        ctx.restore();
      }
    } else if (G.mode === 'dino') {
      const gy = h - 150;
      const sm = SPRITES.kdSandMid, sc = SPRITES.kdSandCtr;
      if (sm && sm.complete && sc && sc.complete) {
        const goff = (G.tick * 4.6) % 64;
        for (let tx = -goff; tx < w + 64; tx += 64) {
          ctx.drawImage(sm, tx, gy - 8, 65, 64);
          for (let ty = gy + 54; ty < h; ty += 62) ctx.drawImage(sc, tx, ty, 65, 64);
        }
      } else {
        ctx.fillStyle = '#f59e0b'; ctx.fillRect(0, gy, w, h - gy);
      }
      ctx.fillStyle = 'rgba(28,16,6,0.28)';
      ctx.beginPath(); ctx.ellipse(86, gy + 2, 34, 7.5, 0, 0, Math.PI * 2); ctx.fill();
      drawAnimatedDino(86, gy - G.dinoY, G.tick * 0.24, G.dinoY > 2, G.dinoVy);
      const wasp = SPRITES.kdWasp;
      G.obstacles.forEach((o, idx) => {
        if (o.isBird) {
          const swoop = Math.sin(G.tick * 0.11 + idx * 1.7) * 10;
          if (wasp && wasp.complete && wasp.naturalWidth) {
            const wf = Math.floor(G.tick / 3) % 4;
            ctx.drawImage(wasp, wf * 112, 0, 112, 92, o.x - 36, gy - 54 - o.yOff + swoop, 72, 59);
          } else {
            drawAnimatedPtero(o.x, gy - 26 - o.yOff + swoop, G.tick * 0.28 + idx * 1.1, 1.05);
          }
        } else {
          drawSprite('cactus', o.x, gy - 30 - o.yOff, 54, 62);
        }
      });
    } else if (G.mode === 'cruise') {
      const dist = G.cruiseDist || (G.tick * 2.5);
      const rIdx = Math.floor(((G.score || 0) / 260)) % 4;
      const palettes = [
        ['#3898ec', '#89cffa', '#e8f7ff'],
        ['#7c3a80', '#ee7a56', '#fee09e'],
        ['#0f1742', '#272e70', '#564e94'],
        ['#0d2a4e', '#207698', '#baf2ee'],
      ][rIdx];
      const cbg = ctx.createLinearGradient(0, 0, 0, h);
      cbg.addColorStop(0, palettes[0]); cbg.addColorStop(0.55, palettes[1]); cbg.addColorStop(1, palettes[2]);
      ctx.fillStyle = cbg; ctx.fillRect(0, 0, w, h);

      // Parallax Floating Windmill & Blossom Islands
      const islSpan = 280, baseI = Math.floor((dist * 0.36) / islSpan), islOff = (dist * 0.36) % islSpan;
      for (let k = -1; k <= 2; k++) {
        const idx = baseI + k, ix = k * islSpan - islOff + 70;
        const isMill = Math.abs(idx) % 2 === 0;
        const iy = (isMill ? h * 0.38 : h * 0.50) + Math.sin(G.tick * 0.035 + idx) * 6;
        if (isMill) {
          drawSprite('crIslandMill', ix, iy, 130, 166);
          ctx.save(); ctx.translate(ix + 6, iy - 42); ctx.rotate(G.tick * 0.026 + idx);
          for (let b = 0; b < 4; b++) {
            ctx.rotate(Math.PI * 0.5);
            ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2.2;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -32); ctx.stroke();
            ctx.fillStyle = 'rgba(255,251,235,0.9)'; ctx.fillRect(1.5, -31, 8, 21);
          }
          ctx.restore();
        } else {
          drawSprite('crIslandTree', ix, iy, 118, 170);
        }
      }
      for (let k = -1; k <= 3; k++) {
        drawSprite('crCloud', k * 240 - ((dist * 0.64) % 240) + 60, h - 78, 148, 86);
      }

      // Silky guiding wind ribbon
      const guideY = h - 88 - (G.isRest ? 0.24 : 0.56) * (h - 196);
      ctx.save();
      ctx.strokeStyle = G.isRest ? 'rgba(186,230,253,0.45)' : 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 26; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, guideY); ctx.lineTo(w, guideY); ctx.stroke();
      ctx.restore();

      (G.rings || []).forEach((r) => drawSprite('ringGold', r.x, r.y, 92, 102));
      G.stars.forEach((s) => drawSprite('star', s.x, s.y, 34, 34));
      G.birds.forEach((b, idx) => {
        const swoop = Math.sin(G.tick * 0.10 + idx) * 14;
        if (b.isBlimp) drawSprite('crBlimp', b.x, b.y + swoop, 86, 62);
        else drawAnimatedPtero(b.x, b.y + swoop, G.tick * 0.28 + idx, 0.88);
      });

      // Articulated Canopy + Flame + Pendulum Basket
      ctx.save();
      ctx.translate(105, G.balloonY);
      ctx.rotate(Math.max(-0.14, Math.min(0.14, (G.balloonVy || 0) * 0.018)));
      if (state.rmsMv >= Number(cfg.targetMinMv || 30) || G.isRest) {
        const fl = 11 + Math.sin(G.tick * 0.75) * 3.5;
        ctx.fillStyle = state.rmsMv >= cfg.dangerThresholdMv ? '#ef4444' : '#f97316';
        ctx.beginPath(); ctx.moveTo(-6, 19); ctx.quadraticCurveTo(0, 19 - fl * 1.4, 6, 19); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath(); ctx.moveTo(-3, 19); ctx.quadraticCurveTo(0, 19 - fl * 0.9, 3, 19); ctx.closePath(); ctx.fill();
      }
      if (!drawSprite('crCanopy', 0, -28, 82, 100)) drawSprite('balloon', 0, 0, 76, 94);
      ctx.save();
      ctx.translate(0, 21);
      ctx.rotate(G.basketAng || 0);
      ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-11, -1); ctx.lineTo(-15, 16); ctx.moveTo(11, -1); ctx.lineTo(15, 16); ctx.stroke();
      drawSprite('msCaptain', 0, 5 + Math.sin(G.tick * 0.14) * 1.6, 34, 41);
      drawSprite('crBasket', 0, 27, 48, 48);
      ctx.restore();
      ctx.restore();
    } else if (G.mode === 'inflate') {
      const groundY = h - 104, theme = G.theme || 0, wallTop = groundY - 58;
      const zoom = G.camZoom || 1;
      ctx.save();
      if (zoom > 1.001) {
        const zx = (G.hoopX || (w - 78)) * 0.65 + w * 0.35, zy = G.hoopY || (groundY - 208);
        ctx.translate(zx, zy); ctx.scale(zoom, zoom); ctx.translate(-zx, -zy);
      }
      if (theme === 0 && SPRITES.sky && SPRITES.sky.complete && SPRITES.sky.naturalWidth) {
        ctx.drawImage(SPRITES.sky, 0, 0, w, wallTop + 20);
        ctx.fillStyle = '#47ad6d';
        for (const [tx, tr] of [[44, 42], [110, 34], [176, 38], [w - 115, 36], [w - 52, 46]]) {
          ctx.beginPath(); ctx.arc(tx, wallTop + 12, tr, Math.PI, 0); ctx.fill();
        }
      } else {
        const sbg = ctx.createLinearGradient(0, 0, 0, wallTop);
        if (theme === 0) { sbg.addColorStop(0, '#50b2ff'); sbg.addColorStop(1, '#d8f1ff'); }
        else if (theme === 1) { sbg.addColorStop(0, '#c2410c'); sbg.addColorStop(0.55, '#fb923c'); sbg.addColorStop(1, '#fde68a'); }
        else if (theme === 2) { sbg.addColorStop(0, '#0b1329'); sbg.addColorStop(1, '#1e293b'); }
        else { sbg.addColorStop(0, '#1a103d'); sbg.addColorStop(0.6, '#3b1578'); sbg.addColorStop(1, '#6b2138'); }
        ctx.fillStyle = sbg; ctx.fillRect(0, 0, w, wallTop);
      }

      // Bleachers & Crowd + Swish Camera Flashes
      ctx.fillStyle = theme <= 1 ? 'rgba(30,41,59,0.82)' : 'rgba(15,23,42,0.92)';
      ctx.fillRect(0, wallTop, w, 34);
      ctx.fillStyle = theme <= 1 ? 'rgba(71,85,105,0.65)' : 'rgba(51,65,85,0.72)';
      for (let cx0 = 14; cx0 < w; cx0 += 20) {
        const cb = (G.netSplash || 0) > 0.2 ? Math.abs(Math.sin(G.tick * 0.4 + cx0)) * 4 : 0;
        ctx.beginPath(); ctx.arc(cx0, wallTop + 11 - cb, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx0 + 10, wallTop + 23 - cb * 0.7, 5.5, 0, Math.PI * 2); ctx.fill();
      }
      (G.crowdFlashes || []).forEach((cf) => {
        ctx.save(); ctx.globalAlpha = Math.max(0, cf.life); ctx.fillStyle = '#fef9c3';
        ctx.beginPath(); ctx.arc(cf.x, cf.y, cf.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      });

      // Integrated Courtside Digital LED Ribbon
      const ledY = groundY - 24;
      const onFire = (G.onFireTimer || 0) > 0 || (G.streak || 0) >= 3;
      const isMoneyReady = (G.baskets === 2) || (G.onFireTimer > 0);
      const spotNames = ['中投位', '三分远投', '篮下近投'];
      const windStr = G.wind ? (G.wind < 0 ? ` · 逆风${Math.abs(G.wind)}` : ` · 顺风${G.wind}`) : '';
      ctx.fillStyle = '#090d16'; ctx.fillRect(0, ledY, w, 24);
      ctx.fillStyle = onFire ? '#fb923c' : '#38bdf8'; ctx.fillRect(0, ledY, w, 2);
      ctx.save();
      ctx.font = 'bold 11px monospace'; ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = state.rmsMv >= cfg.dangerThresholdMv ? '#ff453a' : (onFire ? '#fde047' : '#38bdf8');
      ctx.fillText(state.rmsMv >= cfg.dangerThresholdMv ? 'ALERT · 用力过猛请放松' : (onFire ? `ON FIRE 无限连发 ${Math.ceil((G.onFireTimer || 0) / 60)}s` : `STAGE ${G.wave || 1} · 进球 ${G.baskets || 0}/3`), 12, ledY + 13);
      ctx.textAlign = 'right';
      ctx.fillStyle = isMoneyReady ? '#f43f5e' : '#e2e8f0';
      ctx.fillText(`${isMoneyReady ? '花球x2 · ' : ''}${spotNames[G.spotIdx || 0]}${windStr}`, w - 12, ledY + 13);
      ctx.restore();

      // 3D Glossy Lacquered Maple Hardwood Court + Perspective Plank Joints + Arena Light Reflections
      const fg = ctx.createLinearGradient(0, groundY, 0, h);
      fg.addColorStop(0, theme === 2 ? '#2b394f' : '#f2a654');
      fg.addColorStop(0.3, theme === 2 ? '#1f2b3e' : '#e08a34');
      fg.addColorStop(1, theme === 2 ? '#0b111d' : '#9a4d0e');
      ctx.fillStyle = fg; ctx.fillRect(0, groundY, w, h - groundY);
      for (let row = 0, py = groundY; py < h; row++, py += 15) {
        if (row % 2 === 0) {
          ctx.fillStyle = theme === 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255,243,214,0.08)';
          ctx.fillRect(0, py, w, 7.5);
        }
        ctx.strokeStyle = theme === 2 ? 'rgba(148,163,184,0.14)' : 'rgba(120,53,15,0.20)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
      }
      const sheenG = ctx.createLinearGradient(0, groundY, 0, groundY + 46);
      sheenG.addColorStop(0, onFire ? 'rgba(251,146,60,0.24)' : 'rgba(186,230,253,0.20)');
      sheenG.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheenG; ctx.fillRect(0, groundY, w, 46);
      ctx.save();
      ctx.beginPath(); ctx.moveTo(w * 0.56, groundY + 2); ctx.lineTo(w, groundY + 2); ctx.lineTo(w, h - 36); ctx.lineTo(w * 0.43, h - 36); ctx.closePath();
      ctx.fillStyle = theme === 2 ? 'rgba(14,165,233,0.28)' : (theme === 3 ? 'rgba(124,58,237,0.36)' : 'rgba(220,38,38,0.34)');
      ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.78)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(w - 58, groundY + 30, w * 0.76, 58, 0, Math.PI * 0.55, Math.PI * 1.02); ctx.stroke();
      ctx.restore();

      const spots = [
        { x: Math.round(w * 0.24), lbl: '中投 · 中力' },
        { x: Math.round(w * 0.14), lbl: '三分 · 大力' },
        { x: Math.round(w * 0.34), lbl: '篮下 · 轻力' },
      ];
      spots.forEach((sp, si) => {
        const act = si === (G.spotIdx || 0);
        if (act && (G.spotPulse || 0) > 0.02) {
          const pr = 22 + (1 - G.spotPulse) * 18;
          ctx.strokeStyle = `rgba(74,222,128,${G.spotPulse * 0.75})`; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(sp.x, groundY + 12, pr, pr * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.strokeStyle = act ? '#4ade80' : 'rgba(255,255,255,0.32)'; ctx.lineWidth = act ? 2.6 : 1.4;
        ctx.beginPath(); ctx.ellipse(sp.x, groundY + 12, act ? 22 : 15, act ? 6.5 : 4.8, 0, 0, Math.PI * 2); ctx.stroke();
        if (act) {
          ctx.fillStyle = 'rgba(15,23,42,0.62)';
          ctx.beginPath(); ctx.roundRect(sp.x - 32, groundY + 22, 64, 17, 8.5); ctx.fill();
          ctx.fillStyle = '#4ade80'; ctx.font = '600 9.5px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(sp.lbl, sp.x, groundY + 30.5);
        }
      });

      const sx = G.shooterX || spots[0].x;
      const hoopX = G.hoopX || (w - 78), hoopY = G.hoopY || Math.max(185, groundY - 208), rimR = 23, boardX = hoopX + rimR + 7;
      const pull = (G.touchCharging ? G.touchChargeP : (G.pullPeak >= 0.12 ? G.pullPeak : G.pullNorm)) || 0;

      if (G.springPad) {
        ctx.fillStyle = 'rgba(250,204,21,0.28)'; ctx.beginPath(); ctx.ellipse(G.springPad.x, groundY + 6, 24, 7, 0, 0, Math.PI * 2); ctx.fill();
        drawSprite(G.springPad.popTicks > 0 ? 'kdSpring1' : 'kdSpring0', G.springPad.x, groundY - 7, 42, 30);
      }
      if (G.skyOrb) {
        ctx.fillStyle = 'rgba(250,204,21,0.24)'; ctx.beginPath(); ctx.arc(G.skyOrb.x, G.skyOrb.y, 24, 0, Math.PI * 2); ctx.fill();
        drawSprite('star', G.skyOrb.x, G.skyOrb.y, 34, 34);
      }
      if (G.blocker) {
        const shSc = Math.max(0.35, 1 - (G.blocker.jumpOffset || 0) / 210);
        ctx.fillStyle = `rgba(15,23,42,${0.18 * shSc})`; ctx.beginPath(); ctx.ellipse(G.blocker.x, groundY + 8, 28 * shSc, 8 * shSc, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(15,23,42,${0.38 * shSc})`; ctx.beginPath(); ctx.ellipse(G.blocker.x, groundY + 8, 16 * shSc, 4.5 * shSc, 0, 0, Math.PI * 2); ctx.fill();
        const defIm = SPRITES.kbDefender;
        if (defIm && defIm.complete && defIm.naturalWidth) {
          ctx.drawImage(defIm, (G.blocker.isLeaping ? 1 : 0) * 96, 0, 96, 128, G.blocker.x - 36, G.blocker.y - 46, 72, 96);
        }
      }

      // True 3D Pro Arena Padded Stanchion, 3D Shot Clock Cube, Perspective Tempered-Glass Backboard & Metallic Rim!
      const poleX = boardX + 28;
      ctx.fillStyle = 'rgba(15,23,42,0.22)'; ctx.beginPath(); ctx.ellipse(poleX - 2, groundY + 11, 28, 8.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(15,23,42,0.42)'; ctx.beginPath(); ctx.ellipse(poleX - 1, groundY + 10, 17, 5, 0, 0, Math.PI * 2); ctx.fill();
      const poleG = ctx.createLinearGradient(poleX - 8, 0, poleX + 8, 0);
      poleG.addColorStop(0, '#1e293b'); poleG.addColorStop(0.35, '#94a3b8'); poleG.addColorStop(0.55, '#e2e8f0'); poleG.addColorStop(1, '#0f172a');
      ctx.fillStyle = poleG; ctx.beginPath(); ctx.roundRect(poleX - 7, hoopY - 38, 14, groundY - (hoopY - 38) + 6, 5); ctx.fill();
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 7; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(poleX - 3, hoopY - 10); ctx.lineTo(boardX + 12, hoopY - 22); ctx.moveTo(poleX - 3, hoopY - 34); ctx.lineTo(boardX + 10, hoopY - 52); ctx.stroke();
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(poleX - 3, hoopY - 11.5); ctx.lineTo(boardX + 12, hoopY - 23.5); ctx.moveTo(poleX - 3, hoopY - 35.5); ctx.lineTo(boardX + 10, hoopY - 53.5); ctx.stroke();

      const padH = Math.min(82, (groundY - hoopY) * 0.48 + 34), padY = groundY - padH + 10;
      ctx.fillStyle = theme === 3 ? '#6d28d9' : '#1d4ed8';
      ctx.beginPath(); ctx.moveTo(poleX - 11, padY); ctx.lineTo(poleX + 4, padY); ctx.lineTo(poleX + 7, padY + padH); ctx.lineTo(poleX - 17, padY + padH); ctx.closePath(); ctx.fill();
      ctx.fillStyle = theme === 3 ? '#2e1065' : '#0f172a';
      ctx.beginPath(); ctx.moveTo(poleX + 4, padY); ctx.lineTo(poleX + 13, padY + 4); ctx.lineTo(poleX + 15, padY + padH - 2); ctx.lineTo(poleX + 7, padY + padH); ctx.closePath(); ctx.fill();

      const scSec = Math.ceil(G.shotClock || 15);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.moveTo(boardX + 16, hoopY - 122); ctx.lineTo(boardX + 23, hoopY - 118); ctx.lineTo(boardX + 23, hoopY - 95); ctx.lineTo(boardX + 16, hoopY - 98); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#090d16'; ctx.strokeStyle = scSec <= 4 ? '#ef4444' : '#f59e0b'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.roundRect(boardX - 24, hoopY - 122, 40, 25, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = scSec <= 4 ? '#ff453a' : '#fde047';
      ctx.font = '900 13px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(scSec).padStart(2, '0'), boardX - 4, hoopY - 109);

      const goldBankOn = (G.bankTargetTimer || 0) > 0;
      const bbL = boardX - 3, bbR = boardX + 17, bbTopL = hoopY - 88, bbTopR = hoopY - 78, bbBotL = hoopY + 12, bbBotR = hoopY + 20;
      ctx.fillStyle = '#64748b';
      ctx.beginPath(); ctx.moveTo(bbR, bbTopR); ctx.lineTo(bbR + 5.5, bbTopR + 2); ctx.lineTo(bbR + 5.5, bbBotR - 1); ctx.lineTo(bbR, bbBotR); ctx.closePath(); ctx.fill();
      const glassG = ctx.createLinearGradient(bbL, bbTopL, bbR, bbBotR);
      if (G.boardFlash > 0) { glassG.addColorStop(0, '#fef9c3'); glassG.addColorStop(1, '#fde047'); }
      else { glassG.addColorStop(0, 'rgba(224,242,254,0.74)'); glassG.addColorStop(0.5, 'rgba(148,197,235,0.55)'); glassG.addColorStop(1, 'rgba(203,232,252,0.78)'); }
      ctx.fillStyle = glassG;
      ctx.beginPath(); ctx.moveTo(bbL, bbTopL); ctx.lineTo(bbR, bbTopR); ctx.lineTo(bbR, bbBotR); ctx.lineTo(bbL, bbBotL); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.36)';
      ctx.beginPath(); ctx.moveTo(bbL - 4, bbTopL + 18); ctx.lineTo(bbR + 4, bbTopR - 6); ctx.lineTo(bbR + 4, bbTopR + 12); ctx.lineTo(bbL - 4, bbTopL + 36); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = goldBankOn ? '#facc15' : '#f8fafc'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(bbL, bbTopL); ctx.lineTo(bbR, bbTopR); ctx.lineTo(bbR, bbBotR); ctx.lineTo(bbL, bbBotL); ctx.closePath(); ctx.stroke();

      const sqL = bbL + 3, sqR = bbR - 3, sqTopL = hoopY - 40, sqTopR = hoopY - 34, sqBotL = hoopY - 5, sqBotR = hoopY;
      ctx.fillStyle = goldBankOn ? `rgba(250,204,21,${0.25 + 0.2 * Math.sin(G.tick * 0.25)})` : 'rgba(239,68,68,0.14)';
      ctx.strokeStyle = goldBankOn ? '#facc15' : '#ffffff'; ctx.lineWidth = goldBankOn ? 3 : 2.2;
      ctx.beginPath(); ctx.moveTo(sqL, sqTopL); ctx.lineTo(sqR, sqTopR); ctx.lineTo(sqR, sqBotR); ctx.lineTo(sqL, sqBotL); ctx.closePath(); ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#9a3412'; ctx.fillRect(hoopX + rimR - 1, hoopY - 4, 10, 10);
      ctx.fillStyle = '#f97316'; ctx.fillRect(hoopX + rimR - 1, hoopY - 5, 9, 4);
      if (onFire) {
        ctx.strokeStyle = `rgba(250,204,21,${0.45 + 0.25 * Math.sin(G.tick * 0.3)})`; ctx.lineWidth = 10;
        ctx.beginPath(); ctx.ellipse(hoopX, hoopY, rimR + 3, 7.5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 6.5; ctx.beginPath(); ctx.ellipse(hoopX, hoopY + 1, rimR, 5.5, 0, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ea580c'; ctx.lineWidth = 4.6; ctx.beginPath(); ctx.ellipse(hoopX, hoopY, rimR, 5.5, 0, Math.PI, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,237,213,0.72)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(hoopX, hoopY - 1.2, rimR - 0.5, 4.8, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();

      // Centered Overhead Symmetric NBA 2K Curved Shot Meter & Aiming Arc
      if (G.aimShot) {
        let sx2 = G.aimShot.x, sy2 = G.aimShot.y, svx = G.aimShot.vx, svy = G.aimShot.vy;
        const sweet = G.sweetP || 0.56;
        const inSweet = Math.abs(pull - sweet) <= 0.085 || ((G.sweetLockTicks || 0) > 0 && pull > 0.10);
        for (let step = 1; step <= 22; step++) {
          svx += (G.wind || 0) * 0.022; sx2 += svx; sy2 += svy; svy += 0.34;
          if (step % 2 === 0) {
            const fade = Math.max(0.18, 1 - step / 24);
            ctx.fillStyle = inSweet ? `rgba(74,222,128,${fade})` : `rgba(255,255,255,${fade * 0.82})`;
            ctx.beginPath(); ctx.arc(sx2, sy2, (inSweet ? 4.3 : 3.3) * fade + 1.1, 0, Math.PI * 2); ctx.fill();
          }
        }
        const arcCx = Math.max(54, Math.min(w - 54, sx + 2)), arcCy = groundY - 58 - (G.shooterJump || 0), arcR = 42;
        const aStart = -Math.PI * 0.84, aEnd = -Math.PI * 0.16, aSpan = aEnd - aStart;
        ctx.save(); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(15,23,42,0.68)'; ctx.lineWidth = 10;
        ctx.beginPath(); ctx.arc(arcCx, arcCy, arcR, aStart, aEnd); ctx.stroke();
        ctx.strokeStyle = inSweet ? '#4ade80' : 'rgba(74,222,128,0.58)'; ctx.lineWidth = inSweet ? 11.5 : 8.5;
        ctx.beginPath(); ctx.arc(arcCx, arcCy, arcR, aStart + Math.max(0, sweet - 0.085) * aSpan, aStart + Math.min(1, sweet + 0.085) * aSpan); ctx.stroke();
        if (pull > 0.02) {
          const curA = aStart + Math.min(1, pull) * aSpan;
          ctx.strokeStyle = state.rmsMv >= cfg.dangerThresholdMv ? '#ff453a' : (inSweet ? '#30d158' : '#fb923c'); ctx.lineWidth = 6.5;
          ctx.beginPath(); ctx.arc(arcCx, arcCy, arcR, aStart, curA); ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(arcCx + Math.cos(curA) * arcR, arcCy + Math.sin(curA) * arcR, 4.5, 0, Math.PI * 2); ctx.fill();
        }
        let cueTxt = '', cueBg = 'rgba(15,23,42,0.64)';
        if (inSweet && pull > 0.12) { cueTxt = '甜点锁定 · 松手!'; cueBg = 'rgba(34,197,94,0.92)'; }
        else if (pull > sweet + 0.09) { cueTxt = '力度偏大'; cueBg = 'rgba(245,158,11,0.90)'; }
        else if (pull <= 0.04 && (G.wave || 1) === 1 && (G.baskets || 0) === 0) { cueTxt = '按住蓄力 · 松手投篮'; }
        if (cueTxt) {
          const py0 = arcCy - arcR - 22;
          ctx.fillStyle = cueBg; ctx.beginPath(); ctx.roundRect(arcCx - 50, py0, 100, 18, 9); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = '700 10px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(cueTxt, arcCx, py0 + 9.5);
        }
        ctx.restore();
      }

      // Kenney CC0 8-Frame Streetball Athlete
      const moveDx = (G.shooterTargetX || sx) - sx;
      const isRunning = Math.abs(moveDx) > 2.2 && (G.followThrough || 0) <= 4;
      const jumpY = G.shooterJump || 0;
      const shooterDrawY = groundY - 76 - jumpY;
      let fIdx = 0;
      if (isRunning) fIdx = 5 + (Math.floor(G.tick / 4) % 3);
      else if ((G.followThrough || 0) > 14 || jumpY > 4) fIdx = 3;
      else if ((G.followThrough || 0) > 0) fIdx = 4;
      else if (pull >= 0.28) fIdx = 2;
      else if (pull >= 0.06) fIdx = 1;
      const aoSc = Math.max(0.45, 1 - jumpY * 0.025);
      ctx.fillStyle = `rgba(15,23,42,${0.18 * aoSc})`; ctx.beginPath(); ctx.ellipse(sx + 1, groundY + 9, 28 * aoSc, 8 * aoSc, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = `rgba(15,23,42,${0.40 * aoSc})`; ctx.beginPath(); ctx.ellipse(sx + 2, groundY + 9, 17 * aoSc, 4.8 * aoSc, 0, 0, Math.PI * 2); ctx.fill();
      const shIm = SPRITES.kbShooter;
      if (shIm && shIm.complete && shIm.naturalWidth) {
        if (isRunning && moveDx < 0) {
          ctx.save(); ctx.translate(sx, shooterDrawY - 6); ctx.scale(-1, 1);
          ctx.drawImage(shIm, fIdx * 96, 0, 96, 128, -38, 0, 76, 101); ctx.restore();
        } else {
          ctx.drawImage(shIm, fIdx * 96, 0, 96, 128, sx - 38, shooterDrawY - 6, 76, 101);
        }
      } else {
        drawSprite('mascot', sx, shooterDrawY + 46, 56, 68);
      }
      if (SPRITES.msCheer && SPRITES.msCheer.complete) {
        const cheering = (G.netSplash || 0) > 0.05 || (G.onFire || 0) > 0;
        const cJump = cheering ? Math.abs(Math.sin(G.tick * 0.34)) * 18 : Math.abs(Math.sin(G.tick * 0.14)) * 5;
        const cTilt = cheering ? Math.sin(G.tick * 0.34) * 0.14 : Math.sin(G.tick * 0.12) * 0.06;
        drawSprite('msCheer', w - 34, groundY + 4 - cJump, 54, 52, cTilt);
      }

      if (G.aimShot && !isRunning && (G.followThrough || 0) <= 0) {
        const dw = pull < 0.06 ? Math.abs(Math.sin(G.tick * 0.22)) : 0;
        const bx0 = sx + (pull >= 0.06 ? 14 : 20);
        const by0 = pull < 0.06 ? (groundY - 4 - dw * 30) : (shooterDrawY + 46 - pull * 24);
        drawSprite(isMoneyReady ? 'kbMoneyball' : 'slingshot', bx0, by0, 30, 30);
      }

      // Active Flying Basketballs + Dynamic Shadows + 60fps Flame Plume
      (G.balls || []).forEach((b, bIdx) => {
        const shSc = Math.max(0.28, 1 - Math.max(0, (groundY - 14) - b.y) / 290);
        ctx.fillStyle = `rgba(15,23,42,${0.28 * shSc})`;
        ctx.beginPath(); ctx.ellipse(b.x, groundY + 10, 16 * shSc, 5 * shSc, 0, 0, Math.PI * 2); ctx.fill();
        const bFire = onFire || b.isMoney || b.isBuzzer;
        b.trail.forEach((pt, idx) => {
          const r = (idx + 1) / b.trail.length;
          ctx.fillStyle = bFire ? (b.isMoney ? `rgba(59,130,246,${r * 0.52})` : `rgba(251,146,60,${r * 0.68})`) : `rgba(255,255,255,${r * 0.52})`;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, (bFire ? 11 : 6) * r, 0, Math.PI * 2); ctx.fill();
        });
        if (bFire) {
          const flLen = 22 + Math.sin(G.tick * 0.55 + bIdx * 1.7) * 6;
          ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI);
          ctx.fillStyle = b.isMoney ? 'rgba(244,63,94,0.78)' : 'rgba(249,115,22,0.84)';
          ctx.beginPath(); ctx.moveTo(6, -11); ctx.quadraticCurveTo(14 + flLen * 0.55, 0, 10 + flLen, 0); ctx.quadraticCurveTo(14 + flLen * 0.55, 0, 6, 11); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        drawSprite(b.isMoney ? 'kbMoneyball' : 'slingshot', b.x, b.y, 32, 32, b.rot);
      });

      const splash = G.netSplash || 0, sway = (G.netSway || 0) + Math.sin(G.tick * 0.3) * splash * 7;
      const netH = 38 - splash * 12, botW = (rimR - 7) + splash * 6;
      ctx.strokeStyle = 'rgba(15,23,42,0.32)'; ctx.lineWidth = 2.8;
      for (let c = 0; c < 6; c++) {
        const tx = (hoopX - rimR + 3) + (c / 6) * (rimR * 2 - 6);
        ctx.beginPath(); ctx.moveTo(tx + 1, hoopY + 3); ctx.lineTo((hoopX - botW + sway) + ((c + 1) / 6) * (botW * 2) + 1, hoopY + netH + 1); ctx.stroke();
      }
      ctx.strokeStyle = splash > 0.2 ? '#fef08a' : 'rgba(255,255,255,0.96)'; ctx.lineWidth = 2.0;
      for (let c = 0; c <= 6; c++) {
        const tx = (hoopX - rimR + 3) + (c / 6) * (rimR * 2 - 6);
        if (c < 6) { ctx.beginPath(); ctx.moveTo(tx, hoopY + 2); ctx.lineTo((hoopX - botW + sway) + ((c + 1) / 6) * (botW * 2), hoopY + netH); ctx.stroke(); }
        if (c > 0) { ctx.beginPath(); ctx.moveTo(tx, hoopY + 2); ctx.lineTo((hoopX - botW + sway) + ((c - 1) / 6) * (botW * 2), hoopY + netH); ctx.stroke(); }
      }
      ctx.strokeStyle = '#7c2d12'; ctx.lineWidth = 6.8; ctx.beginPath(); ctx.ellipse(hoopX, hoopY + 1.2, rimR, 5.5, 0, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = onFire ? '#facc15' : '#f97316'; ctx.lineWidth = 4.8; ctx.beginPath(); ctx.ellipse(hoopX, hoopY, rimR, 5.5, 0, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,247,237,0.88)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(hoopX, hoopY - 1.1, rimR - 0.5, 4.6, 0, Math.PI * 0.08, Math.PI * 0.92); ctx.stroke();

      G.flyCoins.forEach((fc) => {
        if (fc.t < 0) return;
        const u = 1 - fc.t;
        drawSprite('star', u * u * fc.x + 2 * u * fc.t * fc.cx + fc.t * fc.t * fc.tx, u * u * fc.y + 2 * u * fc.t * fc.cy + fc.t * fc.t * fc.ty, 24, 24, fc.t * 8);
      });
      ctx.restore(); // end camera zoom
      if (onFire) {
        ctx.save(); ctx.strokeStyle = `rgba(251,146,60,${0.14 + 0.08 * Math.sin(G.tick * 0.22)})`; ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, w - 8, h - 8); ctx.restore();
      }
      if (G.bannerTimer > 0) {
        ctx.save(); ctx.globalAlpha = Math.min(1, G.bannerTimer / 20);
        ctx.fillStyle = 'rgba(15,23,42,0.78)'; ctx.strokeStyle = 'rgba(250,204,21,0.65)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(w / 2 - 124, h * 0.22, 248, 38, 19); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fde047'; ctx.font = '800 14px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(G.bannerText, w / 2, h * 0.22 + 19);
        ctx.restore();
      }
    } else if (G.mode === 'slice') {
      const dojo = H5_DOJOS[G.sliceDojo || 0] || H5_DOJOS[0];
      const cx = w * 0.5, cy = h * 0.48;
      ctx.fillStyle = dojo.bgTop; ctx.fillRect(0, 0, w, h * 0.34);
      ctx.fillStyle = dojo.bgMid; ctx.fillRect(0, h * 0.34, w, h * 0.34);
      ctx.fillStyle = dojo.bgBot; ctx.fillRect(0, h * 0.68, w, h * 0.34);
      drawSprite('msSamurai', Math.max(46, cx - 122), cy - 118 + (G.slashAnim ? -8 : Math.sin(G.tick * 0.11) * 3), 60, 76);
      drawSprite('board', cx, cy, 180, 180);
      const activeItems = G.fruits.filter((f) => Math.hypot(f.x - cx, f.y - cy) <= 94);
      const hasBomb = activeItems.some((f) => f.isBomb);
      const hasFruit = activeItems.some((f) => !f.isBomb);
      const bossActive = Boolean(G.sliceBoss && G.sliceBoss.y >= cy - 55);
      ctx.save();
      ctx.strokeStyle = bossActive ? '#facc15' : (hasBomb ? '#ef4444' : (hasFruit ? '#22c55e' : 'rgba(255,255,255,0.45)'));
      ctx.lineWidth = (hasFruit || hasBomb || bossActive) ? 5 : 3;
      ctx.setLineDash((hasFruit || hasBomb || bossActive) ? [] : [8, 6]);
      ctx.beginPath(); ctx.arc(cx, cy, 66, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      if (G.freezeTimer > 0) { ctx.fillStyle = 'rgba(56,189,248,0.18)'; ctx.fillRect(0, 0, w, h); }
      G.halves.forEach((hf) => drawSprite(hf.sp, hf.x, hf.y, 56, 56, hf.rot));
      G.fruits.forEach((f) => {
        if (f.isBomb) {
          ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + 0.14 * Math.sin(G.tick * 0.45)})`;
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r + 12, 0, Math.PI * 2); ctx.fill();
        }
        drawSprite(f.kind, f.x, f.y, 68, 68, f.rot);
      });
      if (G.sliceBoss) {
        const bs = G.sliceBoss;
        const bob = Math.sin(bs.phase) * 5;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.2)';
        ctx.beginPath(); ctx.arc(bs.x, bs.y + bob, 66, 0, Math.PI * 2); ctx.fill();
        drawSprite('goldBoss', bs.x, bs.y + bob, 94 * bs.scale, 148 * bs.scale);
      }
      if (G.slashAnim) {
        const t = G.slashAnim.t, dir = G.slashAnim.dir || 1, alpha = 1 - t;
        const col = (G.combo || 0) >= 16 ? 'rgba(192,132,252,' : ((G.combo || 0) >= 10 ? 'rgba(250,204,21,' : ((G.combo || 0) >= 5 ? 'rgba(56,189,248,' : 'rgba(226,232,240,'));
        ctx.save();
        ctx.strokeStyle = `${col}${alpha})`; ctx.lineWidth = 18 * (1 - t * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx + 84 * dir, cy - 84); ctx.quadraticCurveTo(cx + 12 * dir, cy - 8, cx - 84 * dir, cy + 84); ctx.stroke();
        drawSprite('katana', cx + (52 - t * 108) * dir, cy - 52 + t * 108, 124, 124, -0.6 + t * 1.4);
        ctx.restore();
      } else {
        drawSprite('katana', cx + 76, cy - 76 + Math.sin(G.tick * 0.12) * 5, 118, 118, (hasFruit || bossActive) ? -0.2 : 0);
      }
      if (G.bannerTimer > 0 && G.bannerText) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
        ctx.beginPath(); ctx.roundRect(w * 0.1, h * 0.22, w * 0.8, 36, 18); ctx.fill();
        ctx.fillStyle = '#fde047'; ctx.font = '800 13px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(G.bannerText, w * 0.5, h * 0.22 + 18);
        ctx.restore();
      }
      if (G.blade.length > 1) {
        for (let i = 1; i < G.blade.length; i++) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${G.blade[i].life})`;
          ctx.lineWidth = 10 * G.blade[i].life; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(G.blade[i - 1].x, G.blade[i - 1].y); ctx.lineTo(G.blade[i].x, G.blade[i].y); ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${G.blade[i].life})`; ctx.lineWidth = 3.5 * G.blade[i].life; ctx.stroke();
        }
      }
    }

    G.floats.forEach((ft) => {
      ctx.save(); ctx.globalAlpha = Math.max(0, ft.life);
      ctx.font = '900 18px -apple-system, sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(15,23,42,0.75)'; ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color; ctx.fillText(ft.text, ft.x, ft.y); ctx.restore();
    });
    if (state.config.redlineEnabled !== false) {
      const dMv = Number(state.config.dangerThresholdMv || 260);
      if (state.rmsMv >= dMv) {
        const pulse = 0.65 + 0.35 * Math.sin(G.tick * 0.36);
        if (navigator.vibrate && Date.now() - (G.lastVibAt || 0) >= 1200) {
          G.lastVibAt = Date.now();
          try { navigator.vibrate([220, 80, 220]); } catch (e) {}
        }
        ctx.save();
        ctx.fillStyle = `rgba(255, 59, 48, ${(0.16 * pulse).toFixed(2)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = `rgba(255, 59, 48, ${(0.72 + 0.28 * pulse).toFixed(2)})`;
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, w - 14, h - 14);
        const bw = Math.min(286, w - 32), bx = (w - bw) * 0.5, by = 56;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, 34, 17);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.94)'; ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.font = '800 13px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`⚠ 超过安全红线 · 请立即放松 (${Math.round(state.rmsMv)}/${dMv}mV)`, w * 0.5, by + 17);
        ctx.restore();
      } else if (state.rmsMv >= dMv * 0.8) {
        const p = Math.min(1, (state.rmsMv - dMv * 0.8) / Math.max(10, dMv * 0.2));
        ctx.save();
        ctx.strokeStyle = `rgba(245, 158, 11, ${(0.28 + 0.34 * p).toFixed(2)})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.restore();
      }
    }
    if (G.alertFlash > 0) { ctx.fillStyle = `rgba(255,59,48,${G.alertFlash * 0.26})`; ctx.fillRect(0, 0, w, h); }
    ctx.restore();

    // Apple Fitness Frosted Dark Glass Top HUD
    G.hitBoxes = [];
    const pillX = 12, pillY = 12, pillW = 108, pillH = 32;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(pillX, pillY, pillW, pillH, 16); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(pillX + 36, pillY + 8, 1, pillH - 16);
    ctx.fillRect(pillX + 72, pillY + 8, 1, pillH - 16);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 14px -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('‹', pillX + 18, pillY + 16);
    ctx.fillText(G.paused ? '▶' : '❚❚', pillX + 54, pillY + 16);
    ctx.fillStyle = muted ? 'rgba(255,255,255,0.45)' : '#38bdf8';
    ctx.fillText(muted ? '✕' : '♪', pillX + 90, pillY + 16);
    ctx.restore();
    G.hitBoxes.push({ id: 'back', x: pillX, y: pillY, w: 36, h: pillH });
    G.hitBoxes.push({ id: 'pause', x: pillX + 36, y: pillY, w: 36, h: pillH });
    G.hitBoxes.push({ id: 'mute', x: pillX + 72, y: pillY, w: 36, h: pillH });

    // Frosted Hearts Pill
    const heartsW = G.maxLives * 19 + 14;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.44)';
    ctx.beginPath(); ctx.roundRect(128, 14, heartsW, 28, 14); ctx.fill();
    for (let i = 0; i < G.maxLives; i++) {
      const hx = 141 + i * 19, hy = 28.5, s = 14, lit = i < G.lives;
      ctx.save(); ctx.translate(hx, hy);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.36);
      ctx.bezierCurveTo(-s * 0.65, -s * 0.15, -s * 0.55, -s * 0.68, 0, -s * 0.32);
      ctx.bezierCurveTo(s * 0.55, -s * 0.68, s * 0.65, -s * 0.15, 0, s * 0.36);
      ctx.closePath();
      ctx.fillStyle = lit ? '#ff4d6d' : 'rgba(255,255,255,0.22)'; ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(w - 122, 12, 110, 32, 16); ctx.fill(); ctx.stroke();
    drawSprite('star', w - 103, 28, 20, 20);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 16.5px -apple-system, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(`${G.score}`, w - 24, 28.5);
    ctx.restore();

    const maxScale = Math.max(100, cfg.maxDisplayMv || 350);
    const pct = Math.min(100, (state.rmsMv / maxScale) * 100);
    const fill = $('emgFill');
    fill.style.width = `${pct}%`;
    fill.style.background = state.rmsMv >= cfg.dangerThresholdMv ? '#ff3b30' : (state.rmsMv >= cfg.warningThresholdMv ? '#ff9500' : '#34c759');
    $('emgRedline').style.left = `${Math.min(98, (cfg.dangerThresholdMv / maxScale) * 100)}%`;
    $('emgText').textContent = state.sourceMode === 'ble' && state.leadOff
      ? '电极未贴合皮肤 · 已过滤干扰'
      : `肌电 ${state.rmsMv.toFixed(0)}mV / 红线 ${cfg.dangerThresholdMv}mV`;

    // In-Game BLE / Skin-Contact Waiting & 3-2-1 Countdown Overlay
    if (G.waitReason || G.resumeCd > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.46;
      if (G.waitReason) {
        const cw = Math.min(290, w - 40), ch = G.waitReason === 'ble' ? 210 : 176;
        ctx.fillStyle = '#fffdf7'; ctx.strokeStyle = G.waitReason === 'ble' ? '#fecaca' : '#fde68a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(cx - cw / 2, cy - ch / 2, cw, ch, 22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = G.waitReason === 'ble' ? '#ef4444' : '#f59e0b';
        ctx.beginPath(); ctx.arc(cx, cy - ch / 2 + 40, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1e293b'; ctx.font = '900 17px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(G.waitReason === 'ble' ? '蓝牙连接已断开' : '请将电极贴紧皮肤', cx, cy - ch / 2 + 80);
        ctx.fillStyle = '#64748b'; ctx.font = '500 12.5px sans-serif';
        ctx.fillText(G.waitReason === 'ble' ? '游戏已暂停等待，重连后自动倒计时继续' : '贴紧皮肤后将自动倒计时 3 秒继续', cx, cy - ch / 2 + 112);
        if (G.waitReason === 'ble') {
          ctx.fillStyle = '#007aff';
          ctx.beginPath(); ctx.roundRect(cx - 96, cy - ch / 2 + 144, 192, 38, 19); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = 'bold 13.5px sans-serif';
          ctx.fillText('重新连接传感器', cx, cy - ch / 2 + 163);
          G.hitBoxes.push({ id: 'reconnect', x: cx - 96, y: cy - ch / 2 + 144, w: 192, h: 38 });
        }
      } else {
        const sec = Math.max(1, Math.ceil(G.resumeCd / 60));
        const frac = (G.resumeCd % 60) / 60;
        ctx.fillStyle = 'rgba(255,253,247,0.96)'; ctx.beginPath(); ctx.arc(cx, cy, 56, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(cx, cy, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (frac || 1)); ctx.stroke();
        ctx.fillStyle = '#15803d'; ctx.font = '900 48px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(sec), cx, cy + 2);
        ctx.fillStyle = 'rgba(22,163,74,0.92)'; ctx.beginPath(); ctx.roundRect(cx - 96, cy + 72, 192, 30, 15); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = 'bold 12.5px sans-serif'; ctx.fillText('信号已就绪 · 即将继续', cx, cy + 87);
      }
      ctx.restore();
    }
  }

  function startLoop() {
    cancelAnimationFrame(G.rafId);
    const FIXED_MS = 1000 / 60;
    let lastMs = performance.now();
    let accumMs = 0;
    const step = (nowMs) => {
      if (!G.active) return;
      const dt = Math.min(50, Math.max(0, (nowMs || performance.now()) - lastMs));
      lastMs = nowMs || performance.now();
      if (!G.paused) {
        accumMs += dt;
        let steps = 0;
        while (accumMs >= FIXED_MS && steps < 2) {
          updateFrame();
          accumMs -= FIXED_MS;
          steps += 1;
        }
      }
      renderFrame();
      G.rafId = requestAnimationFrame(step);
    };
    G.rafId = requestAnimationFrame(step);
  }

  let swiping = false;
  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    for (const hb of G.hitBoxes) {
      if (x >= hb.x && x <= hb.x + hb.w && y >= hb.y && y <= hb.y + hb.h) {
        playSfx('tap');
        if (hb.id === 'back') exitToLobby();
        if (hb.id === 'pause') G.paused = !G.paused;
        if (hb.id === 'mute') { muted = !muted; if (muted) stopBgm(); else startBgm(G.mode); }
        if (hb.id === 'reconnect') openBleModal();
        return;
      }
    }
    if (G.waitReason || G.resumeCd > 0) return;
    swiping = true;
    if (G.mode === 'slice' && !G.paused) { triggerBoardSlash(); }
    if (G.mode === 'inflate' && !G.paused) {
      G.touchCharging = true;
      G.touchHoldTicks = 0;
      G.touchDir = 1;
      G.touchChargeP = Math.max(0.12, G.pullNorm || 0.12);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!swiping || G.mode !== 'slice' || G.paused || G.waitReason || G.resumeCd > 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    G.blade.push({ x, y, life: 1 });
    checkSliceAt(x, y);
  });
  window.addEventListener('pointerup', () => {
    swiping = false;
    if (G.mode === 'inflate' && G.touchCharging) {
      G.touchCharging = false;
      if (!G.paused && !G.waitReason && !(G.resumeCd > 0) && G._fireH5Basketball) {
        const useP = (G.touchHoldTicks || 0) < 8 ? (G.sweetP || 0.56) : G.touchChargeP;
        G._fireH5Basketball(useP);
      }
      G.touchChargeP = 0; G.touchHoldTicks = 0;
    }
  });

  $('holdBtn').addEventListener('pointerdown', () => { state.manualHold = true; });
  window.addEventListener('pointerup', () => { state.manualHold = false; });
  window.addEventListener('keydown', (e) => { if (e.code === 'Space') state.manualHold = true; });
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') state.manualHold = false; });

  $('surgeBtn').addEventListener('click', () => { state.surgeUntil = Date.now() + 900; });
  $('finishBtn').addEventListener('click', finishSession);
  $('guideBackBtn').addEventListener('click', () => { playSfx('tap'); exitToLobby(); });
  $('guideStartBtn').addEventListener('click', () => {
    if (state.sourceMode === 'ble') {
      if (!state.bleConnected) { openBleModal(); return; }
      if (state.leadOff) { playSfx('error'); return; }
    }
    playSfx('tap');
    $('guideModal').classList.remove('show');
    G.paused = false;
    G.startedAt = Date.now();
    syncReadiness(true);
    if (!G.waitReason) startBgm(G.mode);
  });
  $('replayBtn').addEventListener('click', () => {
    playSfx('tap');
    $('resultModal').classList.remove('show');
    resetRun();
    G.paused = false;
    startBgm(G.mode);
  });
  $('homeBtn').addEventListener('click', () => { playSfx('tap'); exitToLobby(); });

  // ---- H5 Safety Redline Quick Settings Sheet ----
  function openRedlineModal() {
    const cfg = state.config || {};
    const on = cfg.redlineEnabled !== false;
    const d = Math.max(120, Math.min(400, Math.round(Number(cfg.dangerThresholdMv || 260))));
    $('rlEnabledChk').checked = on;
    $('rlRange').value = String(d);
    syncRedlineDraftUi();
    $('redlineModal').classList.add('show');
  }
  function syncRedlineDraftUi() {
    const on = $('rlEnabledChk').checked;
    const d = Math.max(120, Math.min(400, Number($('rlRange').value) || 260));
    $('rlSliderBox').classList.toggle('is-off', !on);
    $('rlRange').disabled = !on;
    $('rlDraftMvTxt').textContent = `${d} mV`;
    $('rlWarnTxt').textContent = `80% 预警 ${Math.round(d * 0.8)} mV`;
    document.querySelectorAll('.h5-rl-preset').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.mv) === d);
    });
  }
  async function saveRedlineModal() {
    const enabled = $('rlEnabledChk').checked;
    const d = Math.max(120, Math.min(400, Number($('rlRange').value) || 260));
    state.config.redlineEnabled = enabled;
    state.config.dangerThresholdMv = d;
    state.config.warningThresholdMv = Math.max((state.config.targetMinMv || 70) + 15, Math.round(d * 0.72));
    state.config.maxDisplayMv = Math.max(350, Math.round(d * 1.25));
    $('redlineModal').classList.remove('show');
    playSfx('star');
    updateSummaryLine();
    if (state.patientId && state.patientId !== 'default') {
      try {
        await fetch(`/api/config?patientId=${encodeURIComponent(state.patientId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ patientId: state.patientId, ...state.config }),
        });
      } catch (e) {}
    }
  }
  if ($('h5RlMeter')) $('h5RlMeter').addEventListener('click', openRedlineModal);
  if ($('cfgSummary')) $('cfgSummary').addEventListener('click', openRedlineModal);
  if ($('h5ChgBar')) $('h5ChgBar').addEventListener('click', openBleModal);
  if ($('rlMask')) $('rlMask').addEventListener('click', () => $('redlineModal').classList.remove('show'));
  if ($('rlEnabledChk')) $('rlEnabledChk').addEventListener('change', syncRedlineDraftUi);
  if ($('rlRange')) $('rlRange').addEventListener('input', syncRedlineDraftUi);
  document.querySelectorAll('.h5-rl-preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!$('rlEnabledChk').checked) return;
      $('rlRange').value = btn.dataset.mv;
      syncRedlineDraftUi();
    });
  });
  if ($('rlSaveBtn')) $('rlSaveBtn').addEventListener('click', saveRedlineModal);
  if ($('rlSaveTopBtn')) $('rlSaveTopBtn').addEventListener('click', saveRedlineModal);

  // ---- H5 Pre-Game 4-Second Personal Force Calibration ----
  let ftTimer = null;
  function stopForceTest() { if (ftTimer) { clearInterval(ftTimer); ftTimer = null; } }
  function runForceTest() {
    stopForceTest();
    $('forceTestModal').classList.add('show');
    $('ftDoneBtn').style.display = 'none';
    $('ftRetryBtn').style.display = 'none';
    $('ftResultSummary').style.display = 'none';
    let stage = 'rest', startAt = Date.now(), restSamples = [], peakMv = 0, restMv = 4;
    $('ftStepTag').textContent = '第 1 步 / 共 2 步';
    $('ftTitle').textContent = '保持放松 2 秒';
    $('ftSub').textContent = '记录你的自然静息基线';
    ftTimer = setInterval(() => {
      const now = Date.now(), elapsed = now - startAt;
      const cur = Number(state.rmsMv || 0);
      $('ftLiveNum').textContent = cur.toFixed(1);
      if (stage === 'rest') {
        restSamples.push(cur);
        $('ftBarFill').style.width = `${Math.min(100, Math.round((elapsed / 2000) * 100))}%`;
        if (elapsed >= 2000) {
          restSamples.sort((a, b) => a - b);
          restMv = restSamples.length ? restSamples[Math.floor(restSamples.length / 2)] : 4;
          stage = 'flex'; startAt = now; peakMv = 0;
          $('ftStepTag').textContent = '第 2 步 / 共 2 步';
          $('ftTitle').textContent = '用力握拳 2 秒';
          $('ftSub').textContent = '记录你的舒适发力峰值，自适应全部游戏灵敏度';
          playSfx('tap');
        }
      } else if (stage === 'flex') {
        if (cur > peakMv) peakMv = cur;
        $('ftBarFill').style.width = `${Math.min(100, Math.round((elapsed / 2000) * 100))}%`;
        if (elapsed >= 2000) {
          stopForceTest();
          const finalPeak = Math.max(18, Math.round(peakMv));
          const trigMv = Math.max(12, Math.round(finalPeak * 0.45));
          const rec = { restMv: Math.round(restMv * 10) / 10, peakMv: finalPeak, trigMv, updatedAt: now };
          try { localStorage.setItem(`aaw_h5_pf_${state.patientId || 'default'}`, JSON.stringify(rec)); } catch (e) {}
          state.config.targetMinMv = Math.min(state.config.targetMinMv || 70, trigMv);
          state.config.releaseThresholdMv = Math.max(5, Math.round(trigMv * 0.55));
          $('ftStepTag').textContent = '校准完成';
          $('ftTitle').textContent = '个人力度已保存';
          $('ftSub').textContent = '全部 5 款游戏已自动适配你的发力习惯';
          $('ftResultSummary').textContent = `静息 ${rec.restMv} mV · 峰值 ${rec.peakMv} mV · 触发线 ${rec.trigMv} mV`;
          $('ftResultSummary').style.display = 'block';
          $('ftDoneBtn').style.display = 'block';
          $('ftRetryBtn').style.display = 'block';
          if ($('h5PfBadge')) {
            $('h5PfBadge').textContent = `已记录个人力度 · 触发阈值 ${rec.trigMv} mV`;
            $('h5PfBadge').style.display = 'block';
          }
          playSfx('star');
        }
      }
    }, 80);
  }
  if ($('guideForceBtn')) $('guideForceBtn').addEventListener('click', () => { playSfx('tap'); runForceTest(); });
  if ($('ftRetryBtn')) $('ftRetryBtn').addEventListener('click', () => { playSfx('tap'); runForceTest(); });
  if ($('ftCloseBtn')) $('ftCloseBtn').addEventListener('click', () => { stopForceTest(); $('forceTestModal').classList.remove('show'); });
  if ($('ftMask')) $('ftMask').addEventListener('click', () => { stopForceTest(); $('forceTestModal').classList.remove('show'); });
  if ($('ftDoneBtn')) $('ftDoneBtn').addEventListener('click', () => {
    stopForceTest();
    $('forceTestModal').classList.remove('show');
    $('guideStartBtn').click();
  });
  const savedPfInit = getSavedPersonalForce();
  if (savedPfInit && $('h5PfBadge')) {
    $('h5PfBadge').textContent = `已记录个人力度 · 触发阈值 ${savedPfInit.trigMv} mV`;
    $('h5PfBadge').style.display = 'block';
  }

  window.AAW_H5 = {
    state,
    playSfx,
    openBleModal,
    SPRITES,
    loadPatientsAndConfig,
    getSavedPersonalForce,
    getEffectiveTargetMv() {
      const pf = getSavedPersonalForce();
      if (pf && pf.trigMv > 0) return Math.min(Number(state.config.targetMinMv || 70), pf.trigMv);
      return Math.max(15, Number(state.config.targetMinMv || 55));
    },
  };

  loadPatientsAndConfig();
})();
