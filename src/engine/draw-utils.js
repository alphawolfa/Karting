/*!
 * engine/draw-utils.js — 通用绘制工具（唯一实现，UI / 画师共用）
 * ---------------------------------------------------------------------------
 * 只放与游戏状态无关的纯绘制辅助，避免各文件重复实现。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function roundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + radius, radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
    ctx.lineTo(x + radius, y + h);
    ctx.arcTo(x, y + h, x, y + h - radius, radius);
    ctx.lineTo(x, y + radius);
    ctx.arcTo(x, y, x + radius, y, radius);
    ctx.closePath();
  }

  /** UI 缩放系数：小屏 1 倍，大屏适度放大，避免桌面端字太小 */
  function uiScale(info) {
    return Math.min(1.6, Math.max(1, info.height / 520));
  }

  var shadeCache = Object.create(null);

  function parseHex(color) {
    if (typeof color !== 'string' || color.charAt(0) !== '#') return null;
    var hex = color.slice(1);
    if (hex.length === 3) {
      hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) +
        hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    }
    if (hex.length !== 6) return null;
    var n = parseInt(hex, 16);
    if (isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /**
   * 颜色明暗派生：amount > 0 向白色混合（提亮），amount < 0 向黑色混合（压暗）
   * 仅支持 #rgb / #rrggbb；无法解析时原样返回，保证兜底安全。
   */
  function shade(color, amount) {
    var key = color + '|' + amount;
    var hit = shadeCache[key];
    if (hit) return hit;
    var rgb = parseHex(color);
    if (!rgb) {
      shadeCache[key] = color;
      return color;
    }
    var t = Math.max(-1, Math.min(1, amount));
    var out = '#';
    for (var i = 0; i < 3; i++) {
      var v = t >= 0 ? rgb[i] + (255 - rgb[i]) * t : rgb[i] * (1 + t);
      var s = Math.round(Math.max(0, Math.min(255, v))).toString(16);
      out += s.length === 1 ? '0' + s : s;
    }
    shadeCache[key] = out;
    return out;
  }

  var gradStores = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  /**
   * 渐变缓存：同一 ctx 下相同 key 只创建一次。
   * 渐变坐标位于用户坐标系，绘制时随当前变换生效，因此可安全跨车辆复用。
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} key 唯一键（需包含颜色与几何信息）
   * @param {function(CanvasRenderingContext2D):CanvasGradient} factory
   */
  function cachedGradient(ctx, key, factory) {
    var store;
    if (gradStores) {
      store = gradStores.get(ctx);
      if (!store) {
        store = Object.create(null);
        gradStores.set(ctx, store);
      }
    } else {
      /* 无 WeakMap 的旧宿主：退回挂在 ctx 上（每个画布一份） */
      store = ctx.__kartGradients || (ctx.__kartGradients = Object.create(null));
    }
    var g = store[key];
    if (!g) {
      g = factory(ctx);
      store[key] = g;
    }
    return g;
  }

  /** 线性渐变（带缓存）：stops 为 [offset, color, offset, color, ...] 平铺数组 */
  function linearGradient(ctx, key, x0, y0, x1, y1, stops) {
    return cachedGradient(ctx, 'L|' + key, function (c) {
      var g = c.createLinearGradient(x0, y0, x1, y1);
      for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
      return g;
    });
  }

  /** 径向渐变（带缓存） */
  function radialGradient(ctx, key, cx, cy, r0, r1, stops) {
    return cachedGradient(ctx, 'R|' + key, function (c) {
      var g = c.createRadialGradient(cx, cy, r0, cx, cy, r1);
      for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
      return g;
    });
  }

  Kart.Draw = {
    roundRect: roundRect,
    uiScale: uiScale,
    shade: shade,
    cachedGradient: cachedGradient,
    linearGradient: linearGradient,
    radialGradient: radialGradient
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
