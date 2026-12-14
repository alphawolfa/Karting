/*!
 * scenes/race.js — 比赛场景
 * ---------------------------------------------------------------------------
 * 第 6 步：赛道按需加载与切换、成绩存档、解锁链、结算后的「再来一局 / 换赛道」。
 * 场景属于渲染层，可以持有 ctx；但它不持有 canvas，也不知道平台细节。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function randRange(range) {
    return range[0] + Math.random() * (range[1] - range[0]);
  }

  function RaceScene(opts) {
    this.config = opts.config;
    this.renderer = opts.renderer;
    this.adapter = opts.adapter;
    this.progress = opts.progress;
    this.track = opts.track;

    // 设置项：跟着存档走（音效 / 障碍物 / 道具 / 无限氮气 / 模式 / AI 难度 / 视角 / 按键）
    this.settings = (this.progress && this.progress.data && this.progress.data.settings) || {
      sound: true,
      volume: 0.5,
      obstacles: true,
      items: true,
      infiniteNitro: false,
      haptics: true,
      reducedMotion: false,
      leftHanded: false,
      mode: 'race',
      difficulty: 'easy',
      kart: 'ember',
      view: 'follow',
      keymap: {}
    };
    if (this.settings.mode !== 'time') this.settings.mode = 'race';
    if (this.settings.view !== 'first') this.settings.view = 'follow';
    if (!this.settings.keymap || typeof this.settings.keymap !== 'object') {
      this.settings.keymap = {};
    }
    if (!this.config.ai.difficulty[this.settings.difficulty]) {
      this.settings.difficulty = 'normal';
    }
    this.keyCapture = null; // 设置面板正在等待新按键的动作 id（null = 未捕获）
    this.obstacles = this.track.obstacles;

    this.input = new Kart.InputController(opts.adapter, this.config, this.settings);
    this.audio = new Kart.SoundDirector(opts.adapter, this.config);
    this.camera = new Kart.Camera();
    // 平滑后的前视偏移（世界坐标，米）：避免镜头随瞬时速度方向甩动
    this._leadX = 0;
    this._leadY = 0;
    this.skidMarks = new Kart.SkidMarks(this.config);
    this.particles = new Kart.Particles(this.config);
    this.player = new Kart.Vehicle({ isPlayer: true, name: '玩家' });

    // 计时赛幽灵：记录最佳圈轨迹并回放
    this.mode = 'race';        // 当前这场比赛的规则（race / time）
    this.menuMode = 'race';    // 赛道面板顶部页签选中的模式（只影响下一次开赛）
    this.menuFocus = 0;        // 赛道面板键盘选中的卡片下标
    this.ghostRecorder = new Kart.GhostRecorder(this.config);
    this.ghostPlayer = new Kart.GhostPlayer(null);
    this.ghostPose = null;
    this._ghostAlpha = 0.42;
    this._ghostPose = { x: 0, y: 0, angle: 0 };
    this._ghostView = {
      palette: this.config.render.ghost,
      invincibleTime: 0,
      boostTime: 0,
      nitroActive: false,
      angularVelocity: 0,
      pose: this._ghostPose,
      getRenderState: function (alpha, out) {
        var o = out || this.pose;
        o.x = this.pose.x;
        o.y = this.pose.y;
        o.angle = this.pose.angle;
        return o;
      }
    };

    this.aiDrivers = [];
    this.karts = [this.player];

    // 按赛道缓存画师：来回换赛道不重复构建几何 / 装饰物
    this._painters = {};
    this._frozenKey = null;      // 冻结画面指纹：状态不变就不重绘
    this._qualityTick = 0;       // 自适应画质评估节流
    this._lowWindows = 0;
    this._highWindows = 0;

    // 流程状态
    this.slowMo = 0;          // 冲线慢动作剩余时长
    this.showResults = false; // 结算面板
    this.menuOpen = false;    // 赛道选择面板
    this.waitingStart = false; // 首次进入等待用户手势（音频解锁后倒计时才开始）
    this.paused = false;      // 手动暂停（世界与计时冻结，渲染继续）
    this.helpOpen = false;    // 操作说明遮罩
    this.settingsOpen = false; // 设置面板
    this.achievementsOpen = false; // 成就与统计面板
    this.garageOpen = false;  // 车库面板
    this.garageFocus = 0;     // 车库键盘焦点
    this.kartDef = null;      // 当前选中的车辆定义
    this._playerConfig = this.config; // 玩家专用的 physics 视图（含车辆属性）
    this.settingsTab = 'game'; // 设置面板当前页签
    this.loadingTrackId = null;
    this.lastResult = null;   // 本场成绩记录结果（新纪录/解锁）
    this.pbDelta = null;      // 计时赛：与个人最佳的时间差（负数为更快）
    this.lastLapFlash = 0;    // "最后一圈"横幅剩余时间
    this.placeFlash = null;   // 名次变化提示 {dir,t,total}
    this.missileWarning = null; // 被导弹锁定时 {angle,dist}
    this.tapFx = null;        // 点击波纹 {x,y,start}
    this.toast = null;        // 轻提示 {text,t,total,tone?}
    this.rings = [];          // 冲击波环特效 {x,y,t,duration,maxRadius,color,width}
    this.replay = null;       // 最佳圈回放状态
    this.canReplay = false;   // 当前赛道是否有可回放的幽灵
    this._volumeDragging = false;
    this._offTrackUsed = false; // 本场是否出过界（零失误成就）
    this._prevPlace = 1;
    this._alertCooldown = 0;
    this._slowAcc = 0;
    this.startBoostFlash = 0; // "起步加速!" 提示剩余时间
    this.rocketArmed = false; // 起步窗口内已按住漂移键
    this._impactCooldown = 0; // 撞击震屏节流

    this._applyViewport();
    this._resetRace(this.track);

    var self = this;
    this.input.onTap(function (x, y) { self._onTap(x, y); });
    this.input.onPause(function () { self.togglePause(); });
    this.input.onKey(function (code) { self._onKey(code); });
    this.input.onTouchMove(function (points) { self._onTouchMove(points); });
    this.input.onTouchEnd(function (points) { self._onTouchEnd(points); });

    // 撞击回调：粒子对任意车生效，震屏与音效只对玩家参与的撞击生效
    this._onKartImpact = function (x, y, impact, a, b) {
      self._emitImpactSparks(x, y);
      if (a === self.player || b === self.player) {
        self.audio.impact('kart', impact);
        self._addShake(impact, self.config.effects.shake.kartHit);
      }
    };
    this._onObstacleImpact = function (x, y, impact, kart) {
      self._emitImpactSparks(x, y);
      if (kart === self.player) {
        self.audio.impact('obstacle', impact);
        self._addShake(impact, self.config.effects.shake.obstacleHit);
      }
    };
  }

  RaceScene.prototype._applyViewport = function () {
    this.camera.setViewport(this.renderer.width, this.renderer.height);
    // 第一视角使用独立的透视渲染，不走相机变换；相机只服务于跟随视角与回放
    this.camera.setViewHeight(this.config.camera.viewHeight);
    this.camera.shakeMaxOffset = this.config.effects.shake.maxOffset;
  };

  /** 当前是否为第一视角（驾驶员平视） */
  RaceScene.prototype._isFirstPerson = function () {
    return !!(this.settings && this.settings.view === 'first');
  };

  /** 按难度档案生成 3 台 AI（车身配色各不相同） */
  RaceScene.prototype._createAi = function () {
    var profiles = this.config.ai.profiles;
    var palettes = this.config.render.kartPalettes;
    var difficulty = this._difficultyPreset();

    for (var i = 0; i < profiles.length; i++) {
      var profile = profiles[i];
      var vehicle = new Kart.Vehicle({
        name: profile.name,
        palette: palettes[profile.palette % palettes.length]
      });

      this.karts.push(vehicle);
      this.race.addRacer(vehicle, { name: profile.name });

      this.aiDrivers.push(new Kart.AiDriver({
        vehicle: vehicle,
        profile: profile,
        track: this.track,
        obstacles: this.obstacles,
        config: this.config,
        difficulty: difficulty,
        seed: 1471 + i * 733
      }));
    }
  };

  RaceScene.prototype._difficultyPreset = function () {
    var table = this.config.ai.difficulty;
    return table[this.settings.difficulty] || table.normal;
  };

  /**
   * 重置一局（可换赛道 / 切模式）
   * @param {Object|null} track 传 null 表示当前赛道重开
   * @param {'race'|'time'} [mode] 不传则沿用设置里的模式
   */
  RaceScene.prototype._resetRace = function (track, mode) {
    this.mode = (mode === 'time' || mode === 'race')
      ? mode
      : (this.settings.mode === 'time' ? 'time' : 'race');
    this.menuMode = this.mode;

    if (track) {
      this.track = track;
      var cached = this._painters[track.id];
      if (!cached || cached.track !== track) {
        cached = this._painters[track.id] = {
          track: track,
          painter: new Kart.TrackPainter(track, this.config)
        };
      }
      this.painter = cached.painter;
      // 第一视角单独透视渲染：复用俯视绘制器生成的场景装饰物与主题
      this.fpPainter = new Kart.FirstPersonPainter(track, this.config);
      this.fpPainter.attach(cached.painter);
      this._frozenKey = null;
    }

    this._applyKart();
    this.race = new Kart.RaceState({ track: this.track, config: this.config });
    this.playerRacer = this.race.addRacer(this.player, { isPlayer: true, name: '玩家' });

    this.aiDrivers = [];
    this.karts = [this.player];
    // 计时赛：单人上赛道，没有 AI，也没有道具箱
    if (this.mode === 'race') this._createAi();

    // 道具系统：道具箱 / 拾取 / 导弹 / 护盾（每局重建，位置由当前赛道推导）
    var self = this;
    this.itemSystem = new Kart.ItemSystem({
      config: this.config,
      track: this.track,
      karts: this.karts,
      race: this.race,
      onPickup: function (kart, item, box) { self._onItemPickup(kart, item, box); },
      onUse: function (kart, item) { self._onItemUse(kart, item); },
      onTrail: function (projectile) { self._onItemTrail(projectile); },
      onHit: function (target, projectile, blocked) {
        self._onItemHit(target, projectile, blocked);
      }
    });

    this._applySettings();

    // 清空特效与起步状态，避免上一局的火花 / 震屏 / 音效状态残留
    this.particles.clear();
    this.rings.length = 0;
    this.audio.reset();
    this.startBoostFlash = 0;
    this.rocketArmed = false;
    this._impactCooldown = 0;
    this._prevItemPressed = false;
    this.camera.trauma = 0;
    for (var i = 0; i < this.karts.length; i++) {
      this.karts[i]._sparkAcc = 0;
      this.karts[i]._dustAcc = 0;
      // 胎痕缓冲已清空，但车辆的上一采样点还停在旧位置：必须失效，
      // 否则新一局第一次漂移会把胎痕从上一局的位置拉一条长线过来
      if (this.karts[i]._skidPrev) this.karts[i]._skidPrev.valid = false;
    }

    this.slowMo = 0;
    this._slowAcc = 0;
    this.showResults = false;
    this.paused = false;
    this.helpOpen = false;
    this.settingsOpen = false;
    this.keyCapture = null;
    this.achievementsOpen = false;
    this.garageOpen = false;
    this.lastResult = null;
    this.pbDelta = null;
    this.lastLapFlash = 0;
    this.placeFlash = null;
    this.missileWarning = null;
    this.tapFx = null;
    this.toast = null;
    this.replay = null;
    this._volumeDragging = false;
    this._offTrackUsed = false;
    this._prevPlace = 1;
    this._alertCooldown = 0;
    this._topRightPanelBottom = 0;
    this._frozenKey = null;
    this.skidMarks.clear();

    // 幽灵：当前赛道的最佳圈轨迹（没有则本局首次刷新时录制）
    this.ghostRecorder.reset();
    this.ghostPlayer = this.progress
      ? new Kart.GhostPlayer(this.progress.getGhost(this.track.id), this.track)
      : new Kart.GhostPlayer(null, this.track);
    this.ghostPose = null;
    this.canReplay = !!(this.progress && this.progress.getGhost(this.track.id));

    this._applyViewport();
    this._spawnGrid();

    // 首次进入且音频仍被浏览器锁定：倒计时先停在「准备」，等手势解锁后完整播放 3/2/1
    this.waitingStart = this._needsStartGate();

    // 新档首局：用一条轻提示把最容易误解的三个机制说清楚
    // （成熟玩家不受影响；完成后 stats.races 会变成 1）
    var stats = this.progress && this.progress.data && this.progress.data.stats;
    if (stats && stats.races === 0) {
      this.toast = {
        text: '自动油门 · 漂移松手冲刺 · 倒车可减速',
        t: 4.2,
        total: 4.2
      };
    }
  };

  /**
   * 浏览器要求在用户手势里创建 AudioContext；在此之前开赛会让倒计时音效静默。
   * 音效关闭或平台不需要解锁时，不拦开赛。
   */
  RaceScene.prototype._needsStartGate = function () {
    return this.settings.sound !== false &&
      !!(this.adapter && this.adapter.isAudioLocked && this.adapter.isAudioLocked());
  };

  /**
   * 发车网格：两列交错排布，AI 在前排、玩家在最后一排，一开始就有追赶目标
   */
  RaceScene.prototype._spawnGrid = function () {
    var grid = this.config.race.grid;
    var track = this.track;
    var start = track.start;
    var angle = Math.atan2(start.tangent.y, start.tangent.x);

    var vehicles = [];
    for (var i = 0; i < this.aiDrivers.length; i++) {
      vehicles.push(this.aiDrivers[i].vehicle);
    }
    vehicles.push(this.player);

    for (var k = 0; k < vehicles.length; k++) {
      var row = Math.floor(k / 2);
      var col = k % 2;
      var back = grid.rowStart + row * grid.rowGap + col * grid.columnStagger;
      var lane = (col === 0 ? -1 : 1) * grid.laneGap;

      var x = start.point.x - start.tangent.x * back + start.normal.x * lane;
      var y = start.point.y - start.tangent.y * back + start.normal.y * lane;

      var vehicle = vehicles[k];
      vehicle.reset(x, y, angle);
      // 预置弧长，AI 第一帧就能算对前视点
      vehicle.trackS = track.nearest(x, y, {}).s;
    }

    this.camera.snapTo(this.player.x, this.player.y);
    // 第一视角使用独立透视渲染，相机保持无旋转（回放 / 跟随共用）
    this.camera.snapRotation(0);
    this._leadX = 0;
    this._leadY = 0;
  };

  RaceScene.prototype.onResize = function () {
    this._applyViewport();
  };

  /** 切后台/暂停：清空输入，避免按键卡住；持续音立即静音 */
  RaceScene.prototype.onPause = function () {
    this.input.clear();
    this.audio.pause();
  };

  /** 把设置项同步到本局：音效 / 音量 / 障碍物 / AI 难度 / 道具（计时赛强制关闭） */
  RaceScene.prototype._applySettings = function () {
    if (this.audio) {
      this.audio.setEnabled(this.settings.sound !== false);
      this.audio.setVolume(typeof this.settings.volume === 'number'
        ? this.settings.volume
        : 0.5);
    }
    this.obstacles = this.settings.obstacles ? this.track.obstacles : [];
    var difficulty = this._difficultyPreset();
    for (var i = 0; i < this.aiDrivers.length; i++) {
      this.aiDrivers[i].obstacles = this.obstacles;
      this.aiDrivers[i].setDifficulty(difficulty);
    }
    if (this.itemSystem) {
      this.itemSystem.setEnabled(
        this.settings.items !== false && this.mode !== 'time'
      );
    }
    // 道具键在计时赛 / 关闭道具补给时不显示，命中区也必须同步关闭
    if (this.input && this.input.setItemButtonEnabled) {
      this.input.setItemButtonEnabled(
        this.settings.items !== false && this.mode !== 'time'
      );
    }
    if (this.settings.reducedMotion) this.camera.trauma = 0;
  };

  /** 修改设置项：立即生效并持久化 */
  RaceScene.prototype.setSetting = function (key, value) {
    this.settings[key] = value;
    if (this.progress) this.progress.setSetting(key, value);
    this._applySettings();
    // 切换视角需要同步改相机纵向视野
    if (key === 'view') this._applyViewport();
    // 打开音效时给一声确认反馈（关闭瞬间由点击音负责收尾）
    if (key === 'sound' && value) this.audio.ui();
  };

  /** 动作 id → 显示名（设置面板按键页签用） */
  RaceScene.prototype._actionName = function (id) {
    var actions = this.config.input.actions;
    for (var i = 0; i < actions.length; i++) {
      if (actions[i].id === id) return actions[i].name;
    }
    return id;
  };

  /**
   * 绑定自定义按键：写入设置并持久化。
   * 同一按键已分配给其它动作时，先清掉旧绑定（该动作恢复默认键）。
   */
  RaceScene.prototype._bindKey = function (action, code) {
    if (!Kart.InputController.isBindableCode(code)) {
      if (this.adapter && this.adapter.showToast) {
        this.adapter.showToast('该按键不可用，请换一个');
      }
      return;
    }
    var keymap = this.settings.keymap;
    var defaults = this.config.input.defaults;
    for (var id in defaults) {
      if (!Object.prototype.hasOwnProperty.call(defaults, id)) continue;
      if (id === action) continue;
      // 其它动作的自定义键：直接让位（该动作恢复默认）
      if (keymap[id] === code) {
        keymap[id] = null;
        continue;
      }
      // 其它动作的默认键：拒绝，避免一个按键同时触发两个动作
      if (!keymap[id] && defaults[id].indexOf(code) >= 0) {
        if (this.adapter && this.adapter.showToast) {
          this.adapter.showToast('该按键已被「' + this._actionName(id) + '」使用');
        }
        return;
      }
    }
    keymap[action] = code;
    this.keyCapture = null;
    if (this.progress) this.progress.setSetting('keymap', keymap);
    this.audio.ui();
    if (this.adapter && this.adapter.showToast) {
      this.adapter.showToast('「' + this._actionName(action) + '」已绑定 ' +
        Kart.InputController.keyName(code));
    }
  };

  /** 恢复默认键位 */
  RaceScene.prototype._resetKeymap = function () {
    this.keyCapture = null;
    this.settings.keymap = {};
    if (this.progress) this.progress.setSetting('keymap', this.settings.keymap);
    this.audio.ui();
    if (this.adapter && this.adapter.showToast) {
      this.adapter.showToast('已恢复默认按键');
    }
  };

  /**
   * 应用当前选中的车辆：
   * 配色写入玩家车辆，属性倍率生成独立的 physics 视图（不改全局配置，AI 不受影响）
   */
  RaceScene.prototype._applyKart = function () {
    var data = this.progress && this.progress.data;
    var id = this.settings.kart;
    var kart = Kart.Garage.get(id);
    if (!kart || !Kart.Garage.isUnlocked(data, id)) {
      kart = Kart.Garage.defaultKart();
      if (kart) this.settings.kart = kart.id;
    }
    if (!kart) return;
    this.kartDef = kart;
    this.player.palette = kart.palette;
    this._playerConfig = {
      physics: Kart.Garage.physicsFor(this.config.physics, kart)
    };
  };

  /** 打开车库：键盘焦点对准当前车辆 */
  RaceScene.prototype._openGarage = function () {
    this.garageFocus = Math.max(0, Kart.Garage.indexOf(this.settings.kart));
    this.garageOpen = true;
    this.audio.ui();
  };

  /** 选择车辆：未解锁给出提示，已解锁立即应用并持久化 */
  RaceScene.prototype._selectGarageKart = function (id) {
    var kart = Kart.Garage.get(id);
    if (!kart) return;
    this.garageFocus = Math.max(0, Kart.Garage.indexOf(id));

    var data = this.progress && this.progress.data;
    if (!Kart.Garage.isUnlocked(data, id)) {
      if (this.adapter && this.adapter.showToast) {
        this.adapter.showToast(Kart.Garage.unlockHint(kart));
      }
      this.audio.ui();
      return;
    }

    this.settings.kart = kart.id;
    if (this.progress) this.progress.setSetting('kart', kart.id);
    this._applyKart();
    this.audio.ui();
    if (this.adapter && this.adapter.showToast) {
      this.adapter.showToast('已选择「' + kart.name + '」');
    }
  };

  /**
   * 手动暂停/继续：只冻结世界与计时，渲染继续（暂停遮罩需要每帧绘制）。
   * 说明/设置遮罩打开时先关遮罩；结算面板与赛道加载期间不响应，避免遮罩挡住按钮。
   */
  RaceScene.prototype.togglePause = function () {
    // 设置面板正在等待新按键：Esc / P 只取消捕获，不关闭面板
    if (this.keyCapture) {
      this.keyCapture = null;
      this.audio.ui();
      return;
    }
    if (this.replay) {
      this.endReplay();
      return;
    }
    if (this.garageOpen) {
      this.garageOpen = false;
      this.audio.ui();
      return;
    }
    if (this.helpOpen) {
      this.helpOpen = false;
      this.audio.ui();
      return;
    }
    if (this.achievementsOpen) {
      this.achievementsOpen = false;
      this.audio.ui();
      return;
    }
    if (this.settingsOpen) {
      this._commitVolume();
      this.settingsOpen = false;
      this.audio.ui();
      return;
    }
    // 赛道面板：Esc / P 关闭并返回上一层（暂停中打开则回到暂停菜单）
    if (this.menuOpen) {
      this.menuOpen = false;
      this.audio.ui();
      return;
    }
    // 开赛前的「准备」阶段：Esc / P 也当作开始手势，而不是暂停
    if (this.waitingStart) {
      this.waitingStart = false;
      this.audio.ui();
      return;
    }
    if (this.loadingTrackId || this.showResults) return;
    this.paused = !this.paused;
    this.audio.ui();
    this.input.clear(); // 清掉暂停瞬间按住的键/触点，恢复后需重新按下
  };

  RaceScene.prototype.restart = function () {
    // 重开沿用本局模式，不受赛道面板里临时切换的页签影响
    this._resetRace(null, this.mode);
  };

  /** 打开赛道面板：页签与键盘焦点都对准当前赛道 */
  RaceScene.prototype._openTrackMenu = function () {
    this.menuMode = this.mode;
    this.menuFocus = Math.max(0, Kart.TrackRegistry.menuIndexOf(this.track.id));
    // 新档第一次打开面板时，把焦点落在「新手训练场」，给新玩家一个更轻松的入口
    var stats = this.progress && this.progress.data && this.progress.data.stats;
    if (stats && stats.races === 0) {
      var rookie = Kart.TrackRegistry.menuIndexOf('rookie-yard');
      if (rookie >= 0) this.menuFocus = rookie;
    }
    this.menuOpen = true;
    // 预载其余赛道数据：卡片缩略图需要几何才能绘制（失败静默，不影响选赛道）
    Kart.TrackRegistry.preload(this.adapter);
  };

  /**
   * 面板键盘导航：赛道面板里方向键（含 WASD）切换选中赛道，Enter 开赛。
   * 其它状态不拦截，保持原有比赛按键。
   */
  RaceScene.prototype._onKey = function (code) {
    // 设置面板按键页签：等待用户按下新键；Esc / P 取消（由 togglePause 处理）
    if (this.settingsOpen && this.keyCapture) {
      if (code === 'Escape' || code === 'KeyP') return;
      this._bindKey(this.keyCapture, code);
      return;
    }

    // 车库面板：方向键切换焦点，Enter 使用；Esc / P 交给 togglePause 关闭
    if (this.garageOpen) {
      var karts = Kart.Garage.list;
      if (!karts.length) return;
      if (code === 'Enter' || code === 'NumpadEnter') {
        var focused = karts[this.garageFocus];
        if (focused) this._selectGarageKart(focused.id);
        return;
      }
      var kartDelta = 0;
      if (code === 'ArrowLeft' || code === 'ArrowUp' ||
        code === 'KeyA' || code === 'KeyW') {
        kartDelta = -1;
      } else if (code === 'ArrowRight' || code === 'ArrowDown' ||
        code === 'KeyD' || code === 'KeyS') {
        kartDelta = 1;
      }
      if (kartDelta) {
        this.garageFocus = (this.garageFocus + kartDelta + karts.length) %
          karts.length;
        this.audio.ui();
      }
      return;
    }

    // 「准备」阶段：面板未打开时除 Esc/P（交给 togglePause）与 R（交给重开点击）外，
    // 任意键都发车；面板打开时按键交给面板处理（赛道面板可用方向键选择）
    if (this.waitingStart && !this.menuOpen && !this.helpOpen &&
      !this.settingsOpen && !this.achievementsOpen) {
      if (code !== 'Escape' && code !== 'KeyP' && code !== 'KeyR') {
        this.waitingStart = false;
        this.audio.ui();
      }
      return;
    }
    if (!this.menuOpen || this.loadingTrackId) return;
    var list = Kart.TrackRegistry.menuList();
    if (!list.length) return;

    if (code === 'Enter' || code === 'NumpadEnter') {
      this._confirmTrackFocus();
      return;
    }

    var delta = 0;
    if (code === 'ArrowLeft' || code === 'ArrowUp' ||
      code === 'KeyA' || code === 'KeyW') {
      delta = -1;
    } else if (code === 'ArrowRight' || code === 'ArrowDown' ||
      code === 'KeyD' || code === 'KeyS') {
      delta = 1;
    } else {
      return;
    }

    var focus = typeof this.menuFocus === 'number' ? this.menuFocus : 0;
    // 首尾循环，避免按到尽头后毫无反馈
    this.menuFocus = (focus + delta + list.length) % list.length;
    this.audio.ui();
  };

  /** Enter：与点击卡片一致——当前赛道且模式未变只关闭，未解锁给出提示，其余直接开赛 */
  RaceScene.prototype._confirmTrackFocus = function () {
    var list = Kart.TrackRegistry.menuList();
    var meta = list[this.menuFocus];
    if (!meta) return;
    this.audio.ui();
    if (this.progress && !this.progress.isUnlocked(meta.id)) {
      // 提示解锁条件：按解锁链顺序取上一条，与面板展示顺序无关
      var index = Kart.TrackRegistry.indexOf(meta.id);
      var prev = Kart.TrackRegistry.list[index - 1];
      if (this.adapter && this.adapter.showToast) {
        this.adapter.showToast('竞速赛完成「' + (prev ? prev.name : '上一关') + '」解锁');
      }
      return;
    }
    if (meta.id === this.track.id && this.menuMode === this.mode) {
      this.menuOpen = false;
      return;
    }
    this.selectTrack(meta.id);
  };

  /**
   * 切换赛道：数据未加载时先按需加载，加载期间保持当前画面继续渲染（不白屏）
   * @param {string} id
   */
  RaceScene.prototype.selectTrack = function (id) {
    if (this.loadingTrackId || !id) return;
    if (this.progress && !this.progress.isUnlocked(id)) return;

    if (Kart.TrackRegistry.isLoaded(id)) {
      this._enterTrack(id, Kart.TrackRegistry.build(id, this.config));
      return;
    }

    var self = this;
    this.loadingTrackId = id;
    Kart.TrackRegistry.load(id, this.adapter, function (err, track) {
      self.loadingTrackId = null;
      if (err || !track) {
        if (self.adapter && self.adapter.showToast) {
          self.adapter.showToast('赛道加载失败，请重试');
        }
        return;
      }
      self._enterTrack(id, track);
    });
  };

  RaceScene.prototype._enterTrack = function (id, track) {
    if (this.progress) this.progress.setCurrentTrack(id);
    this.menuOpen = false;
    this._resetRace(track, this.menuMode);
    // 调试入口保持同步（换赛道后不再指向旧赛道）
    if (Kart.app) Kart.app.track = track;
  };

  /**
   * 点击处理：回放 → 操作说明 → 成就 → 设置 → 暂停 → 赛道面板 → 结算按钮 →
   * 「准备」阶段入口 → 左上角入口
   */
  RaceScene.prototype._onTap = function (x, y) {
    var info = { width: this.renderer.width, height: this.renderer.height };

    if (this.loadingTrackId) return;

    // 回放中：点击任意处退出，回到结算面板
    if (this.replay) {
      this.endReplay();
      this._tapFxAt(x, y);
      return;
    }

    // 车库面板：点车辆选择 / 点完成或空白关闭
    if (this.garageOpen) {
      if (x < 0) return;   // 键盘 R 在车库里不触发重开
      var gHit = Kart.GarageMenu.hitTest(this, info, x, y);
      if (gHit && gHit.type === 'close') {
        this.garageOpen = false;
        this.audio.ui();
      } else if (gHit && gHit.type === 'kart') {
        this._selectGarageKart(gHit.id);
      } else if (x >= 0) {
        this.garageOpen = false;
        this.audio.ui();
      }
      this._tapFxAt(x, y);
      return;
    }

    // 操作说明打开中：点击任意处关闭
    if (this.helpOpen) {
      this.helpOpen = false;
      this.audio.ui();
      this._tapFxAt(x, y);
      return;
    }

    // 成就与统计：点关闭按钮或卡片外关闭
    if (this.achievementsOpen) {
      var al = Kart.AchievementsMenu.layout(info, Kart.Achievements.list.length);
      var outside = x >= 0 && (x < al.x || x > al.x + al.cardW ||
        y < al.y || y > al.y + al.cardH);
      if (Kart.AchievementsMenu.hitTest(info, Kart.Achievements.list.length, x, y) ||
        outside || x < 0) {
        this.achievementsOpen = false;
        this.audio.ui();
        this._tapFxAt(x, y);
      }
      return;
    }

    // 设置面板打开中：页签 / 开关 / 档位 / 音量滑杆，点空白或完成关闭
    if (this.settingsOpen) {
      var hit = Kart.SettingsMenu.hitTest(this, info, x, y);
      // 除继续拖动滑杆外，任何操作都先把音量落盘
      if (!(hit && hit.key === 'volume')) this._commitVolume();
      if (hit && hit.tab) {
        this.audio.ui();
        this.settingsTab = hit.tab;
        this.keyCapture = null;   // 切页签放弃未完成的按键捕获
        this._tapFxAt(x, y);
      } else if (hit && hit.key === 'volume' && typeof hit.value === 'number') {
        this._volumeDragging = true;
        this._setVolume(hit.value, false);
        this._tapFxAt(x, y);
      } else if (hit && hit.action) {
        // 按键页签：进入捕获状态，等待下一次按键
        this.audio.ui();
        this.keyCapture = hit.action;
        this._tapFxAt(x, y);
      } else if (hit && hit.key === 'resetKeymap') {
        this._resetKeymap();
        this._tapFxAt(x, y);
      } else if (hit && hit.key) {
        this.audio.ui();
        this.setSetting(hit.key,
          hit.value !== undefined ? hit.value : !this.settings[hit.key]);
        this._tapFxAt(x, y);
      } else if (hit && hit.close) {
        this.audio.ui();
        this.settingsOpen = false;
        this.keyCapture = null;
        this._tapFxAt(x, y);
      } else if (x >= 0) {
        // 点卡片内空白不关闭（档位文字等非按钮区域），点卡片外才关闭
        var sl = Kart.SettingsMenu.layout(info, this.settingsTab || 'game');
        var inside = x >= sl.x && x <= sl.x + sl.cardW &&
          y >= sl.y && y <= sl.y + sl.cardH;
        if (!inside) {
          this.settingsOpen = false;
          this.keyCapture = null;
        }
        this._tapFxAt(x, y);
      }
      return;
    }

    // 赛道面板优先于暂停遮罩：暂停中也能打开 / 关闭它
    if (this.menuOpen) {
      var hitTrack = Kart.TrackMenu.hitTest(this, info, x, y);
      if (hitTrack && hitTrack.type === 'garage') {
        this._openGarage();
      } else if (hitTrack && hitTrack.type === 'mode') {
        this.audio.ui();
        this.setSetting('mode', hitTrack.mode);
        this.menuMode = hitTrack.mode;
      } else if (hitTrack && hitTrack.type === 'track') {
        this.audio.ui();
        // 点击与键盘共用同一焦点，选中框跟随鼠标
        this.menuFocus = Math.max(0, Kart.TrackRegistry.menuIndexOf(hitTrack.id));
        if (this.progress && !this.progress.isUnlocked(hitTrack.id)) {
          // 未解锁赛道：给出明确反馈，而不是点击后毫无反应
          var index = Kart.TrackRegistry.indexOf(hitTrack.id);
          var prev = Kart.TrackRegistry.list[index - 1];
          if (this.adapter && this.adapter.showToast) {
            this.adapter.showToast('竞速赛完成「' + (prev ? prev.name : '上一关') + '」解锁');
          }
        } else if (hitTrack.id === this.track.id && this.menuMode === this.mode) {
          // 点当前赛道且模式未变：直接返回比赛，避免误触重开
          this.menuOpen = false;
        } else {
          this.selectTrack(hitTrack.id);
        }
      } else if (x >= 0) {
        this.audio.ui();
        this.menuOpen = false;  // 点击空白关闭（键盘不关闭）；暂停中关闭后回到暂停菜单
      }
      this._tapFxAt(x, y);
      return;
    }

    // 暂停菜单：继续 / 重来 / 换赛道 / 设置 / 成就
    if (this.paused) {
      if (x < 0) {          // 键盘 R：暂停中直接重开
        this.audio.ui();
        this.restart();
        return;
      }
      var pl = Kart.HUD.pauseLayout(info);
      if (Kart.HUD.hitButtonRect(pl.cont, info, x, y)) {
        this.togglePause();
      } else if (Kart.HUD.hitButtonRect(pl.restart, info, x, y)) {
        this.audio.ui();
        this.restart();
      } else if (Kart.HUD.hitButtonRect(pl.tracks, info, x, y)) {
        this.audio.ui();
        this._openTrackMenu();   // 保持暂停，关闭面板后回到暂停菜单
      } else if (Kart.HUD.hitButtonRect(pl.settings, info, x, y)) {
        this.audio.ui();
        this.settingsOpen = true;  // 保持暂停，关闭设置后回到暂停菜单
      } else if (Kart.HUD.hitButtonRect(pl.achievements, info, x, y)) {
        this.audio.ui();
        this.achievementsOpen = true;
      } else if (Kart.HUD.hitButtonRect(pl.garage, info, x, y)) {
        this._openGarage();
      }
      this._tapFxAt(x, y);
      return;
    }

    if (this.showResults) {
      var layout = Kart.HUD.resultsLayout(this, info);
      if (x < 0 || Kart.HUD.hitButtonRect(layout.restart, info, x, y)) {
        this.audio.ui();
        this.restart();
      } else if (Kart.HUD.hitButtonRect(layout.tracks, info, x, y)) {
        this.audio.ui();
        this._openTrackMenu();
      } else if (layout.replay && Kart.HUD.hitButtonRect(layout.replay, info, x, y)) {
        this.startReplay();
      }
      this._tapFxAt(x, y);
      return;
    }

    // 「准备」阶段：点左上角「操作 / 设置 / 赛道」先打开对应入口，不直接发车；
    // 点其它位置（含暂停按钮）才解锁音频并开始倒计时
    if (this.waitingStart) {
      if (Kart.HUD.topButtonHit('settings', info, this.config, x, y)) {
        this.audio.ui();
        this.settingsOpen = true;
        this._tapFxAt(x, y);
        return;
      }
      if (Kart.HUD.topButtonHit('help', info, this.config, x, y)) {
        this.audio.ui();
        this.helpOpen = true;
        this._tapFxAt(x, y);
        return;
      }
      if (Kart.HUD.topButtonHit('track', info, this.config, x, y)) {
        this.audio.ui();
        this._openTrackMenu();
        this._tapFxAt(x, y);
        return;
      }
      this.waitingStart = false;
      this.audio.ui();
      this._tapFxAt(x, y);
      return;
    }

    // 键盘 R：比赛 / 倒计时进行中直接重开（README 承诺的全局快捷键）
    if (x < 0) {
      this.audio.ui();
      this.restart();
      return;
    }

    if (Kart.HUD.topButtonHit('settings', info, this.config, x, y)) {
      this.audio.ui();
      this.settingsOpen = true;
      this._tapFxAt(x, y);
      return;
    }

    if (Kart.HUD.topButtonHit('help', info, this.config, x, y)) {
      this.audio.ui();
      this.helpOpen = true;
      this._tapFxAt(x, y);
      return;
    }

    if (Kart.HUD.topButtonHit('pause', info, this.config, x, y)) {
      this.togglePause();
      this._tapFxAt(x, y);
      return;
    }

    if (Kart.HUD.topButtonHit('track', info, this.config, x, y)) {
      this.audio.ui();
      this._openTrackMenu();
      this._tapFxAt(x, y);
    }
  };

  /** 点击波纹：只在 x>=0（真实点击）时记录，键盘触发忽略 */
  RaceScene.prototype._tapFxAt = function (x, y) {
    if (x < 0 || !this.adapter) return;
    this.tapFx = { x: x, y: y, start: this.adapter.now() };
  };

  /** 音量即时调整：拖动过程中不写存档，松手后再持久化 */
  RaceScene.prototype._setVolume = function (value, persist) {
    var volume = Math.max(0, Math.min(1, value));
    this.settings.volume = volume;
    if (this.audio) this.audio.setVolume(volume);
    if (persist && this.progress) this.progress.setSetting('volume', volume);
  };

  RaceScene.prototype._commitVolume = function () {
    if (!this._volumeDragging) return;
    this._volumeDragging = false;
    this._setVolume(this.settings.volume, true);
  };

  /** 设置面板滑杆拖动 */
  RaceScene.prototype._onTouchMove = function (points) {
    if (!this.settingsOpen || !this._volumeDragging) return;
    if (!points || !points.length) return;
    var info = { width: this.renderer.width, height: this.renderer.height };
    var value = Kart.SettingsMenu.volumeFromX(
      info, this.settingsTab || 'game', points[0].x
    );
    if (typeof value === 'number') this._setVolume(value, false);
  };

  RaceScene.prototype._onTouchEnd = function (points) {
    if (!points || !points.length) this._commitVolume();
  };

  /** 固定步长更新：正常一步，慢动作时按倍率抽步（物理步长恒定不变） */
  RaceScene.prototype.update = function (dt) {
    this.camera.beginStep();

    // 回放：只推进回放时间与相机，不跑物理与计时
    if (this.replay) {
      this._updateReplay(dt);
      return;
    }

    // 暂停 / 说明 / 成就 / 设置 / 面板打开 / 开赛等待手势 / 赛道加载中：世界与计时全部冻结
    if (this.paused || this.helpOpen || this.settingsOpen || this.achievementsOpen ||
      this.menuOpen || this.waitingStart || this.loadingTrackId) {
      this.audio.pause();
      return;
    }

    // 瞬时提示计时
    if (this.lastLapFlash > 0) {
      this.lastLapFlash = Math.max(0, this.lastLapFlash - dt);
    }
    if (this.placeFlash) {
      this.placeFlash.t = Math.max(0, this.placeFlash.t - dt);
      if (this.placeFlash.t <= 0) this.placeFlash = null;
    }
    if (this.toast) {
      this.toast.t = Math.max(0, this.toast.t - dt);
      if (this.toast.t <= 0) this.toast = null;
    }
    this._updateRings(dt);
    if (this._alertCooldown > 0) {
      this._alertCooldown = Math.max(0, this._alertCooldown - dt);
    }

    this.camera.updateShake(dt, this.config.effects.shake.decay);
    if (this.startBoostFlash > 0) {
      this.startBoostFlash = Math.max(0, this.startBoostFlash - dt);
    }

    // 结算面板显示期间不再推进世界：面板会盖住赛道，继续模拟既不可见也浪费性能。
    // 计时类提示（成就 toast / 轻提示）在上面已推进，仍能正常淡出。
    if (this.showResults) {
      this.audio.pause();
      return;
    }

    var wasFinished = this.race.isFinished();
    var steps = 1;

    if (this.slowMo > 0) {
      this.slowMo -= dt;
      this._slowAcc += dt * this.config.effects.slowMoScale;
      steps = 0;
      while (this._slowAcc >= dt - 1e-9) {
        this._slowAcc -= dt;
        steps++;
      }
      if (this.slowMo <= 0) {
        this.slowMo = 0;
        this._slowAcc = 0;
        this.showResults = true;
      }
    }

    for (var i = 0; i < steps; i++) {
      this._stepWorld(dt);
    }

    this._updateStandingsFx();
    this._updateMissileWarning();

    // 刚刚冲线：换算奖牌、记录成绩（计时赛不解锁赛道）、进入慢动作
    if (!wasFinished && this.race.isFinished() && !this.showResults) {
      var medalRank = this.race.medalForTime(this.playerRacer.finishTime);
      var result = {
        bestLap: this.playerRacer.bestLap,
        total: this.playerRacer.finishTime,
        place: this.mode === 'time' ? null : this.playerRacer.place,
        medalRank: medalRank,
        clean: !this._offTrackUsed
      };
      this.lastResult = this.progress
        ? this.progress.recordRace(this.track.id, result, this.mode)
        : { medalRank: medalRank, newMedal: false, achievements: [] };
      this.canReplay = !!(this.progress && this.progress.getGhost(this.track.id));

      // 成就解锁提示
      var ids = (this.lastResult && this.lastResult.achievements) || [];
      if (ids.length) {
        var names = [];
        for (var a = 0; a < ids.length; a++) {
          var meta = Kart.Achievements.get(ids[a]);
          if (meta) names.push(meta.name);
        }
        if (names.length) {
          // 手机上一次性解锁多项时全量拼接会撑出提示条：保留前两项 + 总数
          var summary = names.length > 2
            ? names.slice(0, 2).join(' / ') + ' 等 ' + names.length + ' 项'
            : names.join(' / ');
          this.toast = {
            text: '成就解锁：' + summary,
            t: 3.4,
            total: 3.4
          };
        }
      }
      this._vibrate(50);

      // 减少动态效果：跳过冲线慢动作，直接结算
      if (this.settings.reducedMotion) {
        this.slowMo = 0;
        this._slowAcc = 0;
        this.showResults = true;
      } else {
        this.slowMo = this.config.effects.slowMoDuration;
        this._slowAcc = 0;
      }
    }

    // 音效调度：引擎持续音 + 倒计时 / 过圈 / 氮气 / 蓄力等边沿事件
    // 先跑一次边沿检测再静音：开启「减少动态效果」时 showResults 与冲线在同一帧置位，
    // 若直接 pause 会吞掉 finish / lap 音效
    this.audio.update(this);
    if (this.showResults) this.audio.pause();

    this._followPlayer(dt);
  };

  /** 名次变化 → 超越 / 被超越提示 */
  RaceScene.prototype._updateStandingsFx = function () {
    var racer = this.playerRacer;
    if (!racer) return;
    if (this.mode === 'race' && this.race.state === 'racing' && !racer.finished) {
      if (racer.place !== this._prevPlace) {
        this.placeFlash = {
          dir: racer.place < this._prevPlace ? 1 : -1,
          t: 1.2,
          total: 1.2
        };
      }
    }
    this._prevPlace = racer.place;
  };

  /** 被导弹锁定时给出屏幕警告（只对玩家的目标导弹） */
  RaceScene.prototype._updateMissileWarning = function () {
    this.missileWarning = null;
    if (this.mode !== 'race' || !this.itemSystem ||
      !this.itemSystem.enabled || this.race.state !== 'racing') {
      return;
    }

    var player = this.player;
    var projectiles = this.itemSystem.projectiles;
    var best = null;
    for (var i = 0; i < projectiles.length; i++) {
      var projectile = projectiles[i];
      if (projectile.target !== player) continue;
      var dx = projectile.x - player.x;
      var dy = projectile.y - player.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (!best || dist < best.dist) {
        best = { angle: Math.atan2(dy, dx), dist: dist };
      }
    }
    this.missileWarning = best;

    if (best && this._alertCooldown <= 0) {
      this.audio.alert();
      this._vibrate(40);
      this._alertCooldown = 1.2;
    }
  };

  /** 手机短振动（设置项关闭 / 设备不支持时静默跳过） */
  RaceScene.prototype._vibrate = function (durationMs) {
    if (this.settings.haptics === false) return;
    if (this.adapter && this.adapter.vibrate) this.adapter.vibrate(durationMs);
  };

  /** 一个固定步长的世界演化 */
  RaceScene.prototype._stepWorld = function (dt) {
    if (this._impactCooldown > 0) {
      this._impactCooldown = Math.max(0, this._impactCooldown - dt);
    }

    if (this.race.isCountdown()) {
      this._updateCountdown(dt);
      return;
    }

    var finished = this.race.isFinished();
    var i;

    // 道具键：按下边沿触发一次（按住不连发）；完赛后不再响应
    var itemPressed = !!this.input.item;
    if (itemPressed && !this._prevItemPressed && !finished) {
      this.itemSystem.useItem(this.player);
    }
    this._prevItemPressed = itemPressed;

    // 1) AI 决策：各自跑完自己的圈数后靠边慢速巡航，不再按比赛速度跑；
    //    玩家冲线后全场松油门（比赛已结束）
    for (i = 0; i < this.aiDrivers.length; i++) {
      var ai = this.aiDrivers[i];
      if (finished) {
        ai.idle();
      } else {
        if (this.race.isRacerFinished(ai.vehicle)) ai.startCruise();
        ai.update(dt);
      }
    }

    // 2) 玩家物理（漂移 / 氮气 / 倒车；完赛后松油门）
    // 无限氮气：每步回满，按住即可持续加速（其它逻辑不变）
    if (!finished && this.settings.infiniteNitro) this.player.nitro = 1;
    this.player.step(dt, {
      steer: this.input.steer,
      drift: this.input.drift,
      nitro: !finished && this.input.nitro,
      reverse: !finished && this.input.reverse,
      throttle: finished ? 0 : 1
    }, this.track, this._playerConfig);
    // 本场是否出过界（零失误成就用）
    if (this.player.offTrack) this._offTrackUsed = true;

    // 3) AI 物理
    for (i = 0; i < this.aiDrivers.length; i++) {
      this.aiDrivers[i].vehicle.step(
        dt, this.aiDrivers[i].controls, this.track, this.config
      );
    }

    // 4) 车与车的推挤
    Kart.Collision.resolve(this.karts, this.config, this._onKartImpact);

    // 4.5) 车与固定障碍物（设置里可关闭）
    Kart.Collision.resolveObstacles(
      this.karts, this.obstacles, this.config, this._onObstacleImpact
    );

    // 5) 必须在物理之后：计圈要用 prev → current 的跨线位移
    var recLap = this.playerRacer.lap;
    var recLapStart = this.playerRacer.lapStart;
    this.race.update(dt);

    // 5.1) 过圈反馈：进入最后一圈时给横幅与短振动
    if (this.playerRacer.lap > recLap) {
      if (this.playerRacer.lap === this.race.totalLaps - 1 &&
        this.race.totalLaps > 1) {
        this.lastLapFlash = 2.2;
      }
      this._vibrate(25);
    }

    // 5.2) 计时赛：按最佳圈轨迹采样（完成一圈且刷新纪录时写入存档）
    if (this.mode === 'time') this._recordGhost(recLap, recLapStart);

    // 5.5) 道具：箱子冷却 / 拾取 / AI 使用 / 导弹追踪与命中（仅比赛进行中）
    if (this.race.state === 'racing') {
      this.itemSystem.update(dt);
    }

    // 6) 胎痕采样与老化
    for (i = 0; i < this.karts.length; i++) {
      this.skidMarks.track(this.karts[i]);
    }
    this.skidMarks.update(dt);

    // 7) 粒子发射与老化（火花 / 扬尘）
    this._emitEffects(dt);
    this.particles.update(dt);
  };

  /**
   * 计时赛幽灵采样：同一圈内按间隔记录；跨线时补最后一个点。
   * 若这一圈刷新了个人最佳，把整圈轨迹写入存档并立即替换回放数据。
   */
  RaceScene.prototype._recordGhost = function (prevLap, prevLapStart) {
    var racer = this.playerRacer;
    var player = this.player;
    if (!racer || !this.ghostRecorder) return;

    // 跨圈：补圈末点，判断是否是最佳圈
    if (racer.lap !== prevLap) {
      var lapTime = this.race.time - prevLapStart;
      this.ghostRecorder.sample(lapTime, player.x, player.y, player.angle, true);

      var lastLap = racer.lapTimes[racer.lapTimes.length - 1];
      var isBest = lastLap !== undefined && lastLap === racer.bestLap;
      if (isBest && lapTime >= this.config.race.ghost.minLap && this.progress) {
        var saved = this.progress.setGhost(this.track.id, {
          time: lapTime,
          samples: this.ghostRecorder.snapshot()
        });
        if (saved) {
          this.ghostPlayer = new Kart.GhostPlayer(
            this.progress.getGhost(this.track.id), this.track
          );
          this.canReplay = true;
        }
      }

      this.ghostRecorder.reset();
      if (!racer.finished) {
        this.ghostRecorder.sample(0, player.x, player.y, player.angle, true);
      }
      return;
    }

    if (racer.finished) return;
    this.ghostRecorder.sample(
      this.race.time - racer.lapStart,
      player.x, player.y, player.angle
    );
  };

  /** 计算本帧幽灵位置（只在计时赛比赛进行中显示）与个人最佳差分 */
  RaceScene.prototype._updateGhostPose = function () {
    this.ghostPose = null;
    this.pbDelta = null;
    if (this.mode !== 'time' || !this.playerRacer ||
      this.race.state !== 'racing' || !this.ghostPlayer.hasData()) {
      return;
    }

    var t = this.race.time - this.playerRacer.lapStart;
    if (t < 0) return;

    // 与个人最佳的时间差：幽灵跑过玩家当前位置用了多久
    // 发车前玩家在起点线后方，弧长接近全长，此时不比较
    if (t >= 0.4 && !this.playerRacer.finished && !this.playerRacer.preStart &&
      typeof this.player.trackS === 'number') {
      var ghostTime = this.ghostPlayer.timeAtProgress(this.player.trackS);
      if (ghostTime !== null) this.pbDelta = t - ghostTime;
    }

    var over = t - this.ghostPlayer.time;
    if (over > 1) return;   // 幽灵完赛 1 秒后淡出，不在终点杵着

    var pose = this.ghostPlayer.sampleAt(
      Math.min(t, this.ghostPlayer.time), this._ghostPose
    );
    if (!pose) return;

    this.ghostPose = pose;
    this._ghostAlpha = 0.42 * (over > 0 ? 1 - over : 1);
  };

  /** 开始最佳圈回放（结算面板的「回放」按钮） */
  RaceScene.prototype.startReplay = function () {
    if (!this.progress) return;
    var data = this.progress.getGhost(this.track.id);
    if (!data) return;

    var player = new Kart.GhostPlayer(data, this.track);
    if (!player.hasData()) return;

    var pose = { x: 0, y: 0, angle: 0 };
    this.replay = {
      player: player,
      time: 0,
      duration: player.time,
      pose: pose
    };
    this.showResults = false;
    this.audio.ui();
    this.audio.pause();

    var first = player.sampleAt(0, pose);
    if (first) this.camera.snapTo(first.x, first.y);
    // 回放使用固定俯视构图：清掉第一视角残留的旋转，并恢复跟随视野
    this.camera.snapRotation(0);
    this.camera.setViewHeight(this.config.camera.viewHeight);
  };

  /** 退出回放：回到结算面板 */
  RaceScene.prototype.endReplay = function () {
    if (!this.replay) return;
    this.replay = null;
    this.showResults = true;
    this.ghostPose = null;
    // 回放期间 _frozenKey 保留的是回放前的结算指纹；必须失效，否则键盘退出回放后
    // 会命中"冻结画面不重绘"的分支，屏幕上停留在回放最后一帧
    this._frozenKey = null;
    this.audio.ui();
  };

  /** 回放推进：循环播放，相机平滑跟随幽灵 */
  RaceScene.prototype._updateReplay = function (dt) {
    var replay = this.replay;
    replay.time += dt;

    if (replay.time > replay.duration + 1) {
      replay.time = 0;
      var first = replay.player.sampleAt(0, replay.pose);
      if (first) this.camera.snapTo(first.x, first.y);
    }

    var t = Math.max(0, Math.min(replay.duration, replay.time));
    var pose = replay.player.sampleAt(t, replay.pose);
    if (pose) {
      this.camera.follow(pose.x, pose.y, dt, this.config.camera.followSmoothing);
    }
  };

  /**
   * 倒计时：维护起步加速窗口，然后推进比赛状态
   * 规则：倒计时进入起步窗口后按住漂移键即蓄势；GO 瞬间仍按住则发放加速
   */
  RaceScene.prototype._updateCountdown = function (dt) {
    var cfg = this.config.race.startBoost;
    var driftNow = !!this.input.drift;

    if (driftNow && this.race.countdown <= cfg.window) {
      this.rocketArmed = true;
    }

    this.race.update(dt);

    if (!this.race.isCountdown()) {
      if (this.rocketArmed && driftNow) this._grantStartBoost();
      this.rocketArmed = false;
    }
  };

  /** GO 瞬间发放起步加速：与漂移加速共用 boostTime */
  RaceScene.prototype._grantStartBoost = function () {
    var cfg = this.config.race.startBoost;
    var body = this.config.physics;

    this.player.boostTime = Math.max(this.player.boostTime, cfg.duration);
    this.startBoostFlash = cfg.flash;
    this.camera.addShake(this.config.effects.shake.startBoost);

    // 车尾起步喷溅
    var cos = Math.cos(this.player.angle);
    var sin = Math.sin(this.player.angle);
    var rear = -body.bodyLength * 0.5;
    this._emitImpactSparks(
      this.player.x + cos * rear,
      this.player.y + sin * rear
    );
  };

  /** 每步发射漂移火花 / 出界扬尘（粒子本身由 particles 统一老化） */
  RaceScene.prototype._emitEffects = function (dt) {
    var cfg = this.config.effects.particles;

    for (var i = 0; i < this.karts.length; i++) {
      var kart = this.karts[i];

      // 漂移火花：蓄力到 1 级以上才喷，等级越高越密
      if (kart.drifting && kart.driftLevel > 0 && !kart.offTrack) {
        kart._sparkAcc = (kart._sparkAcc || 0) +
          dt * cfg.drift.rate[kart.driftLevel];
        while (kart._sparkAcc >= 1) {
          kart._sparkAcc -= 1;
          this._emitDriftSpark(kart);
        }
      } else {
        kart._sparkAcc = 0;
      }

      // 出界扬尘：有速度才扬尘，静止不刷粒子
      if (kart.offTrack && Math.abs(kart.forwardSpeed) > 3) {
        kart._dustAcc = (kart._dustAcc || 0) + dt * cfg.dust.rate;
        while (kart._dustAcc >= 1) {
          kart._dustAcc -= 1;
          this._emitDust(kart);
        }
      } else {
        kart._dustAcc = 0;
      }
    }
  };

  /** 一只后轮位置喷出火花，颜色由蓄力等级决定 */
  RaceScene.prototype._emitDriftSpark = function (kart) {
    var cfg = this.config.effects.particles.drift;
    var body = this.config.physics;
    var cos = Math.cos(kart.angle);
    var sin = Math.sin(kart.angle);
    var rear = -body.bodyLength * 0.42;
    var side = (Math.random() < 0.5 ? -1 : 1) * body.bodyWidth * 0.34;

    var back = randRange(cfg.speed);
    var spread = (Math.random() - 0.5) * 4;

    this.particles.emit({
      x: kart.x + cos * rear - sin * side,
      y: kart.y + sin * rear + cos * side,
      vx: -cos * back - sin * spread,
      vy: -sin * back + cos * spread,
      life: randRange(cfg.life),
      size: randRange(cfg.size),
      kind: 'spark',
      color: this.config.render.effects.driftSpark[kart.driftLevel - 1],
      drag: cfg.drag
    });
  };

  /** 出界车轮扬起尘土（向车后扩散） */
  RaceScene.prototype._emitDust = function (kart) {
    var cfg = this.config.effects.particles.dust;
    var body = this.config.physics;
    var cos = Math.cos(kart.angle);
    var sin = Math.sin(kart.angle);
    var rear = -body.bodyLength * 0.45;
    var side = (Math.random() - 0.5) * body.bodyWidth * 0.8;

    var angle = kart.angle + Math.PI + (Math.random() - 0.5) * 1.2;
    var speed = randRange(cfg.speed);

    this.particles.emit({
      x: kart.x + cos * rear - sin * side,
      y: kart.y + sin * rear + cos * side,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: randRange(cfg.life),
      size: randRange(cfg.size),
      kind: 'dust',
      color: this.config.render.effects.dust,
      drag: cfg.drag
    });
  };

  /** 撞击点迸溅火花（可选颜色，道具爆炸 / 护盾格挡复用） */
  RaceScene.prototype._emitImpactSparks = function (x, y, color) {
    var cfg = this.config.effects.particles.impact;
    var sparkColor = color || this.config.render.effects.impact;

    for (var i = 0; i < cfg.count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = randRange(cfg.speed);
      this.particles.emit({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(cfg.life),
        size: randRange(cfg.size),
        kind: 'spark',
        color: sparkColor,
        drag: cfg.drag
      });
    }
  };

  /** 香蕉皮被压中：黄色果皮 + 棕色果蒂碎屑向四周迸溅 */
  RaceScene.prototype._emitBananaBurst = function (x, y) {
    var colors = this.config.render.items.banana;

    for (var i = 0; i < 16; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 3 + Math.random() * 5;
      this.particles.emit({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.20 + Math.random() * 0.22,
        size: 0.10 + Math.random() * 0.08,
        kind: 'spark',
        color: i % 4 === 0 ? colors.tip : colors.body,
        drag: 2.8
      });
    }
  };

  /** 氮气罐启用：青色能量沿圆周向外迸发 */
  RaceScene.prototype._emitNitroBurst = function (x, y) {
    var color = this.config.render.items.nitro;

    for (var i = 0; i < 18; i++) {
      var angle = (i / 18) * Math.PI * 2;
      var speed = 4.5 + Math.random() * 3;
      this.particles.emit({
        x: x + Math.cos(angle) * 0.9,
        y: y + Math.sin(angle) * 0.9,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.24 + Math.random() * 0.18,
        size: 0.08 + Math.random() * 0.06,
        kind: 'spark',
        color: color,
        drag: 3.2
      });
    }
  };

  /** 一次性冲击波环：命中 / 补给时从中心扩散淡出 */
  RaceScene.prototype._spawnRing = function (x, y, color, maxRadius, duration, width) {
    this.rings.push({
      x: x,
      y: y,
      color: color,
      maxRadius: maxRadius,
      duration: duration,
      t: duration,
      width: width || 0.16
    });
  };

  RaceScene.prototype._updateRings = function (dt) {
    for (var i = this.rings.length - 1; i >= 0; i--) {
      var ring = this.rings[i];
      ring.t -= dt;
      if (ring.t <= 0) this.rings.splice(i, 1);
    }
  };

  /** 世界层绘制（调用前需已应用相机变换） */
  RaceScene.prototype._drawRings = function (ctx) {
    for (var i = 0; i < this.rings.length; i++) {
      var ring = this.rings[i];
      var k = 1 - ring.t / ring.duration;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.75;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(0.03, ring.width * (1 - k * 0.6));
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.maxRadius * (0.15 + 0.85 * k), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  /** 道具箱被拾取：拾取点撒一圈火花，玩家播放提示音 */
  RaceScene.prototype._onItemPickup = function (kart, item, box) {
    var cfg = this.config.effects.particles.impact;
    var color = this.config.render.items.pickup;
    var x = box ? box.x : kart.x;
    var y = box ? box.y : kart.y;

    for (var i = 0; i < 10; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = randRange(cfg.speed) * 0.6;
      this.particles.emit({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(cfg.life) + 0.12,
        size: randRange(cfg.size),
        kind: 'spark',
        color: color,
        drag: cfg.drag
      });
    }

    if (kart === this.player) {
      this.audio.item('pickup');
      this._vibrate(20);
    }
  };

  /** 道具使用：蘑菇加速音由 SoundDirector 的 boost 边沿自动触发 */
  RaceScene.prototype._onItemUse = function (kart, item) {
    if (kart !== this.player) return;
    if (item === 'missile') this.audio.item('launch');
    else if (item === 'shield') this.audio.item('shieldUp');
    else if (item === 'banana') this.audio.item('drop');
    else if (item === 'nitroCan') {
      this.audio.item('nitroFill');
      // 补气反馈：青色能量扩散环 + 向四周迸发的火花
      this._emitNitroBurst(kart.x, kart.y);
      this._spawnRing(kart.x, kart.y,
        this.config.render.items.nitro, 4.2, 0.45, 0.2);
      this.toast = { text: '氮气补满！', t: 1.0, total: 1.0, tone: 'nitro' };
    }
  };

  /** 导弹尾迹：沿弹体后方喷一小段火花 */
  RaceScene.prototype._onItemTrail = function (projectile) {
    var cos = Math.cos(projectile.angle);
    var sin = Math.sin(projectile.angle);

    this.particles.emit({
      x: projectile.x - cos * 0.6,
      y: projectile.y - sin * 0.6,
      vx: -cos * 2.5 + (Math.random() - 0.5) * 1.6,
      vy: -sin * 2.5 + (Math.random() - 0.5) * 1.6,
      life: 0.18 + Math.random() * 0.12,
      size: 0.10,
      kind: 'spark',
      color: this.config.render.items.trail,
      drag: 3.2
    });
  };

  /** 导弹命中 / 被护盾挡下 / 踩到香蕉：爆炸火花、音效与震屏（玩家参与时） */
  RaceScene.prototype._onItemHit = function (target, projectile, blocked) {
    var colors = this.config.render.items;
    var isBanana = projectile.kind === 'banana';

    if (isBanana) {
      // 香蕉皮：黄色果皮碎屑 + 扩散冲击波，和导弹爆炸区分开
      this._emitBananaBurst(target.x, target.y);
      this._spawnRing(target.x, target.y,
        colors.banana.body, 3.2, 0.36, 0.16);
    } else {
      this._emitImpactSparks(target.x, target.y,
        blocked ? colors.shield : colors.explosion);
    }

    if (target === this.player) {
      this.audio.item(isBanana ? 'bananaHit'
        : (blocked ? 'shieldBlock' : 'itemHit'));
      this._addShake(blocked ? 10 : 20, this.config.effects.shake.obstacleHit);
      this._vibrate(blocked ? 25 : 70);
      if (isBanana) {
        this.toast = { text: '打滑！', t: 1.1, total: 1.1, tone: 'banana' };
      }
    } else if (projectile.shooter === this.player) {
      this.audio.item(isBanana ? 'bananaHit' : 'itemHit', { volume: 0.5 });
    }
  };

  /** 撞击震屏：按冲击强度给 trauma，并做短节流避免连续贴撞刷震 */
  RaceScene.prototype._addShake = function (impact, base) {
    if (this._impactCooldown > 0) return;
    if (!this.settings.reducedMotion) {
      this.camera.addShake(Math.min(1, impact / 16) * base);
    }
    this._impactCooldown = 0.12;
    this._vibrate(30);
  };

  /** 相机跟随：跟随视角朝速度方向前视；第一视角随车头旋转并前移 */
  RaceScene.prototype._followPlayer = function (dt) {
    var cfg = this.config.camera;
    var player = this.player;

    // 出界超时复位：车辆被瞬移回中心线，镜头直接切过去，
    // 否则平滑跟随会拉着整屏画面长距离扫过赛道，很容易晕
    if (player.justRespawned) {
      player.justRespawned = false;
      this._leadX = 0;
      this._leadY = 0;
      this.camera.snapTo(player.x, player.y);
      return;
    }

    var leadX = player.vx * cfg.followLead;
    var leadY = player.vy * cfg.followLead;
    var leadLen = Math.sqrt(leadX * leadX + leadY * leadY);
    if (leadLen > cfg.maxLead) {
      var k = cfg.maxLead / leadLen;
      leadX *= k;
      leadY *= k;
    }

    // 前视向量做低通平滑：转向 / 漂移时速度方向会快速摆动，
    // 直接取瞬时值会让镜头绕着车来回甩，俯视角下非常容易晕
    var response = cfg.leadResponse > 0 ? cfg.leadResponse : 0;
    var a = response > 0 ? 1 - Math.exp(-response * dt) : 1;
    this._leadX += (leadX - this._leadX) * a;
    this._leadY += (leadY - this._leadY) * a;

    this.camera.follow(
      player.x + this._leadX,
      player.y + this._leadY,
      dt,
      cfg.followSmoothing
    );
  };

  /** 世界是否被覆盖层冻结（暂停 / 菜单 / 说明 / 设置 / 成就 / 等待发车 / 加载 / 结算） */
  RaceScene.prototype._isWorldFrozen = function () {
    return !!(this.paused || this.helpOpen || this.settingsOpen ||
      this.achievementsOpen || this.garageOpen || this.menuOpen ||
      this.waitingStart || this.loadingTrackId || this.showResults);
  };

  /** 冻结画面指纹：状态不变时无需每帧重绘世界 */
  RaceScene.prototype._frozenStateKey = function () {
    var r = this.renderer;
    return [
      this.paused ? 1 : 0,
      this.helpOpen ? 1 : 0,
      this.settingsOpen ? 1 : 0,
      this.achievementsOpen ? 1 : 0,
      this.garageOpen ? 1 : 0,
      this.garageFocus,
      this.settings.kart || '',
      this.settingsTab || '',
      this.menuOpen ? 1 : 0,
      this.waitingStart ? 1 : 0,
      this.loadingTrackId || '',
      this.showResults ? 1 : 0,
      this.settings.obstacles ? 1 : 0,
      this.settings.items ? 1 : 0,
      this.settings.infiniteNitro ? 1 : 0,
      this.settings.difficulty || '',
      this.settings.volume === undefined ? 0.5 : this.settings.volume,
      this.settings.haptics ? 1 : 0,
      this.settings.reducedMotion ? 1 : 0,
      this.settings.leftHanded ? 1 : 0,
      this.settings.mode || '',
      this.menuMode || '',
      this.settings.view || '',
      JSON.stringify(this.settings.keymap || {}),
      this.keyCapture || '',
      // 方向键切换赛道时焦点变化必须触发重绘，否则高亮框停留在旧卡片
      this.menuFocus,
      this.mode,
      this.track.id,
      // 赛道数据按需到达后卡片缩略图才能绘制：版本变化必须触发一次重绘
      Kart.TrackRegistry.version(),
      r.width, r.height, r.dpr
    ].join('|');
  };

  /**
   * 自适应画质：连续低帧时降低渲染像素比，持续流畅后再逐步恢复。
   * 只调整渲染分辨率，不改物理与玩法；低端机优先保帧率。
   */
  RaceScene.prototype._updateQuality = function (fps) {
    var q = this.config.runtime.quality;
    if (++this._qualityTick < q.evalFrames) return;
    this._qualityTick = 0;

    // 设备本身是 1x 屏时，降低上限不会改变实际分辨率，无需干预
    if ((this.adapter.getSystemInfo().pixelRatio || 1) <= 1) return;

    var limit = this.renderer.maxPixelRatio;
    var max = this.config.runtime.maxPixelRatio;
    if (fps > 0 && fps < q.lowFps) {
      this._lowWindows++;
      this._highWindows = 0;
    } else if (fps > q.highFps) {
      this._highWindows++;
      this._lowWindows = 0;
    } else {
      this._lowWindows = 0;
      this._highWindows = 0;
    }

    if (this._lowWindows >= q.lowWindows && limit > q.minPixelRatio) {
      this._lowWindows = 0;
      this.renderer.setMaxPixelRatio(Math.max(q.minPixelRatio, limit - q.step));
      this._frozenKey = null;
    } else if (this._highWindows >= q.highWindows && limit < max) {
      this._highWindows = 0;
      this.renderer.setMaxPixelRatio(Math.min(max, limit + q.step));
      this._frozenKey = null;
    }
  };

  /** 回放专用渲染：只画赛道与幽灵车，屏幕层显示回放进度 */
  RaceScene.prototype._drawReplay = function (alpha, fps) {
    var renderer = this.renderer;
    var ctx = renderer.ctx;

    renderer.beginFrame();
    this.painter.draw(ctx, this.camera, alpha);

    ctx.save();
    this.camera.applyTransform(ctx, alpha);
    // 回放同样展示静态赛道元素，否则幽灵会像绕开"看不见的"障碍物
    Kart.ItemPainter.drawBoxes(ctx, this.itemSystem, this.config);
    Kart.ObstaclePainter.draw(ctx, this.obstacles, this.config);
    this._ghostView.pose = this.replay.pose;
    Kart.KartPainter.draw(ctx, this._ghostView, this.config, alpha, {
      ghost: true,
      ghostAlpha: 0.95
    });
    ctx.restore();

    Kart.HUD.drawReplayOverlay(ctx, this, {
      fps: fps,
      width: renderer.width,
      height: renderer.height,
      alpha: alpha
    });
  };

  /**
   * @param {number} alpha 步内插值系数（0~1）
   * @param {number} fps
   */
  RaceScene.prototype.draw = function (alpha, fps) {
    var renderer = this.renderer;

    // 回放模式每帧都要推进画面
    if (this.replay) {
      this._drawReplay(alpha, fps);
      return;
    }

    // 世界冻结且覆盖层状态未变：画布内容保持上一帧，跳过整帧重绘（省电 / 低端机减负）
    // 点击波纹 / 轻提示需要逐帧动画，期间强制重绘
    var tapActive = !!(this.tapFx && this.adapter &&
      (this.adapter.now() - this.tapFx.start) < 320);
    var transientActive = tapActive || !!(this.toast && this.toast.t > 0);
    var frozen = this._isWorldFrozen();
    if (frozen && !transientActive) {
      var frozenKey = this._frozenStateKey();
      if (frozenKey === this._frozenKey) return;
      this._frozenKey = frozenKey;
    } else {
      this._frozenKey = null;
      if (!frozen) this._updateQuality(fps);
    }

    var ctx = renderer.ctx;

    this._updateGhostPose();
    renderer.beginFrame();

    var firstPerson = this._isFirstPerson();

    if (firstPerson) {
      /* ---- 第一视角：平视透视渲染（天空 / 地平线 / 近大远小） ---- */
      this.fpPainter.draw(ctx, this, alpha, {
        width: renderer.width,
        height: renderer.height
      });
    } else {
      // 世界层
      this.painter.draw(ctx, this.camera, alpha);
      ctx.save();
      this.camera.applyTransform(ctx, alpha);
      this.skidMarks.draw(ctx);

      // 计时赛幽灵：画在胎痕之上、粒子与实车之下
      if (this.ghostPose) {
        this._ghostView.pose = this.ghostPose;
        Kart.KartPainter.draw(ctx, this._ghostView, this.config, alpha, {
          ghost: true,
          ghostAlpha: this._ghostAlpha
        });
      }

      this.particles.draw(ctx);
      this._drawRings(ctx);
      Kart.ItemPainter.drawBoxes(ctx, this.itemSystem, this.config);
      Kart.ObstaclePainter.draw(ctx, this.obstacles, this.config);
      for (var i = 0; i < this.karts.length; i++) {
        Kart.KartPainter.draw(ctx, this.karts[i], this.config, alpha);
      }
      Kart.ItemPainter.drawEffects(ctx, this.itemSystem, this.karts, this.config);
      ctx.restore();
    }

    // 屏幕层
    var info = {
      fps: fps,
      width: renderer.width,
      height: renderer.height,
      alpha: alpha
    };
    // 第一视角：底部座舱遮罩（在 HUD 与触控按键之下，不遮挡操作）
    if (firstPerson && !this.showResults) {
      Kart.HUD.drawCockpit(ctx, this, info);
    }
    Kart.HUD.draw(ctx, this, info);
    Kart.Minimap.draw(ctx, this, info);
    Kart.HUD.drawCountdown(ctx, this, info);
    Kart.HUD.drawStartBoostFlash(ctx, this, info);
    Kart.HUD.drawFinishFlash(ctx, this, info);
    Kart.HUD.drawResults(ctx, this, info);

    // 结算面板展开后不再绘制虚拟按键：漂移键位于屏幕中央，
    // 且此时点击已全部交给结算面板，按键既无用又会遮挡卡片
    if (!this.showResults) {
      Kart.TouchControls.draw(ctx, this, info);
    }

    if (this.menuOpen && !this.garageOpen) {
      Kart.TrackMenu.draw(ctx, this, info);
    }

    // 赛道按需加载中：保持画面，只加一个轻提示（不白屏）
    if (this.loadingTrackId) {
      Kart.HUD.drawLoading(ctx, info, '加载赛道中…');
    }

    if (this.paused && !this.menuOpen) {
      Kart.HUD.drawPauseOverlay(ctx, this, info);
    }

    if (this.helpOpen) {
      Kart.HUD.drawHelpOverlay(ctx, info, this);
    }

    if (this.settingsOpen) {
      Kart.SettingsMenu.draw(ctx, this, info);
    }

    if (this.achievementsOpen) {
      Kart.AchievementsMenu.draw(ctx, this, info);
    }

    if (this.garageOpen) {
      Kart.GarageMenu.draw(ctx, this, info);
    }

    Kart.HUD.drawTapFx(ctx, this, info);
    Kart.HUD.drawToast(ctx, this, info);
  };

  Kart.RaceScene = RaceScene;
})(typeof globalThis !== 'undefined' ? globalThis : this);
