/*!
 * engine/particles.js — 轻量粒子池（漂移火花 / 出界扬尘 / 碰撞迸溅）
 * ---------------------------------------------------------------------------
 * 固定容量对象池：超出上限覆盖最旧的一个，运行期零数组增长、零对象分配。
 * 纯逻辑 + 世界坐标绘制，不接触任何宿主 API；数值全部来自 config.effects.particles。
 *
 * 粒子类型：
 *   spark — 短线段，沿速度方向拉长（火花 / 迸溅）
 *   dust  — 圆点，随寿命扩散变大（扬尘）
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function Particles(config) {
    this.config = config;
    this.capacity = Math.max(1, config.effects.particles.max);
    this.cursor = 0;
    this.items = new Array(this.capacity);
    for (var i = 0; i < this.capacity; i++) {
      this.items[i] = {
        life: 0, maxLife: 1,
        x: 0, y: 0, vx: 0, vy: 0,
        size: 0.1, drag: 0, kind: 'spark', color: '#fff'
      };
    }
  }

  Particles.prototype.clear = function () {
    for (var i = 0; i < this.items.length; i++) this.items[i].life = 0;
    this.cursor = 0;
  };

  /**
   * 发射一个粒子（覆盖最旧槽位）
   * @param {{x:number,y:number,vx:number,vy:number,life:number,
   *          size:number,kind?:string,color:string,drag?:number}} p
   */
  Particles.prototype.emit = function (p) {
    var item = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;

    item.x = p.x;
    item.y = p.y;
    item.vx = p.vx;
    item.vy = p.vy;
    item.life = p.life;
    item.maxLife = p.life;
    item.size = p.size;
    item.drag = p.drag || 0;
    item.kind = p.kind || 'spark';
    item.color = p.color;
  };

  Particles.prototype.update = function (dt) {
    var items = this.items;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.life <= 0) continue;

      item.life -= dt;
      if (item.life <= 0) {
        item.life = 0;
        continue;
      }

      // 速度指数衰减 + 位置积分（与物理层一致的固定步长语义）
      var damp = Math.exp(-item.drag * dt);
      item.vx *= damp;
      item.vy *= damp;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
    }
  };

  /** 世界坐标系下绘制（调用前需已应用相机变换） */
  Particles.prototype.draw = function (ctx) {
    var items = this.items;
    if (items.length === 0) return;

    ctx.save();
    ctx.lineCap = 'round';

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (item.life <= 0) continue;
      var t = item.life / item.maxLife;

      if (item.kind === 'dust') {
        ctx.globalAlpha = t * 0.5;
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.size * (1.6 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = t;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.size;
        ctx.beginPath();
        ctx.moveTo(item.x, item.y);
        ctx.lineTo(item.x - item.vx * 0.035, item.y - item.vy * 0.035);
        ctx.stroke();
      }
    }

    ctx.restore();
  };

  Kart.Particles = Particles;
})(typeof globalThis !== 'undefined' ? globalThis : this);
