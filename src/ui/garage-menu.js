/*!
 * ui/garage-menu.js — 车库面板（覆盖层）
 * ---------------------------------------------------------------------------
 * 展示 config.garage.karts 中的全部车辆：名称 / 定位 / 四项属性条 / 解锁状态。
 * 卡片布局同时供绘制与命中判定使用，避免"看到的"和"点到的不一致"。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});
  var FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
  var Draw = Kart.Draw;
  var roundRect = Draw.roundRect;
  var shade = Draw.shade;
  var linearGradient = Draw.linearGradient;
  var radialGradient = Draw.radialGradient;

  var STAT_ROWS = [
    { key: 'speed', label: '极速', color: '#7be0a8' },
    { key: 'accel', label: '加速', color: '#ffd166' },
    { key: 'grip', label: '抓地', color: '#9fe8ff' },
    { key: 'nitro', label: '氮气', color: '#c9a2ff' }
  ];

  function layout(info) {
    var scale = Kart.Draw.uiScale(info);
    var list = Kart.Garage.list;
    var count = Math.max(1, list.length);
    var margin = Math.round(16 * scale);
    var gap = Math.round(12 * scale);
    var titleY = Math.round(22 * scale);
    var closeW = Math.round(120 * scale);
    var closeH = Math.round(32 * scale);
    var closeY = info.height - margin - closeH;
    var hintY = closeY - Math.round(14 * scale);
    var cardsTop = titleY + Math.round(34 * scale);
    var availW = info.width - margin * 2;
    var availH = hintY - Math.round(16 * scale) - cardsTop;

    // 列数：优先一行放下全部车辆；窄屏退化为 2 列 / 1 列
    var cols = Math.min(count, 4);
    var minCardW = Math.round(104 * scale);
    var cardW = Math.floor((availW - gap * (cols - 1)) / cols);
    if (cardW < minCardW && cols > 2) {
      cols = 2;
      cardW = Math.floor((availW - gap * (cols - 1)) / cols);
    }
    if (cardW < minCardW) {
      cols = 1;
      cardW = availW;
    }

    var rows = Math.ceil(count / cols);
    var cardH = Math.floor((availH - gap * (rows - 1)) / rows);
    cardH = Math.max(Math.round(72 * scale),
      Math.min(Math.round(210 * scale), cardH));

    var totalH = cardH * rows + gap * (rows - 1);
    var startY = cardsTop + Math.max(0, Math.floor((availH - totalH) * 0.5));

    var cards = [];
    for (var i = 0; i < list.length; i++) {
      var row = Math.floor(i / cols);
      var col = i % cols;
      var inRow = Math.min(cols, list.length - row * cols);
      var rowW = cardW * inRow + gap * (inRow - 1);
      var rowX = Math.round((info.width - rowW) * 0.5);
      cards.push({
        def: list[i],
        index: i,
        x: rowX + col * (cardW + gap),
        y: startY + row * (cardH + gap),
        w: cardW,
        h: cardH
      });
    }

    // 内容底板：盖住背后的 HUD / 倒计时，避免标题与「准备」等文字叠在一起
    var panelX = Math.max(Math.round(8 * scale), margin - Math.round(10 * scale));
    var panelTop = Math.max(Math.round(8 * scale), titleY - Math.round(16 * scale));
    var panelBottom = closeY + closeH + Math.round(14 * scale);

    return {
      scale: scale,
      titleY: titleY,
      cards: cards,
      hintY: hintY,
      panel: {
        x: panelX,
        y: panelTop,
        w: info.width - panelX * 2,
        h: Math.min(info.height - panelTop - Math.round(6 * scale),
          panelBottom - panelTop)
      },
      close: {
        x: Math.round((info.width - closeW) * 0.5),
        y: closeY,
        w: closeW,
        h: closeH
      }
    };
  }

  function statRatio(value) {
    // 属性倍率集中在 0.90~1.10 附近：映射到 0.08~1 的可见长度
    var ratio = (value - 0.90) / 0.20;
    return Math.max(0.08, Math.min(1, ratio));
  }

  function drawLock(ctx, cx, cy, size) {
    ctx.save();
    ctx.strokeStyle = 'rgba(233,245,238,0.42)';
    ctx.lineWidth = size * 0.11;
    ctx.beginPath();
    ctx.arc(cx, cy - size * 0.10, size * 0.26, Math.PI, 0);
    ctx.stroke();

    ctx.fillStyle = 'rgba(233,245,238,0.38)';
    roundRect(ctx, cx - size * 0.36, cy - size * 0.04,
      size * 0.72, size * 0.50, size * 0.10);
    ctx.fill();
    ctx.restore();
  }

  /**
   * 卡片顶部的俯视小车预览：与比赛内车辆共用配色与受光方向
   * （左上受光：上亮下暗 / 车头亮），保持迷你但立体。
   */
  function drawKartPreview(ctx, cx, cy, w, palette) {
    var h = w * 0.50;
    var wheelW = w * 0.20;
    var wheelH = h * 0.24;
    var wheelX = w * 0.31;
    var wheelY = h * 0.40;

    var body = palette.body;
    var bodyDark = palette.bodyDark;
    var trim = palette.trim;
    var helmet = palette.helmet;
    var bodyHi = shade(body, 0.46);
    var bodyLight = shade(body, 0.20);
    var bodyShade = shade(body, -0.24);
    var trimHi = shade(trim, 0.55);
    var trimShade = shade(trim, -0.24);
    var tire = '#1b1f24';
    var tireHi = shade(tire, 0.40);
    var tireDeep = shade(tire, -0.45);
    // 渐变缓存的键：配色 + 位置尺寸，卡片重新布局后自动失效为新键
    var k = 'kart|' + [body, bodyDark, trim, helmet].join('|') +
      '|' + Math.round(cx) + '|' + Math.round(cy) + '|' + Math.round(w);

    ctx.save();

    // 地面柔影
    ctx.fillStyle = radialGradient(ctx, 'shadow|' + k,
      cx + w * 0.02, cy + h * 0.16, w * 0.04, w * 0.58,
      [0, 'rgba(0,0,0,0.36)', 0.6, 'rgba(0,0,0,0.13)', 1, 'rgba(0,0,0,0)']);
    ctx.beginPath();
    ctx.ellipse(cx + w * 0.02, cy + h * 0.16, w * 0.55, h * 0.40,
      0, 0, Math.PI * 2);
    ctx.fill();

    // 四轮：胎面渐变 + 金属轮毂点
    for (var i = 0; i < 4; i++) {
      var wx = cx + (i < 2 ? -wheelX : wheelX);
      var wy = cy + (i % 2 === 0 ? -wheelY : wheelY);
      ctx.fillStyle = linearGradient(ctx, 'tire|' + k + '|' + i,
        0, wy - wheelH * 0.5, 0, wy + wheelH * 0.5,
        [0, tireHi, 0.45, tire, 1, tireDeep]);
      roundRect(ctx, wx - wheelW * 0.5, wy - wheelH * 0.5,
        wheelW, wheelH, wheelH * 0.4);
      ctx.fill();

      ctx.fillStyle = 'rgba(185,200,215,0.42)';
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(1, wheelH * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }

    // 侧箱：车身两侧的暗色箱体，强化卡丁车轮廓
    ctx.fillStyle = shade(bodyDark, -0.18);
    roundRect(ctx, cx - w * 0.21, cy - h * 0.36, w * 0.42, h * 0.10, h * 0.05);
    ctx.fill();
    roundRect(ctx, cx - w * 0.21, cy + h * 0.26, w * 0.42, h * 0.10, h * 0.05);
    ctx.fill();

    // 底盘 + 主车体（上亮下暗）
    ctx.fillStyle = shade(bodyDark, -0.36);
    roundRect(ctx, cx - w * 0.44, cy - h * 0.28, w * 0.88, h * 0.56, h * 0.20);
    ctx.fill();

    ctx.fillStyle = linearGradient(ctx, 'body|' + k,
      0, cy - h * 0.26, 0, cy + h * 0.26,
      [0, bodyHi, 0.35, bodyLight, 0.72, body, 1, bodyShade]);
    roundRect(ctx, cx - w * 0.40, cy - h * 0.23, w * 0.70, h * 0.46, h * 0.18);
    ctx.fill();
    ctx.strokeStyle = linearGradient(ctx, 'bodyEdge|' + k,
      0, cy - h * 0.23, 0, cy + h * 0.23,
      [0, 'rgba(255,255,255,0.50)',
        0.6, 'rgba(255,255,255,0.05)',
        1, 'rgba(0,0,0,0.35)']);
    ctx.lineWidth = Math.max(1, w * 0.012);
    roundRect(ctx, cx - w * 0.40, cy - h * 0.23, w * 0.70, h * 0.46, h * 0.18);
    ctx.stroke();

    // 车头整流罩（前亮后暗）
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.28, cy - h * 0.22);
    ctx.quadraticCurveTo(cx + w * 0.46, cy - h * 0.16, cx + w * 0.49, cy);
    ctx.quadraticCurveTo(cx + w * 0.46, cy + h * 0.16, cx + w * 0.28, cy + h * 0.22);
    ctx.closePath();
    ctx.fillStyle = linearGradient(ctx, 'nose|' + k,
      cx + w * 0.50, 0, cx + w * 0.26, 0,
      [0, trimHi, 0.6, trim, 1, trimShade]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = Math.max(1, w * 0.010);
    ctx.stroke();

    // 中央脊线涂装（到整流罩根部截止）
    ctx.fillStyle = linearGradient(ctx, 'ridge|' + k,
      0, cy - h * 0.05, 0, cy + h * 0.05,
      [0, bodyHi, 0.5, bodyLight, 1, bodyShade]);
    roundRect(ctx, cx - w * 0.10, cy - h * 0.05, w * 0.36, h * 0.10, h * 0.05);
    ctx.fill();

    // 车头拉花：收窄延伸到鼻尖
    ctx.beginPath();
    ctx.moveTo(cx + w * 0.26, cy - h * 0.06);
    ctx.quadraticCurveTo(cx + w * 0.42, cy - h * 0.045,
      cx + w * 0.49, cy - h * 0.012);
    ctx.lineTo(cx + w * 0.49, cy + h * 0.012);
    ctx.quadraticCurveTo(cx + w * 0.42, cy + h * 0.045,
      cx + w * 0.26, cy + h * 0.06);
    ctx.closePath();
    ctx.fillStyle = linearGradient(ctx, 'noseStripe|' + k,
      cx + w * 0.26, 0, cx + w * 0.50, 0,
      [0, body, 1, bodyLight]);
    ctx.fill();

    // 座舱：深色凹陷，衬托头盔
    ctx.fillStyle = 'rgba(12,17,22,0.88)';
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.03, cy, w * 0.145, h * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();

    // 车手头盔：球面渐变 + 队色条纹 + 面罩
    var hr = h * 0.175;
    var hx = cx - w * 0.03;
    ctx.fillStyle = radialGradient(ctx, 'helmet|' + k,
      hx - hr * 0.30, cy - hr * 0.40, hr * 0.08, hr * 1.45,
      [0, shade(helmet, 0.45), 0.55, helmet, 1, shade(helmet, -0.32)]);
    ctx.beginPath();
    ctx.arc(hx, cy, hr, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, cy, hr, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = body;
    roundRect(ctx, hx - hr, cy - h * 0.035, hr * 2, h * 0.07, h * 0.035);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,24,30,0.88)';
    ctx.beginPath();
    ctx.arc(hx, cy, hr, -Math.PI * 0.38, Math.PI * 0.38);
    ctx.arc(hx, cy, hr * 0.58, Math.PI * 0.38, -Math.PI * 0.38, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 头顶高光
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(hx - hr * 0.30, cy - hr * 0.40, Math.max(1, hr * 0.14),
      0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCard(ctx, scene, card, scale, focused) {
    var def = card.def;
    var data = scene.progress && scene.progress.data;
    var unlocked = Kart.Garage.isUnlocked(data, def.id);
    var selected = (scene.settings.kart || '') === def.id;
    var pad = Math.round(10 * scale);

    ctx.save();

    roundRect(ctx, card.x, card.y, card.w, card.h, Math.round(14 * scale));
    ctx.fillStyle = selected ? 'rgba(10,30,20,0.98)' : 'rgba(9,18,14,0.96)';
    ctx.fill();
    ctx.strokeStyle = selected
      ? '#7be0a8'
      : (unlocked ? 'rgba(123,224,168,0.30)' : 'rgba(255,255,255,0.10)');
    ctx.lineWidth = selected ? 2 : 1.2;
    ctx.stroke();

    // 键盘焦点：卡片外圈白色描边（与选中绿边区分）
    if (focused) {
      var ring = Math.round(3 * scale);
      roundRect(ctx, card.x - ring, card.y - ring,
        card.w + ring * 2, card.h + ring * 2, Math.round(17 * scale));
      ctx.strokeStyle = 'rgba(242,247,244,0.92)';
      ctx.lineWidth = Math.max(1.5, Math.round(2 * scale));
      ctx.stroke();
    }

    var cx = card.x + card.w * 0.5;
    // 矮卡片（窄屏 2 列 / 1 列）省掉车辆预览与说明，保证属性条完整可见
    var compact = card.h < Math.round(132 * scale);
    var nameSize = Math.round(Math.min(15 * scale, card.w * 0.13, card.h * 0.16));
    var smallSize = Math.round(Math.min(9 * scale, card.w * 0.075));
    var previewH = compact ? 0 : Math.min(Math.round(46 * scale), card.h * 0.24);
    var previewW = compact ? 0 : Math.min(card.w * 0.62, Math.round(76 * scale));
    var previewCY = card.y + pad + previewH * 0.5;
    var nameY = compact
      ? card.y + pad + nameSize * 0.6
      : card.y + pad + previewH + Math.round(10 * scale);
    // 紧凑卡片省略定位标签，把高度让给属性条与解锁提示
    var tagY = nameY + Math.round(15 * scale);
    var statsTop = compact
      ? nameY + Math.round(12 * scale)
      : tagY + Math.round(15 * scale);
    var bottomReserve = Math.round(compact ? 16 * scale : 14 * scale);
    var statsH = Math.max(Math.round(compact ? 24 * scale : 40 * scale),
      card.y + card.h - pad - statsTop - bottomReserve);

    ctx.globalAlpha = unlocked ? 1 : 0.55;
    if (!compact) drawKartPreview(ctx, cx, previewCY, previewW, def.palette);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = unlocked ? '#f2f7f4' : 'rgba(233,245,238,0.55)';
    ctx.font = '700 ' + nameSize + 'px ' + FONT;
    ctx.fillText(def.name, cx, nameY);

    // 定位标签（紧凑卡片不画，避免挤压属性条）
    if (!compact) {
      var tagW = Math.round(Math.min(card.w * 0.52, 54 * scale));
      var tagH = Math.round(14 * scale);
      roundRect(ctx, cx - tagW * 0.5, tagY - tagH * 0.5, tagW, tagH, tagH * 0.5);
      ctx.fillStyle = 'rgba(123,224,168,0.14)';
      ctx.fill();
      ctx.fillStyle = '#7be0a8';
      ctx.font = '600 ' + smallSize + 'px ' + FONT;
      ctx.fillText(def.tag || '均衡', cx, tagY + 0.5);
    }

    // 四项属性条
    var labelW = Math.round(22 * scale);
    var barX = card.x + pad + labelW;
    var barW = Math.max(Math.round(20 * scale), card.x + card.w - pad - barX);
    var rowH = statsH / STAT_ROWS.length;
    var barH = Math.max(3, Math.round(5 * scale));
    for (var r = 0; r < STAT_ROWS.length; r++) {
      var stat = STAT_ROWS[r];
      var value = (def.tuning && def.tuning[stat.key]) || 1;
      var rowY = statsTop + r * rowH + rowH * 0.5;

      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(233,245,238,0.52)';
      ctx.font = '500 ' + smallSize + 'px ' + FONT;
      ctx.fillText(stat.label, card.x + pad, rowY);

      roundRect(ctx, barX, rowY - barH * 0.5, barW, barH, barH * 0.5);
      ctx.fillStyle = 'rgba(233,245,238,0.12)';
      ctx.fill();
      var fillW = barW * statRatio(value);
      if (fillW > 0) {
        roundRect(ctx, barX, rowY - barH * 0.5, fillW, barH, barH * 0.5);
        ctx.fillStyle = stat.color;
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    if (selected) {
      var pillW = Math.round(48 * scale);
      var pillH = Math.round(16 * scale);
      var pillX = card.x + card.w - pad - pillW;
      var pillY = card.y + pad;
      roundRect(ctx, pillX, pillY, pillW, pillH, pillH * 0.5);
      ctx.fillStyle = 'rgba(123,224,168,0.92)';
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#062018';
      ctx.font = '700 ' + Math.round(9 * scale) + 'px ' + FONT;
      ctx.fillText('使用中', pillX + pillW * 0.5, pillY + pillH * 0.5 + 0.5);
    }

    if (!unlocked) {
      // 锁定遮罩 + 锁图标 + 解锁条件
      ctx.fillStyle = 'rgba(4,10,8,0.42)';
      roundRect(ctx, card.x + 1, card.y + 1,
        card.w - 2, card.h - 2, Math.round(13 * scale));
      ctx.fill();
      // 锁图标：普通卡片压在车辆预览上；紧凑卡片放到右上角，避免遮住属性条
      var lockSize = Math.round(compact ? 22 * scale : 28 * scale);
      var lockCX = compact
        ? card.x + card.w - pad - lockSize * 0.5
        : cx;
      var lockCY = compact ? card.y + pad + lockSize * 0.5 : previewCY;
      drawLock(ctx, lockCX, lockCY, lockSize);

      var hint = Kart.Garage.unlockHint(def);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,245,238,0.68)';
      ctx.font = '500 ' + smallSize + 'px ' + FONT;
      ctx.fillText(hint, cx, card.y + card.h - pad - smallSize * 0.6);
    } else if (!compact && def.desc) {
      // 已解锁：底部一句话定位说明（空间不足时由字号自动收拢）
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,245,238,0.5)';
      ctx.font = '500 ' + Math.round(smallSize * 0.92) + 'px ' + FONT;
      ctx.fillText(def.desc, cx, card.y + card.h - pad - smallSize * 0.5);
    }

    ctx.restore();
  }

  var GarageMenu = {
    layout: layout,

    draw: function (ctx, scene, info) {
      var l = layout(info);
      var scale = l.scale;

      ctx.save();
      ctx.fillStyle = 'rgba(4,10,8,0.62)';
      ctx.fillRect(0, 0, info.width, info.height);

      // 实色底板：与设置面板一致，保证车库内容不受赛道 HUD 干扰
      roundRect(ctx, l.panel.x, l.panel.y, l.panel.w, l.panel.h,
        Math.round(16 * scale));
      ctx.fillStyle = '#07110d';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,224,168,0.30)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2f7f4';
      ctx.font = '700 ' + Math.round(16 * scale) + 'px ' + FONT;
      ctx.fillText('车库', info.width * 0.5, l.titleY);

      var current = Kart.Garage.get(scene.settings.kart) || Kart.Garage.defaultKart();
      ctx.fillStyle = 'rgba(233,245,238,0.55)';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillText('当前车辆：' + (current ? current.name : '--'),
        info.width * 0.5, l.titleY + Math.round(18 * scale));

      for (var i = 0; i < l.cards.length; i++) {
        drawCard(ctx, scene, l.cards[i], scale, i === scene.garageFocus);
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,245,238,0.6)';
      ctx.font = '500 ' + Math.round(10 * scale) + 'px ' + FONT;
      ctx.fillText('点卡片或方向键选择 · Enter 使用 · 点空白返回',
        info.width * 0.5, l.hintY);

      var c = l.close;
      roundRect(ctx, c.x, c.y, c.w, c.h, c.h * 0.5);
      ctx.fillStyle = '#7be0a8';
      ctx.fill();
      ctx.fillStyle = '#062018';
      ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.fillText('完成', c.x + c.w * 0.5, c.y + c.h * 0.5 + 0.5);

      ctx.restore();
    },

    /**
     * 命中判定
     * @returns {{type:'kart',id:string}|{type:'close'}|null}
     */
    hitTest: function (scene, info, x, y) {
      var l = layout(info);
      for (var i = 0; i < l.cards.length; i++) {
        var card = l.cards[i];
        if (x >= card.x && x <= card.x + card.w &&
          y >= card.y && y <= card.y + card.h) {
          return { type: 'kart', id: card.def.id };
        }
      }
      var c = l.close;
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
        return { type: 'close' };
      }
      return null;
    }
  };

  Kart.GarageMenu = GarageMenu;
})(typeof globalThis !== 'undefined' ? globalThis : this);
