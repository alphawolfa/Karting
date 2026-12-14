# 卡丁车竞速 · 俯视角 H5 小游戏

原生 Canvas 2D 实现的俯视角卡丁车竞速。自动油门 + 触摸转向 + 三级蓄力漂移（蓝/橙/紫火花）+ 起步加速 + 赛道道具（加速蘑菇 / 追踪导弹 / 护盾 / 香蕉皮 / 氮气罐），零素材程序化音效（引擎 / 胎噪 / 氮气 / 碰撞 / 提示音），10 条赛道（含 2 条简单赛道与冰雪世界 / 火焰山共 4 条默认解锁，另有 6 条需逐关解锁的高难度赛道，带轮胎堆/锥桶障碍物）、4 台属性各异的可解锁车辆、3 个 AI 对手、竞速赛 / 计时赛双模式、第一视角与跟随视角切换、自定义键位、最佳圈幽灵车与回放、金/银/铜奖牌目标与差距提示、最后一圈 / 超车 / 导弹来袭提示、成就与统计、三档 AI 难度、圈速与排名、成绩存档与解锁。

- **零依赖**：没有 Phaser / Cocos / Pixi，也不依赖构建工具
- **单文件可运行**：双击 `index.html` 即可玩，首条赛道数据内联，无加载页
- **场景主题**：每条赛道拥有独立背景（黄昏赛车场 / 红岩峡谷 / 霓虹街区 / 海边断崖 / 针叶林 / 熔岩 / 训练场 / 草原公园 / 冰雪世界 / 火焰山），全部程序化绘制，无图片资源
- **平台收敛**：所有宿主能力走 `PlatformAdapter`，逻辑层不出现任何浏览器全局
- **预留小游戏**：`WxAdapter` 骨架与迁移清单已就位，逻辑层迁移时零改动
- **小地图**：右上角实时显示赛道全貌、起终点线与全部车辆位置，玩家箭头随车头转向
- **赛道卡片预览**：赛道面板中每张卡片左侧带赛道缩略图（主题地面色 + 环形路面 + 起终点线），选赛道前即可看清走向

---

## 1. 运行方式

### 桌面浏览器

直接双击 `index.html`。全部脚本使用经典 `<script>`（非 ES Module），因此 `file://` 协议下也能正常运行。

### 本地服务器（推荐，手机实测用）

```bash
# 任选其一
npx serve .
python -m http.server 8080
```

然后访问 `http://localhost:8080/`。

### 手机

手机与电脑连同一 Wi-Fi，访问 `http://<电脑局域网IP>:8080/`。

> iOS Safari / 微信内置浏览器均可。首次进入显示「准备」，点击屏幕或按任意键后从 3 开始倒计时（该手势同时解锁音频，保证 3/2/1 与 GO 完整发声）。「准备」阶段点左上「操作 / 设置 / 赛道」只会打开对应面板，不会直接发车。新档首局默认「简单」AI，并在开赛后提示自动油门、漂移松手冲刺与倒车减速。

### 操作

| 操作 | 手机 | 桌面 |
|---|---|---|
| 转向 | 按住屏幕左半 / 右半 | `←` `→` 或 `A` `D` |
| 漂移 | 按住底部中央漂移键 | 按住 `↓` |
| 起步加速 | 倒计时最后 1 秒按住「漂移」 | 倒计时最后 1 秒按住 `↓` |
| 氮气 | 按住右下「氮气」键 | 按住 `空格` / `W` / `↑` |
| 倒车 | 按住左下「倒车」键（兼作减速 / 掉头） | 按住 `S` |
| 道具 | 拾取后点「道具」键（最多存 2 个） | `E` |
| 暂停 | 点左上「暂停」键 | `Esc` / `P`（或点左上「暂停」） |
| 暂停菜单 | 继续 / 重来 / 换赛道 / 设置 / 成就与统计 | 同左（鼠标点击；`R` 随时直接重开） |
| 操作说明 | 点左上「操作」键 | 同左（鼠标点击） |
| 视角 | 设置 → 辅助 → 视角（跟随 / 第一视角） | 同左（第一视角：驾驶员平视，带地平线与近大远小） |
| 自定义按键 | 设置 → 按键 → 点右侧键位后按下新键 | 同左（`Esc` / `P` 取消，可一键恢复默认） |
| 设置 | 点左上「设置」键（音效 / 音量 / 障碍物 / 道具 / AI 难度 / 视角 / 按键 / 辅助选项） | 同左（鼠标点击） |
| 成就与统计 | 暂停菜单「成就与统计」 | 同左（鼠标点击） |
| 重开 | 暂停菜单「重来」或结算面板「再来一局」 | `R` |
| 换赛道 | 左上角「赛道」或结算面板「换赛道」 | 同左（鼠标点击；面板内方向键选择、`Enter` 开赛） |
| 比赛模式 | 「赛道」面板顶部切换「竞速赛 / 计时赛」 | 同左（鼠标点击） |
| 车库 | 左上「赛道」→「车库」，或暂停菜单「车库」 | 同左（面板内方向键选择、`Enter` 使用） |

> 车辆为自动油门，不需要按加速键；倒车键也可当减速 / 掉头用。手机上的「道具」键在漂移键右侧。

---

## 2. 目录结构

