// node docs/calibration-replay.cjs
// 在独立进程中模拟微信事件与时钟，走实际 BLE 解码、滤波、校准、页面和本地存储。
'use strict';
if (require.main !== module) throw new Error('请作为独立脚本运行');
const assert = require('node:assert/strict');
const storage = new Map();
let page, receive, disconnect, now = 10000, seed, index, seq;
const timers = new Map();
global.wx = {
  getStorageSync: key => storage.get(key),
  setStorageSync: (key, v) => storage.set(key, structuredClone(v)),
  removeStorageSync: key => storage.delete(key),
  showToast() {}, stopBluetoothDevicesDiscovery() {}, closeBLEConnection() {},
  onBLEConnectionStateChange(fn) { disconnect = fn; },
  onBLECharacteristicValueChange(fn) { receive = fn; },
};
global.Page = p => {
  page = p;
  page.setData = data => Object.assign(page.data, data);
};
global.setInterval = (fn, ms) => {
  timers.set(fn, { next: now + ms, ms });
  return fn;
};
global.clearInterval = id => timers.delete(id);
Date.now = () => now;
const ble = require('../miniprogram/utils/bleManager');
const api = require('../miniprogram/utils/api');
require('../miniprogram/utils/soundManager').playSfx = () => {};
require('../miniprogram/pages/index/index');
page.onLoad();
ble._bindBleEvents();
const first = { id: 'A', name: 'A', muscle: 'forearm' };
const second = { ...first, id: 'B' };
api.setLocalProfile(first);
let last;
ble.subscribe(e => { if (e.type === 'calibration') last = e; });

function advance(ms) {
  now += ms;
  for (const [fn, t] of timers) {
    while (timers.has(fn) && t.next <= now) { t.next += t.ms; fn(); }
  }
}
function start() {
  ble._resetStream('disconnected', true);
  ble._manualDisconnect = false;
  ble.connected = true;
  ble.deviceId = 'TEST';
  ble.mode = 'ble';
  seed = 12345;
  index = 0;
  seq = 0;
  page.setData({ profile: api.getLocalProfile(), habit: api.getEffortHabit(), mode: 'ble' });
  page.openSelfCheck();
  assert.equal(ble.startCalibration('index'), false);
  feed(100);
  page.onStartSelfCheckCal();
  assert.ok(ble._check);
}
function packet(level = 20, hum = 0, hz = 50, fs = 1600, flags = 0) {
  advance(25);
  const data = new DataView(new ArrayBuffer(100));
  data.setUint16(0, 0xe3c3, true);
  data.setUint8(2, 0x10);
  data.setUint8(3, flags);
  data.setUint32(4, seq++, true);
  data.setUint32(8, index >>> 0, true);
  data.setUint16(16, fs, true);
  data.setUint8(18, 40);
  for (let i = 0; i < 40; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    const u = (seed / 2 ** 32 * 2 - 1) * Math.sqrt(3);
    const x = level * u + hum * Math.sin(2 * Math.PI * hz * (index + i) / fs);
    data.setInt16(20 + 2 * i, Math.round(x), true);
  }
  index += 40;
  receive({ deviceId: 'TEST', value: data.buffer });
}
function powerPacket(type, flags) {
  const view = new DataView(new ArrayBuffer(type === 0x12 ? 30 : 34));
  view.setUint16(0, 0xe3c3, true);
  view.setUint8(2, type);
  view.setUint8(3, flags);
  if (type === 0x12) view.setUint16(24, 3614, true);
  else {
    view.setUint8(18, 1);
    view.setInt16(30, 8192, true);
  }
  receive({ deviceId: 'TEST', value: view.buffer });
}
function move() {
  const data = new DataView(new ArrayBuffer(48));
  data.setUint16(0, 0xe3c3, true);
  data.setUint8(2, 0x11);
  data.setUint8(18, 2);
  data.setInt16(20, 5000, true); // 运动只出现在第一条 IMU 记录
  data.setInt16(30, 8192, true);
  data.setInt16(44, 8192, true);
  receive({ deviceId: 'TEST', value: data.buffer });
}
function feed(ms, level = 20) {
  for (let i = 0; i < ms; i += 25) packet(level);
}
function cycle(level = 100) {
  feed(800, level);
  feed(800);
}
function rest(burst) {
  start();
  for (let i = 0; i < 200 && page.data.scCalibrating; i++) {
    packet(burst && i >= 80 && i < 88 ? 400 : 20);
  }
  assert.equal(page.data.scStep1, 'pass');
  assert.equal(ble.stats.calibrated, false);
  return last.candidateMv;
}

