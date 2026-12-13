/*!
 * engine/scenery-painter.js — 赛道场景绘制（主题化地面 + 装饰物）
 * ---------------------------------------------------------------------------
 * 每条赛道通过 def.theme 选一套 config.render.scenery.themes 配方：
 *   - 地面：底色 / 条纹 / 网格 / 色斑 / 砂砾 / 裂缝 / 熔岩池 / 池塘 / 海岸线
 *   - 装饰物：树、松树、棕榈、灌木、岩石、台地、仙人掌、枯树、楼顶、路灯、
 *             看台、广告牌、集装箱、托盘、油桶、轮胎堆、花丛
 *
 * 所有装饰物在构造时用「赛道 id 哈希」做种子生成一次，之后每帧只按视口裁剪绘制，
 * 因此同一赛道每次进入布局完全一致，也不需要任何图片资源。
 * 本文件只有绘制与布点逻辑，不含任何宿主 API，颜色 / 数量全部来自 config。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var TAU = Math.PI * 2;
  var roundRectPath = Kart.Draw.roundRect;

  /* ---------------- 种子随机（同一赛道布局稳定） ---------------- */

  function hashString(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function range(rng, pair) {
    return pair[0] + (pair[1] - pair[0]) * rng();
  }

  function pick(rng, list) {
    if (!list || list.length === 0) return '#808080';
    return list[Math.floor(rng() * list.length) % list.length];
  }

  /* ---------------- 颜色工具 ---------------- */

  var rgbCache = {};
  function toRgb(hex) {
    var cached = rgbCache[hex];
    if (cached) return cached;
    var v = hex.charAt(0) === '#' ? hex.slice(1) : hex;
    if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
    var n = parseInt(v, 16);
    var out = { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    rgbCache[hex] = out;
    return out;
  }

  var shadeCache = {};
  /** t > 0 变亮，t < 0 变暗（结果缓存，逐帧调用零解析开销） */
  function shade(hex, t) {
    var key = hex + '|' + t;
    var cached = shadeCache[key];
    if (cached) return cached;
    var c = toRgb(hex);
    var target = t >= 0 ? 255 : 0;
    var k = Math.abs(t);
    var out = 'rgb(' + Math.round(c.r + (target - c.r) * k) + ',' +
      Math.round(c.g + (target - c.g) * k) + ',' +
      Math.round(c.b + (target - c.b) * k) + ')';
    shadeCache[key] = out;
    return out;
  }

  function withAlpha(hex, alpha) {
    var c = toRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }

  /* ---------------- 几何工具 ---------------- */

  function marginBounds(bounds, margin) {
    return {
      minX: bounds.minX - margin,
      minY: bounds.minY - margin,
      maxX: bounds.maxX + margin,
      maxY: bounds.maxY + margin
    };
  }

  function inView(x, y, ext, view, margin) {
    return x + ext >= view.x - margin && x - ext <= view.x + view.w + margin &&
      y + ext >= view.y - margin && y - ext <= view.y + view.h + margin;
  }

  function traceBlob(ctx, x, y, r, blob) {
    ctx.beginPath();
    for (var i = 0; i < blob.length; i++) {
      var p = blob[i];
      if (i === 0) ctx.moveTo(x + p.x * r, y + p.y * r);
      else ctx.lineTo(x + p.x * r, y + p.y * r);
    }
    ctx.closePath();
  }

  function starPath(ctx, x, y, r, spikes, rot, inner) {
    ctx.beginPath();
    var total = spikes * 2;
    for (var i = 0; i < total; i++) {
      var ang = rot + i * Math.PI / spikes;
      var rad = (i % 2 === 0) ? r : r * inner;
      var px = x + Math.cos(ang) * rad;
      var py = y + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function makeLobes(rng, count, minR, maxR) {
    var lo = minR || 0.42;
    var hi = maxR || 0.6;
    var lobes = [];
    for (var i = 0; i < count; i++) {
      var a = (i / count) * TAU + rng() * 0.7;
      var d = 0.16 + rng() * 0.32;
      lobes.push({
        dx: Math.cos(a) * d,
        dy: Math.sin(a) * d,
        r: lo + rng() * (hi - lo)
      });
    }
    return lobes;
  }

  function makeBlob(rng, count, minR, maxR) {
    var pts = [];
    for (var i = 0; i < count; i++) {
      var a = (i / count) * TAU;
      var r = minR + rng() * (maxR - minR);
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return pts;
  }

  function scaleBlob(blob, k) {
    var out = [];
    for (var i = 0; i < blob.length; i++) {
      out.push({ x: blob[i].x * k, y: blob[i].y * k });
    }
    return out;
  }

  /** 按颜色分组：绘制时同色元素可合并成一条路径，减少 fill/stroke 次数 */
  function groupByColor(list) {
    var map = {};
    var groups = [];
    for (var i = 0; i < list.length; i++) {
      var color = list[i].color;
      var group = map[color];
      if (!group) {
        group = map[color] = { color: color, items: [] };
        groups.push(group);
      }
      group.items.push(list[i]);
    }
    return groups;
  }

  /* ---------------- 场景主体 ---------------- */

  function SceneryPainter(track, config) {
    this.track = track;
    this.config = config;
    this.sc = config.render.scenery;
    this.theme = this.sc.themes[track.theme] || this.sc.themes.grass;
    this.shadow = this.theme.shadow || this.sc.shadow;
    this.shadowOffset = this.theme.shadowOffset || this.sc.shadowOffset;

    this.props = [];
    this.decor = {
      patches: [], speckles: [], cracks: [], zones: [],
      pools: [], ponds: [], waves: [], haze: []
    };
    this.land = null;
    this._tmp = {};
    this._along = {};
    this._buildings = [];
    this._visibleProps = [];

    this._build();
  }

  SceneryPainter.prototype._build = function () {
    var rng = makeRng(hashString(this.track.id || 'track'));
    var ground = this.theme.ground || {};
    var bounds = marginBounds(this.track.bounds, this.sc.margin);

    if (ground.land) {
      this.land = this._makeLand(bounds, ground.land.expand, rng);
    }

    this._buildGround(rng, bounds, ground);

    var propBounds = marginBounds(
      this.track.bounds,
      this.theme.propMargin != null ? this.theme.propMargin : this.sc.margin
    );
    this._buildProps(rng, propBounds, this.theme.props || []);

    // 靠下的装饰物后画，互相遮挡时层次更自然
    this.props.sort(function (a, b) { return a.y - b.y; });
  };

  /* ---------- 海岸线（断崖主题） ---------- */

  SceneryPainter.prototype._makeLand = function (bounds, expand, rng) {
    var minX = bounds.minX - expand;
    var maxX = bounds.maxX + expand;
    var minY = bounds.minY - expand;
    var maxY = bounds.maxY + expand;
    var step = 22;
    var points = [];

    function edge(x0, y0, x1, y1, nx, ny) {
      var len = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
      var n = Math.max(2, Math.round(len / step));
      for (var i = 0; i < n; i++) {
        var t = i / n;
        var push = (rng() - 0.35) * 14; // 向外抖动的海岸线
        points.push({
          x: x0 + (x1 - x0) * t + nx * push,
          y: y0 + (y1 - y0) * t + ny * push
        });
      }
    }

    edge(minX, minY, maxX, minY, 0, -1);
    edge(maxX, minY, maxX, maxY, 1, 0);
    edge(maxX, maxY, minX, maxY, 0, 1);
    edge(minX, maxY, minX, minY, -1, 0);
    return points;
  };

  SceneryPainter.prototype._traceLand = function (ctx) {
    var pts = this.land;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  };

  /* ---------- 地面装饰生成 ---------- */

  SceneryPainter.prototype._buildGround = function (rng, bounds, g) {
    var decor = this.decor;
    var i;

    if (g.patches) {
      for (i = 0; i < g.patches.count; i++) {
        var pr = range(rng, g.patches.radius);
        // 每块色斑由几个小圆叠成，避免出现机械的大圆盘
        var parts = [];
        var partCount = 2 + ((rng() * 2) | 0);
        for (var k = 0; k < partCount; k++) {
          parts.push({
            dx: (rng() - 0.5) * pr * 0.9,
            dy: (rng() - 0.5) * pr * 0.9,
            k: 0.35 + rng() * 0.25
          });
        }
        decor.patches.push({
          x: range(rng, [bounds.minX, bounds.maxX]),
          y: range(rng, [bounds.minY, bounds.maxY]),
          r: pr,
          parts: parts,
          color: pick(rng, g.patches.colors)
        });
      }
    }

    if (g.speckles) {
      for (i = 0; i < g.speckles.count; i++) {
        decor.speckles.push({
          x: range(rng, [bounds.minX, bounds.maxX]),
          y: range(rng, [bounds.minY, bounds.maxY]),
          r: range(rng, g.speckles.size),
          color: pick(rng, g.speckles.colors)
        });
      }
    }

    if (g.haze) {
      for (i = 0; i < g.haze.count; i++) {
        decor.haze.push({
          x: range(rng, [bounds.minX, bounds.maxX]),
          y: range(rng, [bounds.minY, bounds.maxY]),
          r: range(rng, g.haze.radius),
          color: g.haze.color
        });
      }
    }

    if (g.zones) {
      for (i = 0; i < g.zones.count; i++) {
        decor.zones.push({
          x: range(rng, [bounds.minX, bounds.maxX]),
          y: range(rng, [bounds.minY, bounds.maxY]),
          w: range(rng, g.zones.width),
          h: range(rng, g.zones.height)
        });
      }
    }

    if (g.waves) {
      for (i = 0; i < g.waves.count; i++) {
        decor.waves.push({
          x: range(rng, [bounds.minX, bounds.maxX]),
          y: range(rng, [bounds.minY, bounds.maxY]),
          len: range(rng, g.waves.length),
          tilt: (rng() - 0.5) * 1.4
        });
      }
    }

    if (g.cracks) this._buildCracks(rng, bounds, g.cracks);

    if (g.pools) {
      for (i = 0; i < g.pools.count; i++) {
        var pr = range(rng, g.pools.radius);
        var ps = this._findSpot(rng, bounds, pr + 2);
        if (!ps) continue;
        decor.pools.push({
          x: ps.x,
          y: ps.y,
          r: pr,
          blob: makeBlob(rng, 9, 0.7, 1.15)
        });
      }
    }

    if (g.ponds) {
      for (i = 0; i < g.ponds.count; i++) {
        var rr = range(rng, g.ponds.radius);
        var pds = this._findSpot(rng, bounds, rr * 1.5 + 2);
        if (!pds) continue;
        decor.ponds.push({ x: pds.x, y: pds.y, rx: rr * 1.5, ry: rr });
      }
    }

    // 同色元素预先分组，绘制时合并路径
    decor.patchGroups = groupByColor(decor.patches);
    decor.speckleGroups = groupByColor(decor.speckles);
  };

  SceneryPainter.prototype._buildCracks = function (rng, bounds, cfg) {
    for (var i = 0; i < cfg.count; i++) {
      var x = range(rng, [bounds.minX, bounds.maxX]);
      var y = range(rng, [bounds.minY, bounds.maxY]);
      var ang = rng() * TAU;
      var segs = Math.round(range(rng, cfg.segments));
      var pts = [{ x: x, y: y }];
      var minX = x, maxX = x, minY = y, maxY = y;

      for (var s = 0; s < segs; s++) {
        ang += (rng() - 0.5) * 1.3;
        var step = range(rng, cfg.step);
        x += Math.cos(ang) * step;
        y += Math.sin(ang) * step;
        pts.push({ x: x, y: y });
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }

      this.decor.cracks.push({ pts: pts, minX: minX, maxX: maxX, minY: minY, maxY: maxY });
    }
  };

  /* ---------- 装饰物布点 ---------- */

  SceneryPainter.prototype._clearOfRoad = function (x, y, ext) {
    var near = this.track.nearest(x, y, this._tmp);
    var need = this.track.halfWidth + this.config.track.kerbWidth + this.sc.clearance + ext;
    return near.dist >= need;
  };

  SceneryPainter.prototype._findSpot = function (rng, bounds, ext) {
    for (var t = 0; t < 40; t++) {
      var x = range(rng, [bounds.minX, bounds.maxX]);
      var y = range(rng, [bounds.minY, bounds.maxY]);
      if (this._clearOfRoad(x, y, ext)) return { x: x, y: y };
    }
    return null;
  };

  SceneryPainter.prototype._overlapsBuilding = function (x, y, w, d) {
    for (var i = 0; i < this._buildings.length; i++) {
      var b = this._buildings[i];
      if (Math.abs(x - b.x) < (w + b.w) * 0.5 + 3 &&
        Math.abs(y - b.y) < (d + b.d) * 0.5 + 3) {
        return true;
      }
    }
    return false;
  };

  SceneryPainter.prototype._buildProps = function (rng, bounds, recipes) {
    for (var i = 0; i < recipes.length; i++) {
      var recipe = recipes[i];
      var made = 0;
      var attempts = 0;
      var maxAttempts = recipe.count * 24 + 24;

      while (made < recipe.count && attempts < maxAttempts) {
        attempts++;
        var prop = recipe.mode === 'along'
          ? this._placeAlong(recipe, rng)
          : this._placeScatter(recipe, rng, bounds);
        if (!prop) continue;
        _decorateProp(prop, recipe, rng);
        this.props.push(prop);
        made++;
      }
    }
  };

  SceneryPainter.prototype._placeScatter = function (recipe, rng, bounds) {
    var p = { kind: recipe.kind, angle: 0, palette: recipe.palette };

    if (recipe.width) {
      p.w = range(rng, recipe.width);
      p.d = range(rng, recipe.depth || recipe.width);
      p.ext = Math.max(p.w, p.d) * 0.72;
    } else {
      p.r = range(rng, recipe.size || [1, 2]);
      p.ext = p.r;
    }
    if (p.kind === 'mesa') p.ext = p.r * 1.05;
    if (p.kind === 'tireStack') p.ext = p.r * 1.15;

    var x = 0, y = 0, ok = false;
    for (var t = 0; t < 40; t++) {
      x = range(rng, [bounds.minX, bounds.maxX]);
      y = range(rng, [bounds.minY, bounds.maxY]);

      if (recipe.grid) {
        // 城市街区：吸附到网格，再用小抖动打散
        x = Math.round(x / recipe.grid) * recipe.grid + (rng() - 0.5) * 3;
        y = Math.round(y / recipe.grid) * recipe.grid + (rng() - 0.5) * 3;
      }

      if (!this._clearOfRoad(x, y, p.ext)) continue;
      if (p.kind === 'building' && this._overlapsBuilding(x, y, p.w, p.d)) continue;
      ok = true;
      break;
    }
    if (!ok) return null;

    p.x = x;
    p.y = y;
    if (p.kind === 'building') {
      this._buildings.push({ x: x, y: y, w: p.w, d: p.d });
    } else if (p.kind === 'container' || p.kind === 'pallet') {
      p.angle = rng() < 0.5 ? 0 : Math.PI / 2;
    }

    p.color = pick(rng, recipe.palette);
    if (recipe.accent) p.accent = pick(rng, recipe.accent);
    if (recipe.crowd) p.crowdColors = recipe.crowd;
    return p;
  };

  SceneryPainter.prototype._placeAlong = function (recipe, rng) {
    var track = this.track;
    var p = { kind: recipe.kind, angle: 0, palette: recipe.palette };

    var len = recipe.length ? range(rng, recipe.length) : 0;
    var depth = recipe.depth ? range(rng, recipe.depth) : 0;
    var size = recipe.size ? range(rng, recipe.size) : 0;

    p.len = len;
    p.depth = depth;
    if (recipe.kind === 'building') {
      // 沿街建筑：长边顺着道路，绘制时整体旋转
      p.w = len;
      p.d = depth;
      p.ext = Math.max(len, depth) * 0.72;
    } else {
      p.r = size || Math.max(len * 0.5, 1);
      p.ext = Math.max(len * 0.5, depth * 0.5, size);
    }

    var gap = recipe.minGap || 12;
    var used = this._along[recipe.kind] || (this._along[recipe.kind] = []);
    var perpHalf = depth ? depth * 0.5 : size;

    for (var t = 0; t < 40; t++) {
      var s = rng() * track.length;
      var spaced = true;
      for (var i = 0; i < used.length; i++) {
        var diff = Math.abs(s - used[i]);
        if (Math.min(diff, track.length - diff) < gap) {
          spaced = false;
          break;
        }
      }
      if (!spaced) continue;

      var index = Math.floor(s / track.step) % track.path.length;
      var point = track.path[index];
      var normal = track.normals[index];
      var tangent = track.tangents[index];
      var side = rng() < 0.5 ? -1 : 1;
      var offset = range(rng, recipe.offset || [10, 12]);
      var x = point.x + normal.x * side * offset;
      var y = point.y + normal.y * side * offset;

      if (!this._clearOfRoad(x, y, perpHalf + 0.4)) continue;

      used.push(s);
      p.x = x;
      p.y = y;
      p.angle = Math.atan2(tangent.y, tangent.x);
      p.side = side;
      p.color = pick(rng, recipe.palette);
      if (recipe.crowd) p.crowdColors = recipe.crowd;
      return p;
    }
    return null;
  };

  function _decorateProp(p, recipe, rng) {
    switch (p.kind) {
      case 'tree':
        p.lobes = makeLobes(rng, 5 + ((rng() * 2) | 0));
        break;
      case 'bush':
        p.lobes = makeLobes(rng, 3, 0.38, 0.6);
        break;
      case 'pine':
        p.spikes = 8 + ((rng() * 3) | 0);
        p.rot = rng() * TAU;
        break;
      case 'rock':
        p.blob = makeBlob(rng, 6 + ((rng() * 2) | 0), 0.66, 1.12);
        break;
      case 'mesa':
        p.blob = makeBlob(rng, 8, 0.74, 1.15);
        p.topBlob = scaleBlob(p.blob, 0.62);
        break;
      case 'cactus':
        p.arms = [];
        var arms = 1 + ((rng() * 2) | 0);
        for (var a = 0; a < arms; a++) {
          p.arms.push({
            dx: (rng() < 0.5 ? -1 : 1) * (0.55 + rng() * 0.2),
            dy: (rng() - 0.5) * 0.7,
            r: 0.32 + rng() * 0.12
          });
        }
        break;
      case 'deadTree':
        p.branches = [];
        var bn = 4 + ((rng() * 3) | 0);
        for (var b = 0; b < bn; b++) {
          p.branches.push({
            ang: (b / bn) * TAU + rng() * 0.7,
            len: p.r * (0.55 + rng() * 0.45),
            bend: (rng() - 0.5) * 0.8
          });
        }
        break;
      case 'building':
        p.units = [];
        var un = 2 + ((rng() * 3) | 0);
        for (var u = 0; u < un; u++) {
          p.units.push({
            x: (rng() - 0.5) * Math.max(1, p.w - 4),
            y: (rng() - 0.5) * Math.max(1, p.d - 4),
            w: 1.2 + rng() * 2.2,
            h: 1.0 + rng() * 1.8
          });
        }
        p.signSide = (rng() * 4) | 0;
        p.signLen = Math.min(p.w, p.d) * (0.5 + rng() * 0.3);
        p.lights = [];
        for (var l = 0; l < 4; l++) {
          p.lights.push({
            x: (rng() - 0.5) * Math.max(1, p.w - 2),
            y: (rng() - 0.5) * Math.max(1, p.d - 2)
          });
        }
        break;
      case 'grandstand':
        p.rows = 4 + ((rng() * 2) | 0);
        p.crowd = [];
        var cols = Math.max(6, Math.floor(p.len / 1.1));
        for (var r = 0; r < p.rows; r++) {
          for (var c = 0; c < cols; c++) {
            if (rng() < 0.7) {
              p.crowd.push({
                u: -p.len * 0.5 + 1 + (c + 0.5) * (p.len - 2) / cols + (rng() - 0.5) * 0.3,
                v: -p.depth * 0.5 + 1 + (r + 0.5) * (p.depth - 1.8) / p.rows,
                color: recipe.crowd ? pick(rng, recipe.crowd) : '#e8d9c0'
              });
            }
          }
        }
        p.crowdGroups = groupByColor(p.crowd);
        break;
      case 'adboard':
        p.textLen = p.len * (0.35 + rng() * 0.2);
        break;
      case 'container':
        p.stripes = Math.max(4, Math.floor(p.len / 0.85));
        p.doorSide = rng() < 0.5 ? -1 : 1;
        break;
      case 'palm':
        p.fronds = [];
        var fn = 7 + ((rng() * 2) | 0);
        for (var f = 0; f < fn; f++) {
          p.fronds.push({
            ang: (f / fn) * TAU + rng() * 0.35,
            len: 0.8 + rng() * 0.35,
            curl: (rng() - 0.5) * 0.45
          });
        }
        break;
      case 'flower':
        p.dots = [];
        var dn = 8 + ((rng() * 5) | 0);
        for (var d = 0; d < dn; d++) {
          var da = rng() * TAU;
          var dd = rng() * 0.8;
          p.dots.push({
            x: Math.cos(da) * dd,
            y: Math.sin(da) * dd,
            r: 0.14 + rng() * 0.12,
            color: pick(rng, recipe.palette)
          });
        }
        p.dotGroups = groupByColor(p.dots);
        break;
      case 'lavaSeep':
        p.blob = makeBlob(rng, 7, 0.7, 1.1);
        p.coreBlob = scaleBlob(p.blob, 0.55);
        break;
      case 'tireStack':
        p.tires = [];
        var tn = 2 + ((rng() * 2) | 0);
        for (var tt = 0; tt < tn; tt++) {
          p.tires.push({
            dx: (rng() - 0.5) * p.r * 0.8,
            dy: (rng() - 0.5) * p.r * 0.8
          });
        }
        break;
      default:
        break;
    }
  }

  /* ---------------- 地面绘制 ---------------- */

  SceneryPainter.prototype.drawGround = function (ctx, view) {
    var g = this.theme.ground || {};
    ctx.save();

    ctx.fillStyle = g.base || '#1b3a28';
    ctx.fillRect(view.x, view.y, view.w, view.h);

    if (g.waves) this._drawWaves(ctx, view);

    if (this.land) {
      this._traceLand(ctx);
      ctx.fillStyle = g.land.color;
      ctx.fill();
      // 陆地细节（色斑 / 砂砾 / 裂缝）裁剪到海岸线内
      ctx.save();
      this._traceLand(ctx);
      ctx.clip();
    }

    this._drawStripes(ctx, view, g.stripes);
    this._drawBands(ctx, view, g.bands);
    this._drawGrid(ctx, view, g.grid);
    this._drawZones(ctx, view, g.zones);
    this._drawPatches(ctx, view);
    this._drawSpeckles(ctx, view);

    if (this.decor.haze.length) {
      var haze = this.decor.haze;
      ctx.fillStyle = haze[0].color;
      ctx.beginPath();
      for (var h = 0; h < haze.length; h++) {
        var hm = haze[h];
        if (!inView(hm.x, hm.y, hm.r, view, this.sc.cullMargin)) continue;
        ctx.moveTo(hm.x + hm.r, hm.y);
        ctx.arc(hm.x, hm.y, hm.r, 0, TAU);
      }
      ctx.fill();
    }

    if (this.decor.ponds.length) this._drawPonds(ctx, view, g.ponds);
    if (this.decor.pools.length) this._drawPools(ctx, view, g.pools);
    if (g.cracks) this._drawCracks(ctx, view, g.cracks);

    if (this.land) {
      ctx.restore();
      this._traceLand(ctx);
      var rims = g.land.rim || [];
      for (var i = 0; i < rims.length; i++) {
        ctx.strokeStyle = rims[i].color;
        ctx.lineWidth = rims[i].width;
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  SceneryPainter.prototype._drawStripes = function (ctx, view, stripes) {
    if (!stripes) return;
    var period = stripes.width * 2;
    ctx.fillStyle = stripes.color;
    if (stripes.dir === 'h') {
      for (var y = Math.floor(view.y / period) * period; y < view.y + view.h; y += period) {
        ctx.fillRect(view.x, y, view.w, stripes.width);
      }
    } else {
      for (var x = Math.floor(view.x / period) * period; x < view.x + view.w; x += period) {
        ctx.fillRect(x, view.y, stripes.width, view.h);
      }
    }
  };

  SceneryPainter.prototype._drawBands = function (ctx, view, bands) {
    if (!bands) return;
    ctx.fillStyle = bands.color;
    var start = Math.floor(view.y / bands.period) * bands.period;
    for (var y = start; y < view.y + view.h; y += bands.period) {
      ctx.fillRect(view.x, y, view.w, bands.height);
    }
  };

  SceneryPainter.prototype._drawGrid = function (ctx, view, grid) {
    if (!grid) return;
    var x, y;
    ctx.strokeStyle = grid.color;
    ctx.lineWidth = grid.width;
    ctx.beginPath();
    for (x = Math.floor(view.x / grid.step) * grid.step; x < view.x + view.w; x += grid.step) {
      ctx.moveTo(x, view.y);
      ctx.lineTo(x, view.y + view.h);
    }
    for (y = Math.floor(view.y / grid.step) * grid.step; y < view.y + view.h; y += grid.step) {
      ctx.moveTo(view.x, y);
      ctx.lineTo(view.x + view.w, y);
    }
    ctx.stroke();
  };

  SceneryPainter.prototype._drawZones = function (ctx, view, zones) {
    if (!zones) return;
    var list = this.decor.zones;
    var margin = this.sc.cullMargin;
    ctx.strokeStyle = zones.color;
    ctx.lineWidth = zones.lineWidth;
    ctx.beginPath();
    for (var i = 0; i < list.length; i++) {
      var z = list[i];
      if (!inView(z.x, z.y, Math.max(z.w, z.h) * 0.5, view, margin)) continue;
      ctx.rect(z.x - z.w * 0.5, z.y - z.h * 0.5, z.w, z.h);
    }
    ctx.stroke();
  };

  SceneryPainter.prototype._drawPatches = function (ctx, view) {
    var groups = this.decor.patchGroups;
    var margin = this.sc.cullMargin;
    for (var gi = 0; gi < groups.length; gi++) {
      var group = groups[gi];
      var list = group.items;
      ctx.fillStyle = group.color;
      ctx.beginPath();
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (!inView(p.x, p.y, p.r * 1.6, view, margin)) continue;
        for (var k = 0; k < p.parts.length; k++) {
          var part = p.parts[k];
          var cx = p.x + part.dx;
          var cy = p.y + part.dy;
          var cr = p.r * part.k;
          ctx.moveTo(cx + cr, cy);
          ctx.arc(cx, cy, cr, 0, TAU);
        }
      }
      ctx.fill();
    }
  };

  SceneryPainter.prototype._drawSpeckles = function (ctx, view) {
    var groups = this.decor.speckleGroups;
    var margin = this.sc.cullMargin;
    for (var gi = 0; gi < groups.length; gi++) {
      var group = groups[gi];
      var list = group.items;
      ctx.fillStyle = group.color;
      ctx.beginPath();
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (!inView(p.x, p.y, p.r, view, margin)) continue;
        ctx.moveTo(p.x + p.r, p.y);
        ctx.arc(p.x, p.y, p.r, 0, TAU);
      }
      ctx.fill();
    }
  };

  SceneryPainter.prototype._drawWaves = function (ctx, view) {
    var cfg = this.theme.ground.waves;
    var list = this.decor.waves;
    var margin = this.sc.cullMargin;
    ctx.strokeStyle = cfg.color;
    ctx.lineWidth = 0.16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (var i = 0; i < list.length; i++) {
      var w = list[i];
      if (!inView(w.x, w.y, w.len, view, margin)) continue;
      ctx.moveTo(w.x - w.len * 0.5, w.y);
      ctx.quadraticCurveTo(w.x, w.y + w.tilt, w.x + w.len * 0.5, w.y);
    }
    ctx.stroke();
  };

  SceneryPainter.prototype._drawPonds = function (ctx, view, cfg) {
    var list = this.decor.ponds;
    var colors = cfg.colors;
    var margin = this.sc.cullMargin;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!inView(p.x, p.y, p.rx, view, margin)) continue;

      ctx.fillStyle = colors.rim;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx + 0.7, p.ry + 0.7, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = colors.water;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = colors.shallow;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(p.x - p.rx * 0.12, p.y - p.ry * 0.14, p.rx * 0.6, p.ry * 0.58, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 0.18;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx * 0.82, p.ry * 0.82, 0, Math.PI * 1.05, Math.PI * 1.7);
      ctx.stroke();
    }
  };

  SceneryPainter.prototype._drawPools = function (ctx, view, cfg) {
    var list = this.decor.pools;
    var colors = cfg.colors;
    var margin = this.sc.cullMargin;
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!inView(p.x, p.y, p.r * 1.5, view, margin)) continue;

      if (cfg.glow) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = cfg.glow;
        traceBlob(ctx, p.x, p.y, p.r * 1.5, p.blob);
        ctx.fill();
        ctx.restore();
      }

      traceBlob(ctx, p.x, p.y, p.r, p.blob);
      ctx.fillStyle = colors.crust;
      ctx.fill();

      traceBlob(ctx, p.x, p.y, p.r * 0.86, p.blob);
      ctx.fillStyle = colors.deep;
      ctx.fill();

      traceBlob(ctx, p.x, p.y, p.r * 0.6, p.blob);
      ctx.fillStyle = colors.mid;
      ctx.fill();

      traceBlob(ctx, p.x, p.y, p.r * 0.3, p.blob);
      ctx.fillStyle = colors.core;
      ctx.fill();
    }
  };

  SceneryPainter.prototype._drawCracks = function (ctx, view, cfg) {
    var list = this.decor.cracks;
    var margin = this.sc.cullMargin;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 按颜色层合并：每种颜色只 stroke 一次，而不是每条裂缝各 stroke 一遍
    for (var k = 0; k < cfg.colors.length; k++) {
      ctx.strokeStyle = cfg.colors[k].color;
      ctx.lineWidth = cfg.colors[k].width;
      ctx.beginPath();
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.maxX < view.x - margin || c.minX > view.x + view.w + margin ||
          c.maxY < view.y - margin || c.minY > view.y + view.h + margin) {
          continue;
        }

        var pts = c.pts;
        ctx.moveTo(pts[0].x, pts[0].y);
        for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
      }
      ctx.stroke();
    }
  };

  /* ---------------- 装饰物绘制 ---------------- */

  /** 把单个装饰物的影子加入当前路径（同批影子合并为一次 fill） */
  SceneryPainter.prototype._collectShadow = function (ctx, p) {
    switch (p.kind) {
      case 'tree': this._ellipseShadow(ctx, p.x, p.y, p.r * 1.02, p.r * 0.68); break;
      case 'pine': this._ellipseShadow(ctx, p.x, p.y, p.r * 0.92, p.r * 0.6); break;
      case 'bush': this._ellipseShadow(ctx, p.x, p.y, p.r * 0.9, p.r * 0.55); break;
      case 'rock': this._ellipseShadow(ctx, p.x, p.y, p.r * 0.95, p.r * 0.62); break;
      case 'mesa': this._ellipseShadow(ctx, p.x, p.y, p.r * 1.05, p.r * 0.78); break;
      case 'cactus': this._ellipseShadow(ctx, p.x, p.y, p.r * 0.9, p.r * 0.55); break;
      case 'deadTree': this._ellipseShadow(ctx, p.x, p.y, p.r * 0.8, p.r * 0.5); break;
      case 'barrel': this._ellipseShadow(ctx, p.x, p.y, p.r * 0.9, p.r * 0.55); break;
      case 'tireStack': this._ellipseShadow(ctx, p.x, p.y, p.r, p.r * 0.66); break;
      case 'palm': this._ellipseShadow(ctx, p.x, p.y, p.r * 1.1, p.r * 0.7); break;
      case 'building': this._rectShadow(ctx, p.x, p.y, p.w, p.d, p.angle || 0); break;
      case 'grandstand': this._rectShadow(ctx, p.x, p.y, p.len, p.depth, p.angle); break;
      case 'container': this._rectShadow(ctx, p.x, p.y, p.len, p.depth, p.angle); break;
      case 'pallet': this._rectShadow(ctx, p.x, p.y, p.len, p.depth, p.angle); break;
      default: break;
    }
  };

  SceneryPainter.prototype._ellipseShadow = function (ctx, x, y, rx, ry) {
    var cx = x + this.shadowOffset[0];
    var cy = y + this.shadowOffset[1];
    ctx.moveTo(cx + rx, cy);
    ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  };

  SceneryPainter.prototype._rectShadow = function (ctx, x, y, w, h, angle) {
    var cx = x + this.shadowOffset[0];
    var cy = y + this.shadowOffset[1];
    var hw = w * 0.5;
    var hh = h * 0.5;
    var c = Math.cos(angle);
    var s = Math.sin(angle);
    ctx.moveTo(cx - hw * c + hh * s, cy - hw * s - hh * c);
    ctx.lineTo(cx + hw * c + hh * s, cy + hw * s - hh * c);
    ctx.lineTo(cx + hw * c - hh * s, cy + hw * s + hh * c);
    ctx.lineTo(cx - hw * c - hh * s, cy - hw * s + hh * c);
    ctx.closePath();
  };

  SceneryPainter.prototype._drawTree = function (ctx, p) {
    var r = p.r;
    var lobes = p.lobes;
    var i;

    ctx.fillStyle = shade(p.color, -0.24);
    ctx.beginPath();
    for (i = 0; i < lobes.length; i++) {
      var l = lobes[i];
      var lx = p.x + l.dx * r;
      var ly = p.y + l.dy * r;
      ctx.moveTo(lx + l.r * r, ly);
      ctx.arc(lx, ly, l.r * r, 0, TAU);
    }
    ctx.fill();

    ctx.fillStyle = p.color;
    ctx.beginPath();
    for (i = 0; i < lobes.length; i++) {
      var m = lobes[i];
      var mr = m.r * r * 0.62;
      var mx = p.x + (m.dx * 0.72 - 0.12) * r;
      var my = p.y + (m.dy * 0.72 - 0.16) * r;
      ctx.moveTo(mx + mr, my);
      ctx.arc(mx, my, mr, 0, TAU);
    }
    ctx.fill();

    ctx.fillStyle = shade(p.color, 0.28);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(p.x - r * 0.26, p.y - r * 0.3, r * 0.34, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#3a2b1e';
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.12, r * 0.1), 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawPine = function (ctx, p) {
    var r = p.r;

    starPath(ctx, p.x, p.y, r, p.spikes, p.rot, 0.48);
    ctx.fillStyle = shade(p.color, -0.24);
    ctx.fill();

    starPath(ctx, p.x, p.y, r * 0.66, p.spikes, p.rot + 0.18, 0.5);
    ctx.fillStyle = p.color;
    ctx.fill();

    ctx.fillStyle = shade(p.color, 0.22);
    ctx.beginPath();
    ctx.arc(p.x - r * 0.1, p.y - r * 0.12, r * 0.16, 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawBush = function (ctx, p) {
    var r = p.r;
    var lobes = p.lobes;

    ctx.fillStyle = shade(p.color, -0.2);
    ctx.beginPath();
    for (var i = 0; i < lobes.length; i++) {
      var l = lobes[i];
      var lx = p.x + l.dx * r;
      var ly = p.y + l.dy * r;
      ctx.moveTo(lx + l.r * r, ly);
      ctx.arc(lx, ly, l.r * r, 0, TAU);
    }
    ctx.fill();

    ctx.fillStyle = p.color;
    ctx.beginPath();
    for (var j = 0; j < lobes.length; j++) {
      var m = lobes[j];
      var mr = m.r * r * 0.62;
      ctx.moveTo(p.x + m.dx * r * 0.7 + mr, p.y + m.dy * r * 0.7 - r * 0.12);
      ctx.arc(p.x + m.dx * r * 0.7, p.y + m.dy * r * 0.7 - r * 0.12, mr, 0, TAU);
    }
    ctx.fill();
  };

  SceneryPainter.prototype._drawRock = function (ctx, p) {
    var r = p.r;

    traceBlob(ctx, p.x, p.y, r, p.blob);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.strokeStyle = shade(p.color, -0.32);
    ctx.lineWidth = Math.max(0.08, r * 0.06);
    ctx.stroke();

    traceBlob(ctx, p.x - r * 0.12, p.y - r * 0.16, r * 0.55, p.blob);
    ctx.fillStyle = shade(p.color, 0.2);
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  SceneryPainter.prototype._drawMesa = function (ctx, p) {
    var r = p.r;

    traceBlob(ctx, p.x, p.y, r, p.blob);
    ctx.fillStyle = shade(p.color, -0.16);
    ctx.fill();
    ctx.strokeStyle = shade(p.color, -0.34);
    ctx.lineWidth = 0.4;
    ctx.stroke();

    traceBlob(ctx, p.x - r * 0.06, p.y - r * 0.1, r * 0.92, p.topBlob);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.strokeStyle = shade(p.color, 0.22);
    ctx.lineWidth = 0.16;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.4, p.y - r * 0.05);
    ctx.quadraticCurveTo(p.x, p.y - r * 0.2, p.x + r * 0.35, p.y - r * 0.02);
    ctx.stroke();
  };

  SceneryPainter.prototype._drawCactus = function (ctx, p) {
    var r = p.r;

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.45, 0, TAU);
    for (var i = 0; i < p.arms.length; i++) {
      var a = p.arms[i];
      var ax = p.x + a.dx * r;
      var ay = p.y + a.dy * r;
      ctx.moveTo(ax + a.r * r, ay);
      ctx.arc(ax, ay, a.r * r, 0, TAU);
    }
    ctx.fill();

    ctx.strokeStyle = shade(p.color, -0.3);
    ctx.lineWidth = 0.1;
    ctx.stroke();

    ctx.fillStyle = shade(p.color, 0.2);
    ctx.beginPath();
    ctx.arc(p.x - r * 0.14, p.y - r * 0.16, r * 0.14, 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawDeadTree = function (ctx, p) {
    var r = p.r;

    ctx.strokeStyle = p.color;
    ctx.lineCap = 'round';
    for (var i = 0; i < p.branches.length; i++) {
      var b = p.branches[i];
      var bx = p.x + Math.cos(b.ang) * b.len;
      var by = p.y + Math.sin(b.ang) * b.len;
      var cx = p.x + Math.cos(b.ang + b.bend) * b.len * 0.55;
      var cy = p.y + Math.sin(b.ang + b.bend) * b.len * 0.55;
      ctx.lineWidth = Math.max(0.14, r * 0.1);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(cx, cy, bx, by);
      ctx.stroke();
    }

    ctx.fillStyle = shade(p.color, -0.2);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.16, 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawBuilding = function (ctx, p) {
    var w = p.w;
    var d = p.d;
    var i;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle || 0);

    roundRectPath(ctx, -w * 0.5, -d * 0.5, w, d, 0.7);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.strokeStyle = shade(p.color, -0.4);
    ctx.lineWidth = 0.22;
    ctx.stroke();

    // 屋顶设备
    for (i = 0; i < p.units.length; i++) {
      var u = p.units[i];
      ctx.fillStyle = shade(p.color, 0.16);
      ctx.fillRect(u.x - u.w * 0.5, u.y - u.h * 0.5, u.w, u.h);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 0.08;
      ctx.strokeRect(u.x - u.w * 0.5, u.y - u.h * 0.5, u.w, u.h);
    }

    // 霓虹描边：外层柔光 + 内层亮线
    var accent = p.accent || '#39d6ff';
    roundRectPath(ctx, -w * 0.5 + 0.35, -d * 0.5 + 0.35, w - 0.7, d - 0.7, 0.5);
    ctx.strokeStyle = withAlpha(accent, 0.16);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.strokeStyle = withAlpha(accent, 0.85);
    ctx.lineWidth = 0.26;
    ctx.stroke();

    // 屋顶霓虹灯条
    ctx.fillStyle = withAlpha(accent, 0.9);
    var half = 0.9;
    if (p.signSide === 0) ctx.fillRect(-p.signLen * 0.5, -d * 0.5 + half, p.signLen, 0.5);
    else if (p.signSide === 1) ctx.fillRect(w * 0.5 - half - 0.5, -p.signLen * 0.5, 0.5, p.signLen);
    else if (p.signSide === 2) ctx.fillRect(-p.signLen * 0.5, d * 0.5 - half - 0.5, p.signLen, 0.5);
    else ctx.fillRect(-w * 0.5 + half, -p.signLen * 0.5, 0.5, p.signLen);

    // 屋顶工作灯：同一路径一次 fill
    ctx.fillStyle = 'rgba(255,235,190,0.75)';
    ctx.beginPath();
    for (i = 0; i < p.lights.length; i++) {
      ctx.moveTo(p.lights[i].x + 0.18, p.lights[i].y);
      ctx.arc(p.lights[i].x, p.lights[i].y, 0.18, 0, TAU);
    }
    ctx.fill();

    ctx.restore();
  };

  SceneryPainter.prototype._drawLamp = function (ctx, p) {
    var r = p.r;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = withAlpha(p.color, 0.07);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 3.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = withAlpha(p.color, 0.13);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#1b1f24';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.6, 0, TAU);
    ctx.fill();

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.34, 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawGrandstand = function (ctx, p) {
    var L = p.len;
    var D = p.depth;
    var seatA = (p.palette && p.palette[0]) || p.color;
    var seatB = (p.palette && p.palette[1]) || shade(p.color, -0.18);
    var rowH = D / p.rows;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    ctx.fillStyle = shade(p.color, -0.35);
    roundRectPath(ctx, -L * 0.5, -D * 0.5, L, D, 0.6);
    ctx.fill();

    for (var r = 0; r < p.rows; r++) {
      ctx.fillStyle = (r % 2 === 0) ? seatA : seatB;
      ctx.fillRect(-L * 0.5 + 0.5, -D * 0.5 + r * rowH, L - 1, rowH - 0.12);
    }

    // 观众按颜色合并：同色观众一条路径一次 fill
    for (var g = 0; g < p.crowdGroups.length; g++) {
      var group = p.crowdGroups[g];
      var people = group.items;
      ctx.fillStyle = group.color;
      ctx.beginPath();
      for (var i = 0; i < people.length; i++) {
        ctx.moveTo(people[i].u + 0.22, people[i].v);
        ctx.arc(people[i].u, people[i].v, 0.22, 0, TAU);
      }
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 0.16;
    ctx.strokeRect(-L * 0.5 + 0.3, -D * 0.5 + 0.3, L - 0.6, D - 0.6);

    ctx.restore();
  };

  SceneryPainter.prototype._drawAdboard = function (ctx, p) {
    var L = p.len;
    var D = p.depth;

    // 薄板阴影：只留一条贴地的窄影，避免看起来像悬空黑条
    ctx.save();
    ctx.translate(p.x + this.shadowOffset[0] * 0.45, p.y + this.shadowOffset[1] * 0.45);
    ctx.rotate(p.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(-L * 0.5, -D * 0.45, L, D * 0.9);
    ctx.restore();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    ctx.fillStyle = '#2b2f33';
    ctx.beginPath();
    ctx.arc(-L * 0.35, D * 0.42, 0.14, 0, TAU);
    ctx.arc(L * 0.35, D * 0.42, 0.14, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#f0ece3';
    roundRectPath(ctx, -L * 0.5, -D * 0.5, L, D, 0.12);
    ctx.fill();

    ctx.fillStyle = p.color;
    ctx.fillRect(-L * 0.5 + 0.16, -D * 0.5 + 0.14, L - 0.32, D - 0.28);

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillRect(-L * 0.5 + 0.5, -D * 0.16, p.textLen, D * 0.14);
    ctx.fillRect(-L * 0.5 + 0.5 + p.textLen + 0.3, -D * 0.16,
      Math.min(1.2, L * 0.15), D * 0.14);

    ctx.restore();
  };

  SceneryPainter.prototype._drawContainer = function (ctx, p) {
    var L = p.len;
    var D = p.depth;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    ctx.fillStyle = p.color;
    ctx.fillRect(-L * 0.5, -D * 0.5, L, D);

    ctx.strokeStyle = shade(p.color, -0.25);
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (var i = 1; i < p.stripes; i++) {
      var x = -L * 0.5 + i * L / p.stripes;
      ctx.moveTo(x, -D * 0.5 + 0.12);
      ctx.lineTo(x, D * 0.5 - 0.12);
    }
    ctx.stroke();

    ctx.strokeStyle = shade(p.color, -0.4);
    ctx.lineWidth = 0.12;
    ctx.strokeRect(-L * 0.5, -D * 0.5, L, D);

    var doorX = p.doorSide * (L * 0.5 - 0.9);
    ctx.beginPath();
    ctx.moveTo(doorX, -D * 0.5 + 0.15);
    ctx.lineTo(doorX, D * 0.5 - 0.15);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(-L * 0.5 + 0.15, -D * 0.5 + 0.15, L - 0.3, D * 0.16);

    ctx.restore();
  };

  SceneryPainter.prototype._drawBarrel = function (ctx, p) {
    var r = p.r;

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = shade(p.color, -0.3);
    ctx.lineWidth = 0.08;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = Math.max(0.06, r * 0.12);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.62, 0, TAU);
    ctx.stroke();

    ctx.fillStyle = shade(p.color, 0.2);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.22, 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawTireStack = function (ctx, p) {
    for (var i = 0; i < p.tires.length; i++) {
      var t = p.tires[i];
      var tx = p.x + t.dx;
      var ty = p.y + t.dy;
      var tr = p.r * 0.62;

      ctx.fillStyle = '#1f2429';
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = '#8b96a3';
      ctx.lineWidth = Math.max(0.06, tr * 0.12);
      ctx.beginPath();
      ctx.arc(tx, ty, tr * 0.72, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.arc(tx, ty, tr * 0.95, 0, TAU);
      ctx.stroke();
    }
  };

  SceneryPainter.prototype._drawPallet = function (ctx, p) {
    var L = p.len;
    var D = p.depth;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);

    ctx.fillStyle = p.color;
    ctx.fillRect(-L * 0.5, -D * 0.5, L, D);
    ctx.strokeStyle = shade(p.color, -0.3);
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    for (var i = 1; i < 4; i++) {
      var x = -L * 0.5 + i * L / 4;
      ctx.moveTo(x, -D * 0.5 + 0.1);
      ctx.lineTo(x, D * 0.5 - 0.1);
    }
    ctx.stroke();
    ctx.strokeRect(-L * 0.5, -D * 0.5, L, D);

    ctx.restore();
  };

  SceneryPainter.prototype._drawFlower = function (ctx, p) {
    var r = p.r;

    ctx.fillStyle = 'rgba(70,120,55,0.55)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.55, 0, TAU);
    ctx.fill();

    // 花点按颜色合并绘制
    for (var g = 0; g < p.dotGroups.length; g++) {
      var group = p.dotGroups[g];
      var dots = group.items;
      ctx.fillStyle = group.color;
      ctx.beginPath();
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        ctx.moveTo(p.x + d.x * r + d.r, p.y + d.y * r);
        ctx.arc(p.x + d.x * r, p.y + d.y * r, d.r, 0, TAU);
      }
      ctx.fill();
    }
  };

  SceneryPainter.prototype._drawLavaSeep = function (ctx, p) {
    var r = p.r;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,110,40,0.10)';
    traceBlob(ctx, p.x, p.y, r * 2.2, p.blob);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,140,50,0.12)';
    traceBlob(ctx, p.x, p.y, r * 1.5, p.blob);
    ctx.fill();
    ctx.restore();

    traceBlob(ctx, p.x, p.y, r, p.blob);
    ctx.fillStyle = '#2a1a15';
    ctx.fill();

    traceBlob(ctx, p.x, p.y, r * 0.72, p.blob);
    ctx.fillStyle = '#c22f0e';
    ctx.fill();

    traceBlob(ctx, p.x, p.y, r * 0.4, p.coreBlob);
    ctx.fillStyle = '#ffb347';
    ctx.fill();
  };

  SceneryPainter.prototype._drawPalm = function (ctx, p) {
    var r = p.r;

    for (var i = 0; i < p.fronds.length; i++) {
      var f = p.fronds[i];
      var len = r * f.len;
      var cos = Math.cos(f.ang);
      var sin = Math.sin(f.ang);
      var nx = -sin;
      var ny = cos;
      var tipX = p.x + cos * len;
      var tipY = p.y + sin * len;
      var midX = p.x + cos * len * 0.52 + nx * len * f.curl;
      var midY = p.y + sin * len * 0.52 + ny * len * f.curl;
      var wide = len * 0.15;

      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(midX + nx * wide, midY + ny * wide, tipX, tipY);
      ctx.quadraticCurveTo(midX - nx * wide, midY - ny * wide, p.x, p.y);
      ctx.closePath();
      ctx.fillStyle = shade(p.color, (i % 2 === 0) ? 0.06 : -0.1);
      ctx.fill();
    }

    ctx.fillStyle = '#5a4632';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.14, 0, TAU);
    ctx.fill();
  };

  SceneryPainter.prototype._drawProp = function (ctx, p) {
    switch (p.kind) {
      case 'tree': this._drawTree(ctx, p); break;
      case 'pine': this._drawPine(ctx, p); break;
      case 'bush': this._drawBush(ctx, p); break;
      case 'rock': this._drawRock(ctx, p); break;
      case 'mesa': this._drawMesa(ctx, p); break;
      case 'cactus': this._drawCactus(ctx, p); break;
      case 'deadTree': this._drawDeadTree(ctx, p); break;
      case 'building': this._drawBuilding(ctx, p); break;
      case 'lamp': this._drawLamp(ctx, p); break;
      case 'grandstand': this._drawGrandstand(ctx, p); break;
      case 'adboard': this._drawAdboard(ctx, p); break;
      case 'container': this._drawContainer(ctx, p); break;
      case 'barrel': this._drawBarrel(ctx, p); break;
      case 'tireStack': this._drawTireStack(ctx, p); break;
      case 'pallet': this._drawPallet(ctx, p); break;
      case 'flower': this._drawFlower(ctx, p); break;
      case 'palm': this._drawPalm(ctx, p); break;
      case 'lavaSeep': this._drawLavaSeep(ctx, p); break;
      default: break;
    }
  };

  /**
   * 世界层：装饰物（调用方需已应用相机变换）
   * 按批绘制：先合并同批影子一次 fill，再画该批装饰物本体。
   * 分批而非全量合并，是为了保留前后遮挡关系（props 已按 y 排序）。
   */
  SceneryPainter.prototype.drawProps = function (ctx, view) {
    var margin = this.sc.cullMargin;
    var props = this.props;
    var visible = this._visibleProps;
    var i;

    visible.length = 0;
    for (i = 0; i < props.length; i++) {
      var p = props[i];
      if (inView(p.x, p.y, p.ext, view, margin)) visible.push(p);
    }
    if (visible.length === 0) return;

    var batch = 24;
    ctx.save();
    for (var start = 0; start < visible.length; start += batch) {
      var end = Math.min(start + batch, visible.length);

      ctx.beginPath();
      for (i = start; i < end; i++) this._collectShadow(ctx, visible[i]);
      ctx.fillStyle = this.shadow;
      ctx.fill();

      for (i = start; i < end; i++) this._drawProp(ctx, visible[i]);
    }
    ctx.restore();
  };

  /** 屏幕层：主题色调（只染背景与路面，车辆 / HUD 保持对比度） */
  SceneryPainter.prototype.drawGrade = function (ctx, camera) {
    var grade = this.theme.grade;
    if (!grade) return;
    ctx.save();
    ctx.fillStyle = grade;
    ctx.fillRect(0, 0, camera.viewWidth, camera.viewHeight);
    ctx.restore();
  };

  Kart.SceneryPainter = SceneryPainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
