/*!
 * engine/first-person-painter.js — 第一视角（驾驶员平视）渲染器
 * ---------------------------------------------------------------------------
 * 俯视角世界本身没有高度信息，无法通过"旋转 + 缩放"得到平视画面，
 * 因此第一视角单独走一套透视投影（真·地平线视角）：
 *   1. 相机固定在驾驶员眼位（低机位、水平朝前），地平线以上画天空；
 *   2. 赛道 / 路肩 / 边线 / 中心线按地面点做「近大远小」投影成多边形；
 *   3. 装饰物 / 障碍物 / 道具 / 对手车按公告牌（billboard）按距离缩放绘制。
 * 物理、碰撞、计时仍使用俯视世界坐标，这里只替换绘制方式。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var TAU = Math.PI * 2;

  /** 各类装饰物的典型高度（米），用于计算公告牌在屏幕上的竖直尺寸 */
  var PROP_HEIGHT = {
    tree: 8.0, pine: 9.0, palm: 6.5, bush: 1.1, rock: 1.6, mesa: 2.2,
    cactus: 2.2, deadTree: 3.6, building: 11, grandstand: 5.8, adboard: 2.6,
    lamp: 5.6, container: 2.6, barrel: 1.05, tireStack: 1.0, pallet: 0.5,
    flower: 0.4, lavaSeep: 0.08
  };

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  /** 十六进制颜色明暗调整：amount > 0 变亮，< 0 变暗 */
  function shade(hex, amount) {
    if (!hex || hex.charAt(0) !== '#') return hex;
    var r, g, b;
    if (hex.length === 4) {
      r = parseInt(hex.charAt(1) + hex.charAt(1), 16);
      g = parseInt(hex.charAt(2) + hex.charAt(2), 16);
      b = parseInt(hex.charAt(3) + hex.charAt(3), 16);
    } else if (hex.length === 7) {
      r = parseInt(hex.slice(1, 3), 16);
      g = parseInt(hex.slice(3, 5), 16);
      b = parseInt(hex.slice(5, 7), 16);
    } else {
      return hex;
    }
    r = clamp(Math.round(r * (1 + amount)), 0, 255);
    g = clamp(Math.round(g * (1 + amount)), 0, 255);
    b = clamp(Math.round(b * (1 + amount)), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function fillEllipse(ctx, x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), 0, 0, TAU);
    ctx.fill();
  }

  function FirstPersonPainter(track, config) {
    this.track = track;
    this.config = config;
    this.cfg = config.camera.firstPerson;
    this.scenery = null;
    this.theme = null;

    this._cam = { x: 0, y: 0, cos: 1, sin: 1, f: 1, cx: 0, horizon: 0, eye: 1, near: 1 };
    this._list = [];
    this._startIndex = 0;
  }

  /** 挂接赛道绘制器，复用其生成的场景装饰物与主题 */
  FirstPersonPainter.prototype.attach = function (painter) {
    this.scenery = painter ? painter.scenery : null;
    this.theme = this.scenery ? this.scenery.theme : null;
  };

  FirstPersonPainter.prototype._setupCamera = function (player, info) {
    var c = this._cam;
    c.x = player.x;
    c.y = player.y;
    c.cos = Math.cos(player.angle);
    c.sin = Math.sin(player.angle);
    c.eye = this.cfg.eyeHeight;
    c.near = this.cfg.near;
    c.f = (info.height * 0.5) /
      Math.tan(this.cfg.fovY * Math.PI / 360);
    c.cx = info.width * 0.5;
    c.horizon = info.height * this.cfg.horizon;
  };

  /** 世界点 → 相机空间（f 前向距离，l 横向偏移，右为正） */
  FirstPersonPainter.prototype._toCam = function (x, y) {
    var c = this._cam;
    var dx = x - c.x;
    var dy = y - c.y;
    return {
      f: dx * c.cos + dy * c.sin,
      l: -dx * c.sin + dy * c.cos
    };
  };

  /** 地面点（高度 0）→ 屏幕坐标 */
  FirstPersonPainter.prototype._projectGround = function (x, y, out) {
    var c = this._cam;
    var dx = x - c.x;
    var dy = y - c.y;
    var f = dx * c.cos + dy * c.sin;
    if (f <= c.near) return null;
    var l = -dx * c.sin + dy * c.cos;
    var k = c.f / f;
    var o = out || {};
    o.f = f;
    o.k = k;
    o.x = c.cx + l * k;
    o.y = c.horizon + c.eye * k;
    return o;
  };

  /** 指定高度的点 → 屏幕坐标（height 为离地高度，米） */
  FirstPersonPainter.prototype._projectHeight = function (x, y, height, out) {
    var c = this._cam;
    var dx = x - c.x;
    var dy = y - c.y;
    var f = dx * c.cos + dy * c.sin;
    if (f <= c.near) return null;
    var l = -dx * c.sin + dy * c.cos;
    var k = c.f / f;
    var o = out || {};
    o.f = f;
    o.k = k;
    o.x = c.cx + l * k;
    o.y = c.horizon + (c.eye - height) * k;
    return o;
  };

  /** 相机空间多边形按近平面裁剪（Sutherland–Hodgman） */
  FirstPersonPainter.prototype._clipNear = function (poly) {
    var near = this._cam.near;
    var out = [];
    var n = poly.length;
    if (!n) return out;
    for (var i = 0; i < n; i++) {
      var a = poly[i];
      var b = poly[(i + 1) % n];
      var ain = a.f >= near;
      var bin = b.f >= near;
      if (ain) out.push(a);
      if (ain !== bin) {
        var t = (near - a.f) / (b.f - a.f);
        out.push({ f: near, l: a.l + (b.l - a.l) * t });
      }
    }
    return out;
  };

  /** 相机空间多边形 → 屏幕并填充 */
  FirstPersonPainter.prototype._fillPoly = function (ctx, poly, fill) {
    if (!poly || poly.length < 3) return;
    var c = this._cam;
    ctx.beginPath();
    for (var i = 0; i < poly.length; i++) {
      var p = poly[i];
      var k = c.f / p.f;
      var sx = c.cx + p.l * k;
      var sy = c.horizon + c.eye * k;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  /* ======================== 每帧绘制入口 ======================== */

  FirstPersonPainter.prototype.draw = function (ctx, scene, alpha, info) {
    var player = scene.player;
    this._setupCamera(player, info);
    // 以玩家最近采样点为起点，沿赛道向前取一段（含赛道首尾回绕）
    this._startIndex = this.track.nearest(player.x, player.y, {}).index;

    this._drawSky(ctx, info);
    this._drawGround(ctx, info);
    this._drawRoad(ctx);
    this._drawProps(ctx, info);
    this._drawObstacles(ctx, scene);
    this._drawKarts(ctx, scene, alpha, info);
    this._drawItems(ctx, scene);
    this._drawAtmosphere(ctx, info);
  };

  FirstPersonPainter.prototype._drawSky = function (ctx, info) {
    var skys = this.config.render.fpSky || {};
    var pal = skys[this.track.theme] || skys.default || ['#3f637d', '#a9c0c8'];
    var g = ctx.createLinearGradient(0, 0, 0, this._cam.horizon + 1);
    g.addColorStop(0, pal[0]);
    g.addColorStop(1, pal[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, info.width, this._cam.horizon + 1);
  };

  FirstPersonPainter.prototype._drawGround = function (ctx, info) {
    var horizon = this._cam.horizon;
    var base = (this.theme && this.theme.ground && this.theme.ground.base) || '#3f4a3c';
    ctx.fillStyle = base;
    ctx.fillRect(0, horizon, info.width, info.height - horizon);

    // 近处略压暗，增加纵深
    var g = ctx.createLinearGradient(0, horizon, 0, info.height);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = g;
    ctx.fillRect(0, horizon, info.width, info.height - horizon);
  };

  /** 按赛道采样构建前方向上的相机空间点列 */
  FirstPersonPainter.prototype._sampleStrip = function () {
    var track = this.track;
    var count = track.path.length;
    var total = Math.min(count,
      Math.ceil(this.cfg.far / track.step) + 3);
    var start = this._startIndex;
    var strip = { n: total, left: new Array(total), right: new Array(total),
      path: new Array(total), normals: new Array(total) };
    for (var i = 0; i < total; i++) {
      var idx = (start + i) % count;
      var nx = track.normals[idx].x;
      var ny = track.normals[idx].y;
      strip.left[i] = this._toCam(track.left[idx].x, track.left[idx].y);
      strip.right[i] = this._toCam(track.right[idx].x, track.right[idx].y);
      strip.path[i] = this._toCam(track.path[idx].x, track.path[idx].y);
      strip.normals[i] = { x: nx, y: ny };
    }
    return strip;
  };
  FirstPersonPainter.prototype._drawRoad = function (ctx) {
    var track = this.track;
    var strip = this._sampleStrip();
    var i;
    var n = strip.n;

    // 路面：左边界正向 + 右边界逆向，整体近平面裁剪后一次填充
    var poly = new Array(n * 2);
    for (i = 0; i < n; i++) poly[i] = strip.left[i];
    for (i = 0; i < n; i++) poly[n + i] = strip.right[n - 1 - i];
    this._fillPoly(ctx, this._clipNear(poly),
      (this.theme && this.theme.road) || '#3c4249');

    var colors = this.config.render.colors;
    var kerbWidth = this.config.track.kerbWidth;
    var block = Math.max(1, this.config.track.kerbBlockLength);
    var edgeWidth = this.config.track.edgeLineWidth;
    var half = track.halfWidth;
    var s0 = this._startIndex * track.step;

    // 路肩 / 边线 / 中心线：逐段四边形，逐段做近平面裁剪
    for (i = 0; i < n - 1; i++) {
      var idxA = (this._startIndex + i) % track.path.length;
      var idxB = (this._startIndex + i + 1) % track.path.length;

      // 外侧路肩点（沿法线再外扩半个路肩）
      var na = strip.normals[i];
      var nb = strip.normals[i + 1];
      var outLA = { f: strip.left[i].f, l: strip.left[i].l };
      var outLB = { f: strip.left[i + 1].f, l: strip.left[i + 1].l };
      var outRA = { f: strip.right[i].f, l: strip.right[i].l };
      var outRB = { f: strip.right[i + 1].f, l: strip.right[i + 1].l };

      // 用「中心点 + 半宽 + 路肩」直接重算外侧，避免法线方向在不同采样间的误差累积
      var laA = this._toCam(
        track.path[idxA].x + na.x * (half + kerbWidth),
        track.path[idxA].y + na.y * (half + kerbWidth));
      var laB = this._toCam(
        track.path[idxB].x + nb.x * (half + kerbWidth),
        track.path[idxB].y + nb.y * (half + kerbWidth));
      var raA = this._toCam(
        track.path[idxA].x - na.x * (half + kerbWidth),
        track.path[idxA].y - na.y * (half + kerbWidth));
      var raB = this._toCam(
        track.path[idxB].x - nb.x * (half + kerbWidth),
        track.path[idxB].y - nb.y * (half + kerbWidth));

      var blockIdx = Math.floor(((this._startIndex + i) * track.step) / block);
      var kerbColor = (blockIdx % 2 === 0) ? colors.kerbA : colors.kerbB;

      this._fillPoly(ctx, this._clipNear([outLA, outLB, laB, laA]), kerbColor);
      this._fillPoly(ctx, this._clipNear([outRA, outRB, raB, raA]), kerbColor);

      // 白色边线：路面内侧 0.3m
      var liA = this._toCam(
        track.path[idxA].x + na.x * (half - edgeWidth),
        track.path[idxA].y + na.y * (half - edgeWidth));
      var liB = this._toCam(
        track.path[idxB].x + nb.x * (half - edgeWidth),
        track.path[idxB].y + nb.y * (half - edgeWidth));
      var riA = this._toCam(
        track.path[idxA].x - na.x * (half - edgeWidth),
        track.path[idxA].y - na.y * (half - edgeWidth));
      var riB = this._toCam(
        track.path[idxB].x - nb.x * (half - edgeWidth),
        track.path[idxB].y - nb.y * (half - edgeWidth));

      this._fillPoly(ctx, this._clipNear([strip.left[i], strip.left[i + 1], liB, liA]),
        'rgba(240,236,227,0.85)');
      this._fillPoly(ctx, this._clipNear([strip.right[i], strip.right[i + 1], riB, riA]),
        'rgba(240,236,227,0.85)');

      // 中心虚线：2.2m 实线 / 4.5m 间隔
      var sLocal = (this._startIndex + i) * track.step;
      if ((sLocal % 6.7) < 2.2) {
        var ca = strip.path[i];
        var cb = strip.path[i + 1];
        var cw = 0.11;
        this._fillPoly(ctx, this._clipNear([
          { f: ca.f, l: ca.l - cw }, { f: cb.f, l: cb.l - cw },
          { f: cb.f, l: cb.l + cw }, { f: ca.f, l: ca.l + cw }
        ]), 'rgba(240,236,227,0.55)');
      }
    }

    // 起终点线：采样到赛道首点附近时画一条亮色横带
    for (i = 0; i < n - 1; i++) {
      if ((this._startIndex + i) % track.path.length !== 0) continue;
      this._fillPoly(ctx, this._clipNear([
        strip.left[i], strip.left[i + 1], strip.right[i + 1], strip.right[i]
      ]), colors.startLight);
      break;
    }
  };

  FirstPersonPainter.prototype._drawProps = function (ctx, info) {
    var props = this.scenery ? this.scenery.props : null;
    if (!props) return;
    var c = this._cam;
    var list = this._list;
    list.length = 0;

    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      var dx = p.x - c.x;
      var dy = p.y - c.y;
      var f = dx * c.cos + dy * c.sin;
      if (f <= c.near || f > this.cfg.propFar) continue;
      var l = -dx * c.sin + dy * c.cos;
      var k = c.f / f;
      var sx = c.cx + l * k;
      if (sx < -info.width * 0.35 || sx > info.width * 1.35) continue;
      list.push({ p: p, f: f, x: sx, y: c.horizon + c.eye * k, k: k });
    }

    // 远的先画，近的后画，保证遮挡顺序
    list.sort(function (a, b) { return b.f - a.f; });
    for (var j = 0; j < list.length; j++) this._drawProp(ctx, list[j]);
  };

  /** 单个装饰物的公告牌：按类型画极简剪影 */
  FirstPersonPainter.prototype._drawProp = function (ctx, item) {
    var p = item.p;
    var kind = p.kind;
    var r = p.r || 1.2;
    var wMeters = p.w ? p.w : r * (
      kind === 'tree' || kind === 'pine' || kind === 'palm' ? 2.0 :
        (kind === 'mesa' ? 2.2 : 1.8));
    var hMeters = (PROP_HEIGHT[kind] || 2) *
      (kind === 'tree' || kind === 'pine' || kind === 'palm' || kind === 'rock' ||
        kind === 'mesa' || kind === 'cactus' || kind === 'deadTree'
        ? Math.max(0.6, r / 2.6) : 1);

    var w = Math.max(1, wMeters * item.k);
    var h = Math.max(1, hMeters * item.k);
    var x = item.x;
    var base = item.y;
    var color = p.color || '#5a6b55';
    var dark = shade(color, -0.28);

    if (kind === 'lavaSeep') {
      ctx.fillStyle = 'rgba(255,120,30,0.35)';
      fillEllipse(ctx, x, base, w * 0.5, w * 0.18);
      ctx.fillStyle = 'rgba(255,214,120,0.55)';
      fillEllipse(ctx, x, base, w * 0.24, w * 0.08);
      return;
    }

    // 地面影子（树 / 建筑等有高度的物体）
    if (h > w * 0.35) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      fillEllipse(ctx, x, base, w * 0.42, Math.max(1, w * 0.12));
    }

    if (kind === 'tree' || kind === 'pine' || kind === 'palm') {
      var trunkW = Math.max(1, w * 0.10);
      ctx.fillStyle = '#4b3a2c';
      ctx.fillRect(x - trunkW * 0.5, base - h * 0.62, trunkW, h * 0.62);
      if (kind === 'pine') {
        // 松树：两层三角
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(x, base - h);
        ctx.lineTo(x + w * 0.55, base - h * 0.34);
        ctx.lineTo(x - w * 0.55, base - h * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, base - h * 0.88);
        ctx.lineTo(x + w * 0.42, base - h * 0.46);
        ctx.lineTo(x - w * 0.42, base - h * 0.46);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = dark;
        fillEllipse(ctx, x, base - h * 0.72, w * 0.54, h * 0.30);
        ctx.fillStyle = color;
        fillEllipse(ctx, x - w * 0.10, base - h * 0.78, w * 0.40, h * 0.24);
      }
      return;
    }

    if (kind === 'bush' || kind === 'flower') {
      ctx.fillStyle = color;
      fillEllipse(ctx, x, base - h * 0.5, w * 0.5, h * 0.5);
      if (kind === 'flower') {
        ctx.fillStyle = color;
        fillEllipse(ctx, x - w * 0.22, base - h * 0.2, w * 0.16, h * 0.5);
        fillEllipse(ctx, x + w * 0.24, base - h * 0.16, w * 0.16, h * 0.5);
      }
      return;
    }

    if (kind === 'rock' || kind === 'mesa') {
      ctx.fillStyle = dark;
      fillEllipse(ctx, x, base, w * 0.52, Math.max(1, h * 0.34));
      ctx.fillStyle = color;
      fillEllipse(ctx, x - w * 0.06, base - h * 0.16, w * 0.44, Math.max(1, h * 0.30));
      return;
    }

    if (kind === 'cactus' || kind === 'deadTree') {
      var cw = Math.max(1, w * 0.16);
      ctx.fillStyle = kind === 'cactus' ? color : '#4a3a2c';
      ctx.fillRect(x - cw * 0.5, base - h, cw, h);
      ctx.fillRect(x - cw * 2.2, base - h * 0.62, cw, h * 0.24);
      ctx.fillRect(x + cw * 1.2, base - h * 0.52, cw, h * 0.24);
      if (kind === 'deadTree') {
        ctx.strokeStyle = '#4a3a2c';
        ctx.lineWidth = Math.max(1, cw * 0.5);
        ctx.beginPath();
        ctx.moveTo(x, base - h * 0.75);
        ctx.lineTo(x - w * 0.36, base - h * 0.95);
        ctx.moveTo(x, base - h * 0.60);
        ctx.lineTo(x + w * 0.34, base - h * 0.80);
        ctx.stroke();
      }
      return;
    }

    if (kind === 'lamp') {
      var lw = Math.max(1, w * 0.10);
      ctx.fillStyle = '#3a4048';
      ctx.fillRect(x - lw * 0.5, base - h, lw, h);
      ctx.fillStyle = p.color || '#ffd9a0';
      fillEllipse(ctx, x, base - h, w * 0.42, Math.max(1, h * 0.06));
      return;
    }

    // 建筑 / 看台 / 广告牌 / 集装箱 / 油桶 / 其它：矩形公告牌
    var top = base - h;
    var rectW = Math.max(1, w);
    ctx.fillStyle = color;
    ctx.fillRect(x - rectW * 0.5, top, rectW, h);
    ctx.fillStyle = dark;
    ctx.fillRect(x - rectW * 0.5, top, rectW, Math.max(1, h * 0.14));
    if (kind === 'building' || kind === 'container') {
      // 简单窗格：两行三列，远看有城市感
      var cols = Math.max(1, Math.round(rectW / Math.max(6, h * 0.18)));
      if (rectW > 12) {
        ctx.fillStyle = 'rgba(255,241,196,0.35)';
        var cell = rectW / cols;
        for (var ci = 0; ci < cols; ci++) {
          ctx.fillRect(x - rectW * 0.5 + cell * (ci + 0.3),
            top + h * 0.28, cell * 0.36, Math.max(1, h * 0.12));
        }
      }
    }
  };

  FirstPersonPainter.prototype._drawObstacles = function (ctx, scene) {
    var obstacles = scene.obstacles || [];
    for (var i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      var pt = this._projectGround(o.x, o.y);
      if (!pt) continue;
      var w = Math.max(2, o.radius * 2 * pt.k);
      if (pt.x < -w || pt.x > this._cam.cx * 2 + w) continue;
      if (o.type === 'cone') {
        var coneH = Math.max(2, 0.8 * pt.k);
        ctx.fillStyle = '#e2702c';
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - coneH);
        ctx.lineTo(pt.x + w * 0.42, pt.y);
        ctx.lineTo(pt.x - w * 0.42, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#f7f3ea';
        ctx.fillRect(pt.x - w * 0.24, pt.y - coneH * 0.46, w * 0.48,
          Math.max(1, coneH * 0.16));
      } else {
        var stackH = Math.max(2, 0.85 * pt.k);
        ctx.fillStyle = '#1d2126';
        fillEllipse(ctx, pt.x, pt.y - stackH * 0.35, w * 0.5, stackH * 0.55);
        ctx.fillStyle = '#2c3238';
        fillEllipse(ctx, pt.x, pt.y - stackH * 0.55, w * 0.34, stackH * 0.36);
        ctx.fillStyle = '#3a4148';
        fillEllipse(ctx, pt.x, pt.y - stackH * 0.70, w * 0.18, stackH * 0.20);
      }
    }
  };

  /** 对手车 / 幽灵：竖直公告牌（轮胎 + 车身 + 头盔） */
  FirstPersonPainter.prototype._drawKarts = function (ctx, scene, alpha, info) {
    var karts = scene.karts || [];
    for (var i = 0; i < karts.length; i++) {
      var kart = karts[i];
      if (kart === scene.player) continue;
      var st = kart.getRenderState(alpha);
      this._drawKartBillboard(ctx, st.x, st.y, kart.palette, 1, info);
    }

    if (scene.ghostPose) {
      this._drawKartBillboard(ctx, scene.ghostPose.x, scene.ghostPose.y,
        this.config.render.ghost, scene._ghostAlpha || 0.42, info);
    }
  };

  FirstPersonPainter.prototype._drawKartBillboard = function (ctx, x, y, palette, alpha, info) {
    var pt = this._projectGround(x, y);
    if (!pt) return;
    var w = 2.3 * pt.k;
    if (w < 1.5) return;
    if (pt.x < -w || pt.x > info.width + w) return;

    var h = 1.15 * pt.k;
    var base = pt.y;
    var pal = palette || {};
    var body = pal.body || this.config.render.kart.body;
    var bodyDark = pal.bodyDark || this.config.render.kart.bodyDark;
    var helmet = pal.helmet || this.config.render.kart.helmet;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    // 影子
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    fillEllipse(ctx, pt.x, base, w * 0.55, Math.max(1, w * 0.14));

    // 左右轮胎
    ctx.fillStyle = '#14181c';
    var wheelW = w * 0.18;
    var wheelH = h * 0.46;
    ctx.fillRect(pt.x - w * 0.52, base - wheelH, wheelW, wheelH);
    ctx.fillRect(pt.x + w * 0.34, base - wheelH, wheelW, wheelH);

    // 车身（梯形，下宽上窄）
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(pt.x - w * 0.46, base - h * 0.14);
    ctx.lineTo(pt.x - w * 0.30, base - h * 0.66);
    ctx.lineTo(pt.x + w * 0.30, base - h * 0.66);
    ctx.lineTo(pt.x + w * 0.46, base - h * 0.14);
    ctx.closePath();
    ctx.fill();

    // 尾翼
    ctx.fillStyle = bodyDark;
    ctx.fillRect(pt.x - w * 0.42, base - h * 0.76, w * 0.84, Math.max(1, h * 0.10));

    // 头盔
    ctx.fillStyle = helmet;
    fillEllipse(ctx, pt.x, base - h * 0.84, w * 0.12, h * 0.12);

    ctx.restore();
  };

  FirstPersonPainter.prototype._drawItems = function (ctx, scene) {
    var sys = scene.itemSystem;
    if (!sys || !sys.enabled) return;
    var i;

    for (i = 0; i < sys.boxes.length; i++) {
      var box = sys.boxes[i];
      if (!box.active) continue;
      var bp = this._projectHeight(box.x, box.y, 1.15);
      if (!bp) continue;
      var s = 1.5 * bp.k;
      if (s < 1.5) continue;
      ctx.fillStyle = 'rgba(95,224,255,0.18)';
      fillEllipse(ctx, bp.x, bp.y, s * 0.55, s * 0.55);
      ctx.strokeStyle = '#5fe0ff';
      ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.strokeRect(bp.x - s * 0.30, bp.y - s * 0.30, s * 0.60, s * 0.60);
      ctx.fillStyle = 'rgba(95,224,255,0.30)';
      ctx.fillRect(bp.x - s * 0.30, bp.y - s * 0.30, s * 0.60, s * 0.60);
    }

    for (i = 0; i < sys.hazards.length; i++) {
      var hazard = sys.hazards[i];
      var hp = this._projectGround(hazard.x, hazard.y);
      if (!hp) continue;
      var hw = Math.max(2, 0.8 * hp.k);
      ctx.fillStyle = '#f2d14e';
      fillEllipse(ctx, hp.x, hp.y - hw * 0.12, hw * 0.45, hw * 0.20);
      ctx.fillStyle = '#a8892a';
      fillEllipse(ctx, hp.x, hp.y - hw * 0.12, hw * 0.22, hw * 0.10);
    }

    for (i = 0; i < sys.projectiles.length; i++) {
      var m = sys.projectiles[i];
      var mp = this._projectHeight(m.x, m.y, 0.45);
      if (!mp) continue;
      var mw = Math.max(2, 0.55 * mp.k);
      ctx.fillStyle = 'rgba(255,120,40,0.35)';
      fillEllipse(ctx, mp.x, mp.y, mw * 1.3, mw * 1.3);
      ctx.fillStyle = '#ffb347';
      fillEllipse(ctx, mp.x, mp.y, mw * 0.6, mw * 0.6);
    }
  };

  /** 远处雾化：让赛道尽头与天空自然衔接 */
  FirstPersonPainter.prototype._drawAtmosphere = function (ctx, info) {
    var skys = this.config.render.fpSky || {};
    var pal = skys[this.track.theme] || skys.default || ['#3f637d', '#a9c0c8'];
    var horizon = this._cam.horizon;
    var band = Math.max(10, info.height * 0.07);
    var g = ctx.createLinearGradient(0, horizon - band * 0.4, 0, horizon + band);
    g.addColorStop(0, pal[1]);
    g.addColorStop(0.35, this._withAlpha(pal[1], 0.55));
    g.addColorStop(1, this._withAlpha(pal[1], 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, horizon - band * 0.4, info.width, band * 1.4);
  };

  /** 把 #rrggbb 转成带透明度的 rgba，用于雾化过渡 */
  FirstPersonPainter.prototype._withAlpha = function (hex, alpha) {
    if (!hex || hex.charAt(0) !== '#') return hex;
    var r, g, b;
    if (hex.length === 4) {
      r = parseInt(hex.charAt(1) + hex.charAt(1), 16);
      g = parseInt(hex.charAt(2) + hex.charAt(2), 16);
      b = parseInt(hex.charAt(3) + hex.charAt(3), 16);
    } else if (hex.length === 7) {
      r = parseInt(hex.slice(1, 3), 16);
      g = parseInt(hex.slice(3, 5), 16);
      b = parseInt(hex.slice(5, 7), 16);
    } else {
      return hex;
    }
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  };

  Kart.FirstPersonPainter = FirstPersonPainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
