/*!
 * engine/item-painter.js — 道具相关世界层绘制（道具箱 / 香蕉皮 / 导弹 / 护盾 / 眩晕）
 * ---------------------------------------------------------------------------
 * 纯 Canvas 2D，调用方需已应用相机变换（世界坐标，单位米）。
 * 只读取道具系统与车辆状态，不修改任何游戏数据。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var roundRect = Kart.Draw.roundRect;

  /** 道具箱：横向压缩模拟自转，中间固定一个问号 */
  function drawBox(ctx, box, config, time) {
    var colors = config.render.items.box;

    if (!box.active) {
      // 冷却中：只留一个淡淡的轮廓与回充进度弧
      var cfg = config.items.box;
      var progress = cfg.respawn > 0
        ? 1 - Math.max(0, box.respawn) / cfg.respawn
        : 1;
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = Math.max(0.05, box.radius * 0.09);
      ctx.beginPath();
      ctx.arc(box.x, box.y, box.radius * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(box.x, box.y, box.radius * 0.72,
        -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * progress);
      ctx.stroke();
      ctx.restore();
      return;
    }

    var shape = 0.42 + 0.58 * Math.abs(Math.cos(time * 2.2 + box.phase));
    var size = box.radius * 1.62;

    ctx.save();

    // 外发光：让人在远处也能注意到道具箱
    ctx.globalAlpha = 0.14 + 0.08 * Math.sin(time * 3 + box.phase);
    ctx.fillStyle = colors.border;
    ctx.beginPath();
    ctx.arc(box.x, box.y, box.radius * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 箱体（横向缩放模拟旋转）
    ctx.translate(box.x, box.y);
    ctx.scale(shape, 1);
    roundRect(ctx, -size * 0.5, -size * 0.5, size, size, size * 0.22);
    ctx.fillStyle = colors.fill;
    ctx.fill();
    ctx.lineWidth = Math.max(0.07, box.radius * 0.1);
    ctx.strokeStyle = colors.border;
    ctx.stroke();

    // 内侧高光
    ctx.globalAlpha = 0.28;
    roundRect(ctx, -size * 0.34, -size * 0.34, size * 0.68, size * 0.68, size * 0.16);
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = Math.max(0.04, box.radius * 0.05);
    ctx.stroke();
    ctx.restore();

    // 问号不参与压缩，保证任何角度都看得清
    ctx.save();
    ctx.fillStyle = colors.mark;
    ctx.font = '700 ' + (box.radius * 1.25) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', box.x, box.y + box.radius * 0.06);
    ctx.restore();
  }

  /** 香蕉皮：贴地月牙 + 棕色描边，随时间轻微摇晃 */
  function drawBanana(ctx, hazard, config, time) {
    var colors = config.render.items.banana;
    var r = config.items.banana.radius;
    var wobble = Math.sin(time * 2.6 + hazard.spin * 4) * 0.10;

    ctx.save();
    ctx.translate(hazard.x, hazard.y);

    // 地面投影
    ctx.fillStyle = colors.shadow;
    ctx.beginPath();
    ctx.ellipse(0.10, 0.14, r * 0.92, r * 0.62, hazard.spin, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(hazard.spin + wobble);

    // 月牙主体：外弧扫过下半圆，内弧反向扫回形成弯身
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.12, Math.PI * 0.88);
    ctx.arc(0, -r * 0.35, r * 0.78, Math.PI * 0.88, Math.PI * 0.12, true);
    ctx.closePath();
    ctx.fillStyle = colors.body;
    ctx.fill();
    ctx.lineWidth = Math.max(0.04, r * 0.10);
    ctx.strokeStyle = colors.tip;
    ctx.stroke();

    // 两端果蒂
    ctx.fillStyle = colors.tip;
    ctx.beginPath();
    ctx.arc(Math.cos(Math.PI * 0.12) * r, Math.sin(Math.PI * 0.12) * r,
      r * 0.10, 0, Math.PI * 2);
    ctx.arc(Math.cos(Math.PI * 0.88) * r, Math.sin(Math.PI * 0.88) * r,
      r * 0.10, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /** 护盾：车周围一圈半透明能量罩，剩余时间越少越淡 */
  function drawShield(ctx, kart, config) {
    if (!(kart.shieldTime > 0)) return;

    var duration = config.items.shield.duration;
    var ratio = Math.max(0, Math.min(1, kart.shieldTime / duration));
    var radius = config.physics.bodyLength * 0.78;
    var pulse = 0.92 + 0.08 * Math.sin(kart.shieldTime * 14);

    ctx.save();
    ctx.globalAlpha = 0.10 + 0.16 * ratio;
    ctx.fillStyle = config.render.items.shield;
    ctx.beginPath();
    ctx.arc(kart.x, kart.y, radius * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.35 + 0.45 * ratio;
    ctx.strokeStyle = config.render.items.shield;
    ctx.lineWidth = Math.max(0.1, radius * 0.12);
    ctx.beginPath();
    ctx.arc(kart.x, kart.y, radius * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** 眩晕：车顶转三颗小星星 */
  function drawStun(ctx, kart, config) {
    if (!(kart.stunTime > 0)) return;

    var orbit = config.physics.bodyLength * 0.62;
    var base = kart.stunTime * 9;
    var color = config.render.items.stun;

    ctx.save();
    ctx.fillStyle = color;
    for (var i = 0; i < 3; i++) {
      var angle = base + i * Math.PI * 2 / 3;
      ctx.beginPath();
      ctx.arc(
        kart.x + Math.cos(angle) * orbit,
        kart.y + Math.sin(angle) * orbit,
        0.16, 0, Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();
  }

  /** 导弹：细长弹体 + 尾焰，朝向飞行方向 */
  function drawMissile(ctx, projectile, config) {
    var colors = config.render.items.missile;
    var cfg = config.items.missile;
    var length = cfg.radius * 1.6;
    var width = cfg.radius * 0.62;

    ctx.save();
    ctx.translate(projectile.x, projectile.y);
    ctx.rotate(projectile.angle);

    // 尾焰
    var flame = 0.8 + 0.2 * Math.sin(projectile.life * 40);
    ctx.fillStyle = colors.flame;
    ctx.beginPath();
    ctx.moveTo(-length * 0.5, 0);
    ctx.lineTo(-length * (0.5 + 0.45 * flame), -width * 0.3);
    ctx.lineTo(-length * (0.5 + 0.45 * flame), width * 0.3);
    ctx.closePath();
    ctx.fill();

    // 弹体
    ctx.fillStyle = colors.body;
    ctx.beginPath();
    ctx.moveTo(length * 0.62, 0);
    ctx.lineTo(length * 0.12, -width * 0.5);
    ctx.lineTo(-length * 0.5, -width * 0.34);
    ctx.lineTo(-length * 0.5, width * 0.34);
    ctx.lineTo(length * 0.12, width * 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = Math.max(0.03, cfg.radius * 0.05);
    ctx.stroke();

    // 弹头
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(length * 0.38, 0, width * 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  var ItemPainter = {
    /** 道具箱与香蕉皮画在车辆下面（车压过时能盖住它们） */
    drawBoxes: function (ctx, itemSystem, config) {
      if (!itemSystem || !itemSystem.enabled) return;
      for (var i = 0; i < itemSystem.boxes.length; i++) {
        drawBox(ctx, itemSystem.boxes[i], config, itemSystem.time);
      }
      for (var h = 0; h < itemSystem.hazards.length; h++) {
        drawBanana(ctx, itemSystem.hazards[h], config, itemSystem.time);
      }
    },

    /** 护盾 / 眩晕 / 导弹画在车辆上面 */
    drawEffects: function (ctx, itemSystem, karts, config) {
      if (!itemSystem || !itemSystem.enabled) return;

      var i;
      for (i = 0; i < karts.length; i++) {
        drawShield(ctx, karts[i], config);
        drawStun(ctx, karts[i], config);
      }
      for (i = 0; i < itemSystem.projectiles.length; i++) {
        drawMissile(ctx, itemSystem.projectiles[i], config);
      }
    }
  };

  Kart.ItemPainter = ItemPainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
