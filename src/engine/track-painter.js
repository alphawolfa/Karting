/*!
 * engine/track-painter.js — 赛道绘制（全部由 track 几何推导）
 * ---------------------------------------------------------------------------
 * 绘制顺序：主题地面 → 沥青带 → 路肩（红白）→ 白色边线 → 中心虚线 → 起终点格子
 *           → 场景装饰物 → 主题色调（屏幕层）
 * 背景由 SceneryPainter 按赛道的 theme 生成，不再是所有赛道共用的草地条纹。
 * 注意：所有线宽以米为单位，随相机缩放；极小的线宽做 1px 兜底，避免全景下消失。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function TrackPainter(track, config) {
    this.track = track;
    this.config = config;
    this.scenery = Kart.SceneryPainter ? new Kart.SceneryPainter(track, config) : null;

    // 静态几何只构建一次：有 Path2D 时缓存路径，避免每帧重复 trace 上千个点
    this._paths = this._buildPaths();
  }

  function traceLoop(ctx, points) {
    var n = points.length;
    ctx.moveTo(points[0].x, points[0].y);
    for (var i = 1; i < n; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }

  /** 由左右边界拼出环形路面多边形成功：左边界正向 + 右边界逆向 */
  function traceRoad(ctx, track) {
    var left = track.left;
    var right = track.right;
    var n = left.length;
    ctx.moveTo(left[0].x, left[0].y);
    for (var i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
    for (var j = n - 1; j >= 0; j--) ctx.lineTo(right[j].x, right[j].y);
    ctx.closePath();
  }

  /** 预构建路面 / 路肩 / 边线 / 中心线路径；环境不支持 Path2D 时返回 null 走逐帧 trace */
  TrackPainter.prototype._buildPaths = function () {
    var Path2DClass = root.Path2D;
    if (typeof Path2DClass !== 'function') return null;

    var track = this.track;
    var road = new Path2DClass();
    var left = track.left;
    var right = track.right;
    var n = left.length;
    var i;
    road.moveTo(left[0].x, left[0].y);
    for (i = 1; i < n; i++) road.lineTo(left[i].x, left[i].y);
    for (i = n - 1; i >= 0; i--) road.lineTo(right[i].x, right[i].y);
    road.closePath();

    var kerb = new Path2DClass();
    traceLoop(kerb, track.kerbLeft);
    traceLoop(kerb, track.kerbRight);

    var edge = new Path2DClass();
    traceLoop(edge, track.left);
    traceLoop(edge, track.right);

    var center = new Path2DClass();
    traceLoop(center, track.path);

    return { road: road, kerb: kerb, edge: edge, center: center };
  };

  TrackPainter.prototype.draw = function (ctx, camera, alpha) {
    var track = this.track;
    var colors = this.config.render.colors;
    // 按屏幕震动的最大偏移外扩可见区域：否则震动瞬间屏幕边缘会露出画布底色
    var view = camera.getVisibleRect(alpha, camera.getShakeMargin(alpha));
    var zoom = camera.getRenderZoom(alpha);   // 渲染插值后的实际缩放
    var minLine = 1 / zoom;                   // 1 CSS 像素对应的世界宽度

    ctx.save();
    camera.applyTransform(ctx, alpha);

    /* ---------- 主题地面（草地 / 沙地 / 水泥 / 海面…） ---------- */
    if (this.scenery) {
      this.scenery.drawGround(ctx, view);
    } else {
      ctx.fillStyle = colors.grass;
      ctx.fillRect(view.x, view.y, view.w, view.h);

      var stripeWidth = this.config.render.grass.stripeWidth;
      var period = stripeWidth * 2;
      var startX = Math.floor(view.x / period) * period;
      ctx.fillStyle = colors.grassAlt;
      for (var sx = startX; sx < view.x + view.w; sx += period) {
        ctx.fillRect(sx, view.y, stripeWidth, view.h);
      }
    }

    /* ---------- 路面 ---------- */
    if (this._paths) {
      ctx.fillStyle = (this.scenery && this.scenery.theme.road) || colors.road;
      ctx.fill(this._paths.road);
    } else {
      ctx.beginPath();
      traceRoad(ctx, track);
      ctx.fillStyle = (this.scenery && this.scenery.theme.road) || colors.road;
      ctx.fill();
    }
    ctx.lineJoin = 'round';

    /* ---------- 路肩：两遍虚线，形成红白交替 ---------- */
    var kerbCfg = this.config.track;
    var kerbWidth = Math.max(kerbCfg.kerbWidth, minLine);
    var block = Math.max(kerbCfg.kerbBlockLength, minLine * 1.5);
    ctx.lineWidth = kerbWidth;
    ctx.lineCap = 'butt';
    ctx.setLineDash([block, block]);

    if (this._paths) {
      ctx.strokeStyle = colors.kerbA;
      ctx.lineDashOffset = 0;
      ctx.stroke(this._paths.kerb);

      ctx.strokeStyle = colors.kerbB;
      ctx.lineDashOffset = block;
      ctx.stroke(this._paths.kerb);
    } else {
      ctx.strokeStyle = colors.kerbA;
      ctx.lineDashOffset = 0;
      ctx.beginPath();
      traceLoop(ctx, track.kerbLeft);
      traceLoop(ctx, track.kerbRight);
      ctx.stroke();

      ctx.strokeStyle = colors.kerbB;
      ctx.lineDashOffset = block;
      ctx.beginPath();
      traceLoop(ctx, track.kerbLeft);
      traceLoop(ctx, track.kerbRight);
      ctx.stroke();
    }

    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;

    /* ---------- 白色边线 ---------- */
    ctx.lineWidth = Math.max(kerbCfg.edgeLineWidth, minLine * 0.8);
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    if (this._paths) {
      ctx.stroke(this._paths.edge);
    } else {
      ctx.beginPath();
      traceLoop(ctx, track.left);
      traceLoop(ctx, track.right);
      ctx.stroke();
    }

    /* ---------- 中心虚线（仅辅助读图） ---------- */
    ctx.lineWidth = Math.max(0.22, minLine * 0.7);
    ctx.strokeStyle = colors.centerDash;
    ctx.setLineDash([
      Math.max(kerbCfg.centerDash[0], minLine * 2),
      Math.max(kerbCfg.centerDash[1], minLine * 4)
    ]);
    if (this._paths) {
      ctx.stroke(this._paths.center);
    } else {
      ctx.beginPath();
      traceLoop(ctx, track.path);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    /* ---------- 起终点格子线 ---------- */
    this._drawStartLine(ctx);

    /* ---------- 场景装饰物（树 / 看台 / 楼顶 / 岩石…） ---------- */
    if (this.scenery) this.scenery.drawProps(ctx, view);

    ctx.restore();

    /* ---------- 主题色调（屏幕层，只染背景与路面） ---------- */
    if (this.scenery) this.scenery.drawGrade(ctx, camera);
  };

  TrackPainter.prototype._drawStartLine = function (ctx) {
    var track = this.track;
    var colors = this.config.render.colors;
    var cols = this.config.track.startColumns;
    var cell = track.roadWidth / cols;
    var half = track.roadWidth * 0.5;
    var start = track.start;
    var angle = Math.atan2(start.tangent.y, start.tangent.x);

    ctx.save();
    ctx.translate(start.point.x, start.point.y);
    // 局部坐标：+x 沿赛道前进方向，+y 指向 left 一侧
    ctx.rotate(angle);
    for (var row = 0; row < 2; row++) {
      for (var col = 0; col < cols; col++) {
        ctx.fillStyle = ((row + col) & 1) ? colors.startDark : colors.startLight;
        ctx.fillRect(row * cell, -half + col * cell, cell, cell);
      }
    }
    ctx.restore();
  };

  Kart.TrackPainter = TrackPainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
