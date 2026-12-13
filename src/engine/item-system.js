/*!
 * engine/item-system.js — 道具系统（纯逻辑，不接触宿主 API）
 * ---------------------------------------------------------------------------
 * 玩法：
 *   1) 赛道按进度比例自动铺 3 排道具箱（位置由几何推导，不写进赛道数据）
 *   2) 车辆压过道具箱 → 随机获得「加速蘑菇 / 追踪导弹 / 护盾 / 香蕉皮 / 氮气罐」，
 *      箱子进入冷却；最多持有 2 个道具，按键先用当前道具，用完后第二格自动补位
 *   3) 玩家按键使用；AI 拾取后延迟一小段时间自动使用
 *   4) 导弹追踪发射瞬间排名在其前方的最近一辆车，命中后目标失控打转
 *   5) 香蕉皮丢在车尾形成静态陷阱，压到会打转；氮气罐立即补满氮气槽
 *
 * 表现层（火花 / 音效 / 震屏）通过回调交给场景，本文件只做状态与判定。
 * 所有数值来自 config.items，逻辑层不写死任何手感参数。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var ITEM_KEYS = ['mushroom', 'missile', 'shield', 'banana', 'nitroCan'];

  function normalizeAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  /**
   * @constructor
   * @param {Object} opts
   *   config / track / karts / race
   *   onPickup(kart, item, box)        拾取道具
   *   onUse(kart, item)                使用道具
   *   onTrail(projectile)              导弹尾迹（用于粒子）
   *   onHit(target, projectile, blocked) 导弹命中 / 被护盾挡下
   */
  function ItemSystem(opts) {
    this.config = opts.config;
    this.track = opts.track;
    this.karts = opts.karts || [];
    this.race = opts.race || null;

    this.onPickup = opts.onPickup || null;
    this.onUse = opts.onUse || null;
    this.onTrail = opts.onTrail || null;
    this.onHit = opts.onHit || null;

    this.enabled = true;
    this.time = 0;              // 道具箱动画时钟（仅比赛进行时推进）
    this.boxes = [];
    this.projectiles = [];
    this.hazards = [];          // 香蕉皮陷阱

    this._buildBoxes();
  }

  /** 按「进度比例 + 横向车道」生成道具箱，并避开固定障碍物 */
  ItemSystem.prototype._buildBoxes = function () {
    var cfg = this.config.items.box;
    var track = this.track;
    var count = track.path.length;
    var maxLane = Math.max(0, track.halfWidth - cfg.radius - 0.5);

    for (var r = 0; r < cfg.rows.length; r++) {
      var index = Math.round(cfg.rows[r] * count) % count;
      var point = track.path[index];
      var normal = track.normals[index];

      for (var l = 0; l < cfg.lanes.length; l++) {
        var lane = clamp(cfg.lanes[l], -maxLane, maxLane);
        var x = point.x + normal.x * lane;
        var y = point.y + normal.y * lane;
        if (this._nearObstacle(x, y)) continue;

        this.boxes.push({
          x: x,
          y: y,
          lane: lane,
          radius: cfg.radius,
          active: true,
          respawn: 0,
          phase: r * 1.7 + l * 0.9   // 错开旋转相位，避免整齐划一
        });
      }
    }
  };

  /** 道具箱是否与固定障碍物重叠（只影响布点，不影响已生成障碍物） */
  ItemSystem.prototype._nearObstacle = function (x, y) {
    var obstacles = this.track.obstacles || [];
    var gap = this.config.items.box.radius + this.config.items.box.obstacleGap;

    for (var i = 0; i < obstacles.length; i++) {
      var obstacle = obstacles[i];
      var dx = x - obstacle.x;
      var dy = y - obstacle.y;
      var minDist = gap + obstacle.radius;
      if (dx * dx + dy * dy < minDist * minDist) return true;
    }
    return false;
  };

  /**
   * 设置面板开关：关闭时清空场上道具与飞行中的导弹
   * @param {boolean} enabled
   */
  ItemSystem.prototype.setEnabled = function (enabled) {
    this.enabled = !!enabled;
    if (this.enabled) return;

    this.projectiles.length = 0;
    this.hazards.length = 0;
    for (var i = 0; i < this.karts.length; i++) {
      this.karts[i].item = null;
      this.karts[i].itemNext = null;
      this.karts[i].itemHoldTime = 0;
      this.karts[i].itemDelay = 0;
      this.karts[i].shieldTime = 0;
    }
  };

  /**
   * 每个固定步长调用一次（仅比赛进行中）
   * @param {number} dt
   */
  ItemSystem.prototype.update = function (dt) {
    if (!this.enabled) return;
    this.time += dt;

    for (var i = 0; i < this.boxes.length; i++) {
      var box = this.boxes[i];
      if (box.active) continue;
      box.respawn -= dt;
      if (box.respawn <= 0) {
        box.active = true;
        box.respawn = 0;
      }
    }

    this._updatePickups();
    this._updateAi(dt);
    this._updateProjectiles(dt);
    this._updateHazards(dt);
  };

  /** 车辆压过道具箱 → 拾取随机道具 */
  ItemSystem.prototype._updatePickups = function () {
    var cfg = this.config.items;
    var pickup2 = cfg.pickupRadius * cfg.pickupRadius;

    for (var k = 0; k < this.karts.length; k++) {
      var kart = this.karts[k];
      if (this._isFinished(kart)) continue;
      // 两格都满：压箱不再拾取（按钮角标会显示 2）
      if (kart.item && kart.itemNext) continue;

      for (var b = 0; b < this.boxes.length; b++) {
        var box = this.boxes[b];
        if (!box.active) continue;

        var dx = kart.x - box.x;
        var dy = kart.y - box.y;
        if (dx * dx + dy * dy > pickup2) continue;

        box.active = false;
        box.respawn = cfg.box.respawn;

        var item = this._pickRandomItem();
        if (!kart.item) {
          kart.item = item;
          kart.itemHoldTime = 0;
          kart.itemDelay = this._aiDelay(item);
        } else {
          kart.itemNext = item;
        }

        if (this.onPickup) this.onPickup(kart, item, box);
        break;
      }
    }
  };

  /** AI 使用某个道具前的随机延迟（秒） */
  ItemSystem.prototype._aiDelay = function (item) {
    var cfg = this.config.items.ai;
    if (item === 'shield') return cfg.shieldDelay;
    return cfg.useDelayMin +
      Math.random() * (cfg.useDelayMax - cfg.useDelayMin);
  };

  /** AI 拾取后延迟使用；玩家只响应按键 */
  ItemSystem.prototype._updateAi = function (dt) {
    for (var i = 0; i < this.karts.length; i++) {
      var kart = this.karts[i];
      if (kart.isPlayer || !kart.item || this._isFinished(kart)) continue;

      kart.itemHoldTime += dt;
      if (kart.itemHoldTime >= kart.itemDelay) this.useItem(kart);
    }
  };

  ItemSystem.prototype._isFinished = function (kart) {
    if (!this.race || !this.race.racers) return false;
    for (var i = 0; i < this.race.racers.length; i++) {
      if (this.race.racers[i].vehicle === kart) {
        return !!this.race.racers[i].finished;
      }
    }
    return false;
  };

  /** 加权随机：权重表在 config.items.weights */
  ItemSystem.prototype._pickRandomItem = function () {
    var weights = this.config.items.weights;
    var total = 0;
    var i;
    for (i = 0; i < ITEM_KEYS.length; i++) {
      total += weights[ITEM_KEYS[i]] || 0;
    }
    if (total <= 0) return 'mushroom';

    var roll = Math.random() * total;
    for (i = 0; i < ITEM_KEYS.length; i++) {
      roll -= weights[ITEM_KEYS[i]] || 0;
      if (roll <= 0) return ITEM_KEYS[i];
    }
    return ITEM_KEYS[ITEM_KEYS.length - 1];
  };

  /**
   * 使用当前持有的道具
   * @param {Object} kart
   * @returns {boolean} 是否真的用掉了一个道具
   */
  ItemSystem.prototype.useItem = function (kart) {
    if (!this.enabled || !kart || !kart.item) return false;

    var item = kart.item;
    var cfg = this.config.items;

    // 先消耗当前格，再把第二格补位（玩家与 AI 共用同一规则）
    kart.item = kart.itemNext || null;
    kart.itemNext = null;
    kart.itemHoldTime = 0;
    kart.itemDelay = kart.item ? this._aiDelay(kart.item) : 0;

    if (item === 'mushroom') {
      kart.boostTime = Math.max(kart.boostTime, cfg.mushroom.boostDuration);
      kart.lastBoostTier = 0;
    } else if (item === 'shield') {
      kart.shieldTime = Math.max(kart.shieldTime, cfg.shield.duration);
    } else if (item === 'missile') {
      this._launchMissile(kart);
    } else if (item === 'banana') {
      this._dropBanana(kart);
    } else if (item === 'nitroCan') {
      kart.nitro = Math.min(1, kart.nitro + cfg.nitroCan.fill);
      kart.nitroLocked = false;
    }

    if (this.onUse) this.onUse(kart, item);
    return true;
  };

  /** 目标：排名进度在发射者之前、且距离最近的一辆车；领先者无目标时直线飞行 */
  ItemSystem.prototype._pickTarget = function (shooter) {
    if (!this.race || !this.race.racers) return null;

    var shooterRacer = null;
    var i;
    for (i = 0; i < this.race.racers.length; i++) {
      if (this.race.racers[i].vehicle === shooter) {
        shooterRacer = this.race.racers[i];
        break;
      }
    }
    if (!shooterRacer) return null;

    var target = null;
    var bestProgress = Infinity;
    for (i = 0; i < this.race.racers.length; i++) {
      var racer = this.race.racers[i];
      if (!racer.vehicle || racer.vehicle === shooter) continue;
      // 复位保护期内的车不吃导弹，也不再作为追踪目标
      if (racer.vehicle.invincibleTime > 0) continue;
      if (racer.progress <= shooterRacer.progress + 1e-4) continue;
      if (racer.progress < bestProgress) {
        bestProgress = racer.progress;
        target = racer.vehicle;
      }
    }
    return target;
  };

  /** 发射一枚追踪导弹 */
  ItemSystem.prototype._launchMissile = function (shooter) {
    var cfg = this.config.items.missile;
    var cos = Math.cos(shooter.angle);
    var sin = Math.sin(shooter.angle);

    this.projectiles.push({
      x: shooter.x + cos * cfg.spawnAhead,
      y: shooter.y + sin * cfg.spawnAhead,
      angle: shooter.angle,
      target: this._pickTarget(shooter),
      shooter: shooter,
      life: cfg.life,
      arm: cfg.armTime,
      trailAcc: 0
    });
  };

  /** 在车尾丢下一枚香蕉皮 */
  ItemSystem.prototype._dropBanana = function (kart) {
    var cfg = this.config.items.banana;
    var cos = Math.cos(kart.angle);
    var sin = Math.sin(kart.angle);

    this.hazards.push({
      x: kart.x - cos * cfg.dropBehind,
      y: kart.y - sin * cfg.dropBehind,
      owner: kart,
      arm: cfg.armTime,
      life: cfg.life,
      spin: Math.random() * Math.PI * 2   // 随机朝向，避免每枚都一个姿势
    });
  };

  /** 导弹追踪 + 碰撞判定 */
  ItemSystem.prototype._updateProjectiles = function (dt) {
    var cfg = this.config.items.missile;
    var hitRadius = cfg.radius + this.config.physics.collision.radius;
    var hitRadius2 = hitRadius * hitRadius;

    for (var i = this.projectiles.length - 1; i >= 0; i--) {
      var projectile = this.projectiles[i];

      projectile.life -= dt;
      if (projectile.arm > 0) projectile.arm = Math.max(0, projectile.arm - dt);

      // 追踪：限制每步转角，保留一点"追不上急弯"的容错
      if (projectile.target) {
        var desired = Math.atan2(
          projectile.target.y - projectile.y,
          projectile.target.x - projectile.x
        );
        var diff = normalizeAngle(desired - projectile.angle);
        var maxTurn = cfg.turnRate * dt;
        projectile.angle = normalizeAngle(
          projectile.angle + clamp(diff, -maxTurn, maxTurn)
        );
      }

      projectile.x += Math.cos(projectile.angle) * cfg.speed * dt;
      projectile.y += Math.sin(projectile.angle) * cfg.speed * dt;

      projectile.trailAcc += dt;
      if (projectile.trailAcc >= cfg.trailInterval && this.onTrail) {
        projectile.trailAcc = 0;
        this.onTrail(projectile);
      }

      var hitKart = null;
      for (var k = 0; k < this.karts.length; k++) {
        var kart = this.karts[k];
        if (kart === projectile.shooter && projectile.arm > 0) continue;
        // 与车车 / 障碍物碰撞保持一致：复位后的无敌时间内导弹直接穿过
        if (kart.invincibleTime > 0) continue;

        var dx = kart.x - projectile.x;
        var dy = kart.y - projectile.y;
        if (dx * dx + dy * dy <= hitRadius2) {
          hitKart = kart;
          break;
        }
      }

      if (hitKart) {
        var blocked = hitKart.shieldTime > 0;
        if (blocked) {
          hitKart.shieldTime = 0;
        } else {
          hitKart.stunTime = cfg.stunTime;
          hitKart.spinRate = cfg.spinRate;
          hitKart.vx *= cfg.speedKeep;
          hitKart.vy *= cfg.speedKeep;
          hitKart.drifting = false;
          hitKart.driftTime = 0;
          hitKart.driftLevel = 0;
          hitKart.boostTime = 0;
          hitKart.nitroActive = false;
        }

        if (this.onHit) this.onHit(hitKart, projectile, blocked);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (projectile.life <= 0) this.projectiles.splice(i, 1);
    }
  };

  /** 香蕉皮：老化 + 被车辆压到 → 打转（物理陷阱，护盾不抵挡） */
  ItemSystem.prototype._updateHazards = function (dt) {
    var cfg = this.config.items.banana;
    var hitRadius = cfg.radius + this.config.physics.collision.radius;
    var hitRadius2 = hitRadius * hitRadius;

    for (var i = this.hazards.length - 1; i >= 0; i--) {
      var hazard = this.hazards[i];

      hazard.life -= dt;
      if (hazard.arm > 0) hazard.arm = Math.max(0, hazard.arm - dt);

      if (hazard.life <= 0) {
        this.hazards.splice(i, 1);
        continue;
      }

      var hitKart = null;
      for (var k = 0; k < this.karts.length; k++) {
        var kart = this.karts[k];
        if (this._isFinished(kart)) continue;
        // 落地安全期内只有投掷者免疫，过期后谁压到都算
        if (kart === hazard.owner && hazard.arm > 0) continue;
        // 与导弹一致：复位后的无敌时间内直接穿过
        if (kart.invincibleTime > 0) continue;

        var dx = kart.x - hazard.x;
        var dy = kart.y - hazard.y;
        if (dx * dx + dy * dy <= hitRadius2) {
          hitKart = kart;
          break;
        }
      }

      if (hitKart) {
        hitKart.stunTime = cfg.stunTime;
        hitKart.spinRate = cfg.spinRate;
        hitKart.vx *= cfg.speedKeep;
        hitKart.vy *= cfg.speedKeep;
        hitKart.drifting = false;
        hitKart.driftTime = 0;
        hitKart.driftLevel = 0;
        hitKart.boostTime = 0;
        hitKart.nitroActive = false;

        // 复用导弹命中的表现回调；传一个含坐标、投掷者与类型标记的伪弹体
        if (this.onHit) {
          this.onHit(hitKart, {
            x: hazard.x,
            y: hazard.y,
            angle: 0,
            kind: 'banana',
            shooter: hazard.owner
          }, false);
        }
        this.hazards.splice(i, 1);
      }
    }
  };

  ItemSystem.ITEM_KEYS = ITEM_KEYS;

  Kart.ItemSystem = ItemSystem;
})(typeof globalThis !== 'undefined' ? globalThis : this);
