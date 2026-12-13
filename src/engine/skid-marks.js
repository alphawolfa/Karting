/*!
 * engine/skid-marks.js — 胎痕（环形缓冲 + 分档 alpha 批量绘制）
 * ---------------------------------------------------------------------------
 * 漂移时每步在左右后轮位置之间连一小段，按弧长而非时间采样，帧率无关。
 * 缓冲固定容量：超过上限覆盖最旧的一段，永不增长，低端机也不会掉帧。
 * 绘制时按剩余生命分成 4 档，每档一次 stroke，避免逐段设置样式。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function SkidMarks(config) {
    this.config = config;
    this.capacity = config.effects.skidMax;
    this.cursor = 0;
    this.marks = new Array(this.capacity);
    for (var i = 0; i < this.capacity; i++) {
      this.marks[i] = { life: 0, x1: 0, y1: 0, x2: 0, y2: 0 };
    }
  }

  SkidMarks.prototype.clear = function () {
    for (var i = 0; i < this.marks.length; i++) this.marks[i].life = 0;
    this.cursor = 0;
  };

  SkidMarks.prototype.update = function (dt) {
    var marks = this.marks;
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].life > 0) {
        marks[i].life -= dt;
        if (marks[i].life < 0) marks[i].life = 0;
      }
    }
  };

  /**
   * 每固定步长调用：漂移且横向滑移足够大时，在两只后轮下留痕
   * @param {Object} kart Kart.Vehicle
   */
  SkidMarks.prototype.track = function (kart) {
    var cfg = this.config;
    var effects = cfg.effects;
    var active = kart.drifting && kart.slip > effects.skidMinSlip && !kart.offTrack;

    var cos = Math.cos(kart.angle);
    var sin = Math.sin(kart.angle);
    var rear = -cfg.physics.bodyLength * 0.42;
    var side = cfg.physics.bodyWidth * 0.34;

    var lx = kart.x + cos * rear - sin * side;
    var ly = kart.y + sin * rear + cos * side;
    var rx = kart.x + cos * rear + sin * side;
    var ry = kart.y + sin * rear - cos * side;

    var prev = kart._skidPrev;
    if (!prev) {
      prev = kart._skidPrev = { lx: 0, ly: 0, rx: 0, ry: 0, valid: false };
    }

    if (active && prev.valid) {
      this._push(prev.lx, prev.ly, lx, ly);
      this._push(prev.rx, prev.ry, rx, ry);
    }

    prev.lx = lx;
    prev.ly = ly;
    prev.rx = rx;
    prev.ry = ry;
    prev.valid = active;
  };

  SkidMarks.prototype._push = function (x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    if (dx * dx + dy * dy < 0.0025) return; // 位移过小（<5cm）不记录

    var mark = this.marks[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;
    mark.x1 = x1;
    mark.y1 = y1;
    mark.x2 = x2;
    mark.y2 = y2;
    mark.life = this.config.effects.skidLife;
  };

  /** 世界坐标系下绘制（调用前需已应用相机变换） */
  SkidMarks.prototype.draw = function (ctx) {
    var effects = this.config.effects;
    var marks = this.marks;
    var buckets = 4;
    var life = effects.skidLife;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = effects.skidWidth;
    ctx.strokeStyle = '#14181c';

    for (var b = 0; b < buckets; b++) {
      var count = 0;
      ctx.beginPath();
      for (var i = 0; i < marks.length; i++) {
        var mark = marks[i];
        if (mark.life <= 0) continue;
        var bucket = Math.floor((mark.life / life) * buckets);
        if (bucket > buckets - 1) bucket = buckets - 1;
        if (bucket !== b) continue;
        ctx.moveTo(mark.x1, mark.y1);
        ctx.lineTo(mark.x2, mark.y2);
        count++;
      }
      if (count > 0) {
        ctx.globalAlpha = effects.skidAlpha * ((b + 1) / buckets);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  Kart.SkidMarks = SkidMarks;
})(typeof globalThis !== 'undefined' ? globalThis : this);