// 模拟干电极悬空：偏移的工频、倍频与带内干扰同时存在。不是原始人体录波。
const { EmgSignalProcessor } = require('../miniprogram/utils/aawProtocol');
function testContact(size, notch50Hz) {
  const dsp = new EmgSignalProcessor({ notch50Hz });
  dsp.commitBaseline(35.6);
  let i = 0, state = 731;
  function push(kind) {
    const samples = Float32Array.from({ length: size }, () => {
      const t = 2 * Math.PI * i++ / 1600;
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const noise = (state / 2 ** 32 - 0.5) * Math.sqrt(12);
      if (kind === 'air') {
        return Math.round(1510 * Math.sin(51*t) + 470 * Math.sin(122*t) +
          290 * Math.sin(71*t) + 480 * Math.sin(153*t) + 260 * noise);
      }
      return Math.round((kind === 'strong' ? 850 : 65) * noise);
    });
    return dsp.pushSamples(samples, 1600);
  }
  let e;
  for (let k = 0; k < 25; k++) e = push('rest');
  const start = i;
  let firstBlock;
  while (i - start < 4800) {
    e = push('air');
    if (e.leadOff && !firstBlock) firstBlock = i - start;
    if (i - start >= 240) {
      assert.equal(e.leadOffReason, 'mains_hum');
      assert.equal(e.rmsMv, 0);
      assert.equal(e.rawRmsMv, 0);
      assert.ok(e.diagRawMv > 0.16 * e.preNotchRmsMv);
    }
  }
  assert.ok(firstBlock <= 240);
  assert.equal(push('rest').leadOff, true);
  for (let k = 0; k < 25; k++) e = push('rest');
  assert.equal(e.leadOff, false);
  assert.equal(e.baselineMv, 35.6);
  for (let k = 0; k < 100; k++) {
    e = push('strong');
    assert.equal(e.leadOff, false);
  }
  assert.ok(e.preNotchRmsMv > 480 && e.rmsMv > 200);
}
for (const size of [40, 112]) {
  testContact(size, true);
  testContact(size, false);
}
console.log('混合工频悬空、重新贴合、宽带高幅对照 OK');

// 0x02 是官方 FLAG_CHARGING。其余位不得误报，电压相同也必须区分状态。
start();
feed(2000);
powerPacket(0x12, 0x0d);
assert.equal(ble.stats.charging, false);
assert.ok(ble._check);
powerPacket(0x12, 0x0f);
assert.equal(page.data.charging, true);
assert.equal(ble._check, null);
assert.equal(ble.stats.calibrated, false);
assert.equal(ble.canTrain(), false);
feed(1500);
assert.equal(ble.startCalibration('index'), false);
assert.equal(api.getEffortHabit(), null);
powerPacket(0x11, 2);
powerPacket(0x12, 0x0d);
feed(1500);
assert.equal(ble.stats.charging, true);
powerPacket(0x11, 0);
feed(500);
assert.equal(ble.stats.charging, true);
feed(650);
assert.equal(page.data.charging, false);
assert.equal(ble.canTrain(), false);
assert.equal(ble._check, null);
assert.equal(ble.dataReady(), true);
console.log('充电中止校准、跨包标志保持、停止充电后仍需复检 OK');

const control = rest(false);
const disturbed = rest(true);
assert.equal(page.data.guidePhase, 'contract');
console.log('静息对照 / 200 ms 突发后的基线 (mV)', control, disturbed);
assert.ok(control > 5 && Math.abs(disturbed / control - 1) < 0.10);
packet(400);
feed(1000);
assert.equal(last.cycles, 0);
feed(800, 100);
assert.equal(page.data.guidePhase, 'release');
feed(800);
assert.equal(page.data.guidePhase, 'contract');
cycle(110);
assert.equal(last.cycles, 2);
assert.equal(api.getEffortHabit(), null);
cycle(95);
assert.equal(page.data.scStep2, 'pass');
assert.equal(page.data.guidePhase, 'done');
assert.equal(ble._check, null);
const habit = api.getEffortHabit();
assert.equal(habit.efforts.length, 3);
// 25 ms 相位偏移会让一次发力横跨两个边缘窗，允许一个 100 ms 窗口误差。
assert.ok(Math.abs(habit.durationMs - 800) <= 100);
assert.ok(habit.peakMv > 30 && habit.peakMv < 60);
assert.equal(habit.peakMv, habit.efforts.map(e => e.peakMv).sort((a,b) => a-b)[1]);
console.log('首次记录三次响应', habit.efforts);
assert.equal(api.saveEffortHabit(first, { ...last, mode: 'simulator' }), null);