```
index.html                     入口（H5，按依赖顺序加载脚本）
src/
  config.js                    全局配置：唯一数值入口
  main.js                      启动装配：adapter → renderer → 存档 → 赛道 → 场景 → 主循环
  adapter/
    platform.js                PlatformAdapter 接口定义（契约 + 注释）
    h5.js                      H5 实现：DOM / localStorage / rAF / touch / 生命周期
    h5-audio.js                H5 程序化音效：WebAudio 合成引擎 / 胎噪 / 氮气 / 提示音
    wx.js                      微信小游戏预留骨架（本期抛「未实现」）
  track/
    geometry.js                赛道几何唯一实现：平滑/重采样/边界/曲率/最近点/线段相交
    tracks.js                  赛道元数据 + 注册表（首条内联，其余按需加载）
    data/canyon-loop.js        第 2 条赛道数据（按需加载）
    data/neon-grid.js          第 3 条赛道数据（按需加载）
    data/cliff-hairpin.js      高难度赛道：断崖发卡（需解锁，按需加载）
    data/serpent-ridge.js      高难度赛道：蛇脊山道（需解锁，按需加载）
    data/lava-abyss.js         极限赛道：熔岩深渊（需解锁，按需加载）
    data/snow-peak.js          专家赛道：冰雪世界（默认解锁，按需加载）
    data/flame-mountain.js     极限赛道：火焰山（默认解锁，按需加载）
    data/rookie-yard.js        简单赛道：新手训练场（默认解锁，按需加载）
    data/breeze-loop.js        简单赛道：清风环道（默认解锁，按需加载）
  entities/
    kart.js                    车辆物理实体（固定步长）
    ai-driver.js               AI 车手（循迹 / 弯道限速 / 随机扰动）
  engine/
    loop.js                    固定步长主循环 + 渲染插值 + 暂停
    camera.js                  跟随相机 + 渲染插值
    draw-utils.js              通用绘制工具（圆角矩形 / UI 缩放系数）
    input.js                   触摸/键盘输入聚合（含漂移键命中）
    audio.js                   音效调度：把比赛状态翻译成音效事件（纯逻辑）
    control-layout.js          触控按钮几何（输入与 UI 共用）
    collision.js               圆形碰撞推挤
    race-state.js              倒计时 / 计圈 / 计时 / 排名 / 奖牌目标
    ghost.js                   计时赛幽灵：最佳圈轨迹采样与回放（纯逻辑）
    achievements.js            成就定义与解锁判定（纯逻辑）
    garage.js                  车库：车辆清单 / 解锁判定 / 物理倍率（纯逻辑）
    progress.js                成绩 / 统计 / 成就 / 设置存档，解锁与幽灵轨迹
    skid-marks.js              胎痕环形缓冲
    particles.js               粒子池（漂移火花 / 出界扬尘 / 碰撞迸溅）
    item-system.js             道具系统（道具箱 / 随机道具 / 追踪导弹 / 护盾，纯逻辑）
    item-painter.js            道具绘制（道具箱 / 导弹 / 护盾 / 眩晕）
    renderer.js                画布宿主（尺寸 / DPR / 每帧清屏）
    scenery-painter.js         场景主题背景（地面 / 海岸 / 森林 / 霓虹街区…）
    track-painter.js           赛道绘制（俯视）
    first-person-painter.js    第一视角驾驶员平视渲染（透视投影 / 天空 / 公告牌）
    kart-painter.js            车辆绘制
  ui/
    hud.js                     HUD / 倒计时 / 慢动作 / 暂停 / 操作说明 / 结算面板
    minimap.js                 小地图（赛道全貌 + 起终点 + 车辆位置）
    touch-controls.js          虚拟按键
    track-menu.js              赛道选择面板（卡片缩略图预览 / 模式页签 / 键盘选择）
    garage-menu.js             车库面板（车辆选择 / 属性条 / 解锁提示）
    settings-menu.js           设置面板（游戏 / 辅助 / 按键三页：音量、难度、视角、键位等）
    achievements-menu.js       成就与统计面板
  scenes/
    race.js                    比赛场景：世界演化 + 界面状态机
tests/
  audio.test.js                音效系统单元测试（Node 内置 test runner）
  helpers/mock-web-audio.js    WebAudio 节点模拟（严格区分 AudioNode / AudioParam）
```

加载顺序即依赖顺序，见 `index.html`。`wx.js` 不在 H5 入口中加载。

---

## 3. 架构约束

逻辑层（`engine / entities / track / scenes / ui`）**不允许**出现 `document`、`window`、`localStorage`、`Image`、`Audio`、`requestAnimationFrame`、`addEventListener` 等宿主 API，只能通过 `PlatformAdapter`。

自查命令（PowerShell）：

```powershell
Get-ChildItem -Recurse -File src\engine,src\entities,src\track,src\scenes,src\ui |
  Select-String -Pattern '(^|[^.\w])(document|window|localStorage|navigator)\b'
# 期望：无输出
```

`PlatformAdapter` 方法清单（H5 / Wx 签名一致）：

`createCanvas` `getContext` `setCanvasSize` `getSystemInfo`
`storage.get` `storage.set`
`requestAnimationFrame` `cancelAnimationFrame` `now`
`onTouchStart` `onTouchMove` `onTouchEnd` `onKeyDown` `onKeyUp`
`onResize` `onHide` `onShow`
`loadImage` `loadScript` `playAudio` `showToast`
`audioUnlock` `audioSetEnabled` `audioSfx` `audioEngine` `audioSuspend` `audioResume`

---

## 4. 调参手册

所有数值集中在 `src/config.js`，逻辑层不写死任何手感参数。

### 4.1 车辆物理 `physics`

| 参数 | 当前值 | 含义 | 调大 | 调小 |
|---|---|---|---|---|
| `maxSpeed` | 30 | 最高速（m/s） | 更快、弯道更难 | 更稳、更容易控 |
| `accel` | 16 | 自动油门加速度（m/s²） | 起步/出弯更猛 | 加速更线性、更"沉" |
| `coastDrag` | 0.6 | 滑行阻力（1/s，指数衰减） | 松油门掉速快 | 滑行更远 |
| `steerRate` | 2.2 | 最大转向角速度（rad/s） | 转向更灵敏、更易甩尾 | 转向更迟钝、半径更大 |
| `steerSpeedRef` | 8 | 转向生效的参考速度（m/s） | 低速更难转（接近真车） | 低速更灵活 |
| `steerResponse` | 16 | 角速度响应（1/s） | 打舵更"脆" | 打舵更"肉"、有延迟感 |
| `grip` | 18 | 横向速度衰减（1/s） | 更抓地、滑移更小、更稳 | 更容易滑、更有漂移感 |
| `brake` | 28 | 制动减速度（m/s²） | AI 弯前更果断 | AI 弯前更保守 |
| `bodyLength` | 5.4 | 车身长（米） | 车身更长（仅渲染/胎痕） | 更短小 |
| `bodyWidth` | 3.0 | 车身宽（米） | 车身更宽（仅渲染/胎痕） | 更窄 |

> 物理模型：世界速度按「当前车头朝向」分解为前向/横向 → 前向走油门与阻力、横向按 `grip` 指数衰减 → 用旧朝向重组世界速度 → **最后**才旋转车头。车头先转、速度后跟，因此天然产生滑移。

### 4.2 漂移与加速 `physics.drift`

| 参数 | 当前值 | 含义 | 调参方向 |
|---|---|---|---|
| `gripFactor` | 0.38 | 漂移时横向抓地力倍率 | 调小＝更滑更夸张，调大＝更可控 |
| `steerBoost` | 1.35 | 漂移时转向角速度倍率 | 调大＝漂移过弯更狠 |
| `extraDrag` | 0.5 | 漂移额外阻力（1/s） | 调大＝漂移代价更高 |
| `minSpeed` | 8 | 进入漂移的最低速度（m/s） | 调低＝低速也能漂 |
| `minHold` | 0.3 | 最短有效漂移时长（秒） | 调大＝必须长按才给加速 |
| `boostDuration` | 0.5 | 未达一级时的基础加速时长（秒） | 调大＝短漂也有收益 |
| `tiers[0]` | time 0.8 / duration 0.85 | 蓝火花：进入时长 / 松手加速时长（秒） | 调小 time＝更早出蓝火 |
| `tiers[1]` | time 1.7 / duration 1.25 | 橙火花 | 同上 |
| `tiers[2]` | time 2.8 / duration 1.7 | 紫火花 | 同上 |
| `maxBoostDuration` | 1.7 | 加速时长上限（也用于漂移键进度弧） | — |
| `boostSpeedMul` | 1.25 | 加速期间极速倍率 | 调大＝冲刺更快 |
| `boostAccelMul` | 2.2 | 加速期间加速度倍率 | 调大＝松手瞬间更"弹" |

> 漂移改为**三级蓄力**：连续漂移 0.8 / 1.7 / 2.8 秒，车尾依次喷出蓝 / 橙 / 紫火花，松手后分别获得 0.85 / 1.25 / 1.7 秒加速；不足 0.8 秒按 `boostDuration` 给基础加速。

### 4.3 倒车 `physics.reverse`

