/*!
 * track/geometry.js — 赛道几何工具（唯一实现，禁止在别处重复写）
 * ---------------------------------------------------------------------------
 * 职责：
 *   - 把「控制点数组」平滑成闭合中心线，并按固定弧长均匀重采样
 *   - 由中心线 + 路宽推导左右边界、路肩线、包围盒
 *   - 提供最近中心线点查询（出界判定 / AI 循迹 / 进度计算共用）
 *
 * 坐标系：世界坐标（米），x 向右，y 向下，与 Canvas 一致
 * 路径：闭合折线，path[i] 均匀分布，弧长 s = i * step
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var EPS = 1e-6;
  var SUBDIV = 16; // 每段控制点的 Catmull-Rom 细分数

  function distance(a, b) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** Catmull-Rom（张力 0.5）单点插值，保证曲线穿过所有控制点 */
  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return {
      x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
    };
  }

  /** 闭合 Catmull-Rom 稠密采样 */
  function densifyClosed(points, subdiv) {
    var n = points.length;
    var out = [];
    for (var i = 0; i < n; i++) {
      var p0 = points[(i - 1 + n) % n];
      var p1 = points[i];
      var p2 = points[(i + 1) % n];
      var p3 = points[(i + 2) % n];
      for (var s = 0; s < subdiv; s++) {
        out.push(catmullRom(p0, p1, p2, p3, s / subdiv));
      }
    }
    return out;
  }

  /** 闭合折线总长 */
  function polylineLength(points, closed) {
    var total = 0;
    var n = points.length;
    var last = closed ? n : n - 1;
    for (var i = 0; i < last; i++) {
      total += distance(points[i], points[(i + 1) % n]);
    }
    return total;
  }

  /**
   * 按等弧长把稠密折线重采样成 count 个点（闭合）
   * 均匀采样的好处：弧长 s 与索引成正比，lookahead / 进度计算都变成 O(1)
   */
  function resampleClosed(dense, count) {
    var total = polylineLength(dense, true);
    var step = total / count;
    var n = dense.length;
    var out = [];
    var target = 0;
    var walked = 0;
    var i = 0;
    var segLen = distance(dense[0], dense[1 % n]);

    while (out.length < count) {
      // 沿稠密折线前进到 target 所在段
      while (walked + segLen < target && i < n) {
        walked += segLen;
        i++;
        segLen = distance(dense[i % n], dense[(i + 1) % n]);
      }
      var a = dense[i % n];
      var b = dense[(i + 1) % n];
      var t = segLen > EPS ? (target - walked) / segLen : 0;
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t
      });
      target += step;
    }
    return out;
  }

  function boundsOf(arrays) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (var a = 0; a < arrays.length; a++) {
      var arr = arrays[a];
      for (var i = 0; i < arr.length; i++) {
        var p = arr[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  /**
   * 线段相交判定
   * @returns {{t:number,u:number}|null} t=AB 上的参数，u=CD 上的参数，无交点返回 null
   */
  function segmentIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    var rx = bx - ax;
    var ry = by - ay;
    var sx = dx - cx;
    var sy = dy - cy;
    var denom = rx * sy - ry * sx;
    if (Math.abs(denom) < EPS) return null; // 平行或共线

    var qpx = cx - ax;
    var qpy = cy - ay;
    var t = (qpx * sy - qpy * sx) / denom;
    var u = (qpx * ry - qpy * rx) / denom;

    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t: t, u: u };
  }

  /**
   * 最近中心线点查询
   * @param {Object} track
   * @param {number} x @param {number} y
   * @param {Object} [out] 复用对象，避免每帧分配
   * @returns {{index:number,t:number,s:number,dist:number,x:number,y:number,
   *            tangent:{x:number,y:number},normal:{x:number,y:number}}}
   *          dist = 到中心线的垂直距离（米），s = 沿赛道的弧长（米）
   */
  function nearestOnTrack(track, x, y, out) {
    var path = track.path;
    var count = path.length;
    var best = out || {};
    var bestD2 = Infinity;
    var bestIndex = 0;
    var bestT = 0;
    var bestX = 0;
    var bestY = 0;

    for (var i = 0; i < count; i++) {
      var a = path[i];
      var b = path[(i + 1) % count];
      var abx = b.x - a.x;
      var aby = b.y - a.y;
      var apx = x - a.x;
      var apy = y - a.y;
      var len2 = abx * abx + aby * aby;
      var t = len2 > EPS ? (apx * abx + apy * aby) / len2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      var cx = a.x + abx * t;
      var cy = a.y + aby * t;
      var dx = x - cx;
      var dy = y - cy;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIndex = i;
        bestT = t;
        bestX = cx;
        bestY = cy;
      }
    }

    best.index = bestIndex;
    best.t = bestT;
    best.s = (bestIndex + bestT) * track.step;
    best.dist = Math.sqrt(bestD2);
    best.x = bestX;
    best.y = bestY;
    best.tangent = track.tangents[bestIndex];
    best.normal = track.normals[bestIndex];
    return best;
  }

  /**
   * 由赛道定义构建可运行赛道对象
   * @param {Object} def  { id, name, laps, roadWidth, points:[[x,y],...] }
   * @param {Object} [config] 默认 Kart.CONFIG
   */
  function buildTrack(def, config) {
    var cfg = (config || Kart.CONFIG).track;
    var control = def.points;

    if (!control || control.length < 3) {
      throw new Error('赛道「' + (def.id || '?') + '」控制点至少需要 3 个');
    }

    var roadWidth = def.roadWidth || 10;
    var half = roadWidth * 0.5;

    // 赛道整体长度缩放：控制点围绕形心等比放大
    // （闭合曲线等比缩放时周长按同比例变化，所以 lengthScale = 1.5 即单圈长度 +50%）
    var scale = cfg.lengthScale > 0 ? cfg.lengthScale : 1;
    var centerX = 0;
    var centerY = 0;
    for (var q = 0; q < control.length; q++) {
      centerX += control[q][0];
      centerY += control[q][1];
    }
    centerX /= control.length;
    centerY /= control.length;

    // 数据格式统一为 [x, y] 数组，几何内部统一用 {x, y}
    var normalized = new Array(control.length);
    for (var c = 0; c < control.length; c++) {
      normalized[c] = {
        x: centerX + (control[c][0] - centerX) * scale,
        y: centerY + (control[c][1] - centerY) * scale
      };
    }

    var dense = densifyClosed(normalized, SUBDIV);
    var totalLength = polylineLength(dense, true);
    var count = Math.max(32, Math.round(totalLength / cfg.sampleStep));
    var path = resampleClosed(dense, count);
    var step = totalLength / count;

    var tangents = new Array(count);
    var normals = new Array(count);
    var left = new Array(count);
    var right = new Array(count);
    var kerbLeft = new Array(count);
    var kerbRight = new Array(count);
    var kerbOffset = half + cfg.kerbWidth * 0.5;

    for (var i = 0; i < count; i++) {
      var prev = path[(i - 1 + count) % count];
      var next = path[(i + 1) % count];
      var dx = next.x - prev.x;
      var dy = next.y - prev.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var tx = dx / len;
      var ty = dy / len;
      var nx = -ty;
      var ny = tx;
      var p = path[i];

      tangents[i] = { x: tx, y: ty };
      normals[i] = { x: nx, y: ny };
      left[i] = { x: p.x + nx * half, y: p.y + ny * half };
      right[i] = { x: p.x - nx * half, y: p.y - ny * half };
      kerbLeft[i] = { x: p.x + nx * kerbOffset, y: p.y + ny * kerbOffset };
      kerbRight[i] = { x: p.x - nx * kerbOffset, y: p.y - ny * kerbOffset };
    }

    // 曲率（1/m）：用前后各 span 个采样点的航向变化量 / 弧长，供 AI 弯道限速
    var curvature = new Array(count);
    var span = 3;
    var arc = 2 * span * step;
    for (var ci = 0; ci < count; ci++) {
      var ta = tangents[(ci - span + count) % count];
      var tb = tangents[(ci + span) % count];
      var cross = ta.x * tb.y - ta.y * tb.x;
      var dot = ta.x * tb.x + ta.y * tb.y;
      curvature[ci] = Math.abs(Math.atan2(cross, dot)) / arc;
    }

    // 固定障碍物：数据只写「赛道进度比例 + 横向偏移」，世界坐标全部由中心线推导，
    // 这样调整赛道形状时障碍物会跟着走，不需要重新摆一遍坐标。
    var obstacles = [];
    if (def.obstacles) {
      for (var oi = 0; oi < def.obstacles.length; oi++) {
        var odef = def.obstacles[oi];
        var at = typeof odef.at === 'number' ? ((odef.at % 1) + 1) % 1 : 0;
        var os = at * totalLength;
        var oindex = Math.floor(os / step) % count;
        var opoint = path[oindex];
        var onormal = normals[oindex];
        var olane = odef.lane || 0;
        var otype = odef.type || 'tire';

        obstacles.push({
          s: os,                                                  // 沿赛道弧长（米）
          lane: olane,                                            // 横向偏移（米，左正右负）
          radius: odef.radius || (otype === 'cone' ? 0.75 : 1.3),
          type: otype,
          x: opoint.x + onormal.x * olane,
          y: opoint.y + onormal.y * olane
        });
      }
    }

    var track = {
      id: def.id,
      name: def.name || def.id,
      laps: def.laps || 2,
      theme: def.theme || null,  // 场景主题（config.render.scenery.themes 的键）
      roadWidth: roadWidth,
      halfWidth: half,
      step: step,               // 采样点间距（米）
      length: totalLength,      // 单圈长度（米）
      path: path,               // 中心线采样点
      tangents: tangents,       // 单位切线（前进方向）
      normals: normals,         // 单位法线（指向 left 一侧）
      curvature: curvature,     // 每点曲率（1/米），AI 弯前减速用
      obstacles: obstacles,     // 固定障碍物（世界坐标已算好）
      left: left,               // 左边界
      right: right,             // 右边界
      kerbLeft: kerbLeft,       // 左路肩线
      kerbRight: kerbRight,     // 右路肩线
      bounds: boundsOf([left, right]),
      start: {                  // 起终点：索引 0 处，方向 = 切线方向
        index: 0,
        point: path[0],
        tangent: tangents[0],
        normal: normals[0]
      }
    };

    track.nearest = function (x, y, out) {
      return nearestOnTrack(track, x, y, out);
    };

    return track;
  }

  Kart.Geometry = {
    buildTrack: buildTrack,
    nearestOnTrack: nearestOnTrack,
    segmentIntersect: segmentIntersect,
    polylineLength: polylineLength
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
