# AAW sEMG Core 微信小程序 · 能量飞船巡航 & 后台安全阈值系统

基于 **AAW sEMG Core** 官方 BLE Direct 开源协议（`AAWLab/sEMG-oss`）实现的微信小程序蓝牙肌电互动小游戏与自建后台管理系统。

## 目录结构

- `backend/`：零依赖 Node.js 自建后台服务 + Web 管理台（端口默认 `3000`）
  - `server.js`：REST API（阈值配置、超标告警日志、巡航记录）与 JSON 本地持久化
  - `public/index.html`：浏览器安全阈值管理台（实时调整预警/红线阈值、查看告警与巡航记录）
- `miniprogram/`：原生微信小程序工程（可直接导入微信开发者工具）
  - `utils/aawProtocol.js`：AAW sEMG Core BLE Direct 二进制解码器（`0xE3C3` RAW / IMU / STATUS）+ 50 Hz 陷波 + 滑窗 RMS + EMA 平滑
  - `utils/bleManager.js`：微信 BLE 扫描/连接/MTU 协商/Notify 订阅 + 内置模拟信号器（无硬件也可调试）
  - `utils/signalCheck.js`：每次进入时检查佩戴位置，首次记录三次发力，之后只验证一次发力和放松，详见[首次自检与回放测试](docs/calibration-plan.md)
  - `utils/alertEngine.js`：两级阈值判定 + 持续超标防抖（`sustainDurationMs`）+ 冷却间隔（`cooldownMs`）
  - `utils/api.js`：后台配置同步（带离线本地缓存兜底）与告警/记录上报
  - `pages/index/`：蓝牙扫描连接、模拟模式切换、后台地址与阈值同步
  - `pages/game/`：Canvas 2D「能量飞船巡航」小游戏（绿色安全带、红色安全上限线、实时迷你波形、声光震动告警）
  - `pages/logs/`：超安全阈值告警记录页

## 快速启动

### 1. 启动自建后台与管理台

```bash
cd backend
node server.js
```

启动后在浏览器打开：`http://localhost:3000/` 即可修改安全阈值并查看告警日志。

### 2. 打开微信小程序

1. 打开 **微信开发者工具**，选择「导入项目」，目录选择 `miniprogram/`（测试号或自己的 AppID 均可）。
2. 在开发者工具右上角「详情 → 本地设置」中勾选 **不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书**。
3. **无硬件调试**：直接在首页点击 `🧪 开启模拟信号` → `🚀 进入能量飞船巡航`，点 `⚡ 模拟超标` 即可测试红线告警与后台日志上报。
4. **真机连 AAW sEMG Core**：
   - 将首页后台地址改为电脑局域网 IP（如 `http://192.168.1.100:3000`）并点「同步」；
   - 点击「真机调试」，开启手机蓝牙后点 `🔍 扫描 AAW sEMG Core`，连接 `AAWLab sEMG` 即可实时控制能量飞船。

## 协议参数（AAW sEMG Core BLE Direct）

- Service UUID：`9f9a0001-2e8f-4b70-9f5d-7c4d1c000001`
- DATA Notify UUID：`9f9a0002-2e8f-4b70-9f5d-7c4d1c000001`
- CTRL Write UUID：`9f9a0003-2e8f-4b70-9f5d-7c4d1c000001`
- 数据包头：Little-Endian `0xE3C3`，支持 `0x10`（RAW int16 mV）、`0x11`（IMU）、`0x12`（STATUS 电量/MTU）。