| 参数 | 当前值 | 含义 | 调参方向 |
|---|---|---|---|
| `maxSpeed` | 10 | 最高倒车速度（m/s ≈ 36 km/h） | 调大＝倒得更快、更难控 |
| `accel` | 14 | 倒车加速度（m/s²） | 调大＝倒车响应更直接 |

> 倒车时自动油门自动让位，车头转向逻辑保持不变（按左车头往左打），掉头后可直接挂挡前进。

### 4.4 氮气 `physics.nitro`

| 参数 | 当前值 | 含义 | 调参方向 |
|---|---|---|---|
| `duration` | 1.6 | 满槽可持续时间（秒） | 调大＝一次冲刺更久 |
| `rechargeTime` | 7 | 空槽充满所需时间（秒） | 调大＝氮气更稀缺 |
| `speedMul` | 1.28 | 氮气期间极速倍率 | 调大＝冲刺更快（软上限，实际会略微超出） |
| `accelMul` | 2.6 | 氮气期间加速度倍率 | 调大＝按下去更"窜" |
| `minActivate` | 0.15 | 启动所需最低槽量 | 调大＝必须攒够才能用 |

> 耗尽后进入锁定状态，必须松手再按才能再次点火，避免贴着空槽抽搐。倒车或静止时氮气不生效。

### 4.5 出界惩罚 `physics.offTrack`

| 参数 | 当前值 | 含义 |
|---|---|---|
| `maxSpeedFactor` | 0.55 | 出界时最高速的比例 |
| `extraDrag` | 3.0 | 出界额外阻力（1/s） |
| `speedResponse` | 6 | 超速收回的收敛速度（1/s） |
| `pullStrength` | 11 | 朝中心线的回拉加速度（m/s²），调大＝回拉更强 |
| `resetAfter` | 2.0 | 持续出界多少秒后复位 |
| `resetInvincible` | 0.5 | 复位后无敌时间（秒） |
| `resetSpeedFactor` | 0.35 | 复位初速 = `maxSpeed × 该值` |

### 4.6 碰撞 `physics.collision` / `physics.obstacle`

| 参数 | 当前值 | 含义 |
|---|---|---|
| `collision.radius` | 1.45 | 车与车碰撞圆半径（米），调大＝更容易互相推开 |
| `collision.restitution` | 0.32 | 弹性，0＝完全吸收，1＝完全弹开 |
| `collision.separation` | 0.5 | 每步位置分离比例，调大＝分离更快但可能抖 |
| `obstacle.hitBounce` | 0.35 | 撞固定障碍物后的法向反弹比例 |
| `obstacle.keepSpeed` | 0.45 | 撞击后保留的切向速度比例，调小＝撞一下更疼 |
| `obstacle.hitCooldown` | 0.35 | 撞击后的免疫时间（秒），期间只沿障碍物滑动、不重复扣速 |
| `obstacle.separation` | 1.0 | 障碍物位置分离比例，1＝一步推出，不会卡进去 |
| `obstacle.minImpactSpeed` | 3 | 低于该撞击速度（m/s）只分离不扣速 |

> 正面全速撞轮胎堆约损失 65% 速度；贴着障碍物蹭过去只会被"推开"并轻微掉速，不会卡死。

### 4.7 AI `ai`

| 参数 | 当前值 | 含义 |
|---|---|---|
| `lookAhead.base` / `perSpeed` | 7 / 0.55 | 前视距离 = base + 速度 × perSpeed（米） |
| `steerGain` | 2.1 | 转向 P 增益，调大＝更贴线但可能蛇形 |
| `scan.start` / `end` / `extra` | 0.3 / 1.5 / 8 | 弯道曲率扫描区间（秒 × 速度 + 米） |
| `noise.*` | 1.0~2.4s / 6% / 0.08 | 速度与转向的随机扰动 |
| `avoid.range` | 32 | 障碍物感知距离（米），调大＝更早开始绕行 |
| `avoid.clearance` | 2.2 | 绕行路线与障碍物边缘的横向余量（米） |
| `avoid.detect` | 4.5 | 判定"挡路"的额外余量（米），覆盖弯中横向漂移 |
| `profiles[].speedScale` | 1.00 / 0.96 / 0.93 | 各 AI 的极速比例 |
| `profiles[].cornerAccel` | 56 / 50 / 45 | 过弯允许的横向加速度，越大越敢快 |
| `profiles[].lane` | −2.2 / 2.2 / 0 | 车道偏移（米），让三台车走不同线 |
| `cruise.speedFactor` / `laneInset` | 0.30 / 1.8 | AI 各自完赛后靠边巡航的速度比例与距路缘余量 |
| `difficulty.easy.*` | speed 0.90 / corner 0.84 / noise 1.35 | 简单：更慢、更保守、失误更多 |
| `difficulty.normal.*` | 1.00 / 1.00 / 1.00 | 普通：原始强度 |
| `difficulty.hard.*` | 1.08 / 1.12 / 0.55 | 困难：更快、更敢过弯、更少失误 |

AI 目标速度：`v = √(cornerAccel × 难度系数 × 前方最小转弯半径)`，再乘 `speedScale × 难度系数` 与随机扰动。难度在设置面板切换，下一帧立即生效。新档默认「简单」，熟悉后再调高。

AI 跑完自己的全部圈数后会切换到「靠边巡航」：目标速度降到 `ai.cruise.speedFactor`，车道靠向路肩一侧，仍继续循迹与避障，避免停在赛车线上挡住仍在比赛的车。

### 4.8 其它

| 分组 | 关键参数 | 说明 |
|---|---|---|
| `camera` | `viewHeight` 72 / `followLead` 0.05 / `maxLead` 2 / `leadResponse` 4.5 / `followSmoothing` 14 | 视角高度越小越贴近；前视量刻意压小并做平滑，跟随更硬、镜头紧贴车辆，转向时不随速度方向甩动（防晕） |
| `camera.firstPerson` | `eyeHeight` 1.05 / `horizon` 0.46 / `fovY` 70 / `near` 0.9 / `far` 150 / `cockpitRatio` 0.22 | 第一视角独立透视渲染：眼高与视场角决定开阔度（70° 垂直 ≈ 97° 水平），底部叠加引擎盖 / 仪表台 / 方向盘座舱 |
| `input.defaults` | `left/right/drift/nitro/reverse/item` 各动作默认键集合 | 设置 → 按键可自定义；自定义后该动作只使用自定义键，存档 `settings.keymap` |
| `runtime.quality` | `evalFrames` 120 / `lowFps` 45 / `highFps` 56 / `lowWindows` 2 / `highWindows` 4 / `step` 0.5 | 自适应画质：连续低帧降渲染像素比，恢复流畅后再逐步升回 |
| `race` | `countdown` 3 / `goFlash` 0.9 / `lineOverhang` 12 / `grid.*` / `startBoost.window` 0.9 / `duration` 1.1 | 倒计时、GO 停留、检测线外延、发车网格、起步加速 |
| `effects` | `skidLife` 2.4 / `skidMax` 260 / `skidMinSlip` 2.2 / `slowMoScale` 0.25 / `slowMoDuration` 1.3 | 胎痕与冲线慢动作 |
| `effects.particles` | `max` 260 / `drift.rate` [0, 14, 24, 36] / `dust.rate` 24 / `impact.count` 9 | 粒子池上限与各类发射速率 |
| `effects.shake` | `decay` 3.2 / `maxOffset` 7 / `kartHit` 0.3 / `obstacleHit` 0.55 | 屏幕震动衰减、最大偏移（CSS px，按真实时间振荡）与触发强度 |
| `audio` | `masterVolume` 0.5 / `engineVolume` 0.4 / `sfxVolume` 0.9 | 程序化音效三段音量（见 4.9） |
| `ui` | `steerButton.*` / `driftButton.*` | 按钮半径 = 屏高 × `radiusRatio`，再夹在 min/max |
| `ui.minimap` | `sizeRatio` 0.20 / `minSize` / `maxSize` / `topGap` | 小地图尺寸与位置（见 4.10） |
| `render` | `colors` / `kartPalettes` / `minimap` / `scenery` | 全部配色与场景主题；AI 配色按 `profiles[].palette` 取 |
| `track` | `lengthScale` 1.5 / `sampleStep` 2.5 / `kerbWidth` 1.25 / `startColumns` 10 | 控制点围绕形心等比放大，`1.5` = 单圈长度 +50%（改为 `1` 恢复原始尺寸）；采样间距决定出界与 AI 精度 |

