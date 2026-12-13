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

  Kart.Draw = {
    roundRect: roundRect,
    uiScale: uiScale
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