page.onStartSelfCheckCal();
assert.equal(page.data.guidePhase, 'rest');
feed(10200, 200);
assert.equal(page.data.scStep1, 'fail');
assert.equal(page.data.guidePhase, 'fit');
assert.equal(ble.processor.baselineMv, disturbed);
assert.equal(ble.stats.baselineMv, disturbed);
assert.deepEqual(api.getEffortHabit(), habit);
console.log('失败保留基线与个人记录 OK');

for (const [label, send] of [

  ['high', () => packet(200)],
  ['flatline', () => packet(0)],
  ['saturated', () => packet(8000)],
  ['mains_hum', () => packet(20, 400)],
  ['motion', () => { move(); packet(); }],
]) {
  start();
  for (let k = 0; k < 405; k++) send();
  assert.equal(last.stage, 'failed', label);
  assert.equal(page.data.guidePhase, 'fit', label);
  assert.equal(last.reason, label);
  assert.equal(ble.stats.calibrated, false);
  assert.equal(ble._check, null);
  console.log(label, '拒绝 OK');
}
start();
ble._expectedIndex = index = 0xfffffff0;
feed(3000);
assert.equal(ble.stats.rawGaps, 0);
index += 40;
packet();
assert.equal(ble.stats.rawGaps, 1);
assert.equal(ble._check.validMs, 0);
index -= 40;
packet();
assert.equal(ble.stats.rawGaps, 1);
assert.ok(ble.stats.duplicates > 0);
feed(2000);
assert.equal(page.data.scStep1, 'idle');
feed(2100);
assert.equal(page.data.scStep1, 'pass');
assert.equal(page.data.guidePhase, 'contract');
index += 40;
feed(250);
assert.equal(page.data.guidePhase, 'rest');
page.closeSheets();
assert.equal(page.data.guidePhase, 'fit');
assert.equal(ble._check, null);
page.onStartSelfCheckCal();
page.onHide();
assert.equal(ble._check, null);
page.onStartSelfCheckCal();
ble.setNotch50Hz(false);
assert.equal(ble._check, null);
assert.equal(ble.stats.calibrated, false);
start();
packet(20, 0, 50, 1200);
assert.equal(ble._check, null);
start();
feed(2800);
disconnect({ deviceId: 'TEST', connected: false });
assert.equal(ble._check, null);
assert.equal(ble.stats.calibrated, false);
console.log('索引回绕、丢包、重复包、取消、采样率变化、断连 OK');
api.setLocalProfile({ ...first, muscle: 'leg' });
assert.equal(api.getEffortHabit(), null);
api.setLocalProfile({ ...first, name: 'renamed' });
assert.deepEqual(api.getEffortHabit(), habit);
// 小程序生命周期中的每次进入都重新校正；同一轮普通页面返回不重复。
let app;
global.App = value => { app = value; };
global.getApp = () => app;
require('../miniprogram/app');
app.refreshConfig = () => {};
page.onSyncConfig = () => {};
page._loadTotalScore = () => {};
page.closeSheets();
app.onShow();
page.onShow();
assert.equal(page.data.showBleSheet, true);
assert.equal(page.data.bleSheetTab, 'connect');
assert.equal(ble.canTrain(), false);
page.closeSheets();
page.launchGame({ currentTarget: { dataset: { mode: 'cruise' } } });
assert.equal(page.data.showBleSheet, true);
assert.equal(ble.mode, 'idle');
start();
feed(4200);
assert.equal(ble.canTrain(), false);
assert.equal(last.requiredCycles, 1);
cycle();
assert.equal(ble.canTrain(), true);
assert.deepEqual(api.getEffortHabit(), habit);
page.closeSheets();
page.onHide();
page.onShow();
assert.equal(page.data.showBleSheet, false);
assert.equal(ble.canTrain(), true);
page.onHide();
app.onHide();
app.onShow();
page.onShow();
feed(100);
assert.equal(ble.canTrain(), false);
assert.equal(page.data.showBleSheet, true);
assert.equal(page.data.bleSheetTab, 'selfcheck');
page.onStartSelfCheckCal();
feed(4200);
cycle();
assert.equal(ble.canTrain(), true);
for (let k = 0; k < 24; k++) packet(480, 1500, 51);
assert.equal(ble.stats.leadOff, true);
assert.equal(ble.stats.rmsMv, 0);
feed(1200);
assert.equal(ble.stats.leadOff, false);
assert.equal(ble.canTrain(), false);
assert.equal(ble.stats.calibrated, false);
assert.deepEqual(api.getEffortHabit(), habit);
page.onStartSelfCheckCal();
feed(24500);
assert.equal(last.reason, 'weak');
assert.equal(ble.canTrain(), false);
app.onHide();
console.log('首次进入、普通返回、后台重进、摘下重戴、无响应超时、档案保留 OK');
app.onShow();
api.setLocalProfile(second);
assert.equal(api.getEffortHabit(), null);
start();
page.closeSheets();
page.launchGame({ currentTarget: { dataset: { mode: 'cruise' } } });
assert.equal(page.data.bleSheetTab, 'selfcheck');
assert.equal(page.data.showBleSheet, true);
page.onStartSelfCheckCal();
feed(4200);
cycle(); cycle();
api.setLocalProfile(first);
cycle();
assert.equal(api.getEffortHabit(), null);
assert.equal(page.data.scStep2, 'idle');
api.setLocalProfile(null);
assert.equal(api.getEffortHabit(), null);
console.log('换人、换部位、首次引导、保存时身份变化、清除档案 OK');

