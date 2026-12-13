/*!
 * entities/ai-driver.js — AI 车手（纯逻辑，不接触宿主全局）
 * ---------------------------------------------------------------------------
 * 三条规则驱动：
 *   1) 循迹：沿中心线取「前视点」（距离随速度变长），P 控制转向
 *   2) 速度：扫描前方曲率，按 v = sqrt(a_lat · R) 得到过弯限速，油门/刹车跟随
 *   3) 扰动：周期性随机调整目标速度与转向，让三台车速度有快有慢、可被超越
 *
 * 每台车有自己的车道偏移（config.ai.profiles[].lane），避免排成一条直线。
 * 随机数带种子，便于复现与调参。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  /** mulberry32：确定性伪随机，同种子必得同序列 */
  function createRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * @constructor
   * @param {{vehicle:Object, profile:Object, track:Object, config:Object, seed?:number}} opts
   */
  function AiDriver(opts) {
    this.vehicle = opts.vehicle;
    this.profile = opts.profile;
    this.track = opts.track;
    this.config = opts.config;
    this.random = createRandom(opts.seed || 1);
    // 难度档位由场景注入（设置面板可切换）；缺省为 1 倍率
    this.difficulty = opts.difficulty || { speedScale: 1, cornerAccel: 1, noise: 1 };
    // 避障列表可被场景替换（设置里关闭障碍物时置空，AI 不再绕空气）
    this.obstacles = opts.obstacles || this.track.obstacles || [];

    this.steer = 0;
    this.targetSpeed = 0;
    this.controls = { steer: 0, throttle: 1, brake: 0 };

    // 完赛巡航：跑完自己的圈数后靠边慢速行驶，不再阻挡比赛车辆
    this.cruising = false;
    this.cruiseLane = 0;

    this._speedNoise = 0;
    this._speedNoiseTarget = 0;
    this._steerNoise = 0;
    this._steerNoiseTarget = 0;
    this._noiseTimer = 0;
  }

  /** 切换难度档位：下一帧起生效 */
  AiDriver.prototype.setDifficulty = function (preset) {
    if (!preset) return;
    this.difficulty = preset;
  };

  /** 完赛后松油门滑行 */
  AiDriver.prototype.idle = function () {
    this.controls.steer = 0;
    this.controls.throttle = 0;
    this.controls.brake = 0.25;
  };

  /**
   * 完成自己的全部圈数：不再按比赛速度跑，而是靠向路肩一侧慢速巡航。
   * 之后每帧继续调用 update() 维持循迹，避免停在赛车线上成为障碍。
   */
  AiDriver.prototype.startCruise = function () {
    if (this.cruising) return;
    this.cruising = true;

    var cfg = this.config.ai.cruise || {};
    var inset = cfg.laneInset == null ? 1.8 : cfg.laneInset;
    var half = Math.max(0, this.track.halfWidth - inset);

    // 优先沿当前所在的一侧靠边，避免完赛瞬间横切赛道；
    // 居中时按自己的比赛车道 / 随机数决定，避免三台车都挤同一边
    var side;
    if (this.vehicle.laneOffset > 0.4) side = 1;
    else if (this.vehicle.laneOffset < -0.4) side = -1;
    else if (this.profile.lane < 0) side = -1;
    else if (this.profile.lane > 0) side = 1;
    else side = this.random() < 0.5 ? -1 : 1;

    this.cruiseLane = half * side;
  };

  AiDriver.prototype.update = function (dt) {
    var vehicle = this.vehicle;
    var track = this.track;
    var cfg = this.config.ai;
    var physics = this.config.physics;
    var difficulty = this.difficulty || { speedScale: 1, cornerAccel: 1, noise: 1 };
    var count = track.path.length;
    var step = track.step;

    /* ---------- 随机扰动（缓慢变化，避免抽搐） ---------- */
    var noiseScale = difficulty.noise || 1;
    this._noiseTimer -= dt;
    if (this._noiseTimer <= 0) {
      this._noiseTimer = cfg.noise.intervalMin +
        this.random() * (cfg.noise.intervalMax - cfg.noise.intervalMin);
      this._speedNoiseTarget = (this.random() * 2 - 1) * cfg.noise.speed * noiseScale;
      this._steerNoiseTarget = (this.random() * 2 - 1) * cfg.noise.steer * noiseScale;
    }
    var blend = Math.min(1, dt * 2);
    this._speedNoise += (this._speedNoiseTarget - this._speedNoise) * blend;
    this._steerNoise += (this._steerNoiseTarget - this._steerNoise) * blend;

    /* ---------- 当前所在采样点 ---------- */
    var index = Math.floor(vehicle.trackS / step) % count;
    if (index < 0) index += count;

    /* ---------- 1) 循迹：前视点 + 车道偏移 ---------- */
    var speed = Math.max(0, vehicle.forwardSpeed);
    var lookDistance = cfg.lookAhead.base + speed * cfg.lookAhead.perSpeed;
    var targetIndex = (index + Math.round(lookDistance / step)) % count;
    var target = track.path[targetIndex];
    var normal = track.normals[targetIndex];
    // 比赛中走自己的车道；完赛后改为靠边的巡航车道（仍会参与障碍物避让）
    var lane = this.cruising ? this.cruiseLane : this.profile.lane;

    /* ---------- 1.5) 障碍物避让：把目标点横向让开 ---------- */
    var avoidFactor = 1;
    var obstacles = this.obstacles;
    if (obstacles && obstacles.length) {
      var laneLimit = track.halfWidth - 1.4;
      // 用「实际横向位置」判断是否真的挡在路上（弯中漂开时目标车道不可靠）
      var myLane = vehicle.laneOffset;

      for (var oi = 0; oi < obstacles.length; oi++) {
        var obstacle = obstacles[oi];

        // 沿赛道的前方距离（处理跨起点线的回绕）
        var ahead = obstacle.s - vehicle.trackS;
        if (ahead < 0) ahead += track.length;
        if (ahead > cfg.avoid.range) continue;

        var gap = obstacle.lane - myLane;
        var clearance = obstacle.radius + cfg.avoid.clearance;
        // 判定挡路用更大的探测余量：弯中车身会横向漂移，只看当前位置会漏判
        if (Math.abs(gap) > obstacle.radius + cfg.avoid.detect) continue;

        // 按两侧剩余路面宽度选边：往空间大的一侧绕
        var roomLeft = track.halfWidth - (obstacle.lane + clearance);
        var roomRight = track.halfWidth + (obstacle.lane - clearance);
        lane = obstacle.lane + (roomLeft >= roomRight ? clearance : -clearance);

        if (lane > laneLimit) lane = laneLimit;
        if (lane < -laneLimit) lane = -laneLimit;

        // 离得近还没躲开：先松一点油，避免正面硬撞
        if (ahead < 10 && Math.abs(gap) < obstacle.radius + 1.0) {
          avoidFactor = Math.min(avoidFactor, 0.7);
        }
      }
    }

    var targetX = target.x + normal.x * lane;
    var targetY = target.y + normal.y * lane;
    var desired = Math.atan2(targetY - vehicle.y, targetX - vehicle.x);
    var error = normalizeAngle(desired - vehicle.angle);

    this.steer = Math.max(-1, Math.min(1, error * cfg.steerGain + this._steerNoise));
    this.controls.steer = this.steer;

    /* ---------- 2) 弯道限速：扫描前方最小转弯半径 ---------- */
    var minRadius = Infinity;
    var scanStart = Math.round(speed * cfg.scan.start / step);
    var scanEnd = Math.round((speed * cfg.scan.end + cfg.scan.extra) / step);
    for (var d = scanStart; d <= scanEnd; d++) {
      var curvature = track.curvature[(index + d) % count];
      if (curvature > 1e-4) {
        var radius = 1 / curvature;
        if (radius < minRadius) minRadius = radius;
      }
    }

    var cornerAccel = this.profile.cornerAccel * (difficulty.cornerAccel || 1);
    var targetSpeed = minRadius === Infinity
      ? physics.maxSpeed
      : Math.min(physics.maxSpeed, Math.sqrt(cornerAccel * minRadius));

    if (this.cruising) {
      // 巡航：保留弯道限速的上限，但不再乘比赛用极速 / 难度 / 随机扰动
      var cruiseCfg = this.config.ai.cruise || {};
      var cruiseFactor = cruiseCfg.speedFactor == null
        ? 0.3
        : cruiseCfg.speedFactor;
      targetSpeed = Math.min(targetSpeed, physics.maxSpeed * cruiseFactor) *
        avoidFactor;
    } else {
      targetSpeed *= this.profile.speedScale * (difficulty.speedScale || 1) *
        (1 + this._speedNoise) * avoidFactor;
    }
    this.targetSpeed = targetSpeed;

    /* ---------- 3) 油门 / 刹车跟随目标速度 ---------- */
    var diff = targetSpeed - speed;
    if (diff > 0) {
      this.controls.throttle = Math.min(1, 0.35 + diff / 3);
      this.controls.brake = 0;
    } else {
      this.controls.throttle = 0;
      this.controls.brake = Math.max(0, Math.min(1, -diff / 4));
    }
  };

  Kart.AiDriver = AiDriver;
})(typeof globalThis !== 'undefined' ? globalThis : this);
