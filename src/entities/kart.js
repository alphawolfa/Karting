/*!
 * entities/kart.js — 车辆实体（纯逻辑，不接触任何宿主全局）
 * ---------------------------------------------------------------------------
 * 轻量 2D 车辆模型（非真实轮胎模型，但具备街机手感的核心特征）：
 *   世界速度 → 车身局部（前向 / 横向）
 *   → 自动油门加速 + 阻力
 *   → 横向速度按 grip 指数衰减（抓地力）
 *   → 用「当前朝向」重组世界速度，然后才旋转车头
 *   → 车头先转、速度后跟，于是自然产生滑移（漂移的基础）
 *
 * 所有数值来自 config.physics，这里不写死任何手感参数。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function lerpAngle(a, b, t) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  /** 漂移蓄力等级：0=未达一级，1~3=蓝/橙/紫 */
  function driftTier(driftTime, tiers) {
    var level = 0;
    while (level < tiers.length && driftTime >= tiers[level].time) level++;
    return level;
  }

  /**
   * @constructor
   * @param {{isPlayer?:boolean}} [opts]
   */
  function Vehicle(opts) {
    opts = opts || {};
    this.isPlayer = !!opts.isPlayer;
    this.palette = opts.palette || null;   // 车身配色（AI 各不相同）
    this.name = opts.name || '';

    this.x = 0;
    this.y = 0;
    this.angle = 0;             // 车头朝向（rad）
    this.vx = 0;                // 世界速度
    this.vy = 0;
    this.angularVelocity = 0;   // 角速度（rad/s）

    this.forwardSpeed = 0;      // 车身前向速度（m/s，可读给 HUD）
    this.lateralSpeed = 0;      // 横向滑移速度（m/s，第 5 步漂移判定用）
    this.speed = 0;

    this.offTrack = false;
    this.offTrackTime = 0;      // 连续出界时长（秒）
    this.justRespawned = false; // 本步是否刚复位（场景用来瞬移镜头，避免长距离扫镜）
    this.invincibleTime = 0;    // 复位后的无敌剩余时间（秒）
    this.trackS = 0;            // 当前沿赛道弧长（米），计圈/排名复用，避免重复查询
    this.laneOffset = 0;        // 当前横向位置（米，左正右负）
    this.obstacleCooldown = 0;  // 撞障碍物后的短暂免疫（秒），避免连续扣速
    this.nitro = 1;             // 氮气槽（0~1）
    this.nitroActive = false;
    this.nitroLocked = false;   // 耗尽后需松手才能再次使用

    this.drifting = false;      // 是否正在漂移
    this.driftTime = 0;         // 本次漂移已持续时长（秒）
    this.driftLevel = 0;        // 蓄力等级 0~3（漂移中实时更新，供火花特效）
    this.lastBoostTier = 0;     // 上次松手时获得的蓄力等级
    this.boostTime = 0;         // 剩余加速时长（秒）
    this.slip = 0;              // 横向滑移速度绝对值（m/s），特效判定用

    // 道具：双槽位（先用 item，用完后 itemNext 自动补位）
    this.item = null;           // 'mushroom' | 'missile' | 'shield' | 'banana' | 'nitroCan' | null
    this.itemNext = null;       // 第二格道具
    this.itemHoldTime = 0;      // 持有道具的时长（秒），AI 延迟使用
    this.itemDelay = 0;         // AI 计划使用道具的延迟（秒）
    this.shieldTime = 0;        // 护盾剩余时间（秒）
    this.stunTime = 0;          // 失控剩余时间（秒）
    this.spinRate = 0;          // 失控自转角速度（rad/s）

    // 渲染插值用：上一次固定步长的状态
    this.prevX = 0;
    this.prevY = 0;
    this.prevAngle = 0;

    this._nearest = {};
    this._renderState = { x: 0, y: 0, angle: 0 };
  }

  Vehicle.prototype.reset = function (x, y, angle) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.prevX = x;
    this.prevY = y;
    this.prevAngle = angle;
    this.vx = 0;
    this.vy = 0;
    this.angularVelocity = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.speed = 0;
    this.offTrack = false;
    this.offTrackTime = 0;
    this.justRespawned = false;
    this.invincibleTime = 0;
    this.trackS = 0;
    this.laneOffset = 0;
    this.obstacleCooldown = 0;
    this.nitro = 1;
    this.nitroActive = false;
    this.nitroLocked = false;
    this.drifting = false;
    this.driftTime = 0;
    this.driftLevel = 0;
    this.lastBoostTier = 0;
    this.boostTime = 0;
    this.slip = 0;
    this.item = null;
    this.itemNext = null;
    this.itemHoldTime = 0;
    this.itemDelay = 0;
    this.shieldTime = 0;
    this.stunTime = 0;
    this.spinRate = 0;
  };

  /**
   * 固定步长物理更新
   * @param {number} dt 固定步长（秒）
   * @param {{steer:number,throttle?:number,brake?:number}} controls
   *        steer ∈ [-1,1]；throttle ∈ [0,1]（默认 1=自动油门）；brake ∈ [0,1]
   * @param {Object} track 赛道对象
   * @param {Object} config 全局配置
   */
  Vehicle.prototype.step = function (dt, controls, track, config) {
    var p = config.physics;
    var off = p.offTrack;

    this.prevX = this.x;
    this.prevY = this.y;
    this.prevAngle = this.angle;

    // 导弹命中后的失控：接管操控并让车身打转，速度已被道具系统削减
    if (this.shieldTime > 0) {
      this.shieldTime = Math.max(0, this.shieldTime - dt);
    }
    if (this.stunTime > 0) {
      this.stunTime = Math.max(0, this.stunTime - dt);
      this.angle += this.spinRate * dt;
      controls = { steer: 0, throttle: 0, brake: 0 };
    } else {
      this.spinRate = 0;
    }

    var reverse = !!controls.reverse;
    // 倒车时自动油门让位，否则两股力互相抵消
    var throttle = reverse ? 0 : (controls.throttle === undefined ? 1 : controls.throttle);
    var brake = controls.brake === undefined ? 0 : controls.brake;

    var cos = Math.cos(this.angle);
    var sin = Math.sin(this.angle);

    /* 1. 世界速度分解到车身坐标 */
    var forward = this.vx * cos + this.vy * sin;
    var lateral = -this.vx * sin + this.vy * cos;

    /* 漂移判定：按住漂移键且向前速度足够（速度太低漂不起来） */
    var drifting = !!controls.drift && forward > p.drift.minSpeed;
    this.drifting = drifting;

    /* 氮气：按住且槽量足够才生效；只向前推进，耗尽后必须松手再按 */
    var wantsNitro = !!controls.nitro && forward > 0;
    if (wantsNitro && !this.nitroActive && !this.nitroLocked &&
      this.nitro >= p.nitro.minActivate) {
      this.nitroActive = true;
    }
    if (!wantsNitro || this.nitro <= 0) {
      this.nitroActive = false;
    }
    if (!controls.nitro) {
      this.nitroLocked = false;
    }

    /* 2. 油门 / 氮气 / 滑行阻力 */
    var boostAccel = this.boostTime > 0 ? p.drift.boostAccelMul : 1;
    var boostSpeed = this.boostTime > 0 ? p.drift.boostSpeedMul : 1;
    if (this.nitroActive) {
      boostAccel = Math.max(boostAccel, p.nitro.accelMul);
      boostSpeed = Math.max(boostSpeed, p.nitro.speedMul);
    }

    forward += p.accel * throttle * boostAccel * dt;
    forward -= forward * p.coastDrag * dt;

    /* 2.4 倒车：恒定反向加速度，限速远低于前进 */
    if (reverse) {
      forward -= p.reverse.accel * dt;
      if (forward < -p.reverse.maxSpeed) forward = -p.reverse.maxSpeed;
    }

    /* 2.5 制动（AI 弯前减速；玩家用倒车键减速/掉头） */
    if (brake > 0) {
      forward -= p.brake * brake * dt;
      if (forward < 0) forward = 0;
    }

    /* 2.6 漂移：额外阻力（漂移要付出速度代价） */
    if (drifting) {
      forward -= forward * p.drift.extraDrag * dt;
    }

    /* 3. 出界判定：车辆中心到赛道中心线的距离 > 路宽的一半 */
    var nearest = track.nearest(this.x, this.y, this._nearest);
    var offTrack = nearest.dist > track.halfWidth;
    this.offTrack = offTrack;
    this.trackS = nearest.s;
    // 实际横向位置（沿法线，左正右负）：AI 判断障碍物是否真的挡在路上
    this.laneOffset = (this.x - nearest.x) * nearest.normal.x +
      (this.y - nearest.y) * nearest.normal.y;

    /* 4. 出界：附加阻力 + 限速（平滑收敛，避免速度瞬间被砍断） */
    if (offTrack) {
      forward -= forward * off.extraDrag * dt;
    }
    var maxForward = p.maxSpeed *
      (offTrack ? off.maxSpeedFactor : 1) * boostSpeed;
    if (forward > maxForward) {
      forward -= (forward - maxForward) * Math.min(1, off.speedResponse * dt);
    }

    /* 5. 抓地力：横向速度指数衰减，越大越"咬地"；漂移时抓地力骤降 */
    var grip = p.grip * (drifting ? p.drift.gripFactor : 1);
    lateral *= Math.exp(-grip * dt);

    /* 6. 用当前朝向重组世界速度（此时车头尚未旋转 → 产生滑移） */
    this.vx = forward * cos - lateral * sin;
    this.vy = forward * sin + lateral * cos;

    /* 7. 转向：只旋转车头，不直接旋转速度；漂移时车头转得更快 */
    var steerRate = p.steerRate * (drifting ? p.drift.steerBoost : 1);
    var speedRatio = Math.min(1, Math.abs(forward) / p.steerSpeedRef);
    var targetOmega = controls.steer * steerRate * speedRatio;
    this.angularVelocity += (targetOmega - this.angularVelocity) *
      Math.min(1, p.steerResponse * dt);
    this.angle += this.angularVelocity * dt;

    /* 8. 出界回拉：朝最近中心线点施加温和加速度，帮助玩家回到赛道 */
    if (offTrack) {
      var dx = nearest.x - this.x;
      var dy = nearest.y - this.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 1e-4) {
        this.vx += (dx / dist) * off.pullStrength * dt;
        this.vy += (dy / dist) * off.pullStrength * dt;
      }
      this.offTrackTime += dt;
    } else {
      this.offTrackTime = 0;
    }

    /* 9. 位置积分（固定步长，避免高速穿模） */
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    /* 10. 持续出界超时 → 复位到最近中心线点（复位后直接返回，保住复位初速） */
    if (this.offTrackTime >= off.resetAfter) {
      this.respawn(nearest, track, config);
      return;
    }

    /* 11. 无敌计时 */
    if (this.invincibleTime > 0) {
      this.invincibleTime = Math.max(0, this.invincibleTime - dt);
    }
    if (this.obstacleCooldown > 0) {
      this.obstacleCooldown = Math.max(0, this.obstacleCooldown - dt);
    }

    /* 12. 漂移蓄力：漂移中实时计算等级（驱动火花），松开按等级给加速 */
    if (drifting) {
      this.driftTime += dt;
      this.driftLevel = driftTier(this.driftTime, p.drift.tiers);
    } else {
      if (this.driftTime > 0) {
        if (this.driftTime >= p.drift.minHold) {
          var tier = driftTier(this.driftTime, p.drift.tiers);
          var duration = tier > 0
            ? p.drift.tiers[tier - 1].duration
            : p.drift.boostDuration;
          this.boostTime = Math.max(this.boostTime,
            Math.min(p.drift.maxBoostDuration, duration));
          this.lastBoostTier = tier;
        }
        this.driftTime = 0;
      }
      this.driftLevel = 0;
    }
    if (this.boostTime > 0) {
      this.boostTime = Math.max(0, this.boostTime - dt);
    }

    /* 13. 氮气槽：使用时按 duration 耗尽，否则按 rechargeTime 回充 */
    if (this.nitroActive) {
      this.nitro = Math.max(0, this.nitro - dt / p.nitro.duration);
      if (this.nitro <= 0) this.nitroLocked = true;
    } else {
      this.nitro = Math.min(1, this.nitro + dt / p.nitro.rechargeTime);
    }

    this.forwardSpeed = forward;
    this.lateralSpeed = lateral;
    this.slip = Math.abs(lateral);
    this.speed = forward;
  };

  /**
   * 复位到最近中心线点：车头朝赛道前进方向，给 0.5s 无敌 + 速度惩罚
   * @param {Object} nearest track.nearest() 的结果
   */
  Vehicle.prototype.respawn = function (nearest, track, config) {
    var off = config.physics.offTrack;
    var tangent = track.tangents[nearest.index];
    var speed = config.physics.maxSpeed * off.resetSpeedFactor;

    this.x = nearest.x;
    this.y = nearest.y;
    // 固定朝赛道前进方向：若按当前速度方向判定，打转 / 倒车 / 濒临静止时会反向复活
    this.angle = Math.atan2(tangent.y, tangent.x);
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevAngle = this.angle;

    this.vx = tangent.x * speed;
    this.vy = tangent.y * speed;
    this.angularVelocity = 0;
    this.offTrack = false;
    this.offTrackTime = 0;
    this.justRespawned = true;
    this.invincibleTime = off.resetInvincible;
    this.trackS = nearest.s;
    this.laneOffset = 0;
    this.obstacleCooldown = 0;
    this.nitro = 1;
    this.nitroActive = false;
    this.nitroLocked = false;
    this.drifting = false;
    this.driftTime = 0;
    this.driftLevel = 0;
    this.lastBoostTier = 0;
    this.boostTime = 0;
    this.slip = 0;
    this.stunTime = 0;
    this.spinRate = 0;
    this.forwardSpeed = speed;
    this.lateralSpeed = 0;
    this.speed = speed;
  };

  /**
   * 渲染插值：固定步长之间用 alpha 平滑，避免高刷屏抖动
   * @param {number} alpha 0~1
   * @param {Object} [out]
   */
  Vehicle.prototype.getRenderState = function (alpha, out) {
    var o = out || this._renderState;
    o.x = this.prevX + (this.x - this.prevX) * alpha;
    o.y = this.prevY + (this.y - this.prevY) * alpha;
    o.angle = lerpAngle(this.prevAngle, this.angle, alpha);
    return o;
  };

  Kart.Vehicle = Vehicle;
})(typeof globalThis !== 'undefined' ? globalThis : this);
