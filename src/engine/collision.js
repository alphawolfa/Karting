/*!
 * engine/collision.js — 车与车的圆形碰撞推挤（简单、稳定、不穿模）
 * ---------------------------------------------------------------------------
 * 每对车做一次圆-圆检测：
 *   - 位置：按剩余穿透量分离（比例可配），多帧收敛，不抖动
 *   - 速度：沿法线做一次冲量交换（弹性可配），产生"撞开"的推挤感
 *   - 无敌车（复位保护期）不参与，避免刚复位就被撞飞
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  /**
   * @param {Array} karts
   * @param {Object} config
   * @param {(x:number,y:number,impact:number,a:Object,b:Object)=>void} [onImpact]
   *        撞击回调：impact = 沿法线的相对接近速度（m/s），场景层据此出火花 / 震屏
   */
  function resolve(karts, config, onImpact) {
    var cfg = config.physics.collision;
    var minDist = cfg.radius * 2;
    var minDist2 = minDist * minDist;

    for (var i = 0; i < karts.length; i++) {
      var a = karts[i];
      for (var j = i + 1; j < karts.length; j++) {
        var b = karts[j];
        if (a.invincibleTime > 0 || b.invincibleTime > 0) continue;

        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var dist2 = dx * dx + dy * dy;
        if (dist2 >= minDist2 || dist2 < 1e-8) continue;

        var dist = Math.sqrt(dist2);
        var nx = dx / dist;
        var ny = dy / dist;
        var overlap = (minDist - dist) * cfg.separation;

        // 位置分离
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // 速度冲量（只在相互接近时施加）
        var relativeX = b.vx - a.vx;
        var relativeY = b.vy - a.vy;
        var normalSpeed = relativeX * nx + relativeY * ny;
        if (normalSpeed < 0) {
          var impact = -normalSpeed;
          var impulse = (1 + cfg.restitution) * impact * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          if (onImpact && impact >= cfg.impactThreshold) {
            onImpact((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, impact, a, b);
          }
        }
      }
    }
  }

  /**
   * 车与静态障碍物（轮胎堆/锥桶）的碰撞
   * 障碍物不动，所以只处理「推出 + 弹开 + 掉速」，不需要动量守恒
   * @param {Array} karts
   * @param {Array} obstacles track.obstacles
   * @param {Object} config
   * @param {(x:number,y:number,impact:number,kart:Object)=>void} [onImpact]
   *        有效撞击（非冷却期）回调，用于火花与震屏
   */
  function resolveObstacles(karts, obstacles, config, onImpact) {
    if (!obstacles || obstacles.length === 0) return;

    var cfg = config.physics.obstacle;
    var kartRadius = config.physics.collision.radius;

    for (var i = 0; i < karts.length; i++) {
      var kart = karts[i];
      if (kart.invincibleTime > 0) continue;

      for (var j = 0; j < obstacles.length; j++) {
        var obstacle = obstacles[j];
        var dx = kart.x - obstacle.x;
        var dy = kart.y - obstacle.y;
        var minDist = kartRadius + obstacle.radius;
        var dist2 = dx * dx + dy * dy;
        if (dist2 >= minDist * minDist) continue;

        var dist = Math.sqrt(dist2);
        var nx;
        var ny;
        if (dist < 1e-6) {
          nx = 1;
          ny = 0;
          dist = 1;
        } else {
          nx = dx / dist;
          ny = dy / dist;
        }

        // 位置：一步推出，避免高速下反复穿入
        var push = (minDist - dist) * cfg.separation;
        kart.x += nx * push;
        kart.y += ny * push;

        // 速度：首次撞击 → 掉速 + 弹开；持续接触 → 只消除法向速度，允许贴着滑开
        var normalSpeed = kart.vx * nx + kart.vy * ny;
        if (normalSpeed < 0) {
          var impact = -normalSpeed;
          var tx = -ny;
          var ty = nx;
          var tangentSpeed = kart.vx * tx + kart.vy * ty;

          if (kart.obstacleCooldown > 0 || impact <= cfg.minImpactSpeed) {
            kart.vx -= nx * normalSpeed;
            kart.vy -= ny * normalSpeed;
          } else {
            kart.vx = nx * impact * cfg.hitBounce +
              tx * (tangentSpeed * cfg.keepSpeed);
            kart.vy = ny * impact * cfg.hitBounce +
              ty * (tangentSpeed * cfg.keepSpeed);
            kart.obstacleCooldown = cfg.hitCooldown;

            if (onImpact) {
              onImpact(kart.x - nx * kartRadius, kart.y - ny * kartRadius,
                impact, kart);
            }
          }
        }
      }
    }
  }

  Kart.Collision = { resolve: resolve, resolveObstacles: resolveObstacles };
})(typeof globalThis !== 'undefined' ? globalThis : this);