### 4.9 音效 `audio`

零音频素材：引擎轰鸣、胎噪、氮气、碰撞、道具拾取 / 发射 / 投掷 / 补气 / 滑倒 / 命中 / 护盾、倒计时/过圈提示全部用振荡器 + 白噪声实时合成。引擎声按单缸卡丁车建模：三层振荡器（基频锯齿 + 微失谐副本 + 高八度方波）叠加后经软削波失真与低通滤波，再用点火频率的 LFO 做增益脉冲调制，并混入随转速变亮变响的排气噪声；转速升高时音高、亮度和粗糙度同步上升。H5 端在首次触摸 / 鼠标 / 按键手势里创建 AudioContext；首次进入时倒计时会停在「准备」，等这次手势解锁音频后再从 3 完整倒计时，避免开赛音效被浏览器自动播放策略吞掉。切后台或竖屏时自动挂起。

| 参数 | 当前值 | 含义 |
|---|---|---|
| `masterVolume` | 0.5 | 总音量（0~1） |
| `engineVolume` | 0.4 | 引擎 / 胎噪 / 氮气 / 出界等持续音的相对音量 |
| `sfxVolume` | 0.9 | 倒计时、过圈、碰撞、UI 等一次性音效的相对音量 |

> 设置面板的「音效」开关写入存档 `settings.sound`，关闭后引擎与音效立即静音并持久化；音效不占用首屏加载，不产生任何网络请求。

### 4.10 小地图 `ui.minimap` / `render.minimap`

| 参数 | 当前值 | 含义 |
|---|---|---|
| `sizeRatio` | 0.20 | 尺寸 = 屏幕高度 × 该比例（正方形） |
| `minSize` / `maxSize` | 76 / 150 | 尺寸上下限（CSS px） |
| `margin` | 12 | 距屏幕右边缘的间距，随 UI 缩放系数放大 |
| `topGap` | 46 | 距顶部的额外偏移，让开右上角「总用时 / 最佳单圈」面板 |
| `render.minimap.*` | — | 底板 / 路面 / 路缘 / 起终点 / 车辆配色 |

> 缩放与居中由 `track.bounds` 自动推导，换赛道不需要重摆小地图：赛道越狭长，路带越细，四周内边距固定为尺寸的 12%。计时赛的幽灵车在小地图上显示为青色空心点。

### 4.11 调参速查

| 想要 | 改哪里 |
|---|---|
| 车更"飘"、漂移更夸张 | `grip ↓`、`drift.gripFactor ↓`、`drift.steerBoost ↑` |
| 车更稳、更像抓地跑法 | `grip ↑`、`drift.gripFactor ↑`、`steerResponse ↓` |
| 节奏更快 | `maxSpeed ↑`、`accel ↑`、`camera.viewHeight ↓` |
| AI 更强 | `profiles[].speedScale ↑`、`cornerAccel ↑`、`steerGain ↑` |
| AI 更"人性化"、会失误 | `ai.noise.speed ↑`、`ai.noise.steer ↑`、`cornerAccel ↓` |
| 出界惩罚更重 | `offTrack.maxSpeedFactor ↓`、`extraDrag ↑`、`resetAfter ↓` |
| 漂移收益更明显 | `drift.tiers[].duration ↑`、`boostAccelMul ↑`、`drift.extraDrag ↓` |
| 起步加速更爽 | `race.startBoost.duration ↑`、`window ↑` |
| 撞击反馈更强 | `effects.particles.impact.count ↑`、`effects.shake.obstacleHit ↑` |
| 镜头更稳、不容易晕 | `camera.followLead ↓`、`maxLead ↓`、`leadResponse ↓`、`effects.shake.maxOffset ↓` |
| 音效更响 / 更安静 | `audio.masterVolume`、`audio.engineVolume`、`audio.sfxVolume` |
| 氮气更爽 | `nitro.speedMul ↑`、`nitro.accelMul ↑`、`nitro.duration ↑` |
| 氮气更稀缺 | `nitro.rechargeTime ↑`、`nitro.duration ↓`、`nitro.minActivate ↑` |
| 车辆更强 / 更有差异 | `garage.karts[].tuning` 各倍率 ↑ / 拉开差距 |
| 倒车更利索 | `reverse.accel ↑`、`reverse.maxSpeed ↑` |
| 道具箱更密集 / 更稀疏 | `items.box.rows` 增加 / 减少进度点 |
| 道具更强 | `items.mushroom.boostDuration ↑`、`items.missile.stunTime ↑`、`items.shield.duration ↑` |
| 香蕉皮更疼 / 更持久 | `items.banana.stunTime ↑`、`items.banana.life ↑` |
| 氮气补给更强 | `items.nitroCan.fill ↑`（上限 1，1 = 补满） |
| 导弹更难躲 / 更好躲 | `items.missile.turnRate ↑ / ↓`、`items.missile.speed ↑ / ↓` |
| 奖牌更难 / 更容易 | `race.medals.gold / silver / bronze` 平均速度 ↑ / ↓ |
| 幽灵更顺滑 / 更省存档 | `race.ghost.sampleInterval ↓ / ↑` |
| AI 更难 / 更简单 | 设置面板切难度；或改 `ai.difficulty.*` |

### 4.12 道具系统 `items`

赛道按进度比例自动铺 3 排道具箱（`rows`），每排 3 个（`lanes`），位置由中心线推导并自动避开固定障碍物，无需在赛道数据里手摆。

