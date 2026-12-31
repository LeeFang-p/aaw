'use strict';

(function () {
  const $ = (id) => document.getElementById(id);
  const bridge = () => window.AAW_H5 || null;

  const HOLD_CHOICES = [3, 4, 5];
  const H5_ROOT = window.location.pathname.replace(/\/h5(?:\/.*)?$/, '').replace(/\/+$/, '');
  const AUD_BASE = `${H5_ROOT}/h5/assets/audio/`;

  const BGM_TRACKS = [
    { id: 'edm', name: '动感电音 · EDM', bpm: '128 BPM', desc: '节奏大师主打电音风', icon: '♪', grad: 'linear-gradient(135deg,#6366f1,#06b6d4)', file: 'bgm_edm.mp3' },
    { id: 'arcade', name: '疾风音游 · Arcade', bpm: '134 BPM', desc: '经典街机高能节拍', icon: '⚡', grad: 'linear-gradient(135deg,#ec4899,#8b5cf6)', file: 'bgm_arcade.mp3' },
    { id: 'city', name: '都市合成 · City Synth', bpm: '116 BPM', desc: '轻快合成器律动', icon: '✦', grad: 'linear-gradient(135deg,#0ea5e9,#14b8a6)', file: 'bgm_city.mp3' },
    { id: 'calm', name: '星海钢琴 · Celestial', bpm: '96 BPM', desc: '轻柔钢琴舒缓风', icon: '☾', grad: 'linear-gradient(135deg,#6366f1,#3b82f6)', file: 'bgm_calm.mp3' },
    { id: 'off', name: '静音模式', bpm: '无配乐', desc: '仅保留语音口令', icon: '✕', grad: 'linear-gradient(135deg,#475569,#334155)', file: '' },
  ];

  const PLANS = [
    { id: 'p10', title: '轻享热身组', reps: 10, badge: '入门热身', desc: '适合初次体验或晨起唤醒', accent: '#0284c7', soft: '#f0f9ff', dark: '#0369a1' },
    { id: 'p15', title: '标准训练组', reps: 15, badge: '标准量', desc: '15 次标准组 · 轻松达标', accent: '#0d9488', soft: '#f0fdfa', dark: '#0f766e' },
    { id: 'p20', title: '经典打卡组', reps: 20, badge: '推荐主力', desc: '20 次/组 · 4 时段主力打卡', accent: '#10b981', soft: '#ecfdf5', dark: '#047857', featured: true },
    { id: 'p30', title: '进阶耐力组', reps: 30, badge: '高阶强化', desc: '30 次强化小腿泵血循环', accent: '#6366f1', soft: '#eef2ff', dark: '#4338ca' },
  ];

  let ankBgmAudio = null;
  let ankPreviewTimer = 0;

  function calcMedian(arr) {
    const clean = arr.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
    if (!clean.length) return 60;
    const mid = Math.floor(clean.length / 2);
    return clean.length % 2 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  }

  const A = {
    active: false,
    paused: false,
    activeTab: 'hub', // 'hub' | 'keep' | 'beat' | 'checkin'
    frontCard: 'keep', // 'keep' | 'beat' (3D deck front card)
    lobbyMode: 'keep', // 'keep' (锻炼模式) | 'beat' (娱乐模式)
    beatReps: 20,
    mode: 'keep', // 'keep' | 'beat'
    foot: 'left', // 'left' | 'right'
    action: 'plantar', // 'plantar' | 'dorsi' | 'both'
    posture: 'lying', // 'lying' | 'standing'
    voiceOn: true,
    bgmTrackId: 'edm',
    targetReps: 20,
    holdSec: 4,
    calReps: 5,
    lowerBoundPct: 70,
    upperBoundPct: 130,

    // Calibration & personal percentage range
    stage: 'calibrating', // 'calibrating' | 'training'
    personalBaseMv: 0,
    rangeMinMv: 35,
    rangeMaxMv: 110,
    calPeaks: [],
    curCalPeak: 0,

    autoDemo: false,
    simHolding: false,

    checkinData: null,
    timeline: [],
    totalDurSec: 0,
    elapsedSec: 0,
    lastRafMs: 0,
    rafId: 0,
    lastPhaseIdx: -1,

    // Per-rep qualification counters
    completedReps: 0,
    qualifiedReps: 0,
    curRepFrames: 0,
    curRepInRange: 0,
    curRepSum: 0,

    // Real-time feedback & stats
    liveRms: 0,
    smoothRms: 0,
    footAngleDeg: 0,
    combo: 0,
    judgeText: '',
    judgeColor: '#4ade80',
    judgeAlpha: 0,
    particles: [],
    rmsSum: 0,
    rmsCnt: 0,
    maxRms: 0,
    alertCount: 0,
    lastRedlineAt: 0,
    startedAt: 0,
  };

  function getPid() {
    const b = bridge();
    return (b && b.state && b.state.patientId) || 'default';
  }

  function getCfg() {
    const b = bridge();
    return (b && b.state && b.state.config) || {};
  }

  function stopAnkleBgm() {
    if (ankPreviewTimer) { clearTimeout(ankPreviewTimer); ankPreviewTimer = 0; }
    if (ankBgmAudio) {
      try { ankBgmAudio.pause(); ankBgmAudio.currentTime = 0; } catch (e) {}
      ankBgmAudio = null;
    }
  }

  function playAnkleBgm(previewOnly) {
    stopAnkleBgm();
    const tr = BGM_TRACKS.find((t) => t.id === A.bgmTrackId);
    if (!tr || !tr.file) return;
    try {
      const a = new Audio(AUD_BASE + tr.file);
      a.loop = !previewOnly;
      a.volume = previewOnly ? 0.42 : 0.34;
      a.play().catch(() => {});
      ankBgmAudio = a;
      if (previewOnly) {
        ankPreviewTimer = setTimeout(() => { stopAnkleBgm(); }, 4200);
      }
    } catch (e) {}
  }

  let ankVoiceAudio = null;
  function pickVoiceClip(text) {
    const s = String(text || '');
    if (s.includes('红线')) return 'v_redline.mp3';
    if (s.includes('训练完成')) return 'v_done_great.mp3';
    if (s.includes('校准完成') || s.includes('正式训练')) return 'v_cal_done.mp3';
    if (s.includes('校准')) return 'v_cal_start.mp3';
    if (s.includes('保持')) return 'v_press_hold.mp3';
    if (s.includes('脚尖慢慢下压')) return 'v_press.mp3';
    if (s.includes('缓慢放松')) return 'v_relax_soft.mp3';
    if (s.includes('放松')) return 'v_relax.mp3';
    if (s.includes('偏低') || s.includes('加一点')) return 'v_under.mp3';
    if (s.includes('超上限') || s.includes('轻一点')) return 'v_over.mp3';
    if (s.includes('一半')) return 'v_half.mp3';
    return '';
  }

  function speakCue(text) {
    if (!A.voiceOn || !text) return;
    const clip = pickVoiceClip(text);
    if (clip) {
      try {
        if (!ankVoiceAudio) ankVoiceAudio = new Audio();
        ankVoiceAudio.pause();
        ankVoiceAudio.src = `${H5_ROOT}/h5/assets/voice/${clip}`;
        ankVoiceAudio.volume = 0.96;
        if (ankBgmAudio) ankBgmAudio.volume = 0.14;
        ankVoiceAudio.onended = () => { if (ankBgmAudio) ankBgmAudio.volume = 0.34; };
        ankVoiceAudio.onerror = () => { if (ankBgmAudio) ankBgmAudio.volume = 0.34; };
        ankVoiceAudio.play().catch(() => {});
        return;
      } catch (e) {}
    }
    try {
      if (typeof window.speechSynthesis === 'undefined') return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 1.05;
      u.volume = 0.92;
      if (ankBgmAudio) ankBgmAudio.volume = 0.14;
      u.onend = () => { if (ankBgmAudio) ankBgmAudio.volume = 0.34; };
      u.onerror = () => { if (ankBgmAudio) ankBgmAudio.volume = 0.34; };
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function syncBoundsFromConfig() {
    const cfg = getCfg();
    A.lowerBoundPct = Math.max(40, Math.min(95, Number(cfg.lowerBoundPct || 70)));
    A.upperBoundPct = Math.max(105, Math.min(200, Number(cfg.upperBoundPct || 130)));
    A.minInRangeRatio = Math.max(0.3, Math.min(0.9, Number(cfg.minInRangeRatio || 60) / 100));
    A.relaxBoundPct = Math.max(15, Math.min(60, Number(cfg.relaxBoundPct || 30)));
    A.rampGraceSec = Math.max(0, Math.min(1.5, Number(cfg.rampGraceMs !== undefined ? cfg.rampGraceMs : 500) / 1000));
    A.calReps = Math.max(2, Math.min(5, Number(cfg.calibrationReps || 3)));
    if (!A._userPickedAction && ['plantar', 'dorsi', 'both'].includes(cfg.defaultAction)) {
      A.action = cfg.defaultAction;
    }
    if (A.personalBaseMv > 0) {
      A.rangeMinMv = Math.max(10, Math.round((A.personalBaseMv * A.lowerBoundPct) / 100));
      A.rangeMaxMv = Math.max(A.rangeMinMv + 12, Math.round((A.personalBaseMv * A.upperBoundPct) / 100));
    }
    if ($('ankRangeTip')) {
      const estSec = Math.round(A.targetReps * (A.holdSec + 2));
      $('ankRangeTip').textContent = `合格区间：个人前 ${A.calReps} 次基准的 ${A.lowerBoundPct}% ～ ${A.upperBoundPct}%（约 ${estSec} 秒/组）`;
    }
  }

  function loadSavedBase() {
    try {
      const raw = JSON.parse(localStorage.getItem(`aaw_ank_base_${getPid()}`) || 'null');
      if (raw && raw.baseMv > 0) {
        A.personalBaseMv = Number(raw.baseMv);
        syncBoundsFromConfig();
        return true;
      }
    } catch (e) {}
    return false;
  }

  function savePersonalBase(baseMv) {
    A.personalBaseMv = Math.max(18, Math.round(baseMv * 10) / 10);
    syncBoundsFromConfig();
    try {
      localStorage.setItem(`aaw_ank_base_${getPid()}`, JSON.stringify({
        baseMv: A.personalBaseMv,
        rangeMinMv: A.rangeMinMv,
        rangeMaxMv: A.rangeMaxMv,
        updatedAt: Date.now(),
      }));
    } catch (e) {}
  }

  // Build Slow Calibration Timeline (3 slow reps)
  function buildCalibrationTimeline() {
    const list = [];
    let t = 3.0;
    list.push({
      type: 'ready', repIdx: 0, start: 0, end: t, dur: t,
      label: `准备开始 · 3 秒倒计时`, sub: '请按舒适力度缓慢下压脚尖，系统自动记录基准区间',
      color: '#0284c7', active: false, targetDeg: 0,
    });
    for (let i = 1; i <= A.calReps; i++) {
      list.push({
        type: 'cal_ramp', repIdx: i, start: t, end: t + 1.5, dur: 1.5,
        label: `校准第 ${i} / ${A.calReps} 次 · 缓慢下压`, sub: '顺着节拍慢慢下压脚尖',
        muscle: '小腿三头肌 · 基准采样', color: '#0ea5e9', active: true, targetDeg: -42,
      });
      t += 1.5;
      list.push({
        type: 'cal_press', repIdx: i, start: t, end: t + 3.0, dur: 3.0,
        label: `校准第 ${i} / ${A.calReps} 次 · 稳稳保持`, sub: '保持舒适平稳力度',
        muscle: '小腿三头肌 · 基准采样', color: '#0284c7', active: true, targetDeg: -42,
      });
      t += 3.0;
      list.push({
        type: 'cal_back', repIdx: i, start: t, end: t + 1.5, dur: 1.5,
        label: '慢慢回位', sub: '脚尖缓慢抬回中立位',
        muscle: '', color: '#64748b', active: false, targetDeg: 0,
      });
      t += 1.5;
      list.push({
        type: 'cal_rest', repIdx: i, start: t, end: t + 3.0, dur: 3.0,
        label: '彻底放松', sub: i < A.calReps ? '松弛小腿，准备下一次' : '即将生成你的专属合格区间',
        muscle: '', color: '#94a3b8', active: false, targetDeg: 0, calEnd: true,
      });
      t += 3.0;
    }
    A.timeline = list;
    A.totalDurSec = t;
  }

  // Build Slow 4-Stage Formal Timeline (1.5s press + holdSec + 1.5s release + relaxSec)
  function buildFormalTimeline() {
    const list = [];
    let t = 3.0;
    list.push({
      type: 'ready', repIdx: 0, start: 0, end: t, dur: t,
      label: '准备开始 · 3 秒倒计时', sub: `合格区间 ${A.rangeMinMv}–${A.rangeMaxMv} mV · 共 ${A.targetReps} 次`,
      color: '#14b8a6', active: false, targetDeg: 0,
    });
    const h = Math.max(3, Math.min(8, Number(A.holdSec || 5)));
    const rx = Math.max(3, Math.min(8, Number((getCfg() && getCfg().relaxSec) || 4)));
    for (let r = 1; r <= A.targetReps; r++) {
      list.push({
        type: 'press_in', repIdx: r, start: t, end: t + 1.5, dur: 1.5,
        label: `第 ${r} 次 · 缓慢下压`, sub: '脚尖慢慢向下压',
        muscle: '小腿三头肌（腓肠肌/比目鱼肌）', color: '#14b8a6', active: true, targetDeg: -42,
      });
      t += 1.5;
      list.push({
        type: 'plantar', repIdx: r, start: t, end: t + h, dur: h,
        label: `第 ${r} 次 · 稳定保持`, sub: `保持在 ${A.rangeMinMv}–${A.rangeMaxMv} mV 绿色合格区`,
        muscle: '小腿三头肌（腓肠肌/比目鱼肌）', color: '#10b981', active: true, targetDeg: -42,
      });
      t += h;
      list.push({
        type: 'release_out', repIdx: r, start: t, end: t + 1.5, dur: 1.5,
        label: '缓慢回位', sub: '控制脚尖慢慢抬回中立位',
        muscle: '', color: '#38bdf8', active: false, targetDeg: 0,
      });
      t += 1.5;
      list.push({
        type: 'rest', repIdx: r, start: t, end: t + rx, dur: rx,
        label: '彻底放松', sub: r < A.targetReps ? `小腿松弛，准备第 ${r + 1} 次` : '即将完成本组训练',
        muscle: '', color: '#94a3b8', active: false, targetDeg: 0, repEnd: true,
      });
      t += rx;
    }
    A.timeline = list;
    A.totalDurSec = t;
  }

  function findPhaseAt(sec) {
    for (let i = 0; i < A.timeline.length; i++) {
      const p = A.timeline[i];
      if (sec >= p.start && sec < p.end) return { idx: i, phase: p, next: A.timeline[i + 1] || null };
    }
    const last = A.timeline[A.timeline.length - 1];
    return { idx: A.timeline.length - 1, phase: last, next: null };
  }

  function renderPlansGrid() {
    // Tab 1: Keep More Plans List (10, 15, 30 reps; 20 is the Hero!)
    const keepList = $('keepPlansList');
    if (keepList) {
      const more = PLANS.filter((p) => p.reps !== 20);
      keepList.innerHTML = more.map((p) => {
        const sec = Math.round(p.reps * (A.holdSec + 2));
        const minTxt = sec >= 60 ? `约 ${(sec / 60).toFixed(1).replace(/\.0$/, '')} 分钟` : `约 ${sec} 秒`;
        return `
          <div class="kpl-row" style="--p-soft:${p.soft};--p-dark:${p.dark};">
            <div class="kpl-left">
              <div class="kpl-num-pill"><b>${p.reps}</b><small>次</small></div>
              <div>
                <div class="kpl-title">${p.title}</div>
                <div class="kpl-sub">${minTxt} · ${p.desc}</div>
              </div>
            </div>
            <button type="button" class="kpl-go" data-reps="${p.reps}"><span>开始</span><i data-lucide="arrow-up-right" class="lu-xs"></i></button>
          </div>
        `;
      }).join('');
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
      keepList.querySelectorAll('.kpl-go').forEach((btn) => {
        btn.addEventListener('click', () => {
          A.targetReps = Number(btn.dataset.reps || 15);
          startAnkleSession('keep', false);
        });
      });
    }

    // Tab 2: Rhythm Master Songbook List
    const songList = $('beatSongList');
    if (songList) {
      const playable = BGM_TRACKS.filter((t) => t.id !== 'off');
      songList.innerHTML = playable.map((t) => {
        const isAct = t.id === A.bgmTrackId;
        return `
          <div class="bsl-row ${isAct ? 'active' : ''}" data-track="${t.id}">
            <div class="bsl-left">
              <div class="bsl-disc" style="--s-grad:${t.grad};">${t.icon}</div>
              <div>
                <div class="bsl-name">${t.name}</div>
                <div class="bsl-meta">${t.bpm} · ${t.desc}${isAct ? ' · 当前已选' : ''}</div>
              </div>
            </div>
            <button type="button" class="bsl-go" data-track="${t.id}"><span>开打</span><i data-lucide="play" class="lu-xs"></i></button>
          </div>
        `;
      }).join('');
      if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
      songList.querySelectorAll('.bsl-row').forEach((row) => {
        row.addEventListener('click', (e) => {
          const tid = row.dataset.track || 'edm';
          A.bgmTrackId = tid;
          syncLobbyControls();
          if (e.target && e.target.closest && e.target.closest('.bsl-go')) {
            A.targetReps = A.beatReps || 20;
            startAnkleSession('beat', false);
          } else {
            playAnkleBgm(true);
            if ($('beatMusicStatus')) $('beatMusicStatus').textContent = '♪ 正在试听...';
          }
        });
      });
    }
  }

  let hubSwiper = null;

  function syncDeckVisual() {
    const isBeatFront = A.frontCard === 'beat';
    if ($('deckDotKeep')) $('deckDotKeep').classList.toggle('active', !isBeatFront);
    if ($('deckDotBeat')) $('deckDotBeat').classList.toggle('active', isBeatFront);
    const lobby = $('lobbyView');
    if (lobby && A.activeTab === 'hub') {
      lobby.classList.toggle('is-rhythm-lobby', isBeatFront);
      document.body.classList.toggle('is-dark-body', isBeatFront);
    }
    if (hubSwiper && A.activeTab === 'hub') {
      const targetIdx = isBeatFront ? 1 : 0;
      if (hubSwiper.activeIndex !== targetIdx) hubSwiper.slideTo(targetIdx, 420);
    }
  }

  function swapDeckCard(targetCard) {
    A.frontCard = targetCard ? (targetCard === 'beat' ? 'beat' : 'keep') : (A.frontCard === 'keep' ? 'beat' : 'keep');
    syncDeckVisual();
    const b = bridge();
    if (b && b.playSfx) b.playSfx('tap');
  }

  function switchLobbyTab(tab) {
    A.activeTab = ['hub', 'keep', 'beat', 'checkin'].includes(tab) ? tab : 'hub';
    if (A.activeTab === 'keep' || A.activeTab === 'beat') {
      A.lobbyMode = A.activeTab;
      A.frontCard = A.activeTab;
    }
    stopAnkleBgm();
    const lobby = $('lobbyView');
    const isDark = A.activeTab === 'beat' || (A.activeTab === 'hub' && A.frontCard === 'beat');
    document.body.classList.toggle('is-dark-body', isDark);
    if (lobby) {
      lobby.classList.toggle('is-hub-mode', A.activeTab === 'hub');
      lobby.classList.toggle('is-rhythm-lobby', isDark);
    }
    if ($('tabHubPanel')) $('tabHubPanel').classList.toggle('is-active', A.activeTab === 'hub');
    if ($('tabKeepPanel')) $('tabKeepPanel').classList.toggle('is-active', A.activeTab === 'keep');
    if ($('tabBeatPanel')) $('tabBeatPanel').classList.toggle('is-active', A.activeTab === 'beat');
    if ($('tabCheckinPanel')) $('tabCheckinPanel').classList.toggle('is-active', A.activeTab === 'checkin');
    if (A.activeTab === 'checkin' || A.activeTab === 'hub') loadAnkleCheckin();
    syncDeckVisual();
    syncLobbyControls();
  }

  function syncLobbyControls() {
    syncBoundsFromConfig();
    document.querySelectorAll('#ankFootSeg .ank-seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.foot === A.foot);
    });
    if ($('beatFootQuick')) {
      $('beatFootQuick').textContent = A.foot === 'right' ? '右脚 R ⇄' : '左脚 L ⇄';
    }
    const tr = BGM_TRACKS.find((t) => t.id === A.bgmTrackId) || BGM_TRACKS[0];
    if ($('beatHeroSongName')) $('beatHeroSongName').textContent = tr.name;
    if ($('beatHeroSongMeta')) $('beatHeroSongMeta').textContent = `${tr.bpm} · ${tr.desc} · ${A.beatReps} 次`;
    document.querySelectorAll('#beatRepsRow .bhc-rep-chip').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.reps) === A.beatReps);
    });
    if ($('ankPosturePill')) {
      $('ankPosturePill').textContent = A.posture === 'standing' ? '站姿踩踏 ⇄' : '卧姿平躺 ⇄';
    }
    if ($('ankHoldPill')) $('ankHoldPill').textContent = `保持 ${A.holdSec} 秒 ▾`;
    if ($('ankVoicePill')) {
      $('ankVoicePill').textContent = A.voiceOn ? '语音口令 ✓' : '语音静音';
      $('ankVoicePill').classList.toggle('is-on', A.voiceOn);
    }
    renderPlansGrid();
  }

  function renderTodaySlots() {
    const wrap = $('ankTodaySlots');
    if (!A.checkinData || !A.checkinData.today) return;
    const today = A.checkinData.today;
    const cur = A.checkinData.currentSlot;
    const totalSlots = Math.max(1, Number(today.totalSlots || (today.slots && today.slots.length) || 4));
    const pct = Math.round(((today.doneCount || 0) / totalSlots) * 100);
    if ($('ckDoneBig')) $('ckDoneBig').textContent = `${today.doneCount || 0}/${totalSlots}`;
    if ($('ckRingVisual')) $('ckRingVisual').style.setProperty('--pct', String(pct));
    if ($('hubMiniNum')) $('hubMiniNum').textContent = `${today.doneCount || 0}/${totalSlots}`;
    if ($('hubMiniRing')) $('hubMiniRing').style.setProperty('--pct', String(pct));
    const totalTodayReps = (today.slots || []).reduce((acc, x) => acc + Number(x.sets || 0), 0);
    const slotNames = (today.slots || []).map((s) => s.label).join(' · ');
    if ($('hubMiniSub')) {
      $('hubMiniSub').textContent = totalTodayReps > 0
        ? `今日已累计 ${totalTodayReps} 次 · 点击查看 7 天执行表`
        : (slotNames || '早 9 · 午 13 · 下午 17 · 晚 21 点');
    }
    if ($('ckRingSub')) {
      $('ckRingSub').textContent = totalTodayReps > 0
        ? `今日已累计完成 ${totalTodayReps} 次足踝训练`
        : `每日 ${totalSlots} 个时段，规律完成更有效`;
    }
    if (!wrap) return;
    wrap.innerHTML = today.slots.map((s) => {
      const cls = s.status === 'done'
        ? 'ank-slot is-done'
        : (s.status === 'partial' ? 'ank-slot is-partial' : (s.key === cur ? 'ank-slot is-now' : 'ank-slot'));
      const val = s.status === 'done' ? `✓ ${s.sets}次` : `${s.sets}/${s.targetSets}`;
      return `<div class="${cls}"><span class="as-t">${s.label}</span><span class="as-v">${val}</span></div>`;
    }).join('');
  }

  function renderSevenDayTable() {
    if (!A.checkinData || !A.checkinData.days) return;
    const rows = A.checkinData.days.map((d) => {
      const cells = d.slots.map((s) => {
        if (s.status === 'done') return `<td class="ank-cell-done">✓ ${s.sets}</td>`;
        if (s.status === 'partial') return `<td class="ank-cell-part">${s.sets}/${s.targetSets}</td>`;
        return `<td class="ank-cell-none">—</td>`;
      }).join('');
      const stTxt = d.dayStatus === 'done'
        ? '<span class="ank-cell-done">全部完成</span>'
        : (d.dayStatus === 'partial' ? '<span class="ank-cell-part">部分完成</span>' : '<span class="ank-cell-none">未开始</span>');
      return `<tr class="${d.isToday ? 'is-today' : ''}">
        <td>第${d.dayIndex}天<br/><span style="font-size:10px;color:#94a3b8;">${d.date.slice(5)}</span></td>
        ${cells}
        <td>${stTxt}</td>
      </tr>`;
    }).join('');
    const headSlots = (A.checkinData.days[0] && A.checkinData.days[0].slots) || [];
    const thHtml = headSlots.map((s) => `<th>${s.label}</th>`).join('');
    const html = `<table class="ank-tbl">
      <thead><tr><th>日期</th>${thHtml}<th>当日状态</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
    if ($('ankTableWrap')) $('ankTableWrap').innerHTML = html;
    if ($('ckInlineTable')) $('ckInlineTable').innerHTML = html;
  }

  async function loadAnkleCheckin() {
    try {
      const res = await fetch(`/api/ankle/checkin?patientId=${encodeURIComponent(getPid())}`).then((r) => r.json());
      if (res.ok) {
        A.checkinData = res;
        if (res.settings) {
          A.foot = res.settings.foot === 'right' ? 'right' : 'left';
          if (['plantar', 'dorsi', 'both'].includes(res.settings.action)) A.action = res.settings.action;
          A.targetReps = res.settings.targetSets || 20;
          A.holdSec = res.settings.holdSec || 4;
        }
        const cfg = getCfg();
        if (cfg.targetReps) A.targetReps = Number(cfg.targetReps);
        if (cfg.holdSec) A.holdSec = Number(cfg.holdSec);
        syncLobbyControls();
        renderTodaySlots();
        renderSevenDayTable();
      }
    } catch (e) {}
  }

  async function saveSettingsOnly() {
    try {
      const res = await fetch('/api/ankle/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: getPid(),
          foot: A.foot,
          targetSets: A.targetReps,
          holdSec: A.holdSec,
          setsCompleted: 0,
        }),
      }).then((r) => r.json());
      if (res.ok) {
        A.checkinData = res;
        renderTodaySlots();
        renderSevenDayTable();
      }
    } catch (e) {}
  }

  function resizeAnkleCanvas() {
    const c = $('ankleCanvas');
    if (!c || !c.parentElement) return;
    const rect = c.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(300, Math.round(rect.width * dpr));
    c.height = Math.max(360, Math.round(rect.height * dpr));
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function applyModeClass() {
    const view = $('ankleView');
    if (!view) return;
    view.classList.toggle('mode-keep', A.mode === 'keep');
    document.querySelectorAll('#ankLiveModeSwitch .ams-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === A.mode);
    });
  }

  function enterFormalTraining(fromSkip) {
    A.stage = 'training';
    A.elapsedSec = 0;
    A.lastPhaseIdx = -1;
    A.completedReps = 0;
    A.qualifiedReps = 0;
    A.curRepFrames = 0;
    A.curRepInRange = 0;
    A.curRepSum = 0;
    A.startedAt = Date.now();
    if ($('ankSkipCalBtn')) $('ankSkipCalBtn').style.display = 'none';
    buildFormalTimeline();
    $('ankLiveSets').textContent = `00 / ${A.targetReps} 次 · 合格 0`;
    $('ankLivePhase').textContent = `合格区 ${A.rangeMinMv}–${A.rangeMaxMv} mV`;
    speakCue(fromSkip
      ? `沿用个人基准区间，正式开始 ${A.targetReps} 次脚尖下压训练`
      : `5 次校准完成，你的合格区间已生成，正式开始 ${A.targetReps} 次脚尖下压训练`);
  }

  function startAnkleSession(mode, skipCalDirectly) {
    const b = bridge();
    syncBoundsFromConfig();
    const hasOldBase = loadSavedBase();

    A.mode = mode === 'beat' ? 'beat' : 'keep';
    A.active = true;
    A.paused = false;
    A.calPeaks = [];
    A.curCalPeak = 0;
    A.elapsedSec = 0;
    A.lastPhaseIdx = -1;
    A.completedReps = 0;
    A.qualifiedReps = 0;
    A.combo = 0;
    A.judgeText = '';
    A.judgeAlpha = 0;
    A.particles = [];
    A.rmsSum = 0;
    A.rmsCnt = 0;
    A.maxRms = 0;
    A.alertCount = 0;
    A.footAngleDeg = 0;
    A.startedAt = Date.now();
    A.autoDemo = false;
    if ($('ankAutoBtn')) $('ankAutoBtn').classList.remove('active');
    if ($('ankPauseBtn')) $('ankPauseBtn').textContent = '暂停';

    const bleOn = Boolean(b && b.state && b.state.sourceMode === 'ble' && b.state.bleConnected);
    if ($('ankSimHoldBtn')) $('ankSimHoldBtn').style.display = bleOn ? 'none' : 'block';
    if ($('ankAutoBtn')) $('ankAutoBtn').style.display = bleOn ? 'none' : 'block';

    applyModeClass();
    const footTxt = A.foot === 'right' ? '右脚 R' : '左脚 L';
    const posTxt = A.posture === 'standing' ? '站姿' : '卧姿';
    $('ankLiveFootTag').textContent = `${footTxt} · ${posTxt}`;
    $('ankleView').classList.add('show');
    resizeAnkleCanvas();
    playAnkleBgm(false);

    if (skipCalDirectly && hasOldBase) {
      enterFormalTraining(true);
    } else {
      A.stage = 'calibrating';
      if ($('ankSkipCalBtn')) $('ankSkipCalBtn').style.display = hasOldBase ? 'block' : 'none';
      buildCalibrationTimeline();
      $('ankLiveSets').textContent = `校准 0 / ${A.calReps} 次`;
      $('ankLivePhase').textContent = `前 ${A.calReps} 次自动校准`;
      speakCue(`请先做 ${A.calReps} 次舒适力度的脚尖下压动作，自动建立个人合格区间`);
    }

    A.lastRafMs = performance.now();
    if (A.rafId) cancelAnimationFrame(A.rafId);
    A.rafId = requestAnimationFrame(tickAnkle);
    if (b && b.playSfx) b.playSfx('tap');
  }

  function stopAnkleLoop() {
    A.active = false;
    stopAnkleBgm();
    if (A.rafId) {
      cancelAnimationFrame(A.rafId);
      A.rafId = 0;
    }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    $('ankleView').classList.remove('show');
  }

  async function finishAnkleSession(aborted) {
    const doneReps = A.stage === 'training' ? A.completedReps : 0;
    const qualReps = A.stage === 'training' ? A.qualifiedReps : 0;
    const durSec = Math.max(1, Math.round((Date.now() - A.startedAt) / 1000));
    const rate = A.targetReps > 0 ? Math.min(100, Math.round((qualReps / A.targetReps) * 100)) : 0;
    const avgRms = A.rmsCnt > 0 ? Math.round((A.rmsSum / A.rmsCnt) * 10) / 10 : 0;
    const maxRms = Math.round(A.maxRms * 10) / 10;
    const b = bridge();
    const srcMode = (b && b.state && b.state.sourceMode) || 'simulator';

    stopAnkleLoop();
    if (aborted && doneReps === 0) return;

    const finalDone = Math.max(doneReps, aborted ? 0 : A.targetReps);
    if (finalDone > 0) {
      try {
        const res = await fetch('/api/ankle/checkin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patientId: getPid(),
            ward: (b && b.state && b.state.userWard) || '',
            foot: A.foot,
            action: A.action || 'plantar',
            posture: A.posture,
            mode: A.mode,
            targetReps: A.targetReps,
            targetSets: A.targetReps,
            holdSec: A.holdSec,
            completedReps: finalDone,
            setsCompleted: finalDone,
            qualifiedReps: qualReps,
            underReps: A.underReps || 0,
            overReps: A.overReps || 0,
            relaxFailReps: A.relaxFailReps || 0,
            complianceRate: rate,
            baselineMv: A.personalBaseMv,
            rangeMinMv: A.rangeMinMv,
            rangeMaxMv: A.rangeMaxMv,
            avgRmsMv: avgRms,
            maxRmsMv: maxRms,
            alertCount: A.alertCount,
            envelopeCurve: A.curveSamples || [],
            durationSec: durSec,
            source: srcMode,
            sourceMode: srcMode,
          }),
        }).then((r) => r.json());
        if (res.ok) {
          A.checkinData = res;
          renderTodaySlots();
          renderSevenDayTable();
        }
        if (b && b.loadPatientsAndConfig) b.loadPatientsAndConfig();
      } catch (e) {}
    }

    $('ankDoneSets').textContent = String(qualReps);
    $('ankDoneTarget').textContent = `/ ${A.targetReps} 次合格`;
    if ($('ankDoneRange')) {
      $('ankDoneRange').textContent = `个人基准 ${A.personalBaseMv || '--'} mV · 合格区间 ${A.rangeMinMv}–${A.rangeMaxMv} mV（${A.lowerBoundPct}%–${A.upperBoundPct}%）`;
    }
    $('ankDoneRate').textContent = `${rate}%`;
    $('ankDoneFoot').textContent = `${finalDone} / ${A.targetReps} 次`;
    $('ankDoneDur').textContent = `${durSec}s`;
    $('ankDoneBadge').textContent = finalDone >= A.targetReps
      ? `✓ 本组 ${A.targetReps} 次完成 · 合格率 ${rate}% · 已打卡`
      : `✓ 已记录 ${finalDone} 次（合格 ${qualReps} 次）并同步打卡`;
    $('ankleDoneModal').classList.add('show');
    if (b && b.playSfx) b.playSfx('star');
    if (typeof window.confetti === 'function' && finalDone > 0) {
      try {
        window.confetti({ particleCount: 70, spread: 68, origin: { y: 0.65 } });
      } catch (e) {}
    }
    speakCue(`训练完成，共完成 ${finalDone} 次，合格 ${qualReps} 次，合格率百分之${rate}`);
  }

  function spawnSpark(x, y, color) {
    if (A.particles.length > 36) return;
    A.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 90,
      vy: -40 - Math.random() * 80,
      r: 2 + Math.random() * 3,
      color,
      life: 1,
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  // Side-view single-foot pedal press diagram (mirrors Left/Right, adapts Lying/Standing)
  function drawAnkleDiagram(ctx, w, yTop, h, phase, isDark) {
    const cx = w * 0.43;
    const ankleY = yTop + h * 0.62;
    const isRight = A.foot === 'right';
    const dir = isRight ? 1 : -1;

    drawRoundedRect(ctx, 14, yTop, w - 28, h - 8, 16);
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : '#e2e8f0';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.textAlign = 'left';
    const posTag = A.posture === 'standing' ? '站姿踩踏' : '卧姿脚尖下压';
    ctx.fillText(`${isRight ? '右脚 R' : '左脚 L'} · ${posTag}`, 26, yTop + 20);

    ctx.save();
    ctx.translate(cx, ankleY);

    // Lower leg shin/calf outline
    ctx.beginPath();
    ctx.moveTo(-14 * dir, -h * 0.44);
    ctx.quadraticCurveTo(-24 * dir, -h * 0.22, -13 * dir, -4);
    ctx.lineTo(13 * dir, -4);
    ctx.quadraticCurveTo(17 * dir, -h * 0.22, 12 * dir, -h * 0.44);
    ctx.strokeStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Calf muscle highlight during pedal press
    if (phase.active) {
      ctx.beginPath();
      ctx.ellipse(-13 * dir, -h * 0.25, 8, h * 0.14, 0, 0, Math.PI * 2);
      ctx.fillStyle = A.stage === 'calibrating' ? 'rgba(14, 165, 233, 0.45)' : 'rgba(249, 115, 22, 0.48)';
      ctx.fill();
    }

    // Ankle joint pivot
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = phase.color;
    ctx.fill();

    // Rotating foot (pedal press downward)
    ctx.save();
    const rad = (-A.footAngleDeg * Math.PI) / 180 * dir;
    ctx.rotate(rad);
    ctx.beginPath();
    ctx.moveTo(-12 * dir, -4);
    ctx.quadraticCurveTo(-18 * dir, 14, -4 * dir, 17);
    ctx.lineTo(48 * dir, 16);
    ctx.quadraticCurveTo(60 * dir, 14, 58 * dir, 4);
    ctx.quadraticCurveTo(44 * dir, -4, 13 * dir, -6);
    ctx.closePath();
    ctx.fillStyle = isDark ? 'rgba(249,115,22,0.16)' : 'rgba(249,115,22,0.12)';
    ctx.fill();
    ctx.strokeStyle = phase.active ? phase.color : (isDark ? '#e2e8f0' : '#334155');
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();

    // Pedal bar graphic under toes
    ctx.beginPath();
    ctx.moveTo(42 * dir, 26);
    ctx.lineTo(66 * dir, 14);
    ctx.strokeStyle = phase.active ? phase.color : (isDark ? 'rgba(148,163,184,0.35)' : '#cbd5e1');
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // Right side readout
    const rightX = w - 26;
    ctx.textAlign = 'right';
    ctx.font = '900 15px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = phase.active ? phase.color : (isDark ? '#e2e8f0' : '#0f172a');
    const degTxt = phase.active ? `↓ 脚尖下压 ${Math.max(0, Math.round(-A.footAngleDeg))}° / 50°` : '中立位放松';
    ctx.fillText(degTxt, rightX, yTop + h * 0.42);

    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    const subTxt = A.stage === 'calibrating'
      ? `基准采样中 (${A.calPeaks.length}/${A.calReps})`
      : `合格区 ${A.rangeMinMv}–${A.rangeMaxMv} mV`;
    ctx.fillText(subTxt, rightX, yTop + h * 0.64);
  }

  // ==================== Rhythm Master Mode (Unchanged visual & gameplay!) ====================
  function renderBeatMode(ctx, w, h, phaseInfo, inRange, overRedline, dangerMv) {
    const { phase } = phaseInfo;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#090d1f');
    bg.addColorStop(0.7, '#111a38');
    bg.addColorStop(1, '#0c1329');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    const laneTop = 10;
    const footH = Math.min(138, h * 0.27);
    const judgeY = h - footH - 36;
    for (let y = laneTop; y < judgeY; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    const laneW = Math.min(188, w * 0.50);
    const laneX = (w - laneW) / 2;
    drawRoundedRect(ctx, laneX, laneTop, laneW, judgeY - laneTop + 18, 16);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fill();
    ctx.strokeStyle = overRedline ? '#ff3b30' : 'rgba(45, 212, 191, 0.42)';
    ctx.lineWidth = overRedline ? 2.8 : 1.8;
    ctx.stroke();

    const pxPerSec = Math.max(48, (judgeY - laneTop - 20) / 5.8);
    ctx.save();
    drawRoundedRect(ctx, laneX + 3, laneTop + 3, laneW - 6, judgeY - laneTop + 12, 13);
    ctx.clip();

    for (let i = 0; i < A.timeline.length; i++) {
      const item = A.timeline[i];
      if (!item.active) continue;
      const yBottom = judgeY - (item.start - A.elapsedSec) * pxPerSec;
      const yTop = judgeY - (item.end - A.elapsedSec) * pxPerSec;
      if (yBottom < laneTop - 30 || yTop > judgeY + 40) continue;

      const barX = laneX + 16;
      const barW = laneW - 32;
      const barH = Math.max(18, yBottom - yTop);
      const isNow = A.elapsedSec >= item.start && A.elapsedSec <= item.end;
      const isLit = isNow && (A.stage === 'calibrating' ? A.smoothRms >= 15 : inRange) && !overRedline;

      drawRoundedRect(ctx, barX, yTop, barW, barH, 12);
      ctx.fillStyle = isLit
        ? item.color
        : (item.type === 'cal_press' ? 'rgba(14,165,233,0.34)' : 'rgba(249,115,22,0.34)');
      ctx.fill();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = isLit ? 3 : 1.8;
      ctx.stroke();

      ctx.save();
      drawRoundedRect(ctx, barX, yTop, barW, barH, 12);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 6;
      for (let sy = yTop - barW; sy < yBottom + barW; sy += 22) {
        ctx.beginPath();
        ctx.moveTo(barX, sy);
        ctx.lineTo(barX + barW, sy + barW * 0.55);
        ctx.stroke();
      }
      ctx.restore();

      const midY = Math.max(yTop + 20, Math.min(judgeY - 12, (yTop + yBottom) / 2));
      ctx.textAlign = 'center';
      ctx.font = '900 14px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(item.type === 'cal_press' ? `校准 ${item.repIdx}/${A.calReps}` : `↓ 脚尖下压 #${item.repIdx}`, laneX + laneW / 2, midY);
      if (isNow) {
        const rem = Math.max(0, item.end - A.elapsedSec).toFixed(1);
        ctx.font = '800 12px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.fillStyle = '#fef08a';
        ctx.fillText(`保持 ${rem}s`, laneX + laneW / 2, midY + 18);
      }
    }
    ctx.restore();

    // Glowing yellow Judge Line
    ctx.beginPath();
    ctx.moveTo(laneX - 18, judgeY);
    ctx.lineTo(laneX + laneW + 18, judgeY);
    ctx.strokeStyle = overRedline ? '#ff3b30' : '#facc15';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Right side combo & judge text
    const sideRightX = laneX + laneW + (w - (laneX + laneW)) / 2;
    ctx.textAlign = 'center';
    if (A.combo > 0) {
      ctx.font = '900 22px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#facc15';
      ctx.fillText(`${A.combo}`, sideRightX, judgeY - 64);
      ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('连续合格', sideRightX, judgeY - 48);
    }
    if (A.judgeAlpha > 0.05) {
      ctx.save();
      ctx.globalAlpha = A.judgeAlpha;
      ctx.font = '900 12.5px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = A.judgeColor;
      ctx.fillText(A.judgeText, sideRightX, judgeY - 14);
      ctx.restore();
    }

    // Left vertical live sEMG column with personal GREEN QUALIFIED BAND
    const meterX = Math.max(14, (laneX - 24) / 2);
    const meterW = 20;
    const meterTop = laneTop + 26;
    const meterH = judgeY - meterTop - 10;
    const maxScale = Math.max(A.rangeMaxMv * 1.4, dangerMv * 1.15, 220);
    drawRoundedRect(ctx, meterX, meterTop, meterW, meterH, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fill();

    // Highlight personal green qualified band [rangeMinMv, rangeMaxMv]
    if (A.stage === 'training') {
      const yLow = meterTop + meterH - Math.min(1, A.rangeMinMv / maxScale) * meterH;
      const yHigh = meterTop + meterH - Math.min(1, A.rangeMaxMv / maxScale) * meterH;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
      ctx.fillRect(meterX, yHigh, meterW, Math.max(4, yLow - yHigh));
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(meterX - 4, yLow); ctx.lineTo(meterX + meterW + 4, yLow);
      ctx.moveTo(meterX - 4, yHigh); ctx.lineTo(meterX + meterW + 4, yHigh);
      ctx.stroke();
    }

    const fillH = Math.max(0, Math.min(meterH, (A.smoothRms / maxScale) * meterH));
    if (fillH > 1) {
      drawRoundedRect(ctx, meterX, meterTop + meterH - fillH, meterW, fillH, 10);
      ctx.fillStyle = overRedline ? '#ff3b30' : (inRange ? '#22c55e' : '#38bdf8');
      ctx.fill();
    }
    ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText('合格带', meterX + meterW / 2, meterTop - 8);

    // Particles
    for (let i = A.particles.length - 1; i >= 0; i--) {
      const p = A.particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.restore();
    }

    drawAnkleDiagram(ctx, w, h - footH, footH, phase, true);
  }

  // ==================== Keep-Style Set Guidance Mode ====================
  function renderKeepMode(ctx, w, h, phaseInfo, inRange, overRedline, dangerMv) {
    const { phase, next } = phaseInfo;
    ctx.fillStyle = '#f3f6fb';
    ctx.fillRect(0, 0, w, h);

    const footH = Math.min(144, h * 0.28);
    const ringAreaH = h - footH - 12;
    const cx = w / 2;
    const cy = Math.max(118, ringAreaH * 0.43);
    const radius = Math.min(98, ringAreaH * 0.31, w * 0.27);

    const prog = Math.max(0, Math.min(1, (A.elapsedSec - phase.start) / Math.max(0.1, phase.dur)));
    const remSec = Math.max(0, phase.end - A.elapsedSec);
    const isOk = phase.active && (A.stage === 'calibrating' ? A.smoothRms >= 15 : inRange) && !overRedline;

    if (isOk) {
      const pulse = 8 + Math.sin(A.elapsedSec * 7) * 5;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + pulse, 0, Math.PI * 2);
      ctx.fillStyle = A.stage === 'calibrating' ? 'rgba(14,165,233,0.12)' : 'rgba(34,197,94,0.14)';
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 12;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
    ctx.strokeStyle = overRedline ? '#ff3b30' : (isOk ? '#22c55e' : phase.color);
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = '900 40px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = overRedline ? '#dc2626' : '#0f172a';
    ctx.fillText(remSec.toFixed(1) + 's', cx, cy + 8);

    ctx.font = '800 13.5px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = phase.active ? phase.color : '#64748b';
    ctx.fillText(phase.label, cx, cy - 32);

    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, sans-serif';
    let cue = '自然放松呼吸';
    let cueColor = '#64748b';
    if (phase.active) {
      if (A.stage === 'calibrating') {
        cue = A.smoothRms >= 15 ? '✓ 正在采样你的发力基准' : '请平稳向下脚尖下压';
        cueColor = A.smoothRms >= 15 ? '#0284c7' : '#d97706';
      } else if (overRedline || A.smoothRms > A.rangeMaxMv) {
        cue = '超出上限 · 稍轻一点';
        cueColor = '#dc2626';
      } else if (inRange) {
        cue = '✓ 落在合格区间 · 稳住';
        cueColor = '#16a34a';
      } else {
        cue = '略偏低 · 再踩实一点';
        cueColor = '#d97706';
      }
    }
    ctx.fillStyle = cueColor;
    ctx.fillText(cue, cx, cy + 32);

    // Horizontal Personal Percentage Band Gauge below ring
    const barY = cy + radius + 24;
    if (barY + 28 < h - footH) {
      const bw = Math.min(290, w - 52);
      const bx = (w - bw) / 2;
      const maxS = Math.max(A.rangeMaxMv * 1.4, dangerMv * 1.1, 200);
      drawRoundedRect(ctx, bx, barY, bw, 12, 6);
      ctx.fillStyle = '#e2e8f0';
      ctx.fill();

      if (A.stage === 'training') {
        const x1 = bx + Math.min(1, A.rangeMinMv / maxS) * bw;
        const x2 = bx + Math.min(1, A.rangeMaxMv / maxS) * bw;
        ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
        ctx.fillRect(x1, barY, Math.max(6, x2 - x1), 12);
      }
      const curX = bx + Math.max(0, Math.min(1, A.smoothRms / maxS)) * bw;
      ctx.beginPath();
      ctx.arc(curX, barY + 6, 8, 0, Math.PI * 2);
      ctx.fillStyle = overRedline ? '#dc2626' : (inRange ? '#16a34a' : '#0284c7');
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.font = '700 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#475569';
      const cap = A.stage === 'calibrating'
        ? `前 ${A.calReps} 次校准：已完成 ${A.calPeaks.length} / ${A.calReps} 次`
        : (A.judgeAlpha > 0.1 ? A.judgeText : `个人合格区间 ${A.rangeMinMv}–${A.rangeMaxMv} mV（${A.lowerBoundPct}%–${A.upperBoundPct}%）`);
      ctx.fillText(cap, cx, barY + 28);
    }

    drawAnkleDiagram(ctx, w, h - footH, footH, phase, false);
  }

  function tickAnkle(nowMs) {
    if (!A.active) return;
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - A.lastRafMs) / 1000));
    A.lastRafMs = nowMs;

    const b = bridge();
    const cfg = getCfg();
    const redlineOn = cfg.redlineEnabled !== false;
    const dangerMv = Math.max(120, Number(cfg.dangerThresholdMv || 260));

    if (!A.paused) A.elapsedSec += dt;

    // Handle stage completion
    if (A.elapsedSec >= A.totalDurSec) {
      if (A.stage === 'calibrating') {
        const base = A.calPeaks.length ? calcMedian(A.calPeaks) : 65;
        savePersonalBase(base);
        enterFormalTraining(false);
      } else {
        finishAnkleSession(false);
        return;
      }
    }

    const phaseInfo = findPhaseAt(A.elapsedSec);
    const { idx, phase } = phaseInfo;

    // Live sEMG input
    const bleOn = Boolean(b && b.state && b.state.sourceMode === 'ble' && b.state.bleConnected);
    const demoBase = A.personalBaseMv > 0 ? A.personalBaseMv : 75;
    if (bleOn) {
      A.liveRms = b.state.leadOff ? 0 : Number(b.state.rmsMv || 0);
    } else if (A.simHolding) {
      A.liveRms = demoBase * 1.02 + Math.sin(nowMs * 0.012) * 6;
    } else if (A.autoDemo) {
      A.liveRms = phase.active ? (demoBase * (0.96 + Math.sin(nowMs * 0.008) * 0.08)) : 8;
    } else {
      A.liveRms = 7 + Math.sin(nowMs * 0.004) * 2.5;
    }
    A.smoothRms += (A.liveRms - A.smoothRms) * 0.25;

    const inRange = A.stage === 'training'
      ? (A.smoothRms >= A.rangeMinMv && A.smoothRms <= A.rangeMaxMv)
      : (A.smoothRms >= 15);
    const overRedline = redlineOn && A.smoothRms >= dangerMv;
    if (overRedline && Date.now() - A.lastRedlineAt > 1800) {
      A.lastRedlineAt = Date.now();
      A.alertCount += 1;
      if (b && b.playSfx) b.playSfx('warn');
      if (navigator.vibrate) try { navigator.vibrate([180, 60, 180]); } catch (e) {}
      try {
        fetch('/api/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            patientId: getPid(),
            deviceId: bleOn ? 'AAW-H5-BLE' : 'H5-SIM',
            deviceName: 'H5 足踝训练',
            level: 'danger',
            rmsMv: Math.round(A.smoothRms * 10) / 10,
            peakMv: Math.round(A.smoothRms * 10) / 10,
            thresholdMv: dangerMv,
            sustainMs: 300,
            source: bleOn ? 'ble' : 'simulator',
          }),
        }).catch(() => {});
      } catch (e) {}
    }

    // Phase transition handling
    if (idx !== A.lastPhaseIdx) {
      const prev = A.lastPhaseIdx >= 0 ? A.timeline[A.lastPhaseIdx] : null;
      if (prev && prev.type === 'cal_press') {
        const peak = Math.max(20, Math.round(A.curCalPeak || 60));
        A.calPeaks.push(peak);
        A.curCalPeak = 0;
        $('ankLiveSets').textContent = `校准 ${A.calPeaks.length} / ${A.calReps} 次`;
      } else if (prev && prev.type === 'plantar') {
        // Evaluate this rep's qualification!
        A.completedReps += 1;
        const ratio = A.curRepFrames > 0 ? (A.curRepInRange / A.curRepFrames) : 0;
        const meanRms = A.curRepFrames > 0 ? (A.curRepSum / A.curRepFrames) : 0;
        const minRatio = A.minInRangeRatio || 0.6;
        if (ratio >= minRatio) {
          A.qualifiedReps += 1;
          A.combo += 1;
          A.judgeText = `✓ 第 ${A.completedReps} 次合格`;
          A.judgeColor = '#4ade80';
          if (b && b.playSfx) b.playSfx('star');
        } else {
          A.combo = 0;
          if (meanRms < A.rangeMinMv) {
            A.underReps = (A.underReps || 0) + 1;
            A.judgeText = '再加一点劲';
            A.judgeColor = '#f59e0b';
          } else {
            A.overReps = (A.overReps || 0) + 1;
            A.judgeText = '用力偏猛 · 轻一点';
            A.judgeColor = '#ef4444';
          }
        }
        A.judgeAlpha = 1;
        A.curRepFrames = 0;
        A.curRepInRange = 0;
        A.curRepSum = 0;
        $('ankLiveSets').textContent = `${String(A.completedReps).padStart(2, '0')} / ${A.targetReps} 次 · 合格 ${A.qualifiedReps}`;
      } else if (prev && prev.type === 'rest') {
        if ((A.restFrames || 0) > 4 && ((A.restHighFrames || 0) / A.restFrames) >= 0.5) {
          A.relaxFailReps = (A.relaxFailReps || 0) + 1;
          A.judgeText = '记得完全放松哦';
          A.judgeColor = '#f59e0b';
          A.judgeAlpha = 1;
        }
        A.restFrames = 0;
        A.restHighFrames = 0;
      }

      // Voice coaching on new phase
      if (phase.type === 'cal_press') {
        speakCue(`第 ${phase.repIdx} 次，脚尖慢慢下压`);
        if (b && b.playSfx) b.playSfx('tap');
      } else if (phase.type === 'cal_rest') {
        speakCue('放松');
      } else if (phase.type === 'plantar') {
        speakCue(`第 ${phase.repIdx} 次，脚尖慢慢下压，保持`);
        if (b && b.playSfx) b.playSfx('tap');
      } else if (phase.type === 'rest') {
        speakCue('缓慢放松');
      }

      A.lastPhaseIdx = idx;
      $('ankLivePhase').textContent = phase.label;
    }

    // Accumulate calibration peak or formal rep qualification frames
    if (!A.paused && phase.active) {
      if (phase.type === 'cal_press') {
        if (A.smoothRms > A.curCalPeak) A.curCalPeak = A.smoothRms;
      } else if (phase.type === 'plantar') {
        A.curRepFrames += 1;
        A.curRepSum += A.smoothRms;
        A.rmsSum += A.smoothRms;
        A.rmsCnt += 1;
        if (A.smoothRms > A.maxRms) A.maxRms = A.smoothRms;
        if (inRange && !overRedline) {
          A.curRepInRange += 1;
          if (Math.random() < 0.35) {
            const c = $('ankleCanvas');
            const cw = c ? c.clientWidth : 360;
            const ch = c ? c.clientHeight : 540;
            const footH = Math.min(138, ch * 0.27);
            spawnSpark(cw * 0.5 + (Math.random() - 0.5) * 90, ch - footH - 36, '#4ade80');
          }
        }
      }
    }

    // Smooth foot angle
    const targetDeg = phase.active
      ? (A.smoothRms >= Math.min(20, A.rangeMinMv * 0.6) || A.autoDemo ? phase.targetDeg : phase.targetDeg * 0.35)
      : 0;
    A.footAngleDeg += (targetDeg - A.footAngleDeg) * Math.min(1, dt * 6);
    A.judgeAlpha = Math.max(0, A.judgeAlpha - dt * 0.65);
    for (let i = A.particles.length - 1; i >= 0; i--) {
      const p = A.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.4;
      if (p.life <= 0) A.particles.splice(i, 1);
    }

    if ($('ankEmgBadge')) {
      $('ankEmgBadge').textContent = `${A.smoothRms.toFixed(0)} mV`;
      $('ankEmgBadge').style.color = overRedline ? '#ff3b30' : (inRange ? '#22c55e' : '');
    }

    const c = $('ankleCanvas');
    if (c) {
      const ctx = c.getContext('2d');
      const w = c.clientWidth || 360;
      const h = c.clientHeight || 540;
      if (A.mode === 'keep') {
        renderKeepMode(ctx, w, h, phaseInfo, inRange, overRedline, dangerMv);
      } else {
        renderBeatMode(ctx, w, h, phaseInfo, inRange, overRedline, dangerMv);
      }
    }

    A.rafId = requestAnimationFrame(tickAnkle);
  }

  // Bind UI events (Swiper 11 EffectCards + Open-Source Lottie Animations + Sub-page Nav)
  function initOpenSourceEnhancements() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch (e) {}
    }
    if (window.lottie && typeof window.lottie.loadAnimation === 'function') {
      const LOTTIE_BASE = `${H5_ROOT}/h5/assets/lottie/`;
      const mountLottie = (id, file, speed) => {
        const el = $(id);
        if (!el) return;
        try {
          const anim = window.lottie.loadAnimation({
            container: el,
            renderer: 'svg',
            loop: true,
            autoplay: true,
            path: LOTTIE_BASE + file,
          });
          if (speed) anim.setSpeed(speed);
        } catch (e) {}
      };
      mountLottie('lottieKeepCard', 'leg_press_dark.json', 1.0);
      mountLottie('lottieBeatCard', 'music_circle.json', 1.1);
      mountLottie('lottieKeepSub', 'leg_press_dark.json', 1.0);
      mountLottie('lottieBeatSub', 'music_circle.json', 1.1);
    }
    if (window.Swiper && $('hubSwiper')) {
      hubSwiper = new window.Swiper('#hubSwiper', {
        effect: 'cards',
        grabCursor: true,
        cardsEffect: {
          perSlideOffset: 13,
          perSlideRotate: 6,
          rotate: true,
          slideShadows: true,
        },
        on: {
          slideChange(sw) {
            A.frontCard = sw.activeIndex === 1 ? 'beat' : 'keep';
            syncDeckVisual();
            const b = bridge();
            if (b && b.playSfx) b.playSfx('tap');
          },
          click(sw, ev) {
            const enterBtn = ev && ev.target && ev.target.closest && ev.target.closest('[data-enter]');
            if (enterBtn) {
              switchLobbyTab(enterBtn.dataset.enter === 'beat' ? 'beat' : 'keep');
              return;
            }
            if (typeof sw.clickedIndex === 'number' && sw.clickedIndex !== sw.activeIndex) {
              sw.slideTo(sw.clickedIndex, 420);
            } else {
              switchLobbyTab(A.frontCard);
            }
          },
        },
      });
    }
  }

  if ($('deckDotKeep')) $('deckDotKeep').addEventListener('click', () => swapDeckCard('keep'));
  if ($('deckDotBeat')) $('deckDotBeat').addEventListener('click', () => swapDeckCard('beat'));
  if ($('brandProfileBtn')) {
    $('brandProfileBtn').addEventListener('click', () => {
      if ($('userProfileBtn')) $('userProfileBtn').click();
    });
  }
  if ($('deckSwapBtn')) $('deckSwapBtn').addEventListener('click', () => swapDeckCard());
  if ($('hubCheckinBar')) $('hubCheckinBar').addEventListener('click', () => switchLobbyTab('checkin'));
  document.querySelectorAll('[data-back-hub]').forEach((btn) => {
    btn.addEventListener('click', () => switchLobbyTab('hub'));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => switchLobbyTab(btn.dataset.goto || 'hub'));
  });

  if ($('keepHeroStartBtn')) {
    $('keepHeroStartBtn').addEventListener('click', () => {
      A.targetReps = 20;
      startAnkleSession('keep', false);
    });
  }
  if ($('beatHeroPlayBtn')) {
    $('beatHeroPlayBtn').addEventListener('click', () => {
      A.targetReps = A.beatReps || 20;
      startAnkleSession('beat', false);
    });
  }
  if ($('beatFootQuick')) {
    $('beatFootQuick').addEventListener('click', () => {
      A.foot = A.foot === 'right' ? 'left' : 'right';
      syncLobbyControls();
      saveSettingsOnly();
    });
  }
  document.querySelectorAll('#beatRepsRow .bhc-rep-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      A.beatReps = Number(btn.dataset.reps || 20);
      syncLobbyControls();
    });
  });

  document.querySelectorAll('#ankFootSeg .ank-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      A.foot = btn.dataset.foot === 'right' ? 'right' : 'left';
      syncLobbyControls();
      saveSettingsOnly();
    });
  });

  document.querySelectorAll('#ankMusicBar .ank-m-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      A.bgmTrackId = btn.dataset.track || 'edm';
      syncLobbyControls();
      playAnkleBgm(true);
    });
  });

  if ($('ankBgmToggleBtn')) {
    $('ankBgmToggleBtn').addEventListener('click', () => {
      const idx = BGM_TRACKS.findIndex((t) => t.id === A.bgmTrackId);
      const next = BGM_TRACKS[(idx + 1) % BGM_TRACKS.length];
      A.bgmTrackId = next.id;
      syncLobbyControls();
      playAnkleBgm(false);
      A.judgeText = `♪ ${next.name}`;
      A.judgeColor = '#a5b4fc';
      A.judgeAlpha = 1;
    });
  }

  if ($('ankPosturePill')) {
    $('ankPosturePill').addEventListener('click', () => {
      A.posture = A.posture === 'standing' ? 'lying' : 'standing';
      syncLobbyControls();
    });
  }
  if ($('ankHoldPill')) {
    $('ankHoldPill').addEventListener('click', () => {
      const idx = HOLD_CHOICES.indexOf(A.holdSec);
      A.holdSec = HOLD_CHOICES[(idx + 1) % HOLD_CHOICES.length];
      syncLobbyControls();
      saveSettingsOnly();
    });
  }
  if ($('ankVoicePill')) {
    $('ankVoicePill').addEventListener('click', () => {
      A.voiceOn = !A.voiceOn;
      syncLobbyControls();
    });
  }

  if ($('ankSkipCalBtn')) $('ankSkipCalBtn').addEventListener('click', () => enterFormalTraining(true));

  document.querySelectorAll('#ankLiveModeSwitch .ams-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      A.mode = btn.dataset.mode === 'beat' ? 'beat' : 'keep';
      applyModeClass();
    });
  });

  if ($('ankBackBtn')) $('ankBackBtn').addEventListener('click', () => finishAnkleSession(true));
  if ($('ankFinishBtn')) $('ankFinishBtn').addEventListener('click', () => finishAnkleSession(false));
  if ($('ankPauseBtn')) {
    $('ankPauseBtn').addEventListener('click', () => {
      A.paused = !A.paused;
      $('ankPauseBtn').textContent = A.paused ? '继续' : '暂停';
      if (ankBgmAudio) {
        if (A.paused) ankBgmAudio.pause();
        else ankBgmAudio.play().catch(() => {});
      }
    });
  }
  if ($('ankAutoBtn')) {
    $('ankAutoBtn').addEventListener('click', () => {
      A.autoDemo = !A.autoDemo;
      $('ankAutoBtn').classList.toggle('active', A.autoDemo);
    });
  }

  const holdBtn = $('ankSimHoldBtn');
  if (holdBtn) {
    const startHold = (e) => { e.preventDefault(); A.simHolding = true; holdBtn.classList.add('pressing'); };
    const endHold = (e) => { e.preventDefault(); A.simHolding = false; holdBtn.classList.remove('pressing'); };
    holdBtn.addEventListener('pointerdown', startHold);
    holdBtn.addEventListener('pointerup', endHold);
    holdBtn.addEventListener('pointercancel', endHold);
    holdBtn.addEventListener('pointerleave', endHold);
  }

  const openTable = () => { loadAnkleCheckin(); $('ankleTableModal').classList.add('show'); };
  const closeTable = () => { $('ankleTableModal').classList.remove('show'); };
  if ($('ankTableBtn')) $('ankTableBtn').addEventListener('click', openTable);
  if ($('ankTableMask')) $('ankTableMask').addEventListener('click', closeTable);
  if ($('ankTableCloseBtn')) $('ankTableCloseBtn').addEventListener('click', closeTable);

  const closeDone = () => { $('ankleDoneModal').classList.remove('show'); };
  if ($('ankDoneMask')) $('ankDoneMask').addEventListener('click', closeDone);
  if ($('ankDoneCloseBtn')) $('ankDoneCloseBtn').addEventListener('click', closeDone);
  if ($('ankDoneAgainBtn')) $('ankDoneAgainBtn').addEventListener('click', () => { closeDone(); startAnkleSession(A.mode, true); });
  if ($('ankDoneTableBtn')) $('ankDoneTableBtn').addEventListener('click', () => { closeDone(); openTable(); });

  // ==================== 60fps High-Craft Editorial Card Motion Art ====================
  let artRaf = 0;
  function initHubMotionArt() {
    const kc = $('keepArtCanvas');
    const bc = $('beatArtCanvas');
    if (!kc || !bc) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sizeCanvas = (c) => {
      const w = Math.max(260, c.clientWidth || 320);
      const h = Math.max(380, c.clientHeight || 448);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const ctx = c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { ctx, w, h };
    };

    function drawFrame(ts) {
      if (!A.active && A.activeTab === 'hub') {
        const t = ts * 0.001;

        // 1. Keep Card: Apple Fitness+ Emerald Breathing Rings & Minimalist Pedal Arc
        const k = sizeCanvas(kc);
        const kg = k.ctx.createLinearGradient(0, 0, k.w, k.h);
        kg.addColorStop(0, '#0f766e');
        kg.addColorStop(0.48, '#0d9488');
        kg.addColorStop(1, '#042f2e');
        k.ctx.fillStyle = kg;
        k.ctx.fillRect(0, 0, k.w, k.h);

        // Soft ambient top glow
        const kcx = k.w * 0.52, kcy = k.h * 0.38;
        const glow = k.ctx.createRadialGradient(kcx, kcy, 10, kcx, kcy, k.w * 0.62);
        glow.addColorStop(0, 'rgba(94, 234, 212, 0.34)');
        glow.addColorStop(1, 'rgba(94, 234, 212, 0)');
        k.ctx.fillStyle = glow;
        k.ctx.fillRect(0, 0, k.w, k.h);

        // Concentric breathing rings
        const press = Math.sin(t * 2.1) * 0.5 + 0.5; // 0..1 smooth pedal pulse
        for (let i = 0; i < 4; i++) {
          const r = 46 + i * 28 + press * 14;
          k.ctx.beginPath();
          k.ctx.arc(kcx, kcy, r, 0, Math.PI * 2);
          k.ctx.strokeStyle = `rgba(153, 246, 228, ${0.26 - i * 0.055})`;
          k.ctx.lineWidth = i === 0 ? 2.4 : 1.3;
          k.ctx.stroke();
        }

        // Minimalist geometric pedal motion arc (50 deg sweep)
        const arcR = 92;
        k.ctx.beginPath();
        k.ctx.arc(kcx - 18, kcy + 14, arcR, -0.45, 0.55);
        k.ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        k.ctx.lineWidth = 5;
        k.ctx.lineCap = 'round';
        k.ctx.stroke();

        const ang = -0.42 + press * 0.94;
        k.ctx.beginPath();
        k.ctx.arc(kcx - 18, kcy + 14, arcR, -0.42, ang);
        k.ctx.strokeStyle = '#5eead4';
        k.ctx.lineWidth = 5.5;
        k.ctx.stroke();

        // Luminous orb gliding on the arc
        const ox = (kcx - 18) + Math.cos(ang) * arcR;
        const oy = (kcy + 14) + Math.sin(ang) * arcR;
        k.ctx.beginPath();
        k.ctx.arc(ox, oy, 9, 0, Math.PI * 2);
        k.ctx.fillStyle = '#ffffff';
        k.ctx.fill();
        k.ctx.beginPath();
        k.ctx.arc(ox, oy, 18, 0, Math.PI * 2);
        k.ctx.fillStyle = 'rgba(94, 234, 212, 0.35)';
        k.ctx.fill();

        // Clean minimalist vector foot silhouette pivoting smoothly
        k.ctx.save();
        k.ctx.translate(kcx - 22, kcy + 14);
        k.ctx.beginPath();
        k.ctx.moveTo(0, -56);
        k.ctx.lineTo(0, 0);
        k.ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        k.ctx.lineWidth = 4;
        k.ctx.lineCap = 'round';
        k.ctx.stroke();
        k.ctx.rotate(ang * 0.72 + 0.15);
        k.ctx.beginPath();
        k.ctx.moveTo(-10, 0);
        k.ctx.lineTo(54, 4);
        k.ctx.strokeStyle = '#ffffff';
        k.ctx.lineWidth = 6;
        k.ctx.stroke();
        k.ctx.restore();

        // 2. Beat Card: Apple Music / Beatstar Midnight Neon Audio Waves & Equalizer
        const b = sizeCanvas(bc);
        const bg = b.ctx.createLinearGradient(0, 0, b.w, b.h);
        bg.addColorStop(0, '#1e1b4b');
        bg.addColorStop(0.5, '#312e81');
        bg.addColorStop(1, '#090b20');
        b.ctx.fillStyle = bg;
        b.ctx.fillRect(0, 0, b.w, b.h);

        const bglow = b.ctx.createRadialGradient(b.w * 0.5, b.h * 0.36, 12, b.w * 0.5, b.h * 0.36, b.w * 0.65);
        bglow.addColorStop(0, 'rgba(192, 132, 252, 0.36)');
        bglow.addColorStop(0.6, 'rgba(56, 189, 248, 0.14)');
        bglow.addColorStop(1, 'rgba(9, 11, 32, 0)');
        b.ctx.fillStyle = bglow;
        b.ctx.fillRect(0, 0, b.w, b.h);

        // Smooth layered neon sine soundwaves
        const waveCols = ['rgba(56, 189, 248, 0.75)', 'rgba(192, 132, 252, 0.72)', 'rgba(244, 114, 182, 0.55)'];
        for (let wIdx = 0; wIdx < 3; wIdx++) {
          b.ctx.beginPath();
          for (let x = 0; x <= b.w; x += 6) {
            const env = Math.sin((x / b.w) * Math.PI);
            const y = b.h * 0.38 + Math.sin(x * 0.024 + t * (2.8 + wIdx * 0.7) + wIdx * 1.4) * (26 + wIdx * 10) * env;
            if (x === 0) b.ctx.moveTo(x, y);
            else b.ctx.lineTo(x, y);
          }
          b.ctx.strokeStyle = waveCols[wIdx];
          b.ctx.lineWidth = 2.6 - wIdx * 0.4;
          b.ctx.stroke();
        }

        // Crisp minimalist vertical equalizer bars pulsing cleanly
        const bars = 13;
        const barW = 7;
        const gap = 8;
        const totalW = bars * barW + (bars - 1) * gap;
        const startX = (b.w - totalW) / 2;
        const baseY = b.h * 0.56;
        for (let i = 0; i < bars; i++) {
          const dist = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
          const bh = 16 + (0.25 + 0.75 * Math.abs(Math.sin(t * 4.2 + i * 0.65))) * (64 * (0.45 + 0.55 * dist));
          const x = startX + i * (barW + gap);
          const barGrad = b.ctx.createLinearGradient(0, baseY - bh, 0, baseY);
          barGrad.addColorStop(0, '#38bdf8');
          barGrad.addColorStop(0.55, '#a855f7');
          barGrad.addColorStop(1, 'rgba(236, 72, 153, 0.35)');
          b.ctx.fillStyle = barGrad;
          drawRoundedRect(b.ctx, x, baseY - bh, barW, bh, 3.5);
          b.ctx.fill();
        }
      }
      artRaf = requestAnimationFrame(drawFrame);
    }
    if (artRaf) cancelAnimationFrame(artRaf);
    artRaf = requestAnimationFrame(drawFrame);
  }

  window.addEventListener('resize', () => { if (A.active) resizeAnkleCanvas(); });

  initOpenSourceEnhancements();
  switchLobbyTab('hub');
  loadAnkleCheckin();
})();
