'use strict';

const api = require('../../utils/api');

const STAGES = [
  { id: 'early_wakeup', short: '轻柔适应', stage: '轻柔适应', desc: '低负荷唤醒 · 轻松上手' },
  { id: 'mid_endurance', short: '标准耐力', stage: '标准耐力', desc: '稳步提升 · 慢肌耐力' },
  { id: 'late_power', short: '进阶反应', stage: '进阶反应', desc: '高阶挑战 · 快肌反应' },
];

const MUSCLE_OPTIONS = [
  '足踝肌群 (小腿前侧)',
  '胫骨前肌 (小腿前侧)',
  '股四头肌 (大腿前侧)',
  '前臂屈腕肌群',
  '肩袖与三角肌',
  '手部抓握肌群',
  '腰背核心肌群',
];

Page({
  data: {
    stages: STAGES,
    muscleOptions: MUSCLE_OPTIONS,
    muscleIndex: 0,
    patientId: '',
    wxReady: false,
    wxCode: '',
    phoneBound: false,
    phoneMask: '',
    avatarUrl: '',
    nickName: '',
    realName: '',
    muscle: MUSCLE_OPTIONS[0],
    presetId: 'mid_endurance',
    stageLabel: '标准耐力',
    stageDesc: '稳步提升 · 慢肌耐力',
    agreedPrivacy: false, // 合规要求：默认不勾选
    habit: null,
    hasExisting: false,
  },

  onLoad() {
    const existing = api.getLocalProfile();
    if (existing) {
      const habit = api.getEffortHabit(existing);
      const mIdx = MUSCLE_OPTIONS.indexOf(existing.muscle);
      const st = STAGES.find((x) => x.id === existing.presetId) || STAGES[1];
      this.setData({
        habit,
        history: habit ? api.fitHistory(existing, habit).map(h => ({
          ...h, date: new Date(h.recordedAt).toLocaleDateString(),
          location: ['不分侧', '左侧', '右侧'][h.side || 0],
        })) : [],
        patientId: existing.id || '',
        avatarUrl: existing.avatarUrl || '',
        nickName: existing.nickName || '',
        realName: existing.name || '',
        muscle: existing.muscle || MUSCLE_OPTIONS[0],
        muscleIndex: mIdx >= 0 ? mIdx : 0,
        presetId: st.id,
        stageLabel: existing.stage || st.stage,
        stageDesc: st.desc,
        phoneBound: Boolean(existing.phoneMask),
        phoneMask: existing.phoneMask || '',
        hasExisting: true,
      });
    }

    // 静默获取微信登录凭证，建立微信身份联动
    wx.login({
      success: (res) => {
        if (res && res.code) {
          this.setData({ wxReady: true, wxCode: res.code });
        }
      },
    });
    this._loadDictionaries();
  },

  onShow() {
    this._loadDictionaries();
  },

  async _loadDictionaries() {
    const res = await api.fetchDictionaries();
    if (!res || !res.ok || !res.muscles || !res.stages) return;
    const muscles = res.muscles;
    const stages = res.stages;
    const curMuscle = this.data.muscle;
    const mIdx = muscles.indexOf(curMuscle);
    const curStage = stages.find((x) => x.id === this.data.presetId || x.presetId === this.data.presetId) || stages[0];
    this.setData({
      muscleOptions: muscles,
      muscleIndex: mIdx >= 0 ? mIdx : 0,
      muscle: mIdx >= 0 ? curMuscle : muscles[0],
      stages,
      presetId: curStage.presetId || curStage.id,
      stageLabel: curStage.stage || curStage.short,
      stageDesc: curStage.desc || '',
    });
  },

  onChooseAvatar(e) {
    const tempUrl = e && e.detail && e.detail.avatarUrl;
    if (!tempUrl) return;
    // 持久化到本地用户目录，避免临时头像路径重启后失效
    try {
      const fs = wx.getFileSystemManager();
      fs.saveFile({
        tempFilePath: tempUrl,
        success: (res) => this.setData({ avatarUrl: res.savedFilePath || tempUrl }),
        fail: () => this.setData({ avatarUrl: tempUrl }),
      });
    } catch (err) {
      this.setData({ avatarUrl: tempUrl });
    }
  },

  onNickInput(e) {
    const val = (e.detail && e.detail.value) || '';
    const patch = { nickName: val };
    if (!this.data.realName && val) patch.realName = val;
    this.setData(patch);
  },

  onGetPhoneNumber(e) {
    if (e && e.detail && e.detail.code) {
      this.setData({ phoneBound: true, phoneMask: '已授权微信手机号' });
      wx.showToast({ title: '微信手机号已联动', icon: 'success' });
    } else {
      wx.showToast({ title: '需企业认证小程序正式版支持', icon: 'none' });
    }
  },

  onNameInput(e) {
    this.setData({ realName: e.detail.value });
  },

  onMusclePick(e) {
    const idx = Number(e.detail.value || 0);
    const list = (this.data.muscleOptions && this.data.muscleOptions.length) ? this.data.muscleOptions : MUSCLE_OPTIONS;
    this.setData({ muscleIndex: idx, muscle: list[idx] || list[0] });
  },

  onSelectStage(e) {
    const { id, label, desc } = e.currentTarget.dataset;
    this.setData({ presetId: id, stageLabel: label, stageDesc: desc });
  },

  onToggleAgree() {
    this.setData({ agreedPrivacy: !this.data.agreedPrivacy });
  },

  onShowPrivacy() {
    wx.showModal({
      title: '用户隐私保护指引',
      content: '1. 本程序仅在您主动授权并填写后，收集您的微信头像、昵称、训练部位与肌电运动统计数据，用于提供个性化的趣味互动训练与负荷提醒。\n2. 首次发力自检的幅度与时间统计仅保存在本机，可随档案一并清除。\n3. 蓝牙权限仅用于连接您身边的表面肌电传感器，不会扫描或上传无关设备信息。',
      showCancel: false,
      confirmText: '我知道了',
    });
  },

  onShowDisclaimer() {
    wx.showModal({
      title: '使用安全须知',
      content: '本小程序及配套表面肌电传感器仅用于日常居家趣味运动互动与发力节奏辅助练习。运动过程中如感明显酸痛或不适，请立即停止并充分休息。',
      showCancel: false,
      confirmText: '我已了解',
    });
  },

  onSubmit() {
    if (this._submitting || this._leaving) return;
    if (!this.data.agreedPrivacy) {
      wx.showToast({ title: '请先阅读并勾选隐私保护指引', icon: 'none' });
      return;
    }
    const name = (this.data.realName || this.data.nickName || '').trim();
    if (!name) {
      wx.showToast({ title: '请填写姓名或微信昵称', icon: 'none' });
      return;
    }

    this._submitting = true;
    wx.showLoading({ title: '正在保存...' });
    wx.login({
      complete: async (loginRes) => {
        try {
          const existing = api.getLocalProfile();
          const res = await api.registerPatient({
            patientId: existing ? existing.id : undefined,
            wxCode: (loginRes && loginRes.code) || this.data.wxCode || '',
            avatarUrl: this.data.avatarUrl,
            nickName: this.data.nickName || name,
            realName: name,
            muscle: this.data.muscle || MUSCLE_OPTIONS[0],
            stage: '标准康复',
            presetId: 'mid_endurance',
            agreedPrivacy: true,
          });
          wx.hideLoading();
          if (!res.ok) {
            this._submitting = false;
            wx.showToast({ title: res.error || '保存失败', icon: 'none' });
            return;
          }
          if (this.data.phoneMask && res.patient) {
            api.setLocalProfile({ ...res.patient, phoneMask: this.data.phoneMask });
          }
          this._leaving = true;
          wx.showToast({
            title: res.fromServer ? `已同步档案 ${res.patient.id}` : '已保存本地档案',
            icon: 'success',
          });
          setTimeout(() => wx.navigateBack({ fail: () => { this._leaving = false; } }), 700);
        } catch (err) {
          wx.hideLoading();
          this._submitting = false;
          wx.showToast({ title: '保存异常，请重试', icon: 'none' });
        }
      },
    });
  },

  onGuestSkip() {
    if (this._leaving) return;
    this._leaving = true;
    wx.navigateBack({ fail: () => { this._leaving = false; } });
  },

  onLogout() {
    if (this._leaving) return;
    wx.showModal({
      title: '清除本地档案？',
      content: '本机发力习惯也会一并清除。清除后可使用游客模式或重新登记。',
      success: (res) => {
        if (res.confirm) {
          this._leaving = true;
          api.setLocalProfile(null);
          api.setPatientId('default');
          wx.showToast({ title: '已清除', icon: 'none' });
          setTimeout(() => wx.navigateBack({ fail: () => { this._leaving = false; } }), 500);
        }
      },
    });
  },
});
