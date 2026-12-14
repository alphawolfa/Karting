/*!
 * engine/kart-painter.js — 车辆绘制（俯视角，纯 Canvas 2D）
 * ---------------------------------------------------------------------------
 * 车身在局部坐标系里绘制：+x 为车头方向，+y 为车身左侧。
 * 尺寸取自 config.physics.bodyLength / bodyWidth，颜色取自 config.render.kart。
 *
 * 立体感来源（统一光照：左上前方受光，右下后方背光）：
 *   1) 地面柔影 + 逐层叠压：轮胎 → 保险杠 → 侧箱 → 底盘 → 车体 → 整流罩 → 座舱
 *   2) 每层都用同方向的线性渐变（上亮下暗 / 前亮后暗）模拟弧面
 *   3) 车身高光带 + 轮廓强调边（上缘白、下缘暗）钩出车体厚度
 *   4) 氮气 / 加速：车底气晕 + 金属排气口发亮 + 三层尾焰
 * 渐变按调色板缓存（见 draw-utils.cachedGradient），逐帧不新建渐变对象。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var Draw = Kart.Draw;
  var roundRect = Draw.roundRect;
  var shade = Draw.shade;
  var linear = Draw.linearGradient;
  var radial = Draw.radialGradient;

  /* ---------------- 颜色派生（按调色板缓存） ---------------- */

  var toneCache = Object.create(null);

  function tonesFor(c) {
    var key = [c.body, c.bodyDark, c.trim, c.wheel, c.rim,
      c.helmet, c.visor, c.engine, c.exhaust].join('|');
    var t = toneCache[key];
    if (t) return t;

    t = {
      key: key,
      bodyHi: shade(c.body, 0.46),
      bodyLight: shade(c.body, 0.20),
      body: c.body,
      bodyShade: shade(c.body, -0.24),
      trimHi: shade(c.trim, 0.55),
      trim: c.trim,
      trimShade: shade(c.trim, -0.24),
      darkHi: shade(c.bodyDark, 0.24),
      dark: c.bodyDark,
      darkDeep: shade(c.bodyDark, -0.36),
      tireHi: shade(c.wheel, 0.40),
      tire: c.wheel,
      tireDeep: shade(c.wheel, -0.45),
      rimHi: shade(c.rim, 0.60),
      rim: c.rim,
      rimDeep: shade(c.rim, -0.40),
      metalHi: shade(c.exhaust, 0.65),
      metal: c.exhaust,
      metalDeep: shade(c.exhaust, -0.55),
      visorHi: shade(c.visor, 0.55),
      visor: c.visor,
      visorDeep: shade(c.visor, -0.40),
      helmetHi: shade(c.helmet, 0.45),
      helmet: c.helmet,
      helmetDeep: shade(c.helmet, -0.32),
      engineHi: shade(c.engine, 0.34),
      engine: c.engine,
      engineDeep: shade(c.engine, -0.38)
    };
    toneCache[key] = t;
    return t;
  }

  /* ---------------- 部件 ---------------- */

  /** 单只轮胎：落地影 + 弧面渐变胎面 + 胎肩高光 + 胎纹 + 金属轮毂盘 */
  function drawWheel(ctx, cx, cy, w, h, angle, t) {
    var r = Math.min(w, h) * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    if (angle) ctx.rotate(angle);

    // 落地影：轮胎与路面分离
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    roundRect(ctx, -w * 0.5 + w * 0.04, -h * 0.5 + h * 0.08, w, h, r);
    ctx.fill();

    // 胎面：上亮下暗，形成圆柱弧面
    ctx.fillStyle = linear(ctx, 'tire|' + t.key, 0, -h * 0.5, 0, h * 0.5,
      [0, t.tireHi, 0.40, t.tire, 1, t.tireDeep]);
    roundRect(ctx, -w * 0.5, -h * 0.5, w, h, r);
    ctx.fill();

    // 胎肩高光
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = Math.max(0.03, h * 0.07);
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.40);
    ctx.quadraticCurveTo(0, -h * 0.54, w * 0.32, -h * 0.40);
    ctx.stroke();

    // 胎纹
    ctx.strokeStyle = 'rgba(0,0,0,0.30)';
    ctx.lineWidth = Math.max(0.025, h * 0.05);
    ctx.beginPath();
    for (var i = -1; i <= 1; i++) {
      ctx.moveTo(i * w * 0.23, -h * 0.38);
      ctx.lineTo(i * w * 0.23, h * 0.38);
    }
    ctx.stroke();

    // 轮毂盘面：金属径向渐变（左上受光）
    ctx.fillStyle = radial(ctx, 'rim|' + t.key,
      -w * 0.05, -h * 0.09, h * 0.02, h * 0.42,
      [0, t.rimHi, 0.55, t.rim, 1, t.rimDeep]);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.19, h * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();

    // 中心螺栓高光
    ctx.fillStyle = 'rgba(255,255,255,0.60)';
    ctx.beginPath();
    ctx.arc(-w * 0.05, -h * 0.09, Math.max(0.025, h * 0.055), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /** 加速尾焰：外焰 / 内焰 / 白热核心三层，根部带光晕 */
  function drawFlames(ctx, vehicle, hx, hy) {
    if (!(vehicle.boostTime > 0 || vehicle.nitroActive)) return;

    var nitro = vehicle.nitroActive;
    var phase = nitro ? vehicle.nitro : vehicle.boostTime;
    var pulse = 0.82 + 0.18 * Math.sin(phase * 46);
    var lenScale = nitro ? 1.55 : 1.0;
    var x0 = -hx * 0.96;
    var outer = nitro ? 'rgba(96,200,255,0.55)' : 'rgba(255,140,50,0.55)';
    var mid = nitro ? 'rgba(180,240,255,0.90)' : 'rgba(255,200,96,0.92)';
    var core = 'rgba(255,255,255,0.95)';

    for (var side = -1; side <= 1; side += 2) {
      var fy = side * hy * 0.30;
      var len = hy * 0.95 * lenScale * pulse *
        (0.92 + 0.08 * Math.sin(phase * 37 + side));

      // 根部光晕（叠加混合，让尾焰“发光”）
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = nitro ? 'rgba(80,180,255,0.16)' : 'rgba(255,120,30,0.16)';
      ctx.beginPath();
      ctx.ellipse(x0 - len * 0.42, fy, len * 0.85, hy * 0.30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 外焰
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.moveTo(x0, fy - hy * 0.12);
      ctx.quadraticCurveTo(x0 - len * 0.50, fy - hy * 0.07, x0 - len, fy);
      ctx.quadraticCurveTo(x0 - len * 0.50, fy + hy * 0.07, x0, fy + hy * 0.12);
      ctx.closePath();
      ctx.fill();

      // 内焰
      ctx.fillStyle = mid;
      ctx.beginPath();
      ctx.moveTo(x0, fy - hy * 0.07);
      ctx.quadraticCurveTo(x0 - len * 0.34, fy - hy * 0.04, x0 - len * 0.66, fy);
      ctx.quadraticCurveTo(x0 - len * 0.34, fy + hy * 0.04, x0, fy + hy * 0.07);
      ctx.closePath();
      ctx.fill();

      // 白热核心
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.moveTo(x0, fy - hy * 0.035);
      ctx.quadraticCurveTo(x0 - len * 0.20, fy - hy * 0.02, x0 - len * 0.40, fy);
      ctx.quadraticCurveTo(x0 - len * 0.20, fy + hy * 0.02, x0, fy + hy * 0.035);
      ctx.closePath();
      ctx.fill();
    }
  }

  /** 车底气晕：氮气冷光 / 加速暖光，呼吸式脉动 */
  function drawUnderglow(ctx, vehicle, hx, hy) {
    var nitro = vehicle.nitroActive;
    var boost = vehicle.boostTime > 0;
    if (!nitro && !boost) return;

    var phase = nitro ? vehicle.nitro : vehicle.boostTime;
    var pulse = 0.68 + 0.32 * Math.sin(phase * 16);
    var rgb = nitro ? '110,215,255' : '255,172,80';

    ctx.save();
    ctx.globalAlpha *= pulse;
    ctx.scale(1, (hy * 1.55) / (hx * 1.45));
    ctx.fillStyle = radial(ctx, 'glow:' + (nitro ? 'n' : 'b'), 0, 0, 0, hx * 1.45,
      [0, 'rgba(' + rgb + ',0.42)',
        0.5, 'rgba(' + rgb + ',0.20)',
        1, 'rgba(' + rgb + ',0)']);
    ctx.beginPath();
    ctx.arc(0, 0, hx * 1.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 侧箱：立体基座 + 顶面渐变 + 号码牌 + 散热格栅 + 高光边 */
  function drawSidePod(ctx, side, hx, hy, t) {
    ctx.save();
    ctx.scale(1, side);

    // 基座：比顶面外扩一圈的暗色，形成侧箱厚度
    ctx.fillStyle = linear(ctx, 'podBase|' + t.key, 0, hy * 0.48, 0, hy * 0.98,
      [0, t.darkDeep, 1, 'rgba(0,0,0,0.55)']);
    roundRect(ctx, -hx * 0.55, hy * 0.50, hx * 1.10, hy * 0.46, 0.20);
    ctx.fill();

    // 顶面
    ctx.fillStyle = linear(ctx, 'pod|' + t.key, 0, hy * 0.52, 0, hy * 0.94,
      [0, t.darkHi, 0.45, t.dark, 1, t.darkDeep]);
    roundRect(ctx, -hx * 0.54, hy * 0.52, hx * 1.08, hy * 0.42, 0.18);
    ctx.fill();

    // 顶面高光带
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, -hx * 0.44, hy * 0.565, hx * 0.74, hy * 0.09, 0.045);
    ctx.fill();

    // 前部队色号码牌
    ctx.fillStyle = linear(ctx, 'podTrim|' + t.key, hx * 0.48, 0, hx * 0.30, 0,
      [0, t.trimHi, 1, t.trimShade]);
    roundRect(ctx, hx * 0.34, hy * 0.615, hx * 0.16, hy * 0.18, 0.06);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 0.025;
    roundRect(ctx, hx * 0.34, hy * 0.615, hx * 0.16, hy * 0.18, 0.06);
    ctx.stroke();

    // 散热格栅
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    for (var i = 0; i < 3; i++) {
      var gx = -hx * (0.36 - i * 0.10);
      ctx.moveTo(gx, hy * 0.60);
      ctx.lineTo(gx, hy * 0.86);
    }
    ctx.stroke();

    // 外壳描边：上缘亮、下缘暗
    ctx.strokeStyle = linear(ctx, 'podEdge|' + t.key, 0, hy * 0.52, 0, hy * 0.94,
      [0, 'rgba(255,255,255,0.35)',
        0.6, 'rgba(255,255,255,0.05)',
        1, 'rgba(0,0,0,0.50)']);
    ctx.lineWidth = 0.05;
    roundRect(ctx, -hx * 0.54, hy * 0.52, hx * 1.08, hy * 0.42, 0.18);
    ctx.stroke();

    ctx.restore();
  }

  /** 排气管：金属管身 + 管口（氮气时管口发亮） */
  function drawExhaust(ctx, hx, hy, t, hot) {
    for (var side = -1; side <= 1; side += 2) {
      var y = side > 0 ? hy * 0.24 : -hy * 0.36;

      ctx.fillStyle = linear(ctx, 'pipe|' + t.key, 0, y, 0, y + hy * 0.12,
        [0, t.metalHi, 0.5, t.metal, 1, t.metalDeep]);
      roundRect(ctx, -hx * 0.98, y, hx * 0.16, hy * 0.12, 0.05);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.30)';
      ctx.lineWidth = 0.025;
      roundRect(ctx, -hx * 0.98, y, hx * 0.16, hy * 0.12, 0.05);
      ctx.stroke();

      // 管口：加速时呈白热
      ctx.fillStyle = hot ? '#c8f2ff' : t.tireDeep;
      roundRect(ctx, -hx * 1.00, y + hy * 0.015, hx * 0.055, hy * 0.09, 0.035);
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
      var t = tonesFor(colors);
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
      var hot = vehicle.boostTime > 0 || vehicle.nitroActive;

      ctx.save();
      // 无敌时间：半透明闪烁（保留车身可见，不整帧消失）；幽灵整体半透明
      ctx.globalAlpha = ghostAlpha * ((vehicle.invincibleTime > 0 &&
        Math.floor(vehicle.invincibleTime * 14) % 2 === 0) ? 0.35 : 1);
      ctx.translate(state.x, state.y);
      ctx.rotate(state.angle);

      /* 1) 地面柔影：向背光侧偏移，边缘渐隐 */
      ctx.save();
      ctx.translate(hx * 0.10, hy * 0.24);
      ctx.scale(1, 0.92);
      ctx.fillStyle = radial(ctx, 'shadow|' + colors.shadow,
        0, 0, hx * 0.15, hx * 1.20,
        [0, colors.shadow,
          0.55, 'rgba(0,0,0,0.15)',
          1, 'rgba(0,0,0,0)']);
      ctx.beginPath();
      ctx.arc(0, 0, hx * 1.20, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      /* 2) 氮气 / 加速：车底气晕 */
      drawUnderglow(ctx, vehicle, hx, hy);

      /* 3) 尾焰（先画，被车身压住根部） */
      drawFlames(ctx, vehicle, hx, hy);

      /* 4) 四轮：先画，车体压住内侧边缘，形成"轮在车下"的层次 */
      drawWheel(ctx, frontX, -wheelY, wheelW, wheelH, -wheelAngle, t);
      drawWheel(ctx, frontX, wheelY, wheelW, wheelH, -wheelAngle, t);
      drawWheel(ctx, rearX, -wheelY, wheelW, wheelH, 0, t);
      drawWheel(ctx, rearX, wheelY, wheelW, wheelH, 0, t);

      /* 5) 后保险杠：渐变横杠 + 两侧亮色防撞端板 */
      ctx.fillStyle = linear(ctx, 'rearBar|' + t.key, 0, -hy * 0.74, 0, hy * 0.74,
        [0, t.darkHi, 0.45, t.dark, 1, t.darkDeep]);
      roundRect(ctx, -hx * 1.00, -hy * 0.74, hx * 0.22, hy * 1.48, 0.16);
      ctx.fill();
      ctx.fillStyle = t.trim;
      roundRect(ctx, -hx * 0.985, -hy * 0.70, hx * 0.05, hy * 0.22, 0.04);
      ctx.fill();
      roundRect(ctx, -hx * 0.985, hy * 0.48, hx * 0.05, hy * 0.22, 0.04);
      ctx.fill();

      /* 6) 侧箱：左右对称，带厚度与格栅 */
      drawSidePod(ctx, -1, hx, hy, t);
      drawSidePod(ctx, 1, hx, hy, t);

      /* 7) 前保险杠：横贯车头的防撞杆（中段被整流罩压住） */
      ctx.fillStyle = linear(ctx, 'frontBar|' + t.key, 0, -hy * 0.62, 0, hy * 0.62,
        [0, t.darkHi, 0.5, t.dark, 1, t.darkDeep]);
      roundRect(ctx, hx * 0.90, -hy * 0.62, hx * 0.13, hy * 1.24, 0.10);
      ctx.fill();

      /* 8) 底盘投影 + 主车体（宽向渐变：上亮下暗） */
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      roundRect(ctx, -hx * 0.90, -hy * 0.58, hx * 1.56, hy * 1.16, 0.34);
      ctx.fill();

      ctx.fillStyle = linear(ctx, 'body|' + t.key, 0, -hy * 0.54, 0, hy * 0.54,
        [0, t.bodyHi, 0.24, t.bodyLight, 0.60, t.body, 1, t.bodyShade]);
      roundRect(ctx, -hx * 0.86, -hy * 0.54, hx * 1.46, hy * 1.08, 0.30);
      ctx.fill();

      // 顶面高光：模拟弧面反光，越靠上缘越亮
      ctx.save();
      roundRect(ctx, -hx * 0.86, -hy * 0.54, hx * 1.46, hy * 1.08, 0.30);
      ctx.clip();
      ctx.fillStyle = linear(ctx, 'bodySpec|' + t.key, 0, -hy * 0.54, 0, -hy * 0.04,
        [0, 'rgba(255,255,255,0.34)', 1, 'rgba(255,255,255,0)']);
      ctx.fillRect(-hx, -hy, hx * 2, hy * 2);
      ctx.restore();

      // 轮廓强调边：上缘白 / 下缘暗，钩出车体厚度
      ctx.strokeStyle = linear(ctx, 'bodyEdge|' + t.key, 0, -hy * 0.54, 0, hy * 0.54,
        [0, 'rgba(255,255,255,0.55)',
          0.55, 'rgba(255,255,255,0.06)',
          1, 'rgba(0,0,0,0.42)']);
      ctx.lineWidth = 0.055;
      roundRect(ctx, -hx * 0.86, -hy * 0.54, hx * 1.46, hy * 1.08, 0.30);
      ctx.stroke();

      /* 9) 车头整流罩：前端受光的浅色罩体 */
      ctx.beginPath();
      ctx.moveTo(hx * 0.56, -hy * 0.50);
      ctx.quadraticCurveTo(hx * 0.92, -hy * 0.46, hx * 0.99, -hy * 0.18);
      ctx.quadraticCurveTo(hx * 1.02, 0, hx * 0.99, hy * 0.18);
      ctx.quadraticCurveTo(hx * 0.92, hy * 0.46, hx * 0.56, hy * 0.50);
      ctx.closePath();
      ctx.fillStyle = linear(ctx, 'nose|' + t.key, hx * 1.02, 0, hx * 0.52, 0,
        [0, t.trimHi, 0.55, t.trim, 1, t.trimShade]);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.045;
      ctx.stroke();

      // 车头受光缝
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(hx * 0.62, -hy * 0.40);
      ctx.quadraticCurveTo(hx * 0.90, -hy * 0.34, hx * 0.955, -hy * 0.10);
      ctx.stroke();

      /* 10) 中央脊线涂装：抬起的脊面单独受光；前端收窄的拉花延伸进整流罩 */
      ctx.fillStyle = linear(ctx, 'ridge|' + t.key, 0, -hy * 0.10, 0, hy * 0.10,
        [0, t.bodyHi, 0.45, t.bodyLight, 1, t.bodyShade]);
      roundRect(ctx, -hx * 0.30, -hy * 0.10, hx * 0.88, hy * 0.20, hy * 0.10);
      ctx.fill();

      // 整流罩拉花：从脊线前端一路收窄到车头
      ctx.beginPath();
      ctx.moveTo(hx * 0.58, -hy * 0.115);
      ctx.quadraticCurveTo(hx * 0.86, -hy * 0.095, hx * 0.985, -hy * 0.022);
      ctx.lineTo(hx * 0.985, hy * 0.022);
      ctx.quadraticCurveTo(hx * 0.86, hy * 0.095, hx * 0.58, hy * 0.115);
      ctx.closePath();
      ctx.fillStyle = linear(ctx, 'noseStripe|' + t.key,
        hx * 0.58, 0, hx * 1.0, 0,
        [0, t.body, 1, t.bodyLight]);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(-hx * 0.22, -hy * 0.155);
      ctx.lineTo(hx * 0.54, -hy * 0.155);
      ctx.moveTo(-hx * 0.22, hy * 0.155);
      ctx.lineTo(hx * 0.54, hy * 0.155);
      ctx.stroke();

      /* 11) 发动机：车尾深色块 + 散热鳍片 */
      ctx.fillStyle = linear(ctx, 'engine|' + t.key, 0, -hy * 0.36, 0, hy * 0.36,
        [0, t.engineHi, 0.45, t.engine, 1, t.engineDeep]);
      roundRect(ctx, -hx * 0.86, -hy * 0.36, hx * 0.44, hy * 0.72, 0.13);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.28)';
      ctx.lineWidth = 0.03;
      roundRect(ctx, -hx * 0.86, -hy * 0.36, hx * 0.44, hy * 0.72, 0.13);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      for (var fin = 0; fin < 3; fin++) {
        var fx = -hx * (0.80 - fin * 0.10);
        ctx.moveTo(fx, -hy * 0.28);
        ctx.lineTo(fx, hy * 0.28);
      }
      ctx.stroke();

      /* 12) 排气管 */
      drawExhaust(ctx, hx, hy, t, hot);

      /* 13) 座舱：凹陷暗面 + 玻璃反光 + 上缘受光边 */
      ctx.save();
      ctx.translate(-hx * 0.12, 0);
      ctx.scale(1, (hy * 0.46) / (hx * 0.40));
      ctx.fillStyle = radial(ctx, 'cockpit|' + t.key, 0, 0, hx * 0.03, hx * 0.42,
        [0, t.visorDeep, 0.55, t.visor, 1, t.visorDeep]);
      ctx.beginPath();
      ctx.arc(0, 0, hx * 0.40, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(-hx * 0.12, 0, hx * 0.40, hy * 0.46, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = linear(ctx, 'cockpitGloss|' + t.key,
        -hx * 0.12, -hy * 0.46, -hx * 0.12, hy * 0.10,
        [0, 'rgba(255,255,255,0.22)', 1, 'rgba(255,255,255,0)']);
      ctx.fillRect(-hx * 0.60, -hy * 0.50, hx * 1.00, hy * 1.00);
      ctx.restore();

      ctx.strokeStyle = linear(ctx, 'cockpitRim|' + t.key, 0, -hy * 0.46, 0, hy * 0.46,
        [0, 'rgba(255,255,255,0.42)',
          0.5, 'rgba(255,255,255,0.06)',
          1, 'rgba(0,0,0,0.35)']);
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.ellipse(-hx * 0.12, 0, hx * 0.40, hy * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();

      /* 14) 车手头盔：球面渐变 + 队色条纹 + 深色面罩与反光 */
      var helmetX = -hx * 0.10;
      var helmetR = hy * 0.29;
      ctx.save();
      ctx.beginPath();
      ctx.arc(helmetX, 0, helmetR, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, 'helmet|' + t.key,
        helmetX - helmetR * 0.35, -helmetR * 0.40, helmetR * 0.08, helmetR * 1.45,
        [0, t.helmetHi, 0.55, t.helmet, 1, t.helmetDeep]);
      ctx.fill();
      ctx.clip();

      // 队色条纹（沿车头方向的纵向条）
      ctx.fillStyle = linear(ctx, 'helmetStripe|' + t.key,
        0, -helmetR * 0.30, 0, helmetR * 0.30,
        [0, t.bodyLight, 1, t.bodyShade]);
      ctx.fillRect(helmetX - helmetR, -helmetR * 0.30, helmetR * 2, helmetR * 0.60);

      // 面罩：前部深色月牙
      ctx.fillStyle = linear(ctx, 'helmetVisor|' + t.key,
        helmetX, -helmetR * 0.36, helmetX, helmetR * 0.36,
        [0, t.visorHi, 0.5, t.visor, 1, t.visorDeep]);
      ctx.beginPath();
      ctx.arc(helmetX, 0, helmetR, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.arc(helmetX, 0, helmetR * 0.44, Math.PI * 0.34, -Math.PI * 0.34, true);
      ctx.closePath();
      ctx.fill();

      // 面罩反光
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = helmetR * 0.10;
      ctx.beginPath();
      ctx.arc(helmetX, 0, helmetR * 0.72, -Math.PI * 0.28, Math.PI * 0.28);
      ctx.stroke();
      ctx.restore();

      // 头顶高光
      ctx.fillStyle = 'rgba(255,255,255,0.60)';
      ctx.beginPath();
      ctx.arc(helmetX - helmetR * 0.32, -helmetR * 0.40,
        Math.max(0.03, helmetR * 0.12), 0, Math.PI * 2);
      ctx.fill();

      /* 15) 氮气流光：车身两侧冷光带（仅氮气冲刺时出现） */
      if (vehicle.nitroActive) {
        ctx.strokeStyle = 'rgba(150,235,255,0.60)';
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.moveTo(-hx * 0.78, -hy * 0.515);
        ctx.lineTo(hx * 0.52, -hy * 0.515);
        ctx.moveTo(-hx * 0.78, hy * 0.515);
        ctx.lineTo(hx * 0.52, hy * 0.515);
        ctx.stroke();
      }

      ctx.restore();
    }
  };

  Kart.KartPainter = KartPainter;
})(typeof globalThis !== 'undefined' ? globalThis : this);
