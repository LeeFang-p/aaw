// node docs/ble-recovery.cjs — 只用内存时钟和微信 BLE 替身，不连接真实设备。
'use strict';
if (require.main !== module) throw new Error('请作为独立脚本运行');
const assert = require('node:assert/strict');
const { SERVICE_UUID, DATA_UUID, CTRL_UUID } = require('../miniprogram/utils/aawProtocol');
const timers = new Map();
let closes = 0;
let now = 10000, id = 0, receive, state, adapter, dials = 0, notifications = 0, linked = false, index = 0;
Date.now = () => now;
function add(fn, delay, repeat) {
  timers.set(++id, { fn, at: now + delay, repeat });
  return id;
}
global.setInterval = (fn, ms) => add(fn, ms, ms);
global.setTimeout = (fn, ms) => add(fn, ms, 0);
global.clearInterval = global.clearTimeout = key => timers.delete(key);
async function tick(ms) {
  const end = now + ms;
  while (true) {
    await new Promise(resolve => setImmediate(resolve));
    const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (!next || next[1].at > end) break;
    const [key, t] = next;
    now = t.at;
    if (t.repeat) t.at += t.repeat;
    else timers.delete(key);
    t.fn();
  }
  now = end;
}

global.wx = {
  onBLEConnectionStateChange(fn) { state = fn; },
  onBluetoothAdapterStateChange(fn) { adapter = fn; },
  onBLECharacteristicValueChange(fn) { receive = fn; },
  stopBluetoothDevicesDiscovery(o) { o.success?.(); o.complete?.(); },
  createBLEConnection(o) { dials++; linked = true; o.success(); },
  closeBLEConnection(o) { closes++; linked = false; if (o.success) o.success(); },
  getConnectedBluetoothDevices(o) { o.success({ devices: linked ? [{ deviceId: 'X' }] : [] }); },
  getBLEDeviceServices(o) { o.success({ services: [{ uuid: SERVICE_UUID }] }); },
  getBLEDeviceCharacteristics(o) { o.success({ characteristics: [{ uuid: DATA_UUID }, { uuid: CTRL_UUID }] }); },
  notifyBLECharacteristicValueChange(o) { notifications++; o.success?.(); },
  writeBLECharacteristicValue(o) { o.success(); },
  getSystemInfoSync() { return { platform: 'android' }; },
  setBLEMTU(o) { o.success(); },
};
const ble = require('../miniprogram/utils/bleManager');
const events = [];
ble.subscribe(e => { if (e.type !== 'emg') events.push(e); });
function send(type = 16, len = 100, deviceId = 'X') {
  const d = new DataView(new ArrayBuffer(len));
  d.setUint16(0, 0xe3c3, true);
  d.setUint8(2, type);
  d.setUint32(8, index, true);
  d.setUint8(18, 40);
  if (type === 18) d.setUint16(24, 3602, true);
  if (type === 16) index += 40;
  receive({ deviceId, characteristicId: DATA_UUID, value: d.buffer });
}
async function healthy(ms) {
  for (let i = 0; i < ms; i += 25) { await tick(25); send(); }
}
async function main() {
  let listener, latest, nearby;
  Object.assign(wx, {
    openBluetoothAdapter(o) { o.success(); },
    getBluetoothAdapterState(o) { o.success({ available: true }); },
    onBluetoothDeviceFound(fn) { listener = fn; },
    offBluetoothDeviceFound(fn) { assert.equal(listener, fn); listener = null; },
    startBluetoothDevicesDiscovery(o) { o.success(); },
    getBluetoothDevices(o) { o.success({ devices: [{ deviceId: 'old', name: 'AAWLab', RSSI: -60 }] }); },
  });
  const collect = (list, count) => { latest = list; nearby = count; };
  await ble.startScan(collect);
  assert.deepEqual(latest, []);
  listener({ devices: [
    { deviceId: 'a', name: 'Unknown', localName: 'AAWLab-Core' },
    { deviceId: 'b', name: 'generic', serviceData: { [SERVICE_UUID.replaceAll('-', '').toUpperCase()]: new ArrayBuffer(0) } },
    { deviceId: 'c', name: 'Unknown' },
  ] });
  assert.equal(nearby, 3);
  assert.equal(latest.length, 2);
  assert.equal(latest[0].name, 'AAWLab-Core');
  listener({ devices: [{ deviceId: 'old', name: 'Unknown', RSSI: -68 }] });
  assert.equal(latest.find(d => d.deviceId === 'old').RSSI, -68);
  const earlier = latest[0];
  await tick(12600);
  assert.equal(ble.recentlySeen(earlier), false);
  assert.equal(latest.length, 0);
  listener({ devices: [{ deviceId: 'a', name: 'AAWLab-Core', RSSI: -65 }] });
  assert.equal(latest.length, 1);
  const stale = listener;
  wx.getBluetoothAdapterState = o => o.success({ available: true, discovering: false });
  await tick(2600);
  assert.equal(events.at(-1).type, 'scanEnded');
  assert.equal(events.at(-1).nearby, 4);
  assert.equal(listener, null);
  ble.stopScan();
  assert.equal(listener, null);
  await ble.startScan(collect);
  stale({ devices: [{ deviceId: 'd', name: 'AAWLab' }] });
  assert.equal(latest.length, 0);
  assert.equal(ble._scanError({ errMsg: 'openBluetoothAdapter:fail auth deny' }).code, 'BLE_AUTH');
  console.log('扫描兼容本地名、服务数据，忽略无关设备和失效回调 OK');
  const dial = ble.connect('X');
  assert.equal(ble.connect('X'), dial);
  await tick(1200);
  await dial;
  assert.deepEqual(events.filter(e => e.type === 'connectStep').map(e => e.step), [2, 3]);
  assert.equal(dials, 1);
  assert.equal(ble.connected, true);
  assert.equal(ble.canTrain(), false);
  state({ deviceId: 'X', connected: false }); // 旧连接回调，当前连接查询正常
  assert.equal(ble.connected, true);
  linked = false;
  state({ deviceId: 'X', connected: false });
  assert.equal(ble.connected, false);
  send();
  assert.equal(ble.connected, false);
  await tick(1250);
  const inflight = ble.connect('X');
  await tick(1200);
  await inflight;
  assert.equal(dials, 2);
  console.log('同设备单路连接、刚连即断、延迟回调、自动与手动重连合并 OK');

  send(18, 30);
  assert.match(ble.batteryLabel(), /^电池电压 3\.602 V/);
  send(16, 22); send(16, 22); send(16, 22);
  assert.equal(ble.startCalibration('index'), false);
  await tick(2000);
  assert.equal(notifications, 3);
  assert.equal(events.filter(e => e.type === 'repair').at(-1).truncated, true);
  assert.equal(ble.connected, true);
  await healthy(1200);
  assert.equal(ble.dataReady(), true);
  assert.equal(dials, 2);
  await tick(650);
  assert.equal(ble.dataReady(), false);
  await healthy(900);
  assert.equal(ble.dataReady(), false);
  await healthy(200);
  assert.equal(ble.dataReady(), true);
  assert.equal(ble.stats.delays, 1);
  assert.equal(ble.stats.missingSamples, 0);
  index += 80;
  send();
  assert.equal(ble.stats.missingSamples, 80);
  console.log('仅状态包、首包截断、重新订阅、短暂延迟与真缺样区分 OK');

  ble.pauseLink();
  await tick(10000);
  assert.equal(dials, 2);
  ble.beginVisit();
  assert.equal(ble.dataReady(), false);
  await healthy(1250);
  assert.equal(ble.dataReady(), true);
  assert.equal(ble._retries, 1);
  await healthy(30000);
  assert.equal(ble._retries, 0);
  const before = notifications;
  await tick(25000);
  assert.equal(ble.connected, true);
  assert.equal(ble.dataReady(), false);
  assert.equal(ble.streamStalled, true);
  assert.equal(notifications, before + 1);
  assert.equal(dials, 2);
  assert.ok(ble.diagnostics().some(r => r.kind === 'streamStalled'));
  await ble.connect('X');
  await assert.rejects(ble.connect('Y'), /手动断开/);
  ble.startSimulator();
  assert.equal(ble.mode, 'ble');
  assert.equal(closes, 0);
  await healthy(1300);
  assert.equal(ble.dataReady(), true);
  assert.equal(ble.streamStalled, false);
  const query = wx.getConnectedBluetoothDevices;
  wx.getConnectedBluetoothDevices = o => o.fail();
  await tick(10000);
  assert.equal(ble.connected, true);
  wx.getConnectedBluetoothDevices = query;
  await healthy(1300);
  linked = false;
  await tick(2200);
  assert.equal(ble.connected, true);
  await tick(2000);
  assert.equal(ble.connected, false);
  for (let n = 0; n < 2; n++) {
    await tick(n === 0 ? 2450 : 3850);
    assert.equal(ble.connected, true);
    linked = false;
    state({ deviceId: 'X', connected: false });
  }
  assert.equal(ble.connected, false);
  assert.equal(dials, 4);
  assert.match(ble.batteryLabel(), /^上次电压 3\.602 V/);
  assert.equal(ble.lastFailure, 'disconnected');
  assert.equal(closes, 0);
  assert.equal(events.filter(e => e.reason === 'reconnect_failed').length, 1);
  assert.ok(ble.diagnostics().every(r => !('samplesMv' in r)));
  console.log('停流 25 秒、查询失败、重复连接均不关闭蓝牙，确认掉线后最多重试两次 OK');

  const cancelled = ble.connect('X');
  await tick(350);
  ble.disconnect();
  const result = cancelled.catch(e => e.message);
  await tick(7000);
  assert.equal(await result, '连接已取消');
  assert.equal(dials, 5);
  assert.equal(ble.connected, false);
  const again = ble.connect('X');
  await tick(1200);
  await again;
  adapter({ available: false });
  assert.equal(ble.connected, false);
  await tick(5000);
  assert.equal(dials, 6);
  adapter({ available: true });
  await tick(2500);
  assert.equal(ble.connected, true);
  ble.disconnect();
  await tick(61000);
  assert.equal(dials, 7);
  assert.equal(ble.diagnostics().length, 0);
  console.log('建连中取消、蓝牙关闭再开启、手动断开、诊断过期 OK');
  const restart = ble.connect('X');
  await tick(1250);
  await restart;
  for (let n = 0; n < 3; n++) {
    assert.equal(ble.connected, true);
    await healthy(4200);
    await tick(4150);
    assert.equal(ble.connected, true);
    linked = false;
    state({ deviceId: 'X', connected: false });
    assert.equal(ble.connected, false);
    await tick(n === 0 ? 2450 : 3850);
  }
  await tick(30000);
  assert.equal(dials, 10);
  assert.equal(ble.connected, false);
  assert.equal(events.filter(e => e.reason === 'reconnect_failed').length, 2);
  assert.equal(closes, 2); // 只有用户取消配对和手动断开
  console.log('电池电压、上次电压、反复真实掉线只自动重试两次 OK');
  const notify = wx.notifyBLECharacteristicValueChange;
  wx.notifyBLECharacteristicValueChange = o => o.fail({ errMsg: '订阅失败' });
  const failure = assert.rejects(ble.connect('X'), /订阅失败/);
  await tick(1400);
  await failure;
  assert.equal(ble.pendingDeviceId, 'X');
  assert.equal(closes, 2);
  wx.notifyBLECharacteristicValueChange = notify;
  const dialCount = dials;
  const retry = ble.connect('X');
  await tick(1300);
  await retry;
  assert.equal(dials, dialCount);
  for (let i = 0; i < 15; i++) { await tick(5000); send(18, 30); }
  assert.equal(ble.pendingDeviceId, '');
  assert.equal(ble.connected, true);
  assert.equal(ble.dataReady(), false);
  assert.equal(closes, 2);
  ble.disconnect();
  assert.equal(closes, 3);
  console.log('订阅失败、仅收到状态包 75 秒均不关闭蓝牙 OK');
  let calls = 0;
  wx.createBLEConnection = () => { calls++; };
  const timeout = assert.rejects(ble.connect('X'), e => e.api === 'createBLEConnection' && e.step === 1);
  await tick(14000);
  await timeout;
  assert.equal(calls, 1);
  assert.equal(closes, 3);
  assert.equal(ble.connected, false);
  assert.equal(ble.diagnostics().at(-1).step, 1);
  ble.pauseLink();
  ble.beginVisit();
  await tick(4000);
  assert.equal(calls, 1);
  assert.equal(ble._connecting, null);
  const late = ble.connect('X');
  await tick(12500);
  linked = true;
  await tick(2000);
  await late;
  assert.equal(calls, 2);
  assert.equal(closes, 3);
  assert.equal(ble.connected, true);
  assert.ok(ble.diagnostics().some(r => r.kind === 'linkRecovered'));
  console.log('建连超时不盲目重拨，系统已连时继续订阅 OK');
}
main().catch(err => { console.error(err); process.exitCode = 1; });
