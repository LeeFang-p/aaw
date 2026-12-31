'use strict';

(function () {
  // 自动兼容根路径 `/` 与反代子路径 `/aawLab/`
  const BASE_PATH = window.location.pathname.replace(/\/index\.html$/, '').replace(/\/+$/, '');
  const _origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      input = BASE_PATH + input;
    }
    return _origFetch(input, init);
  };

  const { createApp, ref, reactive, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;
  const { ElMessage } = ElementPlus;

  const ACTION_MAP = {
    plantar: '脚尖下压',
    dorsi: '向上勾脚',
    both: '上下往复',
  };

  function actionLabel(act) {
    return ACTION_MAP[act] || '脚尖下压';
  }

  const GAME_MAP = {
    ankle_keep: { name: '足踝训练 · 锻炼模式', tag: 'success' },
    ankle_beat: { name: '足踝训练 · 节奏模式', tag: 'primary' },
    raiden: { name: '雷电战机', tag: 'primary' },
    dino: { name: '快跑小恐龙', tag: 'success' },
    cruise: { name: '晴空热气球', tag: 'warning' },
    inflate: { name: '活力投篮王', tag: 'info' },
    slice: { name: '极速切水果', tag: 'danger' },
    runner: { name: '快跑小恐龙', tag: 'success' },
  };

  const MENU_TITLES = {
    overview: '数据总览',
    recovery: '个人恢复效果',
    patients: '训练用户档案',
    sessions: '训练记录明细',
    alerts: '安全红线告警',
    config: '训练与打卡参数',
    'game-config': '游戏与难度参数',
    dictionaries: '基础字典维护',
    'admin-users': '系统账号管理',
  };

  const MENU_GROUPS = {
    overview: '训练数据中心',
    recovery: '训练数据中心',
    sessions: '训练数据中心',
    patients: '用户管理',
    alerts: '用户管理',
    config: '方案与系统管理',
    'game-config': '方案与系统管理',
    dictionaries: '方案与系统管理',
    'admin-users': '方案与系统管理',
  };

  const TOKEN_KEY = 'aaw_admin_token';

  const app = createApp({
    template: '#admin-template',
    setup() {
      // ---- Auth & Admin Users ----
      const authChecked = ref(false);
      const authUser = ref(null);
      const authToken = ref(localStorage.getItem(TOKEN_KEY) || '');
      const loginForm = reactive({ username: 'admin', password: '' });
      const loginLoading = ref(false);
      const loginError = ref('');

      const adminUsers = ref([]);
      const adminUserDialogVisible = ref(false);
      const adminUserSaving = ref(false);
      const adminUserForm = reactive({ id: '', username: '', displayName: '', role: 'operator', password: '', isDefault: false });
      const pwdDialogVisible = ref(false);
      const pwdSaving = ref(false);
      const pwdForm = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' });

      function authHeaders(extra = {}) {
        const h = { ...extra };
        if (authToken.value) h.Authorization = `Bearer ${authToken.value}`;
        return h;
      }

      async function checkAuth() {
        if (!authToken.value) {
          authUser.value = null;
          authChecked.value = true;
          return false;
        }
        try {
          const res = await fetch('/api/auth/me', { headers: authHeaders() }).then((r) => r.json());
          if (res && res.ok && res.user) {
            authUser.value = res.user;
            authChecked.value = true;
            return true;
          }
        } catch (e) {}
        localStorage.removeItem(TOKEN_KEY);
        authToken.value = '';
        authUser.value = null;
        authChecked.value = true;
        return false;
      }

      async function submitLogin() {
        loginError.value = '';
        if (!loginForm.username.trim() || !loginForm.password) {
          loginError.value = '请输入账号和密码';
          return;
        }
        loginLoading.value = true;
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: loginForm.username.trim(), password: loginForm.password }),
          }).then((r) => r.json());
          if (!res.ok) {
            loginError.value = res.error || '登录失败';
            return;
          }
          authToken.value = res.token;
          localStorage.setItem(TOKEN_KEY, res.token);
          authUser.value = res.user;
          loginForm.password = '';
          ElMessage.success(`欢迎回来，${res.user.displayName || res.user.username}`);
          await Promise.all([refreshAll(), loadTargetConfig(), loadDictionaries(), loadAdminUsers()]);
        } catch (e) {
          loginError.value = '网络异常，请检查后端服务是否启动';
        } finally {
          loginLoading.value = false;
        }
      }

      async function logout() {
        try {
          await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
        } catch (e) {}
        localStorage.removeItem(TOKEN_KEY);
        authToken.value = '';
        authUser.value = null;
        ElMessage.info('已退出登录');
      }

      function onUserCommand(cmd) {
        if (cmd === 'logout') logout();
        else if (cmd === 'pwd') {
          pwdForm.oldPassword = '';
          pwdForm.newPassword = '';
          pwdForm.confirmPassword = '';
          pwdDialogVisible.value = true;
        }
      }

      async function submitChangePassword() {
        if (!pwdForm.oldPassword || !pwdForm.newPassword) return ElMessage.warning('请填写完整密码');
        if (pwdForm.newPassword.length < 6) return ElMessage.warning('新密码至少 6 位');
        if (pwdForm.newPassword !== pwdForm.confirmPassword) return ElMessage.warning('两次输入的新密码不一致');
        pwdSaving.value = true;
        try {
          const res = await fetch('/api/auth/change-password', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ oldPassword: pwdForm.oldPassword, newPassword: pwdForm.newPassword }),
          }).then((r) => r.json());
          if (!res.ok) return ElMessage.error(res.error || '修改失败');
          pwdDialogVisible.value = false;
          ElMessage.success('密码修改成功');
        } finally {
          pwdSaving.value = false;
        }
      }

      async function loadAdminUsers() {
        if (!authToken.value) return;
        const res = await fetch('/api/admin-users', { headers: authHeaders() }).then((r) => r.json());
        if (res && res.ok) adminUsers.value = res.users || [];
      }

      function openAdminUserDialog(row) {
        if (row) {
          Object.assign(adminUserForm, {
            id: row.id, username: row.username, displayName: row.displayName,
            role: row.role || 'operator', password: '', isDefault: Boolean(row.isDefault),
          });
        } else {
          Object.assign(adminUserForm, {
            id: '', username: '', displayName: '', role: 'operator', password: '', isDefault: false,
          });
        }
        adminUserDialogVisible.value = true;
      }

      async function submitAdminUser() {
        if (!adminUserForm.id && !adminUserForm.username.trim()) return ElMessage.warning('请输入登录账号');
        if (!adminUserForm.id && adminUserForm.password.length < 6) return ElMessage.warning('密码至少 6 位');
        adminUserSaving.value = true;
        try {
          const url = adminUserForm.id ? `/api/admin-users/${encodeURIComponent(adminUserForm.id)}` : '/api/admin-users';
          const method = adminUserForm.id ? 'PUT' : 'POST';
          const payload = {
            username: adminUserForm.username.trim(),
            displayName: adminUserForm.displayName.trim() || adminUserForm.username.trim(),
            role: adminUserForm.role,
          };
          if (adminUserForm.password) payload.password = adminUserForm.password;
          const res = await fetch(url, {
            method,
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload),
          }).then((r) => r.json());
          if (!res.ok) return ElMessage.error(res.error || '保存失败');
          adminUserDialogVisible.value = false;
          ElMessage.success(adminUserForm.id ? '账号已更新' : '管理员创建成功');
          await loadAdminUsers();
        } finally {
          adminUserSaving.value = false;
        }
      }

      async function toggleAdminUserEnabled(row, val) {
        const res = await fetch(`/api/admin-users/${encodeURIComponent(row.id)}`, {
          method: 'PUT',
          headers: authHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ enabled: Boolean(val) }),
        }).then((r) => r.json());
        if (!res.ok) return ElMessage.error(res.error || '操作失败');
        row.enabled = Boolean(val);
        ElMessage.success(val ? '已启用该账号' : '已停用该账号');
      }

      async function deleteAdminUser(row) {
        const res = await fetch(`/api/admin-users/${encodeURIComponent(row.id)}`, {
          method: 'DELETE',
          headers: authHeaders(),
        }).then((r) => r.json());
        if (!res.ok) return ElMessage.error(res.error || '删除失败');
        ElMessage.success('账号已删除');
        await loadAdminUsers();
      }

      function onSelectMenu(idx) {
        activeMenu.value = idx;
        if (idx === 'admin-users') loadAdminUsers();
      }

      const activeMenu = ref('overview');
      const guideDialogVisible = ref(false);
      function jumpFromGuide(menu) {
        guideDialogVisible.value = false;
        onSelectMenu(menu);
      }
      const isCollapse = ref(false);
      const loading = ref(false);
      const autoRefresh = ref(false);
      const lastSyncText = ref('--');
      let refreshTimer = null;

      // Data stores
      const metrics = reactive({
        patientCount: 0,
        totalSessions: 0,
        todaySessions: 0,
        avgCompliance: 0,
        unackAlerts: 0,
        totalAlerts: 0,
      });
      const dailyTrend = ref([]);
      const presets = ref([]);
      const patients = ref([]);
      const sessions = ref([]);
      const alerts = ref([]);

      // ---- 1. Patients Filters & Pagination ----
      const patientQuery = reactive({
        keyword: '',
        stage: 'all',
        alertFilter: 'all',
      });
      const patientPage = reactive({ current: 1, size: 20 });

      const stageOptions = computed(() => {
        const set = new Set();
        patients.value.forEach((p) => { if (p.stage) set.add(p.stage); });
        return Array.from(set);
      });

      const filteredPatients = computed(() => {
        const kw = patientQuery.keyword.trim().toLowerCase();
        return patients.value.filter((p) => {
          if (kw) {
            const hay = `${p.id || ''} ${p.name || ''} ${p.muscle || ''} ${p.stage || ''}`.toLowerCase();
            if (!hay.includes(kw)) return false;
          }
          if (patientQuery.stage !== 'all' && p.stage !== patientQuery.stage) return false;
          if (patientQuery.alertFilter === 'has_alert' && !(p.alertCount > 0)) return false;
          if (patientQuery.alertFilter === 'zero_alert' && p.alertCount > 0) return false;
          return true;
        });
      });

      const pagedPatients = computed(() => {
        const start = (patientPage.current - 1) * patientPage.size;
        return filteredPatients.value.slice(start, start + patientPage.size);
      });

      function resetPatientQuery() {
        patientQuery.keyword = '';
        patientQuery.stage = 'all';
        patientQuery.alertFilter = 'all';
        patientPage.current = 1;
      }

      // Create Patient Dialog
      const createDialogVisible = ref(false);
      const createSubmitting = ref(false);
      const createForm = reactive({
        id: '',
        name: '',
        muscle: '',
        presetId: 'mid_endurance',
      });

      function openCreateDialog() {
        createForm.id = '';
        createForm.name = '';
        createForm.muscle = '';
        createForm.presetId = 'mid_endurance';
        createDialogVisible.value = true;
      }

      async function submitCreatePatient() {
        if (!createForm.name.trim()) {
          ElMessage.warning('请填写患者姓名');
          return;
        }
        createSubmitting.value = true;
        try {
          const res = await fetch('/api/patients', {
            method: 'POST',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              id: createForm.id.trim(),
              name: createForm.name.trim(),
              muscle: createForm.muscle.trim() || '目标康复肌群',
              presetId: createForm.presetId,
            }),
          }).then((r) => r.json());
          if (!res.ok) {
            ElMessage.error(res.error || '新建失败');
            return;
          }
          ElMessage.success(`已新建患者档案 ${res.patient.id}`);
          createDialogVisible.value = false;
          await refreshAll();
        } catch (err) {
          ElMessage.error('网络请求失败');
        } finally {
          createSubmitting.value = false;
        }
      }

      const editPatientDialogVisible = ref(false);
      const editPatientSubmitting = ref(false);
      const editPatientForm = reactive({
        id: '',
        name: '',
        muscle: '',
        stage: '',
      });

      function openEditPatientDialog(row) {
        if (!row) return;
        editPatientForm.id = row.id;
        editPatientForm.name = row.name || '';
        editPatientForm.muscle = row.muscle || '';
        editPatientForm.stage = row.stage || '';
        editPatientDialogVisible.value = true;
      }

      async function submitEditPatient() {
        if (!editPatientForm.name.trim()) {
          ElMessage.warning('请填写患者姓名');
          return;
        }
        editPatientSubmitting.value = true;
        try {
          const res = await fetch(`/api/patients/${encodeURIComponent(editPatientForm.id)}`, {
            method: 'PUT',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              name: editPatientForm.name.trim(),
              muscle: editPatientForm.muscle.trim() || '足踝肌群',
              stage: editPatientForm.stage.trim(),
            }),
          }).then((r) => r.json());
          if (!res.ok) {
            ElMessage.error(res.error || '保存失败');
            return;
          }
          ElMessage.success(`已更新 ${res.patient.id} 的档案信息`);
          editPatientDialogVisible.value = false;
          await refreshAll();
        } catch (err) {
          ElMessage.error('网络请求失败');
        } finally {
          editPatientSubmitting.value = false;
        }
      }

      // ---- 2. Sessions Filters & Pagination ----
      const sessionQuery = reactive({
        patientId: 'all',
        gameMode: 'all',
        complianceLevel: 'all',
        source: 'all',
      });
      const sessionPage = reactive({ current: 1, size: 20 });
      const sessionTableRef = ref(null);
      const selectedSessions = ref([]);
      const exporting = ref(false);
      const exportProgressVisible = ref(false);
      const exportProgressPercent = ref(0);
      const exportProgressText = ref('正在准备导出数据...');

      function onSessionSelectionChange(rows) {
        selectedSessions.value = rows || [];
      }

      function clearSessionSelection() {
        if (sessionTableRef.value) sessionTableRef.value.clearSelection();
        selectedSessions.value = [];
      }

      const filteredSessions = computed(() => {
        return sessions.value.filter((s) => {
          if (sessionQuery.patientId !== 'all' && s.patientId !== sessionQuery.patientId) return false;
          if (sessionQuery.gameMode !== 'all') {
            const mode = s.gameMode === 'runner' ? 'dino' : s.gameMode;
            if (mode !== sessionQuery.gameMode) return false;
          }
          if (sessionQuery.source !== 'all' && s.source !== sessionQuery.source) return false;
          const rate = Number(s.complianceRate || 0);
          if (sessionQuery.complianceLevel === 'high' && rate < 80) return false;
          if (sessionQuery.complianceLevel === 'mid' && (rate < 60 || rate >= 80)) return false;
          if (sessionQuery.complianceLevel === 'low' && rate >= 60) return false;
          return true;
        });
      });

      const pagedSessions = computed(() => {
        const start = (sessionPage.current - 1) * sessionPage.size;
        return filteredSessions.value.slice(start, start + sessionPage.size);
      });

      function resetSessionQuery() {
        sessionQuery.patientId = 'all';
        sessionQuery.gameMode = 'all';
        sessionQuery.complianceLevel = 'all';
        sessionQuery.source = 'all';
        sessionPage.current = 1;
      }

      function jumpToPatientSessions(patientId) {
        sessionQuery.patientId = patientId;
        sessionPage.current = 1;
        activeMenu.value = 'sessions';
      }

      function getExportTargetRows() {
        return selectedSessions.value.length ? selectedSessions.value : filteredSessions.value;
      }

      function computeExportStats(rows) {
        const count = rows.length;
        const avgCompliance = count
          ? Math.round(rows.reduce((s, r) => s + Number(r.complianceRate || 0), 0) / count)
          : 0;
        const totalDuration = rows.reduce((s, r) => s + Number(r.durationSec || 0), 0);
        const maxPeak = rows.reduce((m, r) => Math.max(m, Number(r.maxRmsMv || 0)), 0);
        const totalAlerts = rows.reduce((s, r) => s + Number(r.alertCount || 0), 0);
        const modeCounts = {};
        rows.forEach((r) => {
          const name = gameLabel(r.gameMode);
          modeCounts[name] = (modeCounts[name] || 0) + 1;
        });
        return { count, avgCompliance, totalDuration, maxPeak: Math.round(maxPeak * 10) / 10, totalAlerts, modeCounts };
      }

      function localDateStamp() {
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
      }

      function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }

      function renderOffscreenChart(option, width, height) {
        const el = document.createElement('div');
        el.style.cssText = `position:fixed;left:-9999px;top:-9999px;width:${width}px;height:${height}px;pointer-events:none;`;
        document.body.appendChild(el);
        const chart = echarts.init(el, null, { renderer: 'canvas', width, height });
        chart.setOption({ animation: false, ...option });
        const dataUrl = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#ffffff' });
        chart.dispose();
        document.body.removeChild(el);
        return dataUrl;
      }

      function exportCsv() {
        const rows = getExportTargetRows();
        if (!rows.length) {
          ElMessage.warning('没有可导出的训练记录');
          return;
        }
        const st = computeExportStats(rows);
        const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const lines = [];
        lines.push('中南大学湘雅二医院 · 肌电康复训练统计报表');
        lines.push(`导出时间,${esc(formatTime(new Date().toISOString()))},导出范围,${esc(selectedSessions.value.length ? `已勾选 ${rows.length} 条` : `筛选结果 ${rows.length} 条`)}`);
        lines.push('');
        lines.push('【统计汇总】');
        lines.push('训练总次数,平均达标率(%),累计训练时长(s),最高峰值RMS(mV),超阈值告警总数');
        lines.push([st.count, st.avgCompliance, st.totalDuration, st.maxPeak, st.totalAlerts].join(','));
        lines.push('');
        lines.push('【模式分布统计】');
        lines.push('训练模式,次数,占比(%)');
        Object.entries(st.modeCounts).forEach(([name, cnt]) => {
          lines.push([esc(name), cnt, Math.round((cnt / st.count) * 100)].join(','));
        });
        lines.push('');
        lines.push('【训练明细记录】');
        lines.push('训练时间,患者编号,患者姓名,训练模式,得分,达标率(%),时长(s),平均RMS(mV),峰值RMS(mV),安全红线(mV),告警次数,数据来源');
        rows.forEach((s) => {
          lines.push([
            esc(formatTime(s.createdAt)),
            esc(s.patientId || 'default'),
            esc(s.patientName || ''),
            esc(s.gameMode === 'ankle_keep' || s.gameMode === 'ankle_beat'
              ? `${gameLabel(s.gameMode)}（${s.foot === 'right' ? '右脚' : '左脚'}·${actionLabel(s.action)}）`
              : gameLabel(s.gameMode)),
            s.score ?? 0,
            s.complianceRate ?? 0,
            s.durationSec ?? 0,
            s.avgRmsMv ?? 0,
            s.maxRmsMv ?? 0,
            s.dangerThresholdMv ?? 0,
            s.alertCount ?? 0,
            esc(s.source === 'ble' ? 'BLE' : '模拟'),
          ].join(','));
        });

        const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        const stamp = localDateStamp();
        downloadBlob(blob, `湘雅二医院-肌电康复明细-${stamp}.csv`);
        ElMessage.success(`已导出 ${rows.length} 条记录的 CSV（含汇总统计）`);
      }

      async function exportExcelWithCharts() {
        const rows = getExportTargetRows();
        if (!rows.length) {
          ElMessage.warning('没有可导出的训练记录');
          return;
        }
        if (typeof ExcelJS === 'undefined') {
          ElMessage.error('报表导出组件未加载，请刷新页面重试');
          return;
        }
        exporting.value = true;
        exportProgressVisible.value = true;
        exportProgressPercent.value = 5;
        exportProgressText.value = '正在生成总体趋势图表...';
        const yieldUi = () => new Promise((r) => setTimeout(r, 16));
        try {
          await yieldUi();
          const st = computeExportStats(rows);
          const ordered = [...rows].reverse(); // chronological order for trend chart

          // 1. Render Trend Chart (Compliance % + Peak RMS mV)
          const trendBase64 = renderOffscreenChart({
            title: { text: '训练达标率与肌电峰值趋势', left: 16, top: 10, textStyle: { fontSize: 14, color: '#1d1d1f' } },
            legend: { data: ['达标率(%)', '峰值RMS(mV)'], right: 16, top: 10 },
            grid: { left: 48, right: 56, top: 52, bottom: 44 },
            xAxis: {
              type: 'category',
              data: ordered.map((r, i) => `${i + 1}. ${(r.createdAt || '').slice(5, 16).replace('T', ' ')}`),
              axisLabel: { color: '#6e6e73', fontSize: 10, rotate: ordered.length > 6 ? 20 : 0 },
              axisLine: { lineStyle: { color: '#e5e5ea' } },
            },
            yAxis: [
              { type: 'value', name: '达标率%', min: 0, max: 100, splitLine: { lineStyle: { color: '#f0f0f3', type: 'dashed' } } },
              { type: 'value', name: '峰值mV', min: 0, splitLine: { show: false } },
            ],
            series: [
              {
                name: '达标率(%)',
                type: 'bar',
                barMaxWidth: 24,
                itemStyle: { color: '#0071e3', borderRadius: [6, 6, 0, 0] },
                data: ordered.map((r) => Number(r.complianceRate || 0)),
              },
              {
                name: '峰值RMS(mV)',
                type: 'line',
                yAxisIndex: 1,
                smooth: 0.3,
                symbolSize: 7,
                itemStyle: { color: '#ff3b30' },
                lineStyle: { width: 2.5, color: '#ff3b30' },
                data: ordered.map((r) => Number(r.maxRmsMv || 0)),
              },
            ],
          }, 640, 320);

          // 2. Render Mode Distribution Donut Chart
          const pieData = Object.entries(st.modeCounts).map(([name, value]) => ({ name, value }));
          const modeBase64 = renderOffscreenChart({
            color: ['#0071e3', '#34c759', '#ff9500', '#af52de', '#ff3b30'],
            title: { text: '训练模式分布占比', left: 'center', top: 10, textStyle: { fontSize: 14, color: '#1d1d1f' } },
            legend: { bottom: 8, icon: 'circle', itemWidth: 8, itemHeight: 8 },
            series: [
              {
                type: 'pie',
                radius: ['42%', '66%'],
                center: ['50%', '50%'],
                label: { formatter: '{b}\n{c}次 ({d}%)', fontSize: 11, color: '#1d1d1f' },
                data: pieData,
              },
            ],
          }, 440, 320);

          // Helper: Wide High-DPI Apple-Health sEMG Envelope Curve Chart for Single-Session Sheet
          const renderEnvelopeCurvePng = (s) => {
            const curve = (s.envelopeCurve && s.envelopeCurve.length)
              ? s.envelopeCurve
              : [s.avgRmsMv || 0, s.maxRmsMv || 0, s.avgRmsMv || 0];
            const totalDur = Math.max(curve.length, Number(s.durationSec || curve.length));
            const xData = curve.map((_, i) => `${Math.max(1, Math.round(((i + 1) / curve.length) * totalDur))}s`);
            const targetMin = Number(s.rangeMinMv || s.targetMinMv || 70);
            const dangerLine = Number(s.dangerThresholdMv || 260);
            const targetMax = Number(s.rangeMaxMv > targetMin ? s.rangeMaxMv : dangerLine);
            const maxVal = Math.ceil(Math.max(dangerLine * 1.2, ...curve, 120));
            return renderOffscreenChart({
              backgroundColor: '#ffffff',
              title: {
                text: `${s.patientName || s.patientId} · ${gameLabel(s.gameMode)}${(s.gameMode === 'ankle_keep' || s.gameMode === 'ankle_beat') ? (' · ' + actionLabel(s.action)) : ''} · 肌电包络曲线`,
                subtext: `采集时间 ${formatTime(s.createdAt)}    |    峰值 ${s.maxRmsMv ?? 0} mV    |    均值 ${s.avgRmsMv ?? 0} mV    |    安全红线 ${dangerLine} mV`,
                left: 18,
                top: 12,
                itemGap: 5,
                textStyle: { fontSize: 14, fontWeight: 600, color: '#1e293b' },
                subtextStyle: { fontSize: 11.5, color: '#64748b' },
              },
              grid: { left: 52, right: 24, top: 68, bottom: 32 },
              xAxis: {
                type: 'category',
                data: xData,
                boundaryGap: false,
                axisLine: { lineStyle: { color: '#cbd5e1' } },
                axisTick: { show: false },
                axisLabel: { color: '#64748b', fontSize: 11 },
              },
              yAxis: {
                type: 'value',
                name: 'mV',
                nameTextStyle: { color: '#64748b', fontSize: 11 },
                max: maxVal,
                splitNumber: 4,
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: { color: '#64748b', fontSize: 11 },
                splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } },
              },
              series: [
                {
                  type: 'line',
                  smooth: 0.35,
                  showSymbol: curve.length <= 20,
                  symbol: 'circle',
                  symbolSize: 6,
                  data: curve,
                  lineStyle: { width: 2.6, color: '#0071e3' },
                  itemStyle: {
                    color: (p) => (Number(p.value) >= dangerLine ? '#dc2626' : '#0071e3'),
                    borderColor: '#ffffff',
                    borderWidth: 1.5,
                  },
                  areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: 'rgba(0, 113, 227, 0.22)' },
                      { offset: 1, color: 'rgba(0, 113, 227, 0.02)' },
                    ]),
                  },
                  markArea: {
                    silent: true,
                    itemStyle: { color: 'rgba(34, 197, 94, 0.09)' },
                    data: [[{ yAxis: targetMin }, { yAxis: targetMax }]],
                  },
                  markLine: {
                    silent: true,
                    symbol: 'none',
                    label: { fontSize: 11, distance: 4 },
                    data: [
                      { yAxis: dangerLine, lineStyle: { color: '#ef4444', type: 'dashed', width: 1.5 }, label: { formatter: `安全红线 ${dangerLine} mV`, color: '#dc2626', position: 'insideEndTop' } },
                      { yAxis: targetMin, lineStyle: { color: '#22c55e', type: 'dotted', width: 1.3 }, label: { formatter: `合格下限 ${targetMin} mV`, color: '#15803d', position: 'insideEndBottom' } },
                      ...(targetMax < dangerLine ? [{ yAxis: targetMax, lineStyle: { color: '#22c55e', type: 'dotted', width: 1.3 }, label: { formatter: `合格上限 ${targetMax} mV`, color: '#15803d', position: 'insideEndTop' } }] : []),
                    ],
                  },
                },
              ],
            }, 820, 310);
          };

          // 3. Build Mainstream Clinical Excel Workbook (Each Sheet = Patient + Training Time!)
          const wb = new ExcelJS.Workbook();
          wb.creator = '中南大学湘雅二医院肌电康复管理系统';
          wb.created = new Date();

          const borderLight = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
          const fillBanner = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
          const fillSubHeader = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEBF1F6' } };
          const fillTblHeader = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
          const fillWhite = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
          const fillZebra = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
          const fillGreenSoft = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
          const fillRedSoft = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF2F2' } };

          const usedSheetNames = new Set();
          const sanitizeSheetName = (raw) => {
            const clean = String(raw || '训练报告').replace(/[\\/*?:[\]]/g, '').trim().slice(0, 27) || '训练报告';
            let candidate = clean;
            let n = 2;
            while (usedSheetNames.has(candidate)) {
              candidate = `${clean.slice(0, 24)}_${n++}`;
            }
            usedSheetNames.add(candidate);
            return candidate;
          };

          const fmtSheetStamp = (iso) => {
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return '时间未知';
            const p = (v) => String(v).padStart(2, '0');
            return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}时${p(d.getMinutes())}分`;
          };

          exportProgressPercent.value = 18;
          exportProgressText.value = '正在写入汇总总览表...';
          await yieldUi();

          // Sheet 1 (when > 1 session): Overview Summary Table + Trend Charts
          if (rows.length > 1) {
            const wsSum = wb.addWorksheet(sanitizeSheetName('汇总总览'), {
              views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }],
            });
            wsSum.columns = [
              { width: 20 }, { width: 11 }, { width: 13 }, { width: 14 }, { width: 10 },
              { width: 12 }, { width: 10 }, { width: 14 }, { width: 14 }, { width: 13 },
              { width: 10 }, { width: 10 },
            ];
            wsSum.mergeCells('A1:L1');
            const stTitle = wsSum.getCell('A1');
            stTitle.value = '中南大学湘雅二医院 · 肌电康复训练汇总总览';
            stTitle.font = { name: 'Microsoft YaHei', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
            stTitle.fill = fillBanner;
            stTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            wsSum.getRow(1).height = 34;

            wsSum.mergeCells('A2:L2');
            const stSub = wsSum.getCell('A2');
            stSub.value = `导出时间：${formatTime(new Date().toISOString())}    |    共 ${rows.length} 条记录（后续按「患者+训练时间」分表展示单次曲线）`;
            stSub.font = { name: 'Microsoft YaHei', size: 10, color: { argb: 'FFCBD5E1' } };
            stSub.fill = fillBanner;
            stSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            wsSum.getRow(2).height = 22;

            wsSum.getRow(3).height = 10;
            const sumHeaders = ['训练时间', '患者编号', '患者姓名', '训练模式', '得分', '达标率(%)', '时长(s)', '平均RMS(mV)', '峰值RMS(mV)', '安全红线(mV)', '告警次数', '数据来源'];
            const hRow = wsSum.getRow(4);
            hRow.height = 28;
            sumHeaders.forEach((h, i) => {
              const c = hRow.getCell(i + 1);
              c.value = h;
              c.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
              c.fill = fillTblHeader;
              c.alignment = { vertical: 'middle', horizontal: 'center' };
              c.border = borderLight;
            });
            wsSum.autoFilter = 'A4:L4';

            rows.forEach((s, idx) => {
              const r = wsSum.getRow(5 + idx);
              r.height = 24;
              const vals = [
                formatTime(s.createdAt), s.patientId || 'default', s.patientName || '',
                (s.gameMode === 'ankle_keep' || s.gameMode === 'ankle_beat')
                  ? `${gameLabel(s.gameMode)}（${s.foot === 'right' ? '右脚' : '左脚'}·${actionLabel(s.action)}）`
                  : gameLabel(s.gameMode),
                s.score ?? 0, s.complianceRate ?? 0, s.durationSec ?? 0, s.avgRmsMv ?? 0,
                s.maxRmsMv ?? 0, s.dangerThresholdMv ?? 0, s.alertCount ?? 0, s.source === 'ble' ? 'BLE' : '模拟',
              ];
              vals.forEach((v, ci) => {
                const c = r.getCell(ci + 1);
                c.value = ci === 0 ? String(v) : v;
                if (ci === 0) c.numFmt = '@';
                c.font = { name: 'Microsoft YaHei', size: 10, color: { argb: 'FF1E293B' } };
                c.fill = idx % 2 === 1 ? fillZebra : fillWhite;
                c.alignment = { vertical: 'middle', horizontal: ci >= 4 && ci <= 10 ? 'right' : 'center' };
                c.border = borderLight;
              });
              if (Number(s.complianceRate) >= 80) {
                r.getCell(6).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF15803D' } };
                r.getCell(6).fill = fillGreenSoft;
              }
              if (Number(s.maxRmsMv) >= Number(s.dangerThresholdMv)) {
                r.getCell(9).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFDC2626' } };
                r.getCell(9).fill = fillRedSoft;
              }
              if (Number(s.alertCount) > 0) {
                r.getCell(11).font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFDC2626' } };
                r.getCell(11).fill = fillRedSoft;
              }
            });

            const chartStartRow = 5 + rows.length + 2;
            const trendImgId = wb.addImage({ base64: trendBase64, extension: 'png' });
            wsSum.addImage(trendImgId, { tl: { col: 0, row: chartStartRow }, ext: { width: 600, height: 300 } });
            const modeImgId = wb.addImage({ base64: modeBase64, extension: 'png' });
            wsSum.addImage(modeImgId, { tl: { col: 7, row: chartStartRow }, ext: { width: 410, height: 300 } });
          }

          // Dedicated Sheet per Session: 「患者姓名_YYYY-MM-DD HH时mm分」 (up to 25 sessions)
          const sessionSheets = rows.slice(0, 25);
          for (let sIdx = 0; sIdx < sessionSheets.length; sIdx++) {
            const s = sessionSheets[sIdx];
            const pName = s.patientName || s.patientId || '患者';
            exportProgressPercent.value = Math.min(88, 20 + Math.round(((sIdx + 1) / Math.max(1, sessionSheets.length)) * 68));
            exportProgressText.value = `正在生成单次曲线表 (${sIdx + 1}/${sessionSheets.length})：${pName}`;
            await yieldUi();
            const sheetName = sanitizeSheetName(`${pName}_${fmtSheetStamp(s.createdAt)}`);
            const ws = wb.addWorksheet(sheetName, { views: [{ showGridLines: false }] });
            ws.columns = Array.from({ length: 10 }, () => ({ width: 13 }));

            // Top Deep Navy Clinical Header Banner (Rows 1-2)
            ws.mergeCells('A1:J1');
            const t1 = ws.getCell('A1');
            t1.value = `中南大学湘雅二医院 · ${pName}（${s.patientId || 'default'}）单次肌电康复报告`;
            t1.font = { name: 'Microsoft YaHei', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
            t1.fill = fillBanner;
            t1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            ws.getRow(1).height = 34;

            ws.mergeCells('A2:J2');
            const t2 = ws.getCell('A2');
            t2.value = `训练时间：${formatTime(s.createdAt)}    |    训练模式：${gameLabel(s.gameMode)}    |    数据来源：${s.source === 'ble' ? 'AAW BLE 实时采集' : '模拟信号'}`;
            t2.font = { name: 'Microsoft YaHei', size: 10, color: { argb: 'FFCBD5E1' } };
            t2.fill = fillBanner;
            t2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            ws.getRow(2).height = 22;

            ws.getRow(3).height = 10;

            // Structured KPI Block (Row 4 = Cool Slate Header, Row 5 = Crisp White Value)
            const kpis = [
              { k: '本局得分', v: `${s.score ?? 0} 分`, color: 'FF1E293B', bg: fillWhite },
              { k: '目标达标率', v: `${s.complianceRate ?? 0}%`, color: Number(s.complianceRate) >= 80 ? 'FF15803D' : 'FFB45309', bg: Number(s.complianceRate) >= 80 ? fillGreenSoft : fillWhite },
              { k: '训练时长', v: `${s.durationSec ?? 0} 秒`, color: 'FF1E293B', bg: fillWhite },
              { k: '峰值 / 均值 RMS', v: `${s.maxRmsMv ?? 0} / ${s.avgRmsMv ?? 0} mV`, color: Number(s.maxRmsMv) >= Number(s.dangerThresholdMv) ? 'FFDC2626' : 'FF0071E3', bg: Number(s.maxRmsMv) >= Number(s.dangerThresholdMv) ? fillRedSoft : fillWhite },
              { k: '安全红线 / 告警', v: `${s.dangerThresholdMv ?? 260} mV (${s.alertCount ?? 0}次)`, color: Number(s.alertCount) > 0 ? 'FFDC2626' : 'FF15803D', bg: Number(s.alertCount) > 0 ? fillRedSoft : fillGreenSoft },
            ];
            ws.getRow(4).height = 24;
            ws.getRow(5).height = 30;
            kpis.forEach((item, i) => {
              const c1 = i * 2 + 1;
              const c2 = c1 + 1;
              ws.mergeCells(4, c1, 4, c2);
              ws.mergeCells(5, c1, 5, c2);
              const hc = ws.getCell(4, c1);
              hc.value = item.k;
              hc.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF334155' } };
              hc.fill = fillSubHeader;
              hc.alignment = { vertical: 'middle', horizontal: 'center' };
              hc.border = borderLight;

              const vc = ws.getCell(5, c1);
              vc.value = item.v;
              vc.font = { name: 'Microsoft YaHei', size: 11.5, bold: true, color: { argb: item.color } };
              vc.fill = item.bg;
              vc.alignment = { vertical: 'middle', horizontal: 'center' };
              vc.border = borderLight;
            });

            // Section 1 Banner: sEMG Envelope Curve Playback
            ws.getRow(6).height = 10;
            ws.mergeCells('A7:J7');
            const sec1 = ws.getCell('A7');
            sec1.value = '一、肌电包络曲线回放图 (RMS Envelope)';
            sec1.font = { name: 'Microsoft YaHei', size: 11, bold: true, color: { argb: 'FF1E293B' } };
            sec1.fill = fillSubHeader;
            sec1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            sec1.border = borderLight;
            ws.getRow(7).height = 26;

            const png = renderEnvelopeCurvePng(s);
            const imgId = wb.addImage({ base64: png, extension: 'png' });
            ws.addImage(imgId, { tl: { col: 0, row: 7.4 }, ext: { width: 820, height: 310 } });

            // Section 2 Banner: Envelope Curve Sampling Data Table
            const tblTitleRow = 24;
            ws.mergeCells(tblTitleRow, 1, tblTitleRow, 10);
            const sec2 = ws.getCell(tblTitleRow, 1);
            sec2.value = '二、采样点肌电包络数据明细';
            sec2.font = { name: 'Microsoft YaHei', size: 11, bold: true, color: { argb: 'FF1E293B' } };
            sec2.fill = fillSubHeader;
            sec2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            sec2.border = borderLight;
            ws.getRow(tblTitleRow).height = 26;

            const hdrRowIdx = tblTitleRow + 1;
            const hdrRow = ws.getRow(hdrRowIdx);
            hdrRow.height = 26;
            const sCols = [
              { title: '采样序号', c1: 1, c2: 2 },
              { title: '时间点', c1: 3, c2: 4 },
              { title: '实测 RMS (mV)', c1: 5, c2: 6 },
              { title: '安全红线 (mV)', c1: 7, c2: 8 },
              { title: '区间状态判定', c1: 9, c2: 10 },
            ];
            sCols.forEach((col) => {
              ws.mergeCells(hdrRowIdx, col.c1, hdrRowIdx, col.c2);
              const cell = ws.getCell(hdrRowIdx, col.c1);
              cell.value = col.title;
              cell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
              cell.fill = fillTblHeader;
              cell.alignment = { vertical: 'middle', horizontal: 'center' };
              cell.border = borderLight;
            });

            const curvePts = (s.envelopeCurve && s.envelopeCurve.length)
              ? s.envelopeCurve
              : [s.avgRmsMv || 0, s.maxRmsMv || 0, s.avgRmsMv || 0];
            const tMin = Number(s.rangeMinMv || s.targetMinMv || 70);
            const dLine = Number(s.dangerThresholdMv || 260);
            const tMax = Number(s.rangeMaxMv > tMin ? s.rangeMaxMv : dLine);
            const totalDur = Math.max(curvePts.length, Number(s.durationSec || curvePts.length));
            curvePts.forEach((val, idx) => {
              const rIdx = hdrRowIdx + 1 + idx;
              const r = ws.getRow(rIdx);
              r.height = 22;
              const numVal = Number(val || 0);
              const tSec = Math.max(1, Math.round(((idx + 1) / curvePts.length) * totalDur));
              const status = numVal >= dLine ? '超安全红线' : (numVal > tMax ? '高于合格上限' : (numVal >= tMin ? '合格区间' : '放松静息区'));
              const rowFill = idx % 2 === 1 ? fillZebra : fillWhite;
              const rowVals = [idx + 1, `${tSec}s`, numVal, dLine, status];
              sCols.forEach((col, ci) => {
                ws.mergeCells(rIdx, col.c1, rIdx, col.c2);
                const cell = ws.getCell(rIdx, col.c1);
                cell.value = rowVals[ci];
                cell.font = { name: 'Microsoft YaHei', size: 10, color: { argb: 'FF1E293B' } };
                cell.fill = rowFill;
                cell.alignment = { vertical: 'middle', horizontal: 'center' };
                cell.border = borderLight;
              });
              const stCell = ws.getCell(rIdx, 9);
              if (numVal >= dLine) {
                stCell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FFDC2626' } };
                stCell.fill = fillRedSoft;
              } else if (numVal >= tMin) {
                stCell.font = { name: 'Microsoft YaHei', size: 10, bold: true, color: { argb: 'FF15803D' } };
                stCell.fill = fillGreenSoft;
              }
            });
          }

          exportProgressPercent.value = 94;
          exportProgressText.value = '正在打包生成 .xlsx 文件...';
          await yieldUi();
          const buffer = await wb.xlsx.writeBuffer();
          exportProgressPercent.value = 100;
          exportProgressText.value = '导出完成，正在下载...';
          await yieldUi();
          const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          const stamp = localDateStamp();
          downloadBlob(blob, `湘雅二医院-单次肌电康复报告-${stamp}.xlsx`);
          ElMessage.success(`已按「患者+训练时间」导出 ${sessionSheets.length} 个独立 Sheet (.xlsx)`);
        } catch (err) {
          console.error(err);
          ElMessage.error('导出图表报表失败：' + (err.message || '未知错误'));
        } finally {
          exporting.value = false;
          setTimeout(() => { exportProgressVisible.value = false; }, 350);
        }
      }

      // Curve Drawer
      const curveDrawerVisible = ref(false);
      const selectedSession = ref(null);
      const curveChartRef = ref(null);
      let curveChartInstance = null;

      function openCurveDrawer(row, column) {
        if (column && column.type === 'selection') return;
        selectedSession.value = row;
        curveDrawerVisible.value = true;
        nextTick(() => {
          setTimeout(() => renderCurveChart(row), 80);
        });
      }

      function renderCurveChart(s) {
        if (!curveChartRef.value || !s) return;
        if (curveChartInstance) {
          curveChartInstance.dispose();
          curveChartInstance = null;
        }
        curveChartInstance = echarts.init(curveChartRef.value);
        const curve = (s.envelopeCurve && s.envelopeCurve.length)
          ? s.envelopeCurve
          : [s.avgRmsMv || 0, s.maxRmsMv || 0, s.avgRmsMv || 0];
        const totalDur = Math.max(curve.length, Number(s.durationSec || curve.length));
        const xData = curve.map((_, idx) => `${Math.max(1, Math.round(((idx + 1) / curve.length) * totalDur))}s`);
        const targetMin = Number(s.rangeMinMv || s.targetMinMv || 70);
        const dangerLine = Number(s.dangerThresholdMv || 260);
        const targetMax = Number(s.rangeMaxMv > targetMin ? s.rangeMaxMv : dangerLine);
        const maxVal = Math.ceil(Math.max(dangerLine * 1.25, ...curve, 120));

        curveChartInstance.setOption({
          tooltip: {
            trigger: 'axis',
            formatter: (params) => {
              const pt = params[0];
              if (!pt) return '';
              const over = Number(pt.value) >= dangerLine ? ' <span style="color:#d70015;font-weight:600;">超红线</span>' : '';
              return `<div style="font-size:12px;color:#86868b;margin-bottom:4px;">第 ${pt.name}</div>
                <div style="font-size:14px;font-weight:600;color:#1d1d1f;">${pt.value} mV ${over}</div>`;
            },
            backgroundColor: 'rgba(255, 255, 255, 0.96)',
            borderColor: 'rgba(0, 0, 0, 0.08)',
            borderWidth: 1,
            padding: [8, 12],
            extraCssText: 'border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.08);',
          },
          grid: { left: 42, right: 16, top: 18, bottom: 26 },
          dataZoom: [{ type: 'inside' }],
          xAxis: {
            type: 'category',
            data: xData,
            boundaryGap: false,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: '#86868b', fontSize: 11, margin: 10 },
          },
          yAxis: {
            type: 'value',
            max: maxVal,
            splitNumber: 4,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: '#86868b', fontSize: 11 },
            splitLine: { lineStyle: { color: 'rgba(0, 0, 0, 0.055)', type: 'dashed' } },
          },
          series: [
            {
              name: '肌电包络',
              type: 'line',
              smooth: 0.35,
              showSymbol: false,
              symbol: 'circle',
              symbolSize: 7,
              data: curve,
              lineStyle: { width: 2.5, color: '#0071e3' },
              itemStyle: {
                color: (params) => (Number(params.value) >= dangerLine ? '#ff3b30' : '#0071e3'),
                borderColor: '#ffffff',
                borderWidth: 2,
              },
              areaStyle: {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: 'rgba(0, 113, 227, 0.18)' },
                  { offset: 1, color: 'rgba(0, 113, 227, 0.01)' },
                ]),
              },
              markArea: {
                silent: true,
                itemStyle: { color: 'rgba(52, 199, 89, 0.085)' },
                data: [[{ yAxis: targetMin }, { yAxis: targetMax }]],
              },
              markLine: {
                silent: true,
                symbol: 'none',
                label: { show: false },
                data: [
                  { yAxis: dangerLine, lineStyle: { color: '#ff3b30', type: 'dashed', width: 1.3 } },
                  { yAxis: targetMin, lineStyle: { color: '#34c759', type: 'dotted', width: 1.2 } },
                  ...(targetMax < dangerLine ? [{ yAxis: targetMax, lineStyle: { color: '#34c759', type: 'dotted', width: 1.2 } }] : []),
                ],
              },
            },
          ],
        });
        curveChartInstance.resize();
      }

      // ---- 3. Alerts Filters, Selection & Pagination ----
      const alertQuery = reactive({
        patientId: 'all',
        status: 'all',
        source: 'all',
      });
      const alertPage = reactive({ current: 1, size: 20 });
      const selectedAlertIds = ref([]);

      const filteredAlerts = computed(() => {
        return alerts.value.filter((a) => {
          if (alertQuery.patientId !== 'all' && a.patientId !== alertQuery.patientId) return false;
          if (alertQuery.status === 'unack' && a.acknowledged) return false;
          if (alertQuery.status === 'ack' && !a.acknowledged) return false;
          if (alertQuery.source !== 'all' && a.source !== alertQuery.source) return false;
          return true;
        });
      });

      const pagedAlerts = computed(() => {
        const start = (alertPage.current - 1) * alertPage.size;
        return filteredAlerts.value.slice(start, start + alertPage.size);
      });

      function resetAlertQuery() {
        alertQuery.patientId = 'all';
        alertQuery.status = 'all';
        alertQuery.source = 'all';
        alertPage.current = 1;
      }

      function onAlertSelectionChange(rows) {
        selectedAlertIds.value = rows.filter((r) => !r.acknowledged).map((r) => r.id);
      }

      async function ackAlert(id) {
        await fetch(`/api/alerts/${id}/ack`, { method: 'PUT', headers: authHeaders() });
        ElMessage.success('已标记核查');
        await refreshAll();
      }

      async function batchAckAlerts() {
        if (!selectedAlertIds.value.length) return;
        await Promise.all(selectedAlertIds.value.map((id) => fetch(`/api/alerts/${id}/ack`, { method: 'PUT', headers: authHeaders() })));
        ElMessage.success(`已批量核查 ${selectedAlertIds.value.length} 条告警`);
        selectedAlertIds.value = [];
        await refreshAll();
      }

      async function clearAllAlerts() {
        await fetch('/api/alerts', { method: 'DELETE', headers: authHeaders() });
        ElMessage.success('已清空所有告警记录');
        await refreshAll();
      }

      // ---- 4. Config Form ----
      const gameCatalog = [
        { id: 'raiden', name: '雷电战机', desc: '3D 机甲空战 · 浮游僚机、EMP 与全息领航员' },
        { id: 'dino', name: '快跑小恐龙', desc: '快肌爆发 · 3D 恐龙与云朵小骑士跑酷' },
        { id: 'cruise', name: '晴空热气球', desc: '慢肌耐力 · 探险船长巡航与高空红线禁区' },
        { id: 'inflate', name: '活力投篮王', desc: '街球三分赛 · 黄金打板靶、弹簧空接与啦啦队应援' },
        { id: 'slice', name: '极速切水果', desc: '抛物线飞果 · 霸王巨果 5 连斩与四大道场' },
      ];
      const activeGameTab = ref('raiden');
      const gameSearch = ref('');
      const filteredGameCatalog = computed(() => {
        const kw = gameSearch.value.trim().toLowerCase();
        if (!kw) return gameCatalog;
        return gameCatalog.filter((g) => g.name.toLowerCase().includes(kw) || g.desc.toLowerCase().includes(kw));
      });
      const configTarget = ref('default');
      const configSaving = ref(false);
      const configUpdatedAt = ref('--');
      const configForm = reactive({
        presetId: 'mid_endurance',
        label: '',
        recommendedGame: 'cruise',
        targetMinMv: 70,
        releaseThresholdMv: 45,
        warningThresholdMv: 180,
        dangerThresholdMv: 260,
        redlineEnabled: true,
        maxDisplayMv: 350,
        workSec: 5,
        restSec: 5,
        sessionGoalSec: 120,
        sustainDurationMs: 300,
        cooldownMs: 2500,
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
        checkinSlots: [9, 13, 17, 21],
        autoPauseOnDanger: false,
        alertAudio: true,
        alertVibrate: true,
        notch50Hz: true,
        blockWhileCharging: false,
        difficultyRampEnabled: true,
        difficultyMaxScale: 1.6,
        difficultyRampSec: 90,
        enabledGames: { raiden: true, dino: true, cruise: true, inflate: true, slice: true },
        gameParams: {
          initialLives: 5,
          baseSpeedScale: 1.0,
          bombEnabled: true,
          showGuideOnStart: true,
          raidenBossSec: 18,
          sliceBombRate: 16,
        },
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
        perGame: {
          raiden: { enabled: true, initialLives: 5, baseSpeedScale: 1.0, rampEnabled: true, maxScale: 1.6, rampSec: 90, bossIntervalSec: 18, eliteRate: 35, showGuideOnStart: true },
          dino: { enabled: true, initialLives: 5, baseSpeedScale: 1.0, rampEnabled: true, maxScale: 1.6, rampSec: 90, birdRate: 34, hazardDamage: true, showGuideOnStart: true },
          cruise: { enabled: true, initialLives: 5, baseSpeedScale: 1.0, rampEnabled: true, maxScale: 1.6, rampSec: 90, birdRate: 34, boostRingRate: 28, showGuideOnStart: true },
          inflate: { enabled: true, initialLives: 5, baseSpeedScale: 1.0, rampEnabled: true, maxScale: 1.6, rampSec: 90, lockSec: 0.9, chestRate: 35, showGuideOnStart: true },
          slice: { enabled: true, initialLives: 5, baseSpeedScale: 1.0, rampEnabled: true, maxScale: 1.6, rampSec: 90, bombRate: 16, bombEnabled: true, showGuideOnStart: true },
        },
      });

      const zonePercents = computed(() => {
        const minV = Number(configForm.targetMinMv) || 0;
        const warnV = Number(configForm.warningThresholdMv) || 1;
        const dangerV = Number(configForm.dangerThresholdMv) || 2;
        const maxV = Math.max(Number(configForm.maxDisplayMv) || 3, dangerV + 1);
        const rest = Math.max(0, (minV / maxV) * 100);
        const safe = Math.max(0, ((warnV - minV) / maxV) * 100);
        const warn = Math.max(0, ((dangerV - warnV) / maxV) * 100);
        const danger = Math.max(0, 100 - rest - safe - warn);
        return { rest, safe, warn, danger, maxV };
      });

      const newSlotHour = ref(10);
      const hourOptions = Array.from({ length: 24 }, (_, i) => i);
      function formatSlotHour(h) {
        return `${String(Number(h) || 0).padStart(2, '0')}:00`;
      }
      function addCheckinSlot() {
        const h = Math.max(0, Math.min(23, Math.round(Number(newSlotHour.value))));
        if (!Array.isArray(configForm.checkinSlots)) configForm.checkinSlots = [9, 13, 17, 21];
        if (configForm.checkinSlots.includes(h)) return;
        if (configForm.checkinSlots.length >= 6) return ElMessage.warning('最多配置 6 个打卡时间点');
        configForm.checkinSlots = [...configForm.checkinSlots, h].sort((a, b) => a - b);
      }
      function removeCheckinSlot(h) {
        if (!Array.isArray(configForm.checkinSlots) || configForm.checkinSlots.length <= 1) {
          return ElMessage.warning('至少保留 1 个打卡时间点');
        }
        configForm.checkinSlots = configForm.checkinSlots.filter((x) => x !== h);
      }

      async function loadTargetConfig() {
        const res = await fetch(`/api/config?patientId=${encodeURIComponent(configTarget.value)}`).then((r) => r.json());
        if (!res.ok || !res.config) return;
        const c = res.config;
        Object.assign(configForm, {
          presetId: c.presetId || 'custom',
          label: c.label || '',
          recommendedGame: c.recommendedGame || 'cruise',
          targetMinMv: Number(c.targetMinMv || 70),
          releaseThresholdMv: Number(c.releaseThresholdMv || Math.round((c.targetMinMv || 70) * 0.65)),
          warningThresholdMv: Number(c.warningThresholdMv || 180),
          dangerThresholdMv: Number(c.dangerThresholdMv || 260),
          redlineEnabled: c.redlineEnabled !== false,
          lowerBoundPct: Number(c.lowerBoundPct || 70),
          upperBoundPct: Number(c.upperBoundPct || 130),
          calibrationReps: Number(c.calibrationReps || 3),
          defaultAction: ['plantar', 'dorsi', 'both'].includes(c.defaultAction) ? c.defaultAction : 'plantar',
          targetReps: Number(c.targetReps || 20),
          holdSec: Number(c.holdSec || 5),
          relaxSec: Number(c.relaxSec || 4),
          minInRangeRatio: Number(c.minInRangeRatio !== undefined ? c.minInRangeRatio : 60),
          relaxBoundPct: Number(c.relaxBoundPct !== undefined ? c.relaxBoundPct : 30),
          rampGraceMs: Number(c.rampGraceMs !== undefined ? c.rampGraceMs : 500),
          inactiveWarnDays: Number(c.inactiveWarnDays !== undefined ? c.inactiveWarnDays : 2),
          checkinSlots: Array.isArray(c.checkinSlots) && c.checkinSlots.length
            ? [...c.checkinSlots].map((x) => Number(x)).filter((x) => Number.isFinite(x)).sort((a, b) => a - b)
            : [9, 13, 17, 21],
          maxDisplayMv: Number(c.maxDisplayMv || 350),
          workSec: Number(c.workSec || 5),
          restSec: Number(c.restSec || 5),
          sessionGoalSec: Number(c.sessionGoalSec || 120),
          sustainDurationMs: Number(c.sustainDurationMs || 300),
          cooldownMs: Number(c.cooldownMs || 2500),
          autoPauseOnDanger: !!c.autoPauseOnDanger,
          alertAudio: !!c.alertAudio,
          alertVibrate: !!c.alertVibrate,
          notch50Hz: c.notch50Hz !== false,
          blockWhileCharging: !!c.blockWhileCharging,
          difficultyRampEnabled: c.difficultyRampEnabled !== false,
          difficultyMaxScale: Number(c.difficultyMaxScale || 1.6),
          difficultyRampSec: Number(c.difficultyRampSec || 90),
        });
        Object.assign(configForm.enabledGames, {
          raiden: true, dino: true, cruise: true, inflate: true, slice: true,
          ...(c.enabledGames || {}),
        });
        Object.assign(configForm.gameParams, {
          initialLives: 5, baseSpeedScale: 1.0, bombEnabled: true, showGuideOnStart: true, raidenBossSec: 18, sliceBombRate: 16,
          ...(c.gameParams || {}),
        });
        Object.assign(configForm.beatParams, {
          defaultSpeed: 0.8, defaultBgm: 'calm', perfectWindowMs: 250, greatWindowMs: 500,
          star1Pct: 30, star2Pct: 62, star3Pct: 88, feverCombo: 30,
          ...(c.beatParams || {}),
        });
        const pg = c.perGame || {};
        ['raiden', 'dino', 'cruise', 'inflate', 'slice'].forEach((gid) => {
          if (pg[gid]) {
            Object.assign(configForm.perGame[gid], pg[gid]);
          } else {
            configForm.perGame[gid].enabled = configForm.enabledGames[gid] !== false;
            configForm.perGame[gid].rampEnabled = configForm.difficultyRampEnabled;
            configForm.perGame[gid].maxScale = configForm.difficultyMaxScale;
            configForm.perGame[gid].rampSec = configForm.difficultyRampSec;
          }
        });
        configUpdatedAt.value = c.updatedAt ? formatTime(c.updatedAt) : '--';
      }

      function applyPreset(presetId) {
        const p = presets.value.find((x) => x.id === presetId);
        if (!p) return;
        Object.assign(configForm, {
          presetId: p.id,
          recommendedGame: p.recommendedGame,
          targetMinMv: p.targetMinMv,
          releaseThresholdMv: p.releaseThresholdMv || Math.round(p.targetMinMv * 0.65),
          warningThresholdMv: p.warningThresholdMv,
          dangerThresholdMv: p.dangerThresholdMv,
          maxDisplayMv: p.maxDisplayMv,
          workSec: p.workSec,
          restSec: p.restSec,
          sessionGoalSec: p.sessionGoalSec,
          sustainDurationMs: p.sustainDurationMs,
          cooldownMs: p.cooldownMs,
          autoPauseOnDanger: !!p.autoPauseOnDanger,
          alertAudio: !!p.alertAudio,
          alertVibrate: !!p.alertVibrate,
          notch50Hz: p.notch50Hz !== false,
          battleEnabled: p.battleEnabled !== false,
          difficultyRampEnabled: p.difficultyRampEnabled !== false,
          difficultyMaxScale: Number(p.difficultyMaxScale || 1.6),
          difficultyRampSec: Number(p.difficultyRampSec || 90),
        });
      }

      async function saveConfig() {
        configSaving.value = true;
        try {
          const dMv = Math.max(120, Math.min(600, Number(configForm.dangerThresholdMv || 260)));
          const tMin = Math.min(Number(configForm.targetMinMv || 30), Math.max(10, Math.round(dMv * 0.35)));
          const wMv = Math.max(tMin + 10, Math.min(dMv - 10, Math.round(dMv * 0.75)));
          const maxDisp = Math.max(Number(configForm.maxDisplayMv || 350), Math.round(dMv * 1.25));
          const res = await fetch('/api/config', {
            method: 'PUT',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              patientId: configTarget.value,
              ...configForm,
              targetMinMv: tMin,
              warningThresholdMv: wMv,
              dangerThresholdMv: dMv,
              maxDisplayMv: maxDisp,
            }),
          }).then((r) => r.json());
          if (!res.ok) {
            ElMessage.error(res.error || '保存失败');
            return;
          }
          configUpdatedAt.value = formatTime(res.config.updatedAt);
          ElMessage.success('参数已保存并同步生效');
          await refreshAll();
        } finally {
          configSaving.value = false;
        }
      }

      // ---- 4b. Dictionaries Maintenance (Muscles & Post-op Stages) ----
      const dictSaving = ref(false);
      const newMuscleInput = ref('');
      const dictForm = reactive({
        muscles: [],
        stages: [],
      });

      async function loadDictionaries() {
        try {
          const res = await fetch('/api/dictionaries').then((r) => r.json());
          if (res.ok) {
            dictForm.muscles = Array.isArray(res.muscles) ? [...res.muscles] : [];
            dictForm.stages = Array.isArray(res.stages) ? res.stages.map((s) => ({ ...s })) : [];
          }
        } catch (e) {}
      }

      function addMuscle() {
        const val = newMuscleInput.value.trim();
        if (!val) return;
        if (dictForm.muscles.includes(val)) {
          ElMessage.warning('该康复部位已存在');
          return;
        }
        dictForm.muscles.push(val);
        newMuscleInput.value = '';
      }

      function removeMuscle(idx) {
        if (dictForm.muscles.length <= 1) {
          ElMessage.warning('至少保留 1 个康复部位');
          return;
        }
        dictForm.muscles.splice(idx, 1);
      }

      function addStage() {
        dictForm.stages.push({
          id: `stage_${Date.now().toString(36)}`,
          short: '自定义阶段',
          stage: '自定义术后阶段',
          desc: '自定义周期与目标',
          presetId: 'mid_endurance',
        });
      }

      function removeStage(idx) {
        if (dictForm.stages.length <= 1) {
          ElMessage.warning('至少保留 1 个术后阶段');
          return;
        }
        dictForm.stages.splice(idx, 1);
      }

      async function saveDictionaries() {
        dictSaving.value = true;
        try {
          const res = await fetch('/api/dictionaries', {
            method: 'PUT',
            headers: authHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              muscles: dictForm.muscles,
              stages: dictForm.stages,
            }),
          }).then((r) => r.json());
          if (!res.ok) {
            ElMessage.error(res.error || '保存字典失败');
            return;
          }
          dictForm.muscles = [...res.muscles];
          dictForm.stages = res.stages.map((s) => ({ ...s }));
          ElMessage.success('字典已保存，小程序建档页已同步生效');
        } finally {
          dictSaving.value = false;
        }
      }

      function jumpToPatientConfig(patientId) {
        configTarget.value = patientId;
        activeMenu.value = 'config';
        loadTargetConfig();
      }

      // ---- 5. Overview Charts (ECharts) ----
      const trendMetric = ref('sessions');
      const trendChartRef = ref(null);
      const modeChartRef = ref(null);
      let trendChart = null;
      let modeChart = null;

      function renderOverviewCharts() {
        if (activeMenu.value !== 'overview') return;
        nextTick(() => {
          if (trendChartRef.value) {
            if (trendChart && trendChart.getDom() !== trendChartRef.value) {
              trendChart.dispose();
              trendChart = null;
            }
            if (!trendChart) trendChart = echarts.init(trendChartRef.value);

            const m = trendMetric.value;
            const days = dailyTrend.value || [];
            const xDates = days.map((d) => d.date);
            const isCompliance = m === 'compliance';
            const isAlerts = m === 'alerts';

            const seriesData = days.map((d) => {
              if (isCompliance) return d.sessions > 0 ? d.avgCompliance : null;
              if (isAlerts) return d.alerts;
              return d.sessions;
            });

            const seriesOpt = isCompliance
              ? {
                  name: '平均达标率',
                  type: 'line',
                  smooth: 0.35,
                  connectNulls: true,
                  symbol: 'circle',
                  symbolSize: 7,
                  itemStyle: { color: '#34c759', borderColor: '#ffffff', borderWidth: 2 },
                  lineStyle: { width: 2.5, color: '#34c759' },
                  areaStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                      { offset: 0, color: 'rgba(52, 199, 89, 0.22)' },
                      { offset: 1, color: 'rgba(52, 199, 89, 0.01)' },
                    ]),
                  },
                  data: seriesData,
                }
              : {
                  name: isAlerts ? '告警次数' : '训练次数',
                  type: 'bar',
                  barWidth: 22,
                  showBackground: true,
                  backgroundStyle: { color: 'rgba(0, 0, 0, 0.025)', borderRadius: [8, 8, 8, 8] },
                  itemStyle: {
                    color: isAlerts ? '#ff3b30' : '#0071e3',
                    borderRadius: [8, 8, 8, 8],
                  },
                  data: seriesData,
                };

            trendChart.setOption({
              tooltip: {
                trigger: 'axis',
                axisPointer: { type: 'none' },
                backgroundColor: 'rgba(255, 255, 255, 0.96)',
                borderColor: 'rgba(0, 0, 0, 0.08)',
                borderWidth: 1,
                padding: [10, 14],
                textStyle: { color: '#1d1d1f', fontSize: 12 },
                extraCssText: 'border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.08);',
                formatter: (params) => {
                  const idx = params[0] ? params[0].dataIndex : -1;
                  const d = days[idx];
                  if (!d) return '';
                  return `<div style="font-weight:600;margin-bottom:6px;color:#1d1d1f;">${d.date}</div>
                    <div style="display:flex;justify-content:space-between;gap:18px;line-height:1.7;">
                      <span style="color:#6e6e73;">训练次数</span><b>${d.sessions} 次</b>
                    </div>
                    <div style="display:flex;justify-content:space-between;gap:18px;line-height:1.7;">
                      <span style="color:#6e6e73;">平均达标率</span><b style="color:#248a3d;">${d.sessions ? d.avgCompliance + '%' : '—'}</b>
                    </div>
                    <div style="display:flex;justify-content:space-between;gap:18px;line-height:1.7;">
                      <span style="color:#6e6e73;">超阈值告警</span><b style="color:${d.alerts > 0 ? '#d70015' : '#1d1d1f'};">${d.alerts} 次</b>
                    </div>`;
                },
              },
              grid: { left: 36, right: 16, top: 18, bottom: 28 },
              xAxis: {
                type: 'category',
                data: xDates,
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: { color: '#86868b', fontSize: 12, margin: 12 },
              },
              yAxis: {
                type: 'value',
                min: 0,
                max: isCompliance ? 100 : undefined,
                minInterval: 1,
                splitNumber: 4,
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: {
                  color: '#86868b',
                  fontSize: 11,
                  formatter: isCompliance ? '{value}%' : '{value}',
                },
                splitLine: { lineStyle: { color: 'rgba(0, 0, 0, 0.05)', type: 'dashed' } },
              },
              series: [seriesOpt],
            }, true);
            trendChart.resize();
          }

          if (modeChartRef.value) {
            if (modeChart && modeChart.getDom() !== modeChartRef.value) {
              modeChart.dispose();
              modeChart = null;
            }
            if (!modeChart) modeChart = echarts.init(modeChartRef.value);
            const counts = {};
            sessions.value.forEach((s) => {
              const info = GAME_MAP[s.gameMode] || GAME_MAP.cruise;
              counts[info.name] = (counts[info.name] || 0) + 1;
            });
            const pieData = Object.keys(counts).map((name) => ({ name, value: counts[name] }));
            const totalCount = sessions.value.length;
            modeChart.setOption({
              color: ['#0071e3', '#34c759', '#ff9500', '#af52de', '#ff3b30'],
              tooltip: {
                trigger: 'item',
                backgroundColor: 'rgba(255, 255, 255, 0.96)',
                borderColor: 'rgba(0, 0, 0, 0.08)',
                borderWidth: 1,
                textStyle: { color: '#1d1d1f', fontSize: 12 },
                extraCssText: 'border-radius: 10px; box-shadow: 0 8px 24px rgba(0,0,0,0.08);',
                formatter: '{b}：<b>{c} 次</b> ({d}%)',
              },
              title: {
                text: `${totalCount}`,
                subtext: '总训练次',
                left: 'center',
                top: '34%',
                textStyle: { fontSize: 26, fontWeight: 700, color: '#1d1d1f' },
                subtextStyle: { fontSize: 12, color: '#86868b' },
              },
              legend: {
                bottom: 0,
                icon: 'circle',
                itemWidth: 8,
                itemHeight: 8,
                textStyle: { color: '#515154', fontSize: 12 },
              },
              series: [
                {
                  name: '训练模式分布',
                  type: 'pie',
                  radius: ['52%', '72%'],
                  center: ['50%', '43%'],
                  padAngle: 3,
                  itemStyle: { borderRadius: 6 },
                  label: { show: false },
                  data: pieData.length ? pieData : [{ name: '暂无数据', value: 0 }],
                },
              ],
            }, true);
            modeChart.resize();
          }
        });
      }

      // ---- Data Loading ----
      async function refreshAll() {
        loading.value = true;
        try {
          const [ovRes, patRes, sesRes, altRes] = await Promise.all([
            fetch('/api/overview').then((r) => r.json()),
            fetch('/api/patients').then((r) => r.json()),
            fetch('/api/sessions?limit=200').then((r) => r.json()),
            fetch('/api/alerts?limit=500').then((r) => r.json()),
          ]);
          if (ovRes.ok) {
            Object.assign(metrics, ovRes.metrics || {});
            dailyTrend.value = ovRes.dailyTrend || [];
            presets.value = ovRes.presets || [];
          }
          if (patRes.ok) patients.value = patRes.patients || [];
          if (sesRes.ok) sessions.value = sesRes.sessions || [];
          if (altRes.ok) alerts.value = altRes.alerts || [];
          lastSyncText.value = new Date().toLocaleTimeString();
          renderOverviewCharts();
          if (activeMenu.value === 'recovery') {
            await loadRecoveryList();
          } else if (activeMenu.value === 'admin-users') {
            await loadAdminUsers();
          }
        } catch (err) {
          ElMessage.error('数据拉取失败，请确认后台服务运行中');
        } finally {
          loading.value = false;
        }
      }

      function formatTime(iso) {
        if (!iso) return '—';
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return iso;
        const pad = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      }

      function gameLabel(mode) {
        return (GAME_MAP[mode] && GAME_MAP[mode].name) || '足踝训练';
      }

      function gameTagType(mode) {
        return (GAME_MAP[mode] || GAME_MAP.cruise).tag;
      }

      function complianceColor(rate) {
        const n = Number(rate || 0);
        if (n >= 80) return '#34c759';
        if (n >= 60) return '#ff9500';
        return '#ff3b30';
      }

      // ---- Personal Recovery Analytics ----
      const configMoreOpen = ref([]);
      const recoveryLoading = ref(false);
      const recoveryQuery = reactive({ days: 7, source: 'ble', keyword: '' });
      const recoverySummary = reactive({
        totalPatients: 0,
        needAttentionCount: 0,
        inactiveCount: 0,
        improvingCount: 0,
        avgRecoveryScore: 0,
      });
      const recoveryItems = ref([]);
      const filteredRecoveryItems = computed(() => {
        const kw = (recoveryQuery.keyword || '').trim().toLowerCase();
        if (!kw) return recoveryItems.value;
        return recoveryItems.value.filter((x) =>
          (x.name || '').toLowerCase().includes(kw) ||
          (x.patientId || '').toLowerCase().includes(kw) ||
          (x.ward || '').toLowerCase().includes(kw)
        );
      });

      const recoveryDrawerVisible = ref(false);
      const recoveryDetailLoading = ref(false);
      const recoveryDetail = ref(null);
      const recoveryTrendChartRef = ref(null);
      const recoveryCompareChartRef = ref(null);
      let recoveryTrendChart = null;
      let recoveryCompareChart = null;

      async function loadRecoveryList() {
        recoveryLoading.value = true;
        try {
          const qs = `days=${recoveryQuery.days}&source=${encodeURIComponent(recoveryQuery.source)}`;
          const res = await fetch(`/api/analytics/patients?${qs}`).then((r) => r.json());
          if (res && res.ok) {
            Object.assign(recoverySummary, res.summary || {});
            recoveryItems.value = res.items || [];
          }
        } catch (e) {
          ElMessage.error('加载恢复效果统计失败');
        } finally {
          recoveryLoading.value = false;
        }
      }

      async function openRecoveryDrawer(patientId) {
        recoveryDetail.value = null;
        recoveryDrawerVisible.value = true;
        recoveryDetailLoading.value = true;
        try {
          const days = Math.max(14, Number(recoveryQuery.days || 14));
          const qs = `days=${days}&source=${encodeURIComponent(recoveryQuery.source)}`;
          const res = await fetch(`/api/analytics/patients/${encodeURIComponent(patientId)}?${qs}`).then((r) => r.json());
          if (res && res.ok) {
            recoveryDetail.value = res;
            await nextTick();
            setTimeout(renderRecoveryCharts, 80);
          } else {
            ElMessage.error((res && res.error) || '加载单人报告失败');
          }
        } finally {
          recoveryDetailLoading.value = false;
        }
      }

      function renderRecoveryCharts() {
        const d = recoveryDetail.value;
        if (!d) return;
        if (recoveryTrendChartRef.value) {
          if (recoveryTrendChart) recoveryTrendChart.dispose();
          recoveryTrendChart = echarts.init(recoveryTrendChartRef.value);
          const dates = (d.dailySeries || []).map((x) => x.date);
          const comps = (d.dailySeries || []).map((x) => x.avgCompliance);
          const bases = (d.dailySeries || []).map((x) => x.avgBaselineMv);
          recoveryTrendChart.setOption({
            tooltip: { trigger: 'axis' },
            legend: { data: ['合格率(%)', '肌力基准(mV)'], top: 0 },
            grid: { left: 42, right: 44, top: 34, bottom: 26 },
            xAxis: { type: 'category', data: dates },
            yAxis: [
              { type: 'value', name: '%', min: 0, max: 100 },
              { type: 'value', name: 'mV', min: 0 },
            ],
            series: [
              { name: '合格率(%)', type: 'line', smooth: true, connectNulls: true, data: comps, itemStyle: { color: '#16a34a' }, areaStyle: { color: 'rgba(22,163,74,0.08)' } },
              { name: '肌力基准(mV)', type: 'line', yAxisIndex: 1, smooth: true, connectNulls: true, data: bases, itemStyle: { color: '#0071e3' } },
            ],
          });
        }
        if (recoveryCompareChartRef.value && d.curveCompare && d.curveCompare.latest) {
          if (recoveryCompareChart) recoveryCompareChart.dispose();
          recoveryCompareChart = echarts.init(recoveryCompareChartRef.value);
          const latest = d.curveCompare.latest.curve || [];
          const first = d.curveCompare.first ? (d.curveCompare.first.curve || []) : [];
          const len = Math.max(latest.length, first.length);
          const xData = Array.from({ length: len }, (_, i) => i + 1);
          const latAct = d.curveCompare.latest.action ? ` · ${actionLabel(d.curveCompare.latest.action)}` : '';
          const fstAct = d.curveCompare.first && d.curveCompare.first.action ? ` · ${actionLabel(d.curveCompare.first.action)}` : '';
          const series = [
            { name: `最近一次${latAct} (${d.curveCompare.latest.complianceRate}%)`, type: 'line', smooth: true, showSymbol: false, data: latest, itemStyle: { color: '#0071e3' } },
          ];
          if (first.length) {
            series.unshift({
              name: `首次记录${fstAct} (${d.curveCompare.first.complianceRate}%)`,
              type: 'line',
              smooth: true,
              showSymbol: false,
              lineStyle: { type: 'dashed' },
              data: first,
              itemStyle: { color: '#94a3b8' },
            });
          }
          recoveryCompareChart.setOption({
            tooltip: { trigger: 'axis' },
            legend: { top: 0 },
            grid: { left: 42, right: 16, top: 34, bottom: 24 },
            xAxis: { type: 'category', data: xData },
            yAxis: { type: 'value', name: 'mV' },
            series,
          });
        }
      }

      // Watchers
      watch(activeMenu, (val) => {
        if (val === 'overview') {
          setTimeout(renderOverviewCharts, 60);
        } else if (val === 'recovery') {
          loadRecoveryList();
        } else if (val === 'dictionaries') {
          loadDictionaries();
        }
      });

      watch(trendMetric, () => {
        renderOverviewCharts();
      });

      watch([() => patientQuery.keyword, () => patientQuery.stage, () => patientQuery.alertFilter], () => {
        patientPage.current = 1;
      });
      watch([() => sessionQuery.patientId, () => sessionQuery.gameMode, () => sessionQuery.complianceLevel, () => sessionQuery.source], () => {
        sessionPage.current = 1;
      });
      watch([() => alertQuery.patientId, () => alertQuery.status, () => alertQuery.source], () => {
        alertPage.current = 1;
      });

      watch(autoRefresh, (enabled) => {
        if (refreshTimer) {
          clearInterval(refreshTimer);
          refreshTimer = null;
        }
        if (enabled) {
          refreshTimer = setInterval(refreshAll, 10000);
        }
      });

      function onResize() {
        if (trendChart) trendChart.resize();
        if (modeChart) modeChart.resize();
        if (curveChartInstance) curveChartInstance.resize();
        if (recoveryTrendChart) recoveryTrendChart.resize();
        if (recoveryCompareChart) recoveryCompareChart.resize();
      }

      onMounted(async () => {
        const ok = await checkAuth();
        if (ok) {
          refreshAll();
          loadTargetConfig();
          loadDictionaries();
          loadAdminUsers();
        }
        window.addEventListener('resize', onResize);
      });

      onBeforeUnmount(() => {
        window.removeEventListener('resize', onResize);
        if (refreshTimer) clearInterval(refreshTimer);
        if (trendChart) trendChart.dispose();
        if (modeChart) modeChart.dispose();
        if (curveChartInstance) curveChartInstance.dispose();
        if (recoveryTrendChart) recoveryTrendChart.dispose();
        if (recoveryCompareChart) recoveryCompareChart.dispose();
      });

      function openH5Game() {
        const pid = configTarget.value && configTarget.value !== 'default' ? `?patientId=${encodeURIComponent(configTarget.value)}` : '';
        window.open(`${BASE_PATH}/h5/${pid}`, '_blank');
      }

      return {
        // Auth & Admin Users
        authChecked,
        authUser,
        loginForm,
        loginLoading,
        loginError,
        submitLogin,
        logout,
        onUserCommand,
        onSelectMenu,
        adminUsers,
        adminUserDialogVisible,
        adminUserSaving,
        adminUserForm,
        openAdminUserDialog,
        submitAdminUser,
        toggleAdminUserEnabled,
        deleteAdminUser,
        pwdDialogVisible,
        pwdSaving,
        pwdForm,
        submitChangePassword,

        openH5Game,
        gameCatalog,
        gameSearch,
        filteredGameCatalog,
        activeGameTab,
        activeMenu,
        menuGroupTitle: computed(() => MENU_GROUPS[activeMenu.value] || '控制台'),
        menuTitle: computed(() => MENU_TITLES[activeMenu.value] || '控制台'),
        isCollapse,
        loading,
        autoRefresh,
        lastSyncText,
        metrics,
        presets,
        patients,
        sessions,
        alerts,
        recentAlerts: computed(() => alerts.value.slice(0, 6)),

        // Patients
        patientQuery,
        patientPage,
        stageOptions,
        filteredPatients,
        pagedPatients,
        resetPatientQuery,
        createDialogVisible,
        createSubmitting,
        createForm,
        openCreateDialog,
        submitCreatePatient,
        editPatientDialogVisible,
        editPatientSubmitting,
        editPatientForm,
        openEditPatientDialog,
        submitEditPatient,
        jumpToPatientSessions,
        jumpToPatientConfig,

        // Sessions
        sessionTableRef,
        selectedSessions,
        exporting,
        exportProgressVisible,
        exportProgressPercent,
        exportProgressText,
        sessionQuery,
        sessionPage,
        filteredSessions,
        pagedSessions,
        resetSessionQuery,
        onSessionSelectionChange,
        clearSessionSelection,
        exportExcelWithCharts,
        exportCsv,
        curveDrawerVisible,
        selectedSession,
        curveChartRef,
        openCurveDrawer,

        // Alerts
        alertQuery,
        alertPage,
        filteredAlerts,
        pagedAlerts,
        selectedAlertIds,
        resetAlertQuery,
        onAlertSelectionChange,
        ackAlert,
        batchAckAlerts,
        clearAllAlerts,

        // Config & Dictionaries
        dictSaving,
        newMuscleInput,
        dictForm,
        loadDictionaries,
        addMuscle,
        removeMuscle,
        addStage,
        removeStage,
        saveDictionaries,
        configTarget,
        configSaving,
        configUpdatedAt,
        configForm,
        configMoreOpen,
        guideDialogVisible,
        jumpFromGuide,
        newSlotHour,
        hourOptions,
        formatSlotHour,
        addCheckinSlot,
        removeCheckinSlot,
        zonePercents,
        loadTargetConfig,
        applyPreset,
        saveConfig,

        // Recovery Analytics
        recoveryLoading,
        recoveryQuery,
        recoverySummary,
        recoveryItems,
        filteredRecoveryItems,
        recoveryDrawerVisible,
        recoveryDetailLoading,
        recoveryDetail,
        recoveryTrendChartRef,
        recoveryCompareChartRef,
        loadRecoveryList,
        openRecoveryDrawer,

        // Charts & Helpers
        trendMetric,
        trendChartRef,
        modeChartRef,
        refreshAll,
        formatTime,
        gameLabel,
        actionLabel,
        gameTagType,
        complianceColor,
      };
    },
  });

  app.use(ElementPlus, { locale: ElementPlusLocaleZhCn });
  for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
    app.component(key, component);
  }
  app.mount('#app');
})();
