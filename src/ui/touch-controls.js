/*!
 * ui/touch-controls.js — 移动端虚拟按键（屏幕空间）
 * ---------------------------------------------------------------------------
 * 几何来自 engine/control-layout.js，与输入命中判定共用同一份数据。
 * 布局：左转向 / 右转向 / 漂移（底部中央）/ 倒车（左上）/ 氮气（右上）/ 道具（漂移上方）
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';

  /** 持有道具时的按钮文字与配色 */
  var ITEM_LABELS = {
    mushroom: '加速', missile: '导弹', shield: '护盾', banana: '香蕉', nitroCan: '补气'
  };
  var ITEM_ACCENTS = {
    mushroom: { fill: 'rgba(120,220,140,0.34)', stroke: 'rgba(160,255,180,0.92)' },
    missile: { fill: 'rgba(255,150,90,0.34)', stroke: 'rgba(255,190,140,0.92)' },
    shield: { fill: 'rgba(110,190,255,0.34)', stroke: 'rgba(150,220,255,0.92)' },
    banana: { fill: 'rgba(255,210,80,0.34)', stroke: 'rgba(255,230,140,0.92)' },
    nitroCan: { fill: 'rgba(110,240,220,0.32)', stroke: 'rgba(150,255,235,0.92)' }
  };
  var EMPTY_ACCENT = {
    fill: 'rgba(190,180,255,0.28)',
    stroke: 'rgba(220,210,255,0.82)'
  };

  function drawSteerButton(ctx, x, y, radius, pressed, direction) {
    ctx.save();

    // 按下时轻微放大 + 提亮，给出即时反馈
    var scale = pressed ? 1.06 : 1;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = pressed ? 'rgba(233,245,238,0.22)' : 'rgba(8,16,13,0.34)';
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = pressed ? 'rgba(233,245,238,0.65)' : 'rgba(233,245,238,0.26)';
    ctx.stroke();

    // 方向箭头
    var r = radius * 0.34;
    ctx.beginPath();
    ctx.moveTo(direction * r * 0.9, 0);
    ctx.lineTo(-direction * r * 0.55, -r * 0.82);
    ctx.lineTo(-direction * r * 0.55, r * 0.82);
    ctx.closePath();
    ctx.fillStyle = pressed ? 'rgba(255,255,255,0.92)' : 'rgba(233,245,238,0.55)';
    ctx.fill();

    ctx.restore();
  }

  function drawDriftButton(ctx, x, y, radius, pressed) {
    ctx.save();
    var scale = pressed ? 1.06 : 1;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = pressed ? 'rgba(240,170,90,0.32)' : 'rgba(8,16,13,0.34)';
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = pressed ? 'rgba(245,190,120,0.85)' : 'rgba(233,245,238,0.26)';
    ctx.stroke();

    // 两条弧形漂移轨迹，比文字更直观
    ctx.strokeStyle = pressed ? 'rgba(255,236,210,0.95)' : 'rgba(233,245,238,0.55)';
    ctx.lineWidth = Math.max(2, radius * 0.09);
    ctx.lineCap = 'round';
    for (var i = -1; i <= 1; i += 2) {
      ctx.beginPath();
      ctx.arc(i * radius * 0.26, 0, radius * 0.42,
        Math.PI * 0.62, Math.PI * 1.38, i < 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  /** 倒车 / 氮气这类带文字的辅助键 */
  function drawTextButton(ctx, x, y, radius, pressed, label, accent, dimmed) {
    ctx.save();
    var scale = pressed ? 1.06 : 1;
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = pressed ? accent.fill : 'rgba(8,16,13,0.34)';
    ctx.fill();

    ctx.lineWidth = 2;
    ctx.strokeStyle = pressed
      ? accent.stroke
      : (dimmed ? 'rgba(233,245,238,0.14)' : 'rgba(233,245,238,0.26)');
    ctx.stroke();

    ctx.fillStyle = pressed
      ? 'rgba(255,255,255,0.95)'
      : (dimmed ? 'rgba(233,245,238,0.3)' : 'rgba(233,245,238,0.62)');
    ctx.font = '600 ' + Math.round(radius * 0.4) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);

    ctx.restore();
  }

  var TouchControls = {
    /**
     * @param {CanvasRenderingContext2D} ctx
     * @param {Object} scene RaceScene（取 input / player / config）
     * @param {{width:number,height:number}} info
     */
    draw: function (ctx, scene, info) {
      var config = scene.config;
      var input = scene.input;
      var player = scene.player;
      var layout = Kart.ControlLayout.compute(
        config, info.width, info.height,
        !!(scene.settings && scene.settings.leftHanded)
      );

      var reverseAccent = {
        fill: 'rgba(200,210,225,0.3)',
        stroke: 'rgba(220,230,245,0.85)'
      };
      var nitroAccent = {
        fill: 'rgba(90,200,250,0.32)',
        stroke: 'rgba(120,215,255,0.9)'
      };

      drawSteerButton(ctx, layout.left.x, layout.left.y, layout.steerRadius, input.left, -1);
      drawSteerButton(ctx, layout.right.x, layout.right.y, layout.steerRadius, input.right, 1);
      drawDriftButton(ctx, layout.drift.x, layout.drift.y, layout.driftRadius, input.drift);

      var nitroReady = player && player.nitro >= config.physics.nitro.minActivate;
      drawTextButton(ctx, layout.reverse.x, layout.reverse.y,
        layout.reverse.r, input.reverse, '倒车', reverseAccent, false);
      drawTextButton(ctx, layout.nitro.x, layout.nitro.y,
        layout.nitro.r, input.nitro, '氮气', nitroAccent, !nitroReady);

      // 道具键：拾取后显示道具名与配色，空手时淡化；右上角角标显示持有数量
      // 倒计时期间没有道具可拾取，且按钮会遮挡倒计时提示文字，先隐藏
      var countingDown = !!(scene.race && scene.race.isCountdown());
      if (!countingDown && scene.settings.items !== false && scene.mode !== 'time') {
        var held = player ? player.item : null;
        var heldCount = player
          ? (player.item ? 1 : 0) + (player.itemNext ? 1 : 0)
          : 0;
        var itemAccent = held ? ITEM_ACCENTS[held] : EMPTY_ACCENT;
        var itemLabel = held ? ITEM_LABELS[held] : '道具';
        drawTextButton(ctx, layout.item.x, layout.item.y, layout.item.r,
          input.item, itemLabel, itemAccent, !held);

        // 持有道具时外圈加一道细环，提示"可点击使用"
        if (held) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(layout.item.x, layout.item.y, layout.item.r + 4, 0, Math.PI * 2);
          ctx.strokeStyle = itemAccent.stroke;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();

          // 数量角标：1 = 当前格，2 = 还有一格备用
          var badgeR = Math.max(7, layout.item.r * 0.3);
          var badgeX = layout.item.x + layout.item.r * 0.76;
          var badgeY = layout.item.y - layout.item.r * 0.76;

          ctx.save();
          ctx.beginPath();
          ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(6,14,11,0.92)';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = itemAccent.stroke;
          ctx.stroke();
          ctx.fillStyle = '#f2f7f4';
          ctx.font = '700 ' + Math.round(badgeR * 1.15) + 'px ' + FONT;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(heldCount), badgeX, badgeY + 0.5);
          ctx.restore();
        }
      }

      // 氮气槽：沿按钮外圈画进度弧，槽满为一整圈
      if (player) {
        var ratio = Math.max(0, Math.min(1, player.nitro));
        ctx.save();
        ctx.beginPath();
        ctx.arc(layout.nitro.x, layout.nitro.y, layout.nitro.r + 5,
          -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
        ctx.strokeStyle = player.nitroActive ? '#9ee8ff' : '#4fb8e0';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }

      // 漂移加速剩余量：沿漂移键外圈画一段进度弧，颜色对应蓄力等级
      if (player && player.boostTime > 0) {
        var boostRatio = Math.min(1,
          player.boostTime / config.physics.drift.maxBoostDuration);
        var sparkColors = config.render.effects.driftSpark;
        var arcColor = player.lastBoostTier > 0
          ? sparkColors[player.lastBoostTier - 1]
          : '#7be0a8';
        ctx.save();
        ctx.beginPath();
        ctx.arc(layout.drift.x, layout.drift.y, layout.driftRadius + 5,
          -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * boostRatio);
        ctx.strokeStyle = arcColor;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  Kart.TouchControls = TouchControls;
})(typeof globalThis !== 'undefined' ? globalThis : this);