| 参数 | 当前值 | 含义 |
|---|---|---|
| `box.radius` | 1.05 | 道具箱半径（米），同时用于拾取与避让判定 |
| `box.respawn` | 5 | 被拾取后重新出现的时间（秒） |
| `box.rows` | [0.16, 0.44, 0.72] | 三排道具箱的赛道进度比例 |
| `box.lanes` | [-3.2, 0, 3.2] | 同一排的横向车道（米，左正右负，会自动夹到路面内） |
| `box.obstacleGap` | 0.6 | 与固定障碍物的额外净距（米） |
| `pickupRadius` | 2.6 | 拾取判定距离（米，车中心到箱中心） |
| `weights` | mushroom .30 / missile .24 / shield .16 / banana .18 / nitroCan .12 | 随机道具权重 |
| `mushroom.boostDuration` | 1.2 | 加速蘑菇的冲刺时长（秒），与漂移加速共用 `boostTime` |
| `missile.speed` | 38 | 导弹飞行速度（m/s） |
| `missile.turnRate` | 3.4 | 追踪转向角速度（rad/s），越大越难甩掉 |
| `missile.life` | 6 | 最长飞行时间（秒） |
| `missile.armTime` | 0.25 | 发射后的安全期（秒），期间不会误伤发射者 |
| `missile.stunTime` | 1.1 | 命中后的失控时间（秒） |
| `missile.speedKeep` | 0.25 | 命中瞬间保留的速度比例 |
| `shield.duration` | 10 | 护盾持续时间（秒），可抵挡一次导弹 |
| `banana.dropBehind` | 2.8 | 香蕉皮掉落点距车中心的距离（米，沿车尾方向） |
| `banana.radius` | 0.8 | 陷阱半径（米），命中判定再加车辆碰撞圆 |
| `banana.armTime` | 0.35 | 落地安全期（秒），期间只有投掷者免疫 |
| `banana.life` | 25 | 香蕉皮存在时间（秒），超时自动消失 |
| `banana.stunTime` / `spinRate` / `speedKeep` | 0.75 / 6.5 / 0.45 | 命中后失控时长、自转角速度、保留速度比例 |
| `nitroCan.fill` | 1 | 氮气罐补充的氮气槽比例（1 = 补满），同时解除耗尽锁定 |
| `ai.shieldDelay` / `useDelayMin` / `useDelayMax` | 0.15 / 0.4 / 1.4 | AI 拾取后的使用延迟（秒） |

规则说明：

- 车辆压过道具箱即随机获得「加速蘑菇 / 追踪导弹 / 护盾 / 香蕉皮 / 氮气罐」，最多持有 2 个；按键先用当前道具，用完后第二格自动补位，按钮右上角角标显示剩余数量
- 两格都满时压箱不再拾取，箱子保持原状；空手或只有一格时压箱必定触发
- 导弹锁定发射瞬间排名在发射者前方、距离最近的一辆车；领先者没有前车时导弹直线飞行
- 香蕉皮丢在车尾约 2.8 米处，存在 25 秒；压到的车（包括投掷者本人）失控打转 0.75 秒，护盾不能抵挡
- 氮气罐立即补满氮气槽并解除「耗尽需松手」的锁定；槽已满时使用不会溢出
- 护盾只抵挡导弹，不减免撞墙 / 撞车 / 香蕉皮损失；被护盾挡下的导弹会爆成蓝色火花
- AI 会正常拾取道具，并按难度延迟自动使用，不需要玩家额外操作
- 设置面板可整体关闭「道具补给」；关闭后道具箱与香蕉皮隐藏，已持有道具、飞行中的导弹立即清空

### 4.13 计时赛与奖牌

赛道面板顶部可切换「竞速赛 / 计时赛」，两套成绩分开记账：

| 模式 | 对手 | 道具 | 解锁 | 记录 |
|---|---|---|---|---|
| 竞速赛 | 3 台 AI | 可开关 | 完赛解锁下一条 | 最佳单圈 / 总成绩 / 名次 / 奖牌 |
| 计时赛 | 无 | 强制关闭 | 不解锁 | 最佳单圈 / 总成绩 / 奖牌 |

- **幽灵车**：计时赛中每圈按 `sampleInterval` 采样玩家轨迹，刷新个人最佳圈时写入存档；之后同赛道计时赛会回放这圈的最佳轨迹（半透明青色幽灵，小地图上为空心点）。幽灵完赛后 1 秒淡出
- **奖牌**：目标时间 = 赛道单圈长度 × 圈数 ÷ 平均速度，无需逐条标定；默认金 27 / 银 24.5 / 铜 21.5 m/s，完赛结算显示本场奖牌与「新奖牌」提示
- 切换模式只影响下一次开赛；暂停菜单里的「重来」保持当前这局的模式
- 暂停菜单的「换赛道」会保持暂停状态：关闭赛道面板回到暂停菜单，选中新赛道后直接开赛
- 赛道面板可用 `Esc` / `P` 关闭；点击当前赛道（模式未变）只关闭面板，不会误触重开
- 赛道面板支持键盘：`←` `→` `↑` `↓`（含 `A` `D` `W` `S`）循环切换高亮赛道，`Enter` 开赛；与鼠标点击行为一致，未解锁赛道会给出提示
- 点击未解锁赛道卡片会给出提示，而不是无响应
- 卡片预览：赛道面板打开时会预载其余赛道数据，卡片左侧绘制该赛道的缩略图（主题地面色 + 环形路面 + 起终点线）；锁定赛道缩略图变暗并叠加锁图标，数据到达后自动补齐，不影响选中与开赛

| 参数 | 当前值 | 含义 |
|---|---|---|
| `race.medals.gold` | 27 | 金牌平均速度（m/s），越大越难 |
| `race.medals.silver` | 24.5 | 银牌平均速度 |
| `race.medals.bronze` | 21.5 | 铜牌平均速度 |
| `race.ghost.sampleInterval` | 0.08 | 幽灵轨迹采样间隔（秒） |
| `race.ghost.maxSamples` | 2400 | 单圈采样上限 |
| `race.ghost.minLap` | 5 | 低于该时长（秒）的圈不记录 |

### 4.14 车库 `garage`

赛道面板顶部「车库」或暂停菜单「车库」打开。车辆属性为倍率，玩家使用独立的 `physics` 副本，AI 不受影响。

| 车辆 | id | 极速 | 加速 | 抓地 | 氮气 | 解锁 |
|---|---|---|---|---|---|---|
| 赤焰 | `ember` | 1.00 | 1.00 | 1.00 | 1.00 | 默认 |
| 青蜂 | `jade` | 0.97 | 1.12 | 1.05 | 0.95 | 获得 1 枚金牌 |
| 银翼 | `silver` | 1.07 | 0.96 | 0.93 | 1.04 | 赢得 1 场竞速赛 |
| 紫曜 | `violet` | 1.03 | 1.03 | 1.02 | 1.06 | 完成 10 场比赛 |

| 参数 | 含义 |
|---|---|
| `garage.defaultId` | 默认车辆；存档缺失 / 车辆失效时回退 |
| `garage.karts[].tuning.speed` | 极速倍率，乘到 `physics.maxSpeed` |
| `garage.karts[].tuning.accel` | 加速度倍率，乘到 `physics.accel` |
| `garage.karts[].tuning.grip` | 抓地力倍率，乘到 `physics.grip` |
| `garage.karts[].tuning.nitro` | 只放大 `nitro.speedMul / accelMul` 超出 1 的部分 |
| `garage.karts[].unlock` | `default` / `golds` / `wins` / `races` / `tracks` + `count` |

