'use strict';

const api = require('../../utils/api');

const PAGE_SIZE = 10;

const GAME_META = {
  ankle_keep: { name: '足踝训练 · 跟练', color: '#10b981' },
  ankle_beat: { name: '足踝训练 · 音游', color: '#38bdf8' },
  raiden: { name: '雷电战机', color: '#0071e3' },
  dino: { name: '快跑小恐龙', color: '#34c759' },
  runner: { name: '快跑小恐龙', color: '#34c759' },
  cruise: { name: '晴空热气球', color: '#ff9500' },
  inflate: { name: '活力投篮王', color: '#0d9488' },
  slice: { name: '极速切水果', color: '#ff3b30' },
};

function fmtLocal(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.replace('T', ' ').slice(5, 16);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtDur(sec) {
  const s = Number(sec || 0);
  if (s >= 60) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem ? `${m}分${rem}秒` : `${m}分钟`;
  }
  return `${s}秒`;
}

Page({
  data: {
    activeTab: 'summary',
    pickerIndex: 0,
    pickerIds: ['all', 'ankle_keep', 'ankle_beat'],
    pickerLabels: ['全部模式', '足踝训练 · 跟练', '足踝训练 · 音游'],
    // 1. 达标汇总（数据库分页，固定每页 10 条）
    pagedSummaryRows: [],
    sumPage: 1,
    sumTotalPages: 1,
    sumTotalRows: 0,
    // 2. 训练明细（数据库分页，固定每页 10 条）
    pagedSessions: [],
    sesPage: 1,
    sesTotalPages: 1,
    sesFilteredTotal: 0,
    sesAllTotal: 0,
    // 3. 安全红线（数据库分页，固定每页 10 条）
    pagedAlerts: [],
    altPage: 1,
    altTotalPages: 1,
    alertTotal: 0,
    summary: {
      count: 0,
      avgCompliance: 0,
      totalMinutes: 0,
      totalAlerts: 0,
    },
  },

  onShow() {
    this.loadData();
  },

  onSwitchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab && tab !== this.data.activeTab) {
      this.setData({ activeTab: tab });
    }
  },

  onPickerChange(e) {
    const idx = Number(e.detail.value || 0);
    this.setData({ pickerIndex: idx, sesPage: 1 });
    this._fetchSessionsPage(1, this.data.pickerIds[idx] || 'all');
  },

  async onPageNav(e) {
    const { target, dir } = e.currentTarget.dataset;
    const delta = Number(dir || 0);
    if (!delta) return;
    if (target === 'summary') {
      const next = this.data.sumPage + delta;
      if (next < 1 || next > this.data.sumTotalPages) return;
      await this._fetchSummaryPage(next);
    } else if (target === 'sessions') {
      const next = this.data.sesPage + delta;
      if (next < 1 || next > this.data.sesTotalPages) return;
      const mode = this.data.pickerIds[this.data.pickerIndex] || 'all';
      await this._fetchSessionsPage(next, mode);
    } else if (target === 'alerts') {
      const next = this.data.altPage + delta;
      if (next < 1 || next > this.data.altTotalPages) return;
      await this._fetchAlertsPage(next);
    }
    try { wx.pageScrollTo({ scrollTop: 0, duration: 160 }); } catch (err) {}
  },

  async _fetchSummaryPage(page = 1) {
    const sumRes = await api.fetchComplianceSummary({ page, pageSize: PAGE_SIZE });
    const srvSum = (sumRes && sumRes.summary) || {
      totalSessions: 0,
      avgCompliance: 0,
      totalDurationSec: 0,
      totalAlerts: 0,
      rows: [],
      totalRows: 0,
      page: 1,
      totalPages: 1,
    };
    const rows = (srvSum.rows || []).map((r) => {
      const meta = GAME_META[r.gameMode] || { name: r.gameName || r.gameMode, color: '#0071e3' };
      const rate = Number(r.avgCompliance || 0);
      return {
        ...r,
        gameName: meta.name,
        modeColor: meta.color,
        rateClass: rate >= 80 ? 'rate-high' : (rate >= 60 ? 'rate-mid' : 'rate-low'),
        durText: fmtDur(r.totalDurationSec),
      };
    });
    this.setData({
      pagedSummaryRows: rows,
      sumPage: Number(srvSum.page || page),
      sumTotalPages: Number(srvSum.totalPages || 1),
      sumTotalRows: Number(srvSum.totalRows !== undefined ? srvSum.totalRows : rows.length),
      sesAllTotal: Number(srvSum.totalSessions || 0),
      summary: {
        count: Number(srvSum.totalSessions || 0),
        avgCompliance: Number(srvSum.avgCompliance || 0),
        totalMinutes: srvSum.totalDurationSec ? Math.max(1, Math.round(srvSum.totalDurationSec / 60)) : 0,
        totalAlerts: Number(srvSum.totalAlerts || 0),
      },
    });
  },

  async _fetchSessionsPage(page = 1, gameMode = 'all') {
    const sesRes = await api.fetchSessions({ page, pageSize: PAGE_SIZE, gameMode });
    const raw = (sesRes && sesRes.sessions) || [];
    const mapped = raw.map((s) => {
      const meta = GAME_META[s.gameMode] || { name: s.gameMode || '训练', color: '#0071e3' };
      const overRed = Number(s.maxRmsMv || 0) >= Number(s.dangerThresholdMv || 260);
      const footTxt = s.foot === 'right' ? '右脚' : (s.foot === 'left' ? '左脚' : '');
      const actTxt = s.action === 'dorsi' ? '勾脚' : (s.action === 'both' ? '往复' : (s.action === 'plantar' ? '下压' : ''));
      const tagParts = [footTxt, actTxt].filter(Boolean);
      const footTag = tagParts.length ? `（${tagParts.join('·')}）` : '';
      return {
        ...s,
        gameName: `${meta.name}${footTag}`,
        modeColor: meta.color,
        timeText: fmtLocal(s.createdAt),
        overRed,
        alertText: s.alertCount > 0 ? `超限 ${s.alertCount} 次` : '零超限',
      };
    });
    this.setData({
      pagedSessions: mapped,
      sesPage: Number(sesRes.page || page),
      sesTotalPages: Number(sesRes.totalPages || 1),
      sesFilteredTotal: Number(sesRes.total || 0),
      ...(gameMode === 'all' ? { sesAllTotal: Number(sesRes.total || 0) } : {}),
    });
  },

  async _fetchAlertsPage(page = 1) {
    const altRes = await api.fetchAlerts({ page, pageSize: PAGE_SIZE });
    const mapped = ((altRes && altRes.alerts) || []).map((a) => ({
      ...a,
      timeText: fmtLocal(a.createdAt),
      statusText: a.acknowledged ? '已确认' : '已同步',
    }));
    this.setData({
      pagedAlerts: mapped,
      altPage: Number(altRes.page || page),
      altTotalPages: Number(altRes.totalPages || 1),
      alertTotal: Number(altRes.total || 0),
    });
  },

  async loadData() {
    const mode = this.data.pickerIds[this.data.pickerIndex] || 'all';
    await Promise.all([
      this._fetchSummaryPage(this.data.sumPage),
      this._fetchSessionsPage(this.data.sesPage, mode),
      this._fetchAlertsPage(this.data.altPage),
    ]);
  },
});