api.setLocalProfile(first);
start();
feed(4200);
cycle(); cycle(); cycle();
const initial = api.getEffortHabit();
const previousBaseline = ble.stats.baselineMv;
assert.ok(initial && previousBaseline > 0);
const calibration = () => {
  page.onStartSelfCheckCal();
  for (let n = 0; n < 400 && page.data.scCalibrating; n++) packet(55);
};
calibration();
assert.equal(last.reason, 'recheck');
assert.equal(ble.canTrain(), false);
assert.equal(api.fitHistory(api.getLocalProfile(), initial).length, 1);
calibration();
assert.equal(last.stage, 'response');
assert.equal(ble.stats.baselineMv, previousBaseline);
assert.ok(last.candidateMv > 2 * previousBaseline);
feed(800, 150); feed(900, 55);
assert.equal(last.stage, 'done');
assert.ok(ble.stats.baselineMv > 2 * previousBaseline);
assert.equal(ble.canTrain(), true);
for (let i = 0; i < 6; i++) {
  calibration();
  feed(800, 145); feed(900, 55);
  assert.equal(last.stage, 'done');
}
const history = api.fitHistory(api.getLocalProfile(), initial);
assert.equal(history.length, 5);
assert.ok(history[0].recordedAt > history[4].recordedAt);
assert.deepEqual(api.getEffortHabit(), initial);
assert.ok(ble.controlPeak > 0);
const { gameInput } = require('../miniprogram/utils/placement');
const cfg = { targetMinMv: 70, warningThresholdMv: 180, dangerThresholdMv: 260 };
assert.equal(gameInput(50, 50, cfg), 70);
assert.equal(gameInput(50, 30, cfg), 75);
assert.equal(gameInput(50, 7, cfg), 50);
assert.equal(gameInput(260, 50, cfg), 260);
assert.equal(ble.placement.context({ deviceId: 'OTHER', processor: ble.processor }).habit, null);
assert.equal(ble.placement.context({ deviceId: 'TEST', processor: { sampleRateHz: 1200, notch50Hz: true } }).habit, null);
assert.equal(ble.placement.context({ deviceId: 'TEST', processor: { sampleRateHz: 1600, notch50Hz: false } }).habit, null);
page.onResetSelfCheck();
page.openSelfCheck();
const choose = (field, value) => page.onFitOption({ currentTarget: { dataset: { field } }, detail: { value } });
choose('side', 1);
choose('mark', '第 3 格');
assert.equal(page.data.habit, null);
page.onStartSelfCheckCal();
assert.equal(last.requiredCycles, 3);
feed(4300);
cycle(); cycle(); cycle();
assert.equal(last.stage, 'done');
assert.equal(api.getEffortHabit().mark, '第 3 格');
page.onResetSelfCheck();
choose('side', 0);
assert.equal(page.data.fitMark, '');
assert.deepEqual(page.data.habit, initial);
choose('side', 1);
assert.equal(page.data.fitMark, '第 3 格');
assert.equal(ble.canTrain(), false);
api.setLocalProfile(null);
assert.equal(api.getLocalProfile(), null);
console.log('基线漂移二次确认、通过后启用、5 条历史、左右侧与设备隔离、游戏增益限幅 OK');