- 解锁条件读取 `ProgressStore.data.stats`（金牌 / 夺冠 / 总场次）与已解锁赛道数，达到后自动可用
- 选择结果写入存档 `settings.kart`，下一局继续使用；车库内切换会立即更新车身配色与手感
- 车库支持方向键 / `WASD` 循环选择、`Enter` 使用，鼠标 / 触摸直接点卡片；点空白或「完成」返回

---

## 5. 赛道数据格式与新增赛道

### 5.1 数据格式

```js
{
  id: 'sunset-ring',        // 唯一 id，同时是存档 key
  name: '黄昏环道',          // 显示名
  laps: 3,                  // 圈数（建议 2~3）
  roadWidth: 17,            // 路宽（米）
  theme: 'sunset',          // 场景主题（见 5.3，缺省为 grass）
  points: [                 // 中心线控制点（闭合，单位：米）
    [150, 24], [238, 36], [292, 78], /* ... */
  ],
  obstacles: [              // 可选：固定障碍物
    { at: 0.12, lane: -2.2, type: 'tire' },
    { at: 0.36, lane: 1.6, type: 'cone' }
  ]
}
```

约定：

- `points` 会被 Catmull-Rom 平滑成闭合曲线，再按 `track.sampleStep`（2.5 m）等弧长重采样
- 所有赛道统一按 `track.lengthScale`（1.5）围绕控制点形心等比放大：闭合曲线周长按同比例变化，因此单圈长度 = 原始点数据长度 × 1.5；路宽、障碍横向偏移不参与缩放
- **数组首点就是起终点线位置**，方向 = 首点指向次点；应放在直道中段
- 渲染、出界判定、AI 循迹、圈数检测全部由 `points + roadWidth` 推导，不存在第二份赛道数据
- `theme` 决定背景场景（地面材质 + 装饰物），绘制逻辑在 `engine/scenery-painter.js`，配方在 `config.render.scenery.themes`
- 奖牌目标由 `单圈长度 × 圈数 ÷ race.medals 平均速度` 自动推导，新增赛道不需要手填目标时间
- `obstacles` 用「赛道进度比例 + 横向偏移」描述，世界坐标由中心线推导——改赛道形状时障碍物会跟着走
  - `at`：0~1 的圈内进度，0 = 起点线
  - `lane`：横向偏移（米），沿法线方向，左正右负；建议 `|lane| + 障碍半径 ≤ 半路宽`
  - `type`：`'tire'`（轮胎堆，半径 1.3 m）或 `'cone'`（锥桶，半径 0.75 m），也可用 `radius` 自定义

### 5.2 新增一条赛道（4 步）

1. 在 `src/track/data/` 下新建 `<id>.js`：

