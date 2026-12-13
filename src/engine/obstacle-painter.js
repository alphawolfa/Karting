/*!
 * engine/obstacle-painter.js — 固定障碍物绘制（俯视）
 * ---------------------------------------------------------------------------
 * 轮胎堆与锥桶都按圆形绘制：障碍物的碰撞体本来就是圆，视觉与判定保持一致，
 * 玩家看到的边界就是真正的碰撞边界。
 * 调用方需已应用相机变换（世界坐标）。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function drawTire(ctx, obstacle, colors) {
    var r = obstacle.radius;

    ctx.fillStyle = colors.shadow;
    ctx.beginPath();
    ctx.ellipse(obstacle.x + r * 0.14, obstacle.y + r * 0.16,
      r * 1.05, r * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = colors.tire;
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r, 0, Math.PI * 2);
    ctx.fill();

    // 双层胎圈：俯视下能看出是叠起来的轮胎，而不是一个黑点
    ctx.strokeStyle = colors.tireRim;
    ctx.lineWidth = Math.max(0.07, r * 0.11);
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r * 0.48, 0, Math.PI * 2);
    ctx.stroke();

    // 外沿微亮，深色路面上也能看清边界
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = Math.max(0.06, r * 0.1);
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r - r * 0.06, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.arc(obstacle.x - r * 0.2, obstacle.y - r * 0.22, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCone(ctx, obstacle, colors) {
    var r = obstacle.radius;

    ctx.fillStyle = colors.shadow;
    ctx.beginPath();
    ctx.ellipse(obstacle.x + r * 0.16, obstacle.y + r * 0.18,
      r * 1.08, r * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = colors.cone;
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = colors.coneBand;
    ctx.lineWidth = Math.max(0.08, r * 0.4);
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = colors.cone;
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  var ObstaclePainter = {
    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Array} obstacles track.obstacles
     * @param {Object} config
     */
    draw: function (ctx, obstacles, config) {
      if (!obstacles || obstacles.length === 0) return;
      var colors = config.render.obstacle;

      for (var i = 0; i < obstacles.length; i++) {
        var obstacle = obstacles[i];
        if (obstacle.type === 'cone') drawCone(ctx, obstacle, colors);
        else drawTire(ctx, obstacle, colors);
      }
    }
  };

  Kart.ObstaclePainter = ObstaclePainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
