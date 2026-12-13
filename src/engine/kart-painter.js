/*!
 * engine/kart-painter.js — 车辆绘制（俯视角，纯 Canvas 2D）
 * ---------------------------------------------------------------------------
 * 车身在局部坐标系里绘制：+x 为车头方向，+y 为车身左侧。
 * 尺寸取自 config.physics.bodyLength / bodyWidth，颜色取自 config.render.kart。
 *
 * 视觉分层（从下到上）：
 *   阴影 → 尾焰 → 四轮 → 后保险杠 → 侧箱 → 底盘投影 → 主车体
 *   → 车头板 → 中线涂装 → 发动机 / 排气管 → 座舱 → 车手 → 高光
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var roundRect = Kart.Draw.roundRect;

  /** 单只轮胎：胎面 + 轮毂亮带 + 胎肩高光（俯视靠明暗分层） */
  function drawWheel(ctx, cx, cy, w, h, angle, colors) {
    var radius = Math.min(w, h) * 0.32;
    ctx.save();
    ctx.translate(cx, cy);
    if (angle) ctx.rotate(angle);

    // 胎面
    ctx.fillStyle = colors.wheel;
    roundRect(ctx, -w * 0.5, -h * 0.5, w, h, radius);
    ctx.fill();

    // 轮毂亮带：沿轮轴方向的浅色条，暗示金属轮毂
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = colors.rim;
    roundRect(ctx, -w * 0.22, -h * 0.26, w * 0.44, h * 0.52, h * 0.24);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 胎肩高光：黑色轮胎在深色路面上也能看清轮廓
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 0.05;
    roundRect(ctx, -w * 0.5 + 0.03, -h * 0.5 + 0.03, w - 0.06, h - 0.06, radius);
    ctx.stroke();

    ctx.restore();
  }

  /** 加速尾焰：外焰用主题色，内焰白热，左右各从一根排气管喷出 */
  function drawFlames(ctx, vehicle, hx, hy) {
    if (!(vehicle.boostTime > 0 || vehicle.nitroActive)) return;

    var phase = vehicle.nitroActive ? vehicle.nitro : vehicle.boostTime;
    var flicker = 0.78 + 0.22 * Math.sin(phase * 42);
    var flameLen = (vehicle.nitroActive ? 1.25 : 0.95) * flicker;
    var flameX = -hx * 0.98;

    for (var side = -1; side <= 1; side += 2) {
      var fy = side * hy * 0.30;

      // 外焰
      ctx.fillStyle = vehicle.nitroActive
        ? 'rgba(98,205,255,0.72)'
        : 'rgba(255,158,64,0.72)';
      ctx.beginPath();
      ctx.moveTo(flameX, fy - hy * 0.11);
      ctx.quadraticCurveTo(flameX - flameLen * 0.55, fy - hy * 0.06,
        flameX - flameLen, fy);
      ctx.quadraticCurveTo(flameX - flameLen * 0.55, fy + hy * 0.06,
        flameX, fy + hy * 0.11);
      ctx.closePath();
      ctx.fill();

      // 内焰（白热核心）
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      ctx.moveTo(flameX, fy - hy * 0.045);
      ctx.quadraticCurveTo(flameX - flameLen * 0.28, fy - hy * 0.02,
        flameX - flameLen * 0.50, fy);
      ctx.quadraticCurveTo(flameX - flameLen * 0.28, fy + hy * 0.02,
        flameX, fy + hy * 0.045);
      ctx.closePath();
      ctx.fill();
    }
  }

  var KartPainter = {
    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Object} vehicle Kart.Vehicle
     * @param {Object} config
     * @param {number} alpha 渲染插值系数
     * @param {{ghost?:boolean,ghostAlpha?:number}} [opts]
     */
    draw: function (ctx, vehicle, config, alpha, opts) {
      if (!vehicle) return;
      var ghostAlpha = opts && opts.ghost
        ? (opts.ghostAlpha === undefined ? 0.4 : opts.ghostAlpha)
        : 1;

      var p = config.physics;
      var base = config.render.kart;
      var palette = vehicle.palette || {};
      // AI 只覆盖车身配色，其余沿用默认
      var colors = {
        shadow: base.shadow,
        body: palette.body || base.body,
        bodyDark: palette.bodyDark || base.bodyDark,
        trim: palette.trim || base.trim,
        wheel: palette.wheel || base.wheel,
        rim: palette.rim || base.rim,
        helmet: palette.helmet || base.helmet,
        visor: palette.visor || base.visor,
        engine: palette.engine || base.engine,
        exhaust: palette.exhaust || base.exhaust
      };
      var state = vehicle.getRenderState(alpha);

      var length = p.bodyLength;
      var width = p.bodyWidth;
      var hx = length * 0.5;
      var hy = width * 0.5;
      var wheelW = length * 0.22;
      var wheelH = width * 0.27;
      var wheelY = hy - wheelH * 0.30;
      var frontX = hx * 0.76;
      var rearX = -hx * 0.76;
      // 前轮视觉转角（跟随角速度，纯表现）
      var wheelAngle = Math.max(-0.5, Math.min(0.5, vehicle.angularVelocity * 0.18));

      ctx.save();
      // 无敌时间：半透明闪烁（保留车身可见，不整帧消失）；幽灵整体半透明
      ctx.globalAlpha = ghostAlpha * ((vehicle.invincibleTime > 0 &&
        Math.floor(vehicle.invincibleTime * 14) % 2 === 0) ? 0.35 : 1);
      ctx.translate(state.x, state.y);
      ctx.rotate(state.angle);

      /* 投影 */
      ctx.fillStyle = colors.shadow;
      ctx.beginPath();
      ctx.ellipse(0.14, 0.20, hx * 1.04, hy * 1.02, 0, 0, Math.PI * 2);
      ctx.fill();

      /* 尾焰（先画，被车身压住根部） */
      drawFlames(ctx, vehicle, hx, hy);

      /* 四轮：先画，车体压住内侧边缘，形成"轮在车下"的层次 */
      drawWheel(ctx, frontX, -wheelY, wheelW, wheelH, -wheelAngle, colors);
      drawWheel(ctx, frontX, wheelY, wheelW, wheelH, -wheelAngle, colors);
      drawWheel(ctx, rearX, -wheelY, wheelW, wheelH, 0, colors);
      drawWheel(ctx, rearX, wheelY, wheelW, wheelH, 0, colors);

      /* 后保险杠：深色横杠 + 两侧亮色防撞端板 */
      ctx.fillStyle = colors.bodyDark;
      roundRect(ctx, -hx * 1.00, -hy * 0.74, hx * 0.22, hy * 1.48, 0.16);
      ctx.fill();
      ctx.fillStyle = colors.trim;
      roundRect(ctx, -hx * 0.985, -hy * 0.70, hx * 0.05, hy * 0.22, 0.04);
      ctx.fill();
      roundRect(ctx, -hx * 0.985, hy * 0.48, hx * 0.05, hy * 0.22, 0.04);
      ctx.fill();

      /* 侧箱：左右对称，前后卡在前后轮之间 */
      for (var side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.scale(1, side); // 统一按 +y 侧绘制，再镜像到另一侧
        ctx.fillStyle = colors.bodyDark;
        roundRect(ctx, -hx * 0.54, hy * 0.52, hx * 1.08, hy * 0.42, 0.18);
        ctx.fill();
        // 顶面高光
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        roundRect(ctx, -hx * 0.44, hy * 0.565, hx * 0.72, hy * 0.10, 0.05);
        ctx.fill();
        // 前部亮色贴条（侧箱号码牌）
        ctx.fillStyle = colors.trim;
        roundRect(ctx, hx * 0.34, hy * 0.615, hx * 0.14, hy * 0.18, 0.06);
        ctx.fill();
        ctx.restore();
      }

      /* 底盘投影：车体下垫一层暗色，让车身有"抬起"的立体感 */
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      roundRect(ctx, -hx * 0.90, -hy * 0.58, hx * 1.56, hy * 1.16, 0.34);
      ctx.fill();

      /* 主车体 */
      ctx.fillStyle = colors.body;
      roundRect(ctx, -hx * 0.86, -hy * 0.54, hx * 1.46, hy * 1.08, 0.30);
      ctx.fill();

      /* 车头板：前端收窄的浅色整流罩 */
      ctx.fillStyle = colors.trim;
      ctx.beginPath();
      ctx.moveTo(hx * 0.56, -hy * 0.50);
      ctx.quadraticCurveTo(hx * 0.92, -hy * 0.46, hx * 0.99, -hy * 0.18);
      ctx.quadraticCurveTo(hx * 1.02, 0, hx * 0.99, hy * 0.18);
      ctx.quadraticCurveTo(hx * 0.92, hy * 0.46, hx * 0.56, hy * 0.50);
      ctx.closePath();
      ctx.fill();

      /* 中线涂装：车身色细条从车头板一直延伸进座舱 */
      ctx.fillStyle = colors.body;
      roundRect(ctx, -hx * 0.30, -hy * 0.09, hx * 1.28, hy * 0.18, hy * 0.09);
      ctx.fill();

      /* 发动机：车尾深色块 + 散热鳍片 */
      ctx.fillStyle = colors.engine;
      roundRect(ctx, -hx * 0.86, -hy * 0.34, hx * 0.42, hy * 0.68, 0.12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      for (var fin = 0; fin < 3; fin++) {
        var fx = -hx * (0.80 - fin * 0.10);
        ctx.moveTo(fx, -hy * 0.26);
        ctx.lineTo(fx, hy * 0.26);
      }
      ctx.stroke();

      /* 排气管：深色管身 + 金属管口，尾焰从这里喷出 */
      ctx.fillStyle = colors.engine;
      roundRect(ctx, -hx * 0.98, -hy * 0.36, hx * 0.14, hy * 0.12, 0.05);
      ctx.fill();
      roundRect(ctx, -hx * 0.98, hy * 0.24, hx * 0.14, hy * 0.12, 0.05);
      ctx.fill();
      ctx.fillStyle = colors.exhaust;
      roundRect(ctx, -hx * 1.00, -hy * 0.36, hx * 0.05, hy * 0.12, 0.04);
      ctx.fill();
      roundRect(ctx, -hx * 1.00, hy * 0.24, hx * 0.05, hy * 0.12, 0.04);
      ctx.fill();

      /* 座舱：深色椭圆 + 内圈阴影，形成凹陷感 */
      ctx.fillStyle = colors.visor;
      ctx.beginPath();
      ctx.ellipse(-hx * 0.12, 0, hx * 0.40, hy * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(-hx * 0.15, 0, hx * 0.30, hy * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      /* 车手头盔：队色纵向条纹 + 朝前深色面罩 + 顶部高光 */
      var helmetX = -hx * 0.10;
      var helmetR = hy * 0.29;
      ctx.save();
      ctx.beginPath();
      ctx.arc(helmetX, 0, helmetR, 0, Math.PI * 2);
      ctx.clip();
      // 底色
      ctx.fillStyle = colors.helmet;
      ctx.fillRect(helmetX - helmetR, -helmetR, helmetR * 2, helmetR * 2);
      // 队色条纹（沿车头方向的纵向条）
      ctx.fillStyle = colors.body;
      ctx.fillRect(helmetX - helmetR, -helmetR * 0.30, helmetR * 2, helmetR * 0.60);
      // 面罩：前部深色月牙，比座舱更深，保证层次
      ctx.fillStyle = colors.wheel;
      ctx.beginPath();
      ctx.arc(helmetX, 0, helmetR, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.arc(helmetX, 0, helmetR * 0.44, Math.PI * 0.34, -Math.PI * 0.34, true);
      ctx.closePath();
      ctx.fill();
      // 面罩反光
      ctx.strokeStyle = 'rgba(255,255,255,0.30)';
      ctx.lineWidth = helmetR * 0.10;
      ctx.beginPath();
      ctx.arc(helmetX, 0, helmetR * 0.72, -Math.PI * 0.28, Math.PI * 0.28);
      ctx.stroke();
      ctx.restore();
      // 头顶高光
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(helmetX - helmetR * 0.30, -helmetR * 0.38, helmetR * 0.11, 0, Math.PI * 2);
      ctx.fill();

      /* 车身侧高光：统一的受光方向，弱化扁平感 */
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      roundRect(ctx, -hx * 0.80, -hy * 0.50, hx * 1.10, hy * 0.14, 0.07);
      ctx.fill();

      ctx.restore();
    }
  };

  Kart.KartPainter = KartPainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