// 使用内置模拟源跑完整自检，不能写入个人档案。
api.setLocalProfile(second);
page.setData({ profile: second, habit: null });
ble.disconnect();
ble.startSimulator();
page.openSelfCheck();
page.onStartSelfCheckCal();
const originalRandom = Math.random;
Math.random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
for (let i = 0; i < 800 && ble._check; i++) advance(25);
Math.random = originalRandom;
assert.equal(last.mode, 'simulator');
assert.equal(last.stage, 'done');
assert.equal(api.getEffortHabit(), null);
ble.disconnect();
api.setLocalProfile(null);
start();
page.closeSheets();
console.log('完整模拟自检未写入个人档案 OK');
page.onUnload();
require('../miniprogram/pages/game/game');
global.getApp = () => ({ globalData: {} });
page._syncLatestConfig = () => {};
page.onLoad({ mode: 'cruise' });
assert.equal(page.data.guidePhase, 'fit');
page.onQuickCalibrate();
assert.equal(page.data.guidePhase, 'rest');
assert.equal(page.data.calibrating, true);
page.onStartFromGuide();
assert.equal(page.data.showGuide, true);
feed(4500);
assert.equal(page.data.calibrating, true);
assert.equal(page.data.showFit, true);
assert.equal(ble.canTrain(), false);
assert.equal(page.data.guidePhase, 'contract');
feed(800, 100);
assert.equal(page.data.guidePhase, 'release');
feed(800);
assert.equal(page.data.guidePhase, 'done');
assert.equal(page.data.showFit, false);
assert.equal(page.data.calibrating, false);
assert.equal(last.stage, 'done');
assert.equal(last.owner, 'game');
app.onShow();
assert.equal(page.data.guidePhase, 'fit');
assert.equal(page.data.showFit, true);
assert.equal(ble.canTrain(), false);
page.onQuickCalibrate();
feed(4200);
cycle();
assert.equal(ble.canTrain(), true);
page.onQuickCalibrate();
advance(2100);
assert.equal(ble.connected, true);
assert.equal(ble.dataReady(), false);
advance(2100);
assert.equal(ble.connected, true);
assert.equal(ble.streamStalled, true);
assert.equal(page.data.bleConnected, true);
assert.match(page.data.linkHint, /等待肌电数据恢复/);
assert.equal(ble._check, null);
assert.equal(ble.stats.calibrated, false);
feed(1200);
assert.equal(ble.dataReady(), true);
assert.equal(ble.canTrain(), false);
page.onQuickCalibrate();
page.onHide();
assert.equal(ble._check, null);
console.log('游戏校准、无数据超时、取消 OK');
page.setData({ paused: true, showGuide: false, showResult: false, showFit: false });
page.onTogglePause();
assert.equal(page.data.paused, true);
assert.equal(page.data.showFit, true);
page.setData({ showResult: true, showFit: false });
page.onReplay();
assert.equal(page.data.showResult, true);
assert.equal(page.data.showFit, true);
page.onQuickCalibrate();
feed(4200);
cycle();
assert.equal(ble.canTrain(), true);
assert.equal(page.data.showFit, false);
page.setData({ showResult: false, paused: false });
page._resumeCountdown = 0;
index += 40;
packet();
assert.equal(page._waitReason, '');
assert.equal(page._resumeCountdown, 0);
advance(700);
assert.equal(page._waitReason, 'data');
const frozen = page._rmsSamples;
feed(900, 100);
assert.equal(page._rmsSamples, frozen);
assert.equal(page._waitReason, 'data');
feed(300);
assert.equal(page._waitReason, '');
assert.ok(page._resumeCountdown > 0);
assert.equal(page._rmsSamples, frozen);
console.log('单个缺包不触发游戏倒计时，持续中断后待稳定再恢复 OK');
for (let k = 0; k < 18; k++) packet(480, 1500, 51);
assert.equal(page.data.paused, true);
assert.equal(page.data.showFit, true);
assert.equal(ble.canTrain(), false);
const count = page._rmsSamples;
feed(1200);
assert.equal(page._rmsSamples, count);
assert.equal(ble.canTrain(), false);
console.log('游戏继续、重玩、摘下后暂停与统计冻结 OK');

page.onQuickCalibrate();
feed(4400);
cycle();
assert.equal(ble.canTrain(), true);
page.setData({ showResult: false, paused: false, showGuide: false });
const beforeCharging = page._rmsSamples;
packet(100, 0, 50, 1600, 2);
assert.equal(page.data.charging, true);
assert.equal(page.data.paused, true);
assert.equal(page.data.showFit, true);
assert.equal(ble.stats.baselineMv, 0);
assert.equal(ble.canTrain(), false);
page.onQuickCalibrate();
assert.equal(ble._check, null);
feed(1400);
assert.equal(page.data.charging, false);
assert.equal(page.data.paused, true);
assert.equal(page.data.showFit, true);
assert.equal(page._rmsSamples, beforeCharging);
assert.equal(ble.canTrain(), false);
ble.disconnect();
assert.equal(ble.stats.charging, null);
console.log('训练中 RAW 充电标志暂停游戏，断开清除状态，绝不自动恢复 OK');