```js
(function (root) {
  'use strict';
  var Kart = root.Kart;
  Kart.Tracks = Kart.Tracks || {};
  Kart.Tracks['my-track'] = {
    id: 'my-track',
    name: '我的赛道',
    laps: 3,
    roadWidth: 17,
    theme: 'meadow',
    points: [[80, 60], [200, 50], [280, 120], [200, 190], [90, 160]],
    obstacles: [
      { at: 0.2, lane: -2.0, type: 'tire' },
      { at: 0.6, lane: 2.0, type: 'cone' }
    ]
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

2. 在 `src/track/tracks.js` 的 `TRACK_LIST` 末尾追加元数据（顺序即解锁顺序）：

```js
{ id: 'my-track', name: '我的赛道', laps: 3, difficulty: '普通', file: 'src/track/data/my-track.js' }
```

- `difficulty`：仅用于选赛道卡片展示（简单 / 普通 / 进阶 / 挑战 / 专家 / 大师 / 极限）
- `free: true`：默认解锁、不参与解锁链，适合做简单赛道；放在链尾可避免打断顺序解锁

3. 选主题（可选）：`theme` 填 5.3 中任一主题；不写则使用 `grass` 兜底。需要新主题时在 `config.render.scenery.themes` 增加配方，并在 `scenery-painter.js` 里补充对应绘制函数。

4. 调色（可选）：`config.render.kartPalettes` 按需增加 AI 配色。

5. 自检：

```powershell
node --check src/track/data/my-track.js
```

建议的几何验收标准：

| 指标 | 标准 | 原因 |
|---|---|---|
| 单圈长度 | 原始数据 550~800 m，缩放后 825~1200 m | 按 `track.lengthScale` 1.5 换算，配合 30 m/s 极速得到 28~40 s 单圈 |
| 非相邻路段最小间距 | > 路宽 + 5 m | 否则路面会重叠穿模 |
| 最小转弯半径 | ≥ 9 m | 再小内圈会塌陷，视觉上路面打折 |
| 障碍物边缘 | `\|lane\| + radius ≤ 半路宽` | 否则会压到路肩甚至草地 |
| AI 试跑 | 能跑完全部圈数、出界 0 s | 说明路线可跟随 |

> 起终点线不要放在弯心：计圈用「位移线段 × 起终点线」相交判定，放在弯道会让检测线与行车方向夹角过小。

### 5.3 场景主题

每条赛道按 `theme` 选择背景配方（`config.render.scenery.themes`），装饰物由赛道 id 哈希做种子一次性生成，同一赛道每次进入布局一致，无需图片资源。

| theme | 对应赛道 | 背景 |
|---|---|---|
| `sunset` | 黄昏环道 | 暮色草地 + 看台 / 广告牌 / 灯柱 / 树林 |
| `canyon` | 峡谷回环 | 红岩沙地 + 台地 / 巨石 / 仙人掌 |
| `neon` | 霓虹街区 | 夜色街道 + 霓虹楼顶 / 路灯 / 灯牌 |
| `cliff` | 断崖发卡 | 海边断崖 + 海面浪花 / 礁石 / 枯树 |
| `ridge` | 蛇脊山道 | 高山针叶林 + 松树 / 山雾 / 碎石 |
| `lava` | 熔岩深渊 | 火山岩台 + 熔岩池 / 发光裂缝 / 熔岩渗流 |
| `yard` | 新手训练场 | 水泥场地 + 集装箱 / 托盘 / 油桶 / 轮胎墙 |
| `meadow` | 清风环道 | 草原公园 + 阔叶树 / 花丛 / 池塘 |
| `grass` | 兜底 | 最初的草地条纹（无装饰物） |

> 装饰物布点会自动避开路面（`render.scenery.clearance` 为最小净距），不会压到赛道或路肩。

---

## 6. 存档与解锁

- 存储键：`config.runtime.storageKey`（默认 `kart.progress.v1`）
- H5 落 `localStorage`，微信落 `wx.setStorageSync`，由适配层决定
- 结构：

```json
{
  "version": 1,
  "currentTrack": "sunset-ring",
  "tracks": {
    "sunset-ring": {
      "unlocked": true,
      "bestLap": 28.68,
      "bestTotal": 88.12,
      "bestPlace": 2,
      "bestMedal": 2,
      "races": 3,
      "tt": {
        "bestLap": 27.94,
        "bestTotal": 85.31,
        "bestMedal": 1,
        "races": 2
      },
      "ghost": {
        "time": 27.94,
        "samples": [[0, 150, 24, 0], [0.08, 152.1, 24.3, 0.02]]
      }
    }
  },
  "settings": {
    "sound": true,
    "obstacles": true,
    "items": true,
    "infiniteNitro": false,
    "mode": "race",
    "difficulty": "easy",
    "kart": "ember"
  }
}
```

- 解锁链 = `TRACK_LIST` 顺序：**竞速赛跑完当前赛道即解锁下一条**；`free: true` 的赛道默认解锁，不占用解锁链；计时赛不解锁
- 成绩只在更好时覆盖；竞速赛与计时赛分别存在主记录和 `tt` 子记录里
- `bestMedal`：1 金 / 2 银 / 3 铜；`ghost` 只保留最快一圈的采样轨迹（约 8~15 KB / 赛道）
- `settings` 为设置面板选项（音效 / 音量 / 地图障碍物 / 道具补给 / 无限氮气 / 振动 / 减少动态效果 / 左手布局 / 模式 / AI 难度 / 选中车辆），改动立即写回
- `stats` 为累计场次 / 竞速 / 计时 / 夺冠 / 金牌 / 零出界 / 总用时；`achievements` 为已解锁成就 id
- 清档：浏览器控制台执行 `localStorage.removeItem('kart.progress.v1')` 后刷新

---

## 7. 微信小游戏迁移清单

本期只提供骨架（`src/adapter/wx.js`），所有方法当前抛出「未实现」。

### 7.1 换入口

| H5 | 微信小游戏 |
|---|---|
| `index.html` | `game.js`（入口）+ `game.json` + `project.config.json` |
| `<script>` 顺序加载 | `game.js` 里按同样顺序 `require` 各文件 |
| 竖屏遮罩（DOM） | `game.json` 里 `"deviceOrientation": "landscape"` |
| `main.js` 里 `new H5Adapter()` | `new WxAdapter()` |

`game.js` 示例：

```js
// 顺序与 index.html 保持一致
require('./src/config.js');
require('./src/engine/draw-utils.js');
require('./src/adapter/platform.js');
require('./src/adapter/wx.js');
require('./src/track/geometry.js');
require('./src/track/tracks.js');
require('./src/entities/kart.js');
require('./src/entities/ai-driver.js');
require('./src/engine/loop.js');
require('./src/engine/race-state.js');
require('./src/engine/ghost.js');
require('./src/engine/progress.js');
// ... engine / ui / scenes 其余文件
require('./src/main.js');
```

> 各模块统一挂在 `globalThis` 上。若目标基础库没有 `globalThis`，把每个文件末尾的
> `typeof globalThis !== 'undefined' ? globalThis : this` 换成 `GameGlobal` 即可。

### 7.2 要填的 WxAdapter 方法

| 方法 | 对应 wx API | 注意 |
|---|---|---|
| `createCanvas` | `wx.createCanvas()` | 只有一块主画布，必须在使用前创建 |
| `getContext` | `canvas.getContext('2d')` | 低版本基础库需真机验证 `setLineDash` / 渐变；Path2D 不可用时赛道绘制会自动回退逐帧描边 |
| `setCanvasSize` | `canvas.width/height = px` | 改的是后备缓冲；每帧会重设变换 |
| `getSystemInfo` | `wx.getSystemInfoSync()` | 取 `windowWidth/windowHeight/pixelRatio`；横屏固定后 `orientation` 恒为 landscape |
| `storage.get/set` | `wx.getStorageSync` / `wx.setStorageSync` | 同步接口，与 H5 语义一致 |
| `requestAnimationFrame` / `cancelAnimationFrame` | 小游戏全局同名函数 | 直接透传 |
| `now` | `Date.now()` 或 `wx.getPerformance().now()` | 需单调递增 |
| `onTouchStart/Move/End` | `wx.onTouchStart/Move/End/Cancel` | 回调 `e.touches = [{identifier, clientX, clientY}]`，转成 `{id,x,y}`；画布全屏，无需减 rect |
| `onKeyDown/Up` | 无 | 留空实现（小游戏无键盘） |
| `onResize` | `wx.onWindowResize` | 折叠屏/分屏时需要 |
| `onHide/onShow` | `wx.onHide` / `wx.onShow` | 主循环 pause/resume，防止后台跳帧与计时作弊 |
| `loadImage` | `wx.createImage()` | 小游戏没有 DOM `Image`；资源需在包内或先 `wx.downloadFile` |
| `loadScript` | `require()` 或 `wx.loadSubpackage()` | 没有 `<script>` 注入；`require` 同步，回调需异步触发 |
| `playAudio` | `wx.createInnerAudioContext()` | 早期预留；程序化音效 `audio*` 在 Wx 下默认空实现（静音） |
| `audioUnlock` / `isAudioLocked` / `audioSfx` / `audioEngine` / `audioSuspend` / `audioResume` | 可选 | 默认空实现；`isAudioLocked` 用于首次手势前拦住开赛，微信端默认 `false` 即不拦截 |
| `showToast` | `wx.showToast({icon:'none'})` | 可选 |

### 7.3 资源路径怎么改

| 资源 | H5 | 小游戏 |
|---|---|---|
| 赛道数据 | `src/track/data/*.js`（`<script src>` 注入） | 包内相对路径 `require('./src/track/data/xxx.js')` |
| 图片 | 相对路径或 URL | 包内相对路径；远程图先 `wx.downloadFile` 再 `loadImage(临时路径)` |
| 音效 | `new Audio(src)` | `wx.createInnerAudioContext()` + 包内路径 |
| 存档 | `localStorage` | 自动切到 `wx.*StorageSync`，key 不变 |

> `TRACK_LIST` 里的 `file` 字段在迁移时改成小游戏包内路径即可，逻辑层不用动。

### 7.4 迁移后自检

1. 首屏出现「准备 · 点击屏幕 / 按任意键发车」（无白屏）；操作后从 3 开始完整倒计时
2. 触摸左/右半屏能转向，漂移键能触发胎痕与加速
3. 切后台 10 秒回来，计时没有跳变、车辆没有瞬移
4. 跑完一局，杀进程重进，最佳成绩仍在
5. 切换任一按需加载赛道无白屏（按需加载生效）

---

## 8. 移动端实测方式

1. **起服务**：`npx serve .`，记下端口
2. **查 IP**：`ipconfig` 取局域网 IPv4
3. **手机访问**：`http://<IP>:<端口>/`，横屏握持
4. **验证项**：

| 项 | 期望 |
|---|---|
| 进入 | 3 秒内出现 `3-2-1`，无加载页 |
| 小地图 | 右上角显示赛道全貌与起终点线，玩家箭头随车头转动，AI 车点实时移动；道具箱为小方点，锁定玩家的导弹为红色闪烁点 |
| 赛道面板预览 | 赛道面板每张卡片左侧显示该赛道缩略图（主题地面 + 环形路面 + 起终点线），锁定赛道变暗并带锁图标 |
| 转向 | 左半屏/右半屏按住即转，双指同按相互抵消 |
| 漂移 | 按住底部漂移键，车尾甩出并留下胎痕；松开后有明显加速，漂移键外圈显示剩余加速量 |
| 漂移蓄力 | 连续漂移约 1 秒车尾喷蓝火花，2 秒转橙、3 秒转紫；松手加速时长随等级增加 |
| 起步加速 | 倒计时显示「1」时按住漂移键，GO 后车身明显弹出并显示「起步加速!」 |
| 撞击反馈 | 撞轮胎堆/锥桶或蹭到其他车时有火花迸溅与短暂屏幕震动 |
| 音效 | 首次点击 / 按键后从 3 开始完整倒计时；引擎声随速度变化；漂移有胎噪、蓄力升级有提示音，氮气/碰撞/过圈/倒计时各有音效；设置里可关闭并持久化 |
| 出界 | 屏幕边缘泛红 +「出界 · 减速中」，2 秒后自动复位并短暂无敌（车辆闪烁；期间不会被撞或被导弹命中） |
| 障碍物 | 撞上轮胎堆/锥桶会被弹开并明显掉速；贴着蹭则只被推开、轻微掉速 |
| 倒车 / 氮气 | 左下「倒车」能低速后退脱困；右下「氮气」冲刺时蓝色槽环消耗、车尾喷蓝焰 |
| 道具箱 | 赛道上出现发光问号箱，压过即随机获得加速 / 导弹 / 护盾 / 香蕉皮 / 氮气罐，约 5 秒后重新出现 |
| 道具使用 | 点「道具」键（或按 E）使用：蘑菇冲刺、导弹追踪前车并使其打转、护盾抵挡一次导弹、香蕉皮丢在车后让后车打转、氮气罐补满氮气槽；最多存 2 个，用完自动补位，按钮角标显示数量 |
| 道具命中特效 | 踩到香蕉皮爆黄色果皮碎屑 + 黄色冲击波，玩家被命中时顶部提示「打滑！」；使用氮气罐出现青色能量环与放射火花，并提示「氮气补满！」 |
| 道具开关 | 设置里关闭「道具补给」后道具箱隐藏，已持有道具与飞行中的导弹被清空 |
| AI 难度 | 设置里切换「简单 / 普通 / 困难」立即生效；困难档 AI 明显更快、更敢进弯 |
| 车库 | 赛道面板 →「车库」查看 4 台车：已解锁车辆可切换，锁定车辆显示解锁条件；切换后车身配色与手感立即变化 |
| 计时赛 | 赛道面板切到「计时赛」后开赛：没有 AI 与道具箱；顶部显示「计时赛」；完赛不解锁下一条 |
| 幽灵车 | 计时赛跑出一圈后，下一圈出现半透明青色幽灵沿最佳圈轨迹行驶；刷新最佳圈后幽灵自动更新 |
| PB 差分 | 计时赛右上角显示 `PB -0.42s`（绿）或 `PB +0.31s`（红），实时对比个人最佳 |
| 奖牌 | 结算面板出现「奖牌」行，按总用时给出金 / 银 / 铜或未达标；刷新最佳奖牌时显示「新奖牌」 |
| 目标差距 | 结算面板显示「距银牌 1.23s」等下一档奖牌差距；已获金牌显示「已达标」 |
| 最后一圈 / 超车 | 进入最后一圈弹出「最后一圈」横幅；名次变化显示「↑ 超越 / ↓ 被超越」 |
| 导弹警告 | 被导弹锁定时屏幕出现红色方向箭头、「导弹来袭 · 距离」提示与警告音 |
| 暂停 | 点左上「暂停」（或按 Esc/P）出现暂停菜单，世界与计时冻结；可继续 / 重来 / 换赛道 / 设置 / 成就与统计 |
| 操作说明 | 点左上「操作」弹出手机/桌面按键对照表，世界与计时冻结；点任意处关闭 |
| 设置 | 点左上「设置」分「游戏 / 辅助 / 按键」三页：音效、音量滑杆、障碍物、道具、AI 难度、无限氮气、视角、左手布局、振动、减少动态效果、自定义键位，立即生效并持久化 |
| 第一视角 | 设置 → 辅助 → 视角切到「第一视角」：独立的驾驶员平视透视渲染（天空 + 地平线 + 近大远小），底部显示引擎盖 / 仪表台 / 方向盘 |
| 成就与统计 | 暂停菜单打开后显示累计场次 / 用时 / 解锁赛道与 7 项成就；完赛解锁时顶部弹出提示 |
| 最佳圈回放 | 有幽灵记录时结算面板出现「回放」：相机跟随最佳圈轨迹循环播放，点任意处退出 |
| 按钮反馈 | 点击任何 UI 按钮出现绿色波纹；手机开启振动后碰撞 / 过圈 / 导弹命中会短振 |
| 桌面失焦 | 浏览器窗口失焦（Alt-Tab）自动冻结，回焦恢复 |
| 竖屏 | 出现「请横屏游玩」遮罩，主循环与计时暂停 |
| 安全区 | 刘海 / 挖孔屏横屏时，左上入口、右上小地图与底部按键自动避开刘海、圆角与 Home Indicator，不会被系统手势误触 |
| 切后台 | 切走再回来，圈速不跳变 |
| DPR | 高分屏画面清晰但不糊（`maxPixelRatio` 上限 2）；持续低帧时会自动降档，恢复流畅后再逐步升回 |
| 结算 | 冲线有 1.3 秒慢动作，随后弹出名次/总用时/最佳单圈/各圈用时 |
| 存档 | 刷新页面后最佳成绩与解锁状态仍在 |

5. **低端机压测**：Chrome DevTools → Performance → CPU 6x 降速，确认不穿模、不跳帧（物理固定 60Hz，逻辑步长不随帧率变化）；如需观察帧率，把 `config.debug.showFps` 临时改为 true

---

## 9. 已知限制

- 玩家没有独立刹车键（自动油门 + 转向 + 漂移），倒车键可减速 / 掉头；弯道主要靠漂移与出界代价控制速度
- 碰撞是圆形近似，车身两端在挤靠时会略有穿插；导弹命中判定同样是圆形
- 护盾只抵挡导弹，撞车 / 撞障碍物仍然会掉速
- 赛道几何不支持自交（8 字型）赛道，路面多边形会互相覆盖
- 音效为 H5 程序化合成（WebAudio）；微信小游戏端 `audio*` 默认空实现，需要另行接入音频素材
- 幽灵轨迹按 0.08 秒采样并做坐标取整，回放为插值近似；只保存最佳的一圈，不保存整场回放
- 计时赛没有 AI 与道具，且不解锁下一条赛道；需要推进解锁链时请跑竞速赛

---

## 10. 单元测试

音效系统使用 Node 内置测试运行器，零依赖、无需浏览器与音频设备：

```bash
node --test
# 或只跑音效测试
node --test tests/audio.test.js
```

覆盖范围：

| 模块 | 用例 |
|---|---|
| `engine/audio.js` SoundDirector | 倒计时 3/2/1、GO 去重、过圈/完赛、氮气与漂移加速边沿、蓄力升级、碰撞音量缩放、UI 点击、开关静音、reset、pause 幂等、空场景降级 |
| `adapter/h5-audio.js` H5AudioEngine | 手势解锁与上下文复用、恢复挂起、总音量开关、18 种一次性音效的节点数量、未解锁/静音守卫、持续音参数映射与钳制、节点复用、suspend/resume、无 WebAudio 环境降级 |

> 测试目录下的 `helpers/mock-web-audio.js` 严格按 WebAudio 规范建模：`GainNode` 只有 `gain` 参数，节点本身没有 `setTargetAtTime`，因此“把节点当参数用”这类错误会直接让测试失败。
