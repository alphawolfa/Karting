/*!
 * ui/minimap.js — 小地图（屏幕空间）
 * ---------------------------------------------------------------------------
 * 右上角实时显示赛道全貌、起终点线与全部车辆位置。
 * 几何全部由 track（中心线 / 边界 / 起终点）推导，不引入第二份赛道数据。
 * 只在屏幕层绘制，不参与相机变换；不接触任何宿主 API。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  /**
   * 小地图几何：面板方框（绘制内容全部等比缩放进这个方框）
   * @param {{width:number,height:number}} info
   * @param {Object} config
   * @param {Object} [scene] 用于避开右上角用时面板
   */
  function layout(info, config, scene) {
    var cfg = config.ui.minimap;
    var scale = Kart.Draw.uiScale(info);
    var size = Math.round(Math.min(cfg.maxSize,
      Math.max(cfg.minSize, info.height * cfg.sizeRatio)));
    var margin = Math.round(cfg.margin * scale);
    var x = Math.max(margin, info.width - margin - size);
    var y = margin + Math.round(cfg.topGap * scale);
    // 计时赛右上角会多一行 PB 差分：面板变高时小地图跟着下移
    if (scene && scene._topRightPanelBottom) {
      y = Math.max(y, scene._topRightPanelBottom + Math.round(6 * scale));
    }
    return { scale: scale, size: size, x: x, y: y };
  }

  // 静态路径缓存（赛道 id + 面板尺寸/位置不变时复用）
  var pathCache = { key: null, road: null, start: null };

  var Minimap = {
    layout: layout,

    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Object} scene RaceScene（取 track / karts / player / config）
     * @param {{width:number,height:number}} info
     */
    draw: function (ctx, scene, info) {
      var config = scene.config;
      var track = scene.track;
      var bounds = track && track.bounds;
      if (!bounds) return;

      var mapColors = config.render.minimap;
      var m = layout(info, config, scene);

      // 世界 → 小地图：等比缩放 + 居中，四周留出内边距
      var pad = m.size * 0.12;
      var span = m.size - pad * 2;
      var bw = Math.max(1e-3, bounds.maxX - bounds.minX);
      var bh = Math.max(1e-3, bounds.maxY - bounds.minY);
      var k = Math.min(span / bw, span / bh);
      var ox = m.x + m.size * 0.5;
      var oy = m.y + m.size * 0.5;
      var cx = (bounds.minX + bounds.maxX) * 0.5;
      var cy = (bounds.minY + bounds.maxY) * 0.5;

      function mx(x) { return ox + (x - cx) * k; }
      function my(y) { return oy + (y - cy) * k; }

      // 赛道路径与起终点线只随尺寸变化：缓存 Path2D，避免每帧重复构建
      var Path2DClass = root.Path2D;
      var path = track.path;
      var cacheKey = track.id + '|' + m.size + '|' + m.x + '|' + m.y;
      var paths = null;
      if (typeof Path2DClass === 'function') {
        if (pathCache.key !== cacheKey) {
          var roadPath = new Path2DClass();
          var pi;
          roadPath.moveTo(mx(path[0].x), my(path[0].y));
          for (pi = 1; pi < path.length; pi++) {
            roadPath.lineTo(mx(path[pi].x), my(path[pi].y));
          }
          roadPath.closePath();

          var startDef = track.start;
          var halfW = track.halfWidth;
          var startPath = new Path2DClass();
          startPath.moveTo(mx(startDef.point.x + startDef.normal.x * halfW),
            my(startDef.point.y + startDef.normal.y * halfW));
          startPath.lineTo(mx(startDef.point.x - startDef.normal.x * halfW),
            my(startDef.point.y - startDef.normal.y * halfW));

          pathCache.key = cacheKey;
          pathCache.road = roadPath;
          pathCache.start = startPath;
        }
        paths = pathCache;
      }

      ctx.save();

      /* ---------- 底板 ---------- */
      Kart.Draw.roundRect(ctx, m.x, m.y, m.size, m.size, Math.round(10 * m.scale));
      ctx.fillStyle = mapColors.panel;
      ctx.fill();
      ctx.strokeStyle = mapColors.border;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.clip(); // 路面 / 车辆不越出底板圆角

      /* ---------- 赛道：中心线加粗描边成环形路面 ---------- */
      var i;
      if (!paths) {        ctx.beginPath();
        ctx.moveTo(mx(path[0].x), my(path[0].y));
        for (i = 1; i < path.length; i++) {
          ctx.lineTo(mx(path[i].x), my(path[i].y));
        }
        ctx.closePath();
      }
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      var roadPx = track.roadWidth * k;
      ctx.lineWidth = Math.max(3, roadPx + 2);
      ctx.strokeStyle = mapColors.roadEdge;
      if (paths) ctx.stroke(paths.road); else ctx.stroke();
      ctx.lineWidth = Math.max(1.6, roadPx);
      ctx.strokeStyle = mapColors.road;
      if (paths) ctx.stroke(paths.road); else ctx.stroke();

      /* ---------- 起终点线：横跨路面的白色短线 ---------- */
      var start = track.start;
      var half = track.halfWidth;
      if (paths) {
        ctx.lineWidth = Math.max(1.5, m.size * 0.018);
        ctx.strokeStyle = mapColors.start;
        ctx.stroke(paths.start);
      } else {
        ctx.beginPath();
        ctx.moveTo(mx(start.point.x + start.normal.x * half),
          my(start.point.y + start.normal.y * half));
        ctx.lineTo(mx(start.point.x - start.normal.x * half),
          my(start.point.y - start.normal.y * half));
        ctx.lineWidth = Math.max(1.5, m.size * 0.018);
        ctx.strokeStyle = mapColors.start;
        ctx.stroke();
      }

      /* ---------- 道具箱 / 来袭导弹：帮助玩家规划路线与提前躲避 ---------- */
      var itemSystem = scene.itemSystem;
      if (itemSystem && itemSystem.enabled) {
        var boxSize = Math.max(1.6, m.size * 0.014);
        ctx.fillStyle = config.render.items.box.border;
        ctx.globalAlpha = 0.7;
        for (var bi = 0; bi < itemSystem.boxes.length; bi++) {
          var itemBox = itemSystem.boxes[bi];
          if (!itemBox.active) continue;
          ctx.fillRect(mx(itemBox.x) - boxSize * 0.5,
            my(itemBox.y) - boxSize * 0.5, boxSize, boxSize);
        }
        ctx.globalAlpha = 1;

        // 香蕉皮：黄色小点，方便提前规划路线
        var hazardR = Math.max(1.2, m.size * 0.012);
        ctx.fillStyle = config.render.items.banana.body;
        ctx.globalAlpha = 0.8;
        for (var hi = 0; hi < itemSystem.hazards.length; hi++) {
          var hazard = itemSystem.hazards[hi];
          ctx.beginPath();
          ctx.arc(mx(hazard.x), my(hazard.y), hazardR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        var missileR = Math.max(2, m.size * 0.022);
        for (var pi = 0; pi < itemSystem.projectiles.length; pi++) {
          var projectile = itemSystem.projectiles[pi];
          if (projectile.target !== scene.player) continue;
          ctx.beginPath();
          ctx.arc(mx(projectile.x), my(projectile.y), missileR, 0, Math.PI * 2);
          ctx.fillStyle = config.render.items.missile.flame;
          ctx.globalAlpha = 0.65 + 0.35 * Math.sin(itemSystem.time * 12);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      /* ---------- 车辆：AI 用车身配色圆点，玩家用箭头显示车头朝向 ---------- */
      var karts = scene.karts || [];
      var alpha = info.alpha === undefined ? 1 : info.alpha;
      var dotR = Math.max(2, m.size * 0.024);
      for (i = 0; i < karts.length; i++) {
        var kart = karts[i];
        if (kart.isPlayer) continue;
        var kartState = kart.getRenderState(alpha);
        ctx.beginPath();
        ctx.arc(mx(kartState.x), my(kartState.y), dotR, 0, Math.PI * 2);
        ctx.fillStyle = kart.palette && kart.palette.body
          ? kart.palette.body
          : mapColors.ai;
        ctx.fill();
        ctx.strokeStyle = 'rgba(4,10,8,0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 计时赛幽灵：空心圆点，和实车区分
      if (scene.ghostPose) {
        ctx.beginPath();
        ctx.arc(mx(scene.ghostPose.x), my(scene.ghostPose.y),
          Math.max(2, dotR * 0.9), 0, Math.PI * 2);
        ctx.strokeStyle = config.render.ghost.body;
        ctx.lineWidth = Math.max(1.4, m.size * 0.012);
        ctx.stroke();
      }

      var player = scene.player;
      if (player) {
        var playerState = player.getRenderState(alpha);
        var arrow = Math.max(7, m.size * 0.10);
        ctx.save();
        ctx.translate(mx(playerState.x), my(playerState.y));
        ctx.rotate(playerState.angle);
        ctx.beginPath();
        ctx.moveTo(arrow * 0.62, 0);
        ctx.lineTo(-arrow * 0.42, -arrow * 0.46);
        ctx.lineTo(-arrow * 0.16, 0);
        ctx.lineTo(-arrow * 0.42, arrow * 0.46);
        ctx.closePath();
        ctx.fillStyle = config.render.kart.body;
        ctx.fill();
        ctx.lineWidth = Math.max(1.2, arrow * 0.16);
        ctx.strokeStyle = mapColors.playerEdge;
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }
  };

  Kart.Minimap = Minimap;
})(typeof globalThis !== 'undefined' ? globalThis : this);
