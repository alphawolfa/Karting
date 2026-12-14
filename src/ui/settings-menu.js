/*!
 * ui/settings-menu.js — 设置面板（覆盖层）
 * ---------------------------------------------------------------------------
 * 两组页签：
 *   游戏：音效 / 音量 / 障碍物 / 道具补给 / AI 难度 / 无限氮气
 *   辅助：左手布局 / 振动反馈 / 减少动态效果
 * 布局同时供绘制与命中判定使用，避免"看到的"和"点到的不一致"。
 * 设置状态存在 ProgressStore（与成绩同一份存档，立即持久化）。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  var FONT = '-apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
  var roundRect = Kart.Draw.roundRect;

  var TABS = [
    { id: 'game', label: '游戏' },
    { id: 'access', label: '辅助' },
    { id: 'keys', label: '按键' }
  ];

  var KEYMAP_ITEMS = Kart.CONFIG.input.actions.map(function (action) {
    return {
      key: 'keybind',
      action: action.id,
      name: action.name,
      desc: '点击后按下新按键，替换默认键',
      type: 'keybind'
    };
  });
  KEYMAP_ITEMS.push({
    key: 'resetKeymap',
    name: '恢复默认',
    desc: '清除全部自定义键位',
    type: 'reset'
  });

  var GROUPS = {
    game: [
      { key: 'sound', name: '音效', desc: '引擎 / 漂移 / 碰撞与比赛提示音' },
      {
        key: 'volume', name: '音量', desc: '音效总体音量',
        type: 'slider'
      },
      { key: 'obstacles', name: '地图障碍物', desc: '轮胎堆 / 锥桶；关闭后赛道畅通' },
      { key: 'items', name: '道具补给', desc: '道具箱：加速 / 追踪导弹 / 护盾' },
      {
        key: 'difficulty', name: 'AI 难度', desc: '影响对手速度与过弯',
        type: 'choice',
        // 档位与显示名统一取自 config，新增难度只需改配置
        options: Kart.CONFIG.ai.difficultyOrder.map(function (key) {
          return { value: key, label: Kart.CONFIG.ai.difficulty[key].label };
        })
      },
      { key: 'infiniteNitro', name: '无限氮气', desc: '氮气不消耗，按住即可持续加速' }
    ],
    access: [
      {
        key: 'view', name: '视角', desc: '跟随俯视 / 第一视角（画面随车头旋转）',
        type: 'choice',
        options: [
          { value: 'follow', label: '跟随' },
          { value: 'first', label: '第一视角' }
        ]
      },
      { key: 'leftHanded', name: '左手布局', desc: '转向 / 氮气 / 倒车 / 道具按钮左右镜像' },
      { key: 'haptics', name: '振动反馈', desc: '碰撞 / 导弹 / 过圈时短振（支持设备）' },
      { key: 'reducedMotion', name: '减少动态效果', desc: '关闭震屏、慢动作与出界暗角' }
    ],
    keys: KEYMAP_ITEMS
  };

  function itemsFor(tab) {
    return GROUPS[tab] || GROUPS.game;
  }

  function layout(info, tab) {
    var active = GROUPS[tab] ? tab : 'game';
    var items = itemsFor(active);
    var scale = Kart.Draw.uiScale(info);
    var inset = Math.round(18 * scale);
    var btnW = Math.round(120 * scale);
    var btnH = Math.round(32 * scale);
    var cardW = Math.min(info.width - Math.round(32 * scale), Math.round(370 * scale));
    var tabH = Math.round(24 * scale);
    var tabW = Math.round(64 * scale);
    var tabGap = Math.round(8 * scale);

    var topH = Math.round(88 * scale);
    // 提示行单独占位：说明文字与「完成」按钮之间留出间距，避免被按钮压住
    var hintH = Math.round(12 * scale);
    var hintGapTop = Math.round(4 * scale);
    var hintGapBtn = Math.round(6 * scale);
    var bottomPad = Math.round(14 * scale);
    var fixedH = topH + hintGapTop + hintH + hintGapBtn + btnH + bottomPad;
    var availH = info.height - Math.round(16 * scale) - fixedH;
    // 行高下限取 20：按键页签有 7 行，320/300 高的横屏上整张卡片仍能完整放下
    var rowH = Math.max(Math.round(20 * scale),
      Math.min(Math.round(50 * scale), Math.floor(availH / items.length)));
    var cardH = fixedH + items.length * rowH;
    var x = Math.round((info.width - cardW) * 0.5);
    var y = Math.round((info.height - cardH) * 0.5);
    var firstRowY = y + topH;
    var tabX = Math.round((info.width - (tabW * TABS.length + tabGap)) * 0.5);

    var tabs = [];
    for (var t = 0; t < TABS.length; t++) {
      tabs.push({
        id: TABS[t].id,
        label: TABS[t].label,
        x: tabX + t * (tabW + tabGap),
        y: y + Math.round(44 * scale),
        w: tabW,
        h: tabH
      });
    }

    var rows = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var row = {
        key: item.key,
        action: item.action || null,
        name: item.name,
        desc: item.desc,
        type: item.type || 'switch',
        x: x + inset,
        y: firstRowY + i * rowH,
        w: cardW - inset * 2,
        h: rowH
      };

      if (item.type === 'choice') {
        // 档位宽度按最长标签估算，避免「第一视角」这类长文案溢出
        var segW = Math.round(34 * scale);
        for (var li = 0; li < item.options.length; li++) {
          segW = Math.max(segW,
            Math.round((item.options[li].label.length * 10 + 10) * scale));
        }
        var segGap = Math.round(4 * scale);
        var segH = Math.round(22 * scale);
        var totalW = segW * item.options.length + segGap * (item.options.length - 1);
        var segX = row.x + row.w - totalW;
        var segY = row.y + (row.h - segH) * 0.5;
        row.segments = [];
        for (var oi = 0; oi < item.options.length; oi++) {
          row.segments.push({
            value: item.options[oi].value,
            label: item.options[oi].label,
            x: segX + oi * (segW + segGap),
            y: segY,
            w: segW,
            h: segH
          });
        }
      } else if (item.type === 'keybind') {
        // 右侧按键胶囊：显示当前生效键位（默认 / 自定义）
        var chipW = Math.round(78 * scale);
        var chipH = Math.min(Math.round(20 * scale), Math.max(14, row.h - 6));
        row.chip = {
          x: row.x + row.w - chipW,
          y: row.y + (row.h - chipH) * 0.5,
          w: chipW,
          h: chipH
        };
      } else if (item.type === 'slider') {
        // 滑杆占右半边，左侧留给名称与说明
        var trackW = Math.round(row.w * 0.44);
        var trackX = row.x + row.w - trackW;
        row.slider = {
          trackX: trackX,
          trackW: trackW,
          trackY: row.y + row.h * 0.68,
          percentY: row.y + row.h * 0.28,
          // 命中区覆盖整行高度：矮屏上可视滑杆只有十几像素，整行命中更好拖
          hit: {
            x: trackX - Math.round(10 * scale),
            y: row.y,
            w: trackW + Math.round(20 * scale),
            h: row.h
          }
        };
      }
      rows.push(row);
    }

    return {
      scale: scale,
      tab: active,
      x: x,
      y: y,
      cardW: cardW,
      cardH: cardH,
      inset: inset,
      rowH: rowH,
      tabs: tabs,
      rows: rows,
      hintY: firstRowY + items.length * rowH + hintGapTop + hintH * 0.5,
      close: {
        x: Math.round((info.width - btnW) * 0.5),
        y: y + cardH - btnH - bottomPad,
        w: btnW,
        h: btnH
      }
    };
  }

  function drawSwitch(ctx, x, y, w, h, on) {
    roundRect(ctx, x, y, w, h, h * 0.5);
    ctx.fillStyle = on ? '#7be0a8' : 'rgba(233,245,238,0.16)';
    ctx.fill();

    var radius = h * 0.5 - 3;
    var cx = on ? x + w - h * 0.5 : x + h * 0.5;
    ctx.beginPath();
    ctx.arc(cx, y + h * 0.5, radius, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#062018' : 'rgba(233,245,238,0.62)';
    ctx.fill();
  }

  function drawSlider(ctx, row, value, scale) {
    var slider = row.slider;
    var ratio = Math.max(0, Math.min(1, value));
    var radius = Math.max(2, Math.round(3 * scale));

    roundRect(ctx, slider.trackX, slider.trackY - radius, slider.trackW, radius * 2,
      radius);
    ctx.fillStyle = 'rgba(233,245,238,0.16)';
    ctx.fill();

    if (ratio > 0) {
      roundRect(ctx, slider.trackX, slider.trackY - radius,
        Math.max(radius * 2, slider.trackW * ratio), radius * 2, radius);
      ctx.fillStyle = '#7be0a8';
      ctx.fill();
    }

    var knobX = slider.trackX + slider.trackW * ratio;
    ctx.beginPath();
    ctx.arc(knobX, slider.trackY, Math.max(5, Math.round(7 * scale)), 0, Math.PI * 2);
    ctx.fillStyle = '#f2f7f4';
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(233,245,238,0.62)';
    ctx.font = '600 ' + Math.round(10 * scale) + 'px ' + FONT;
    ctx.fillText(Math.round(ratio * 100) + '%',
      slider.trackX + slider.trackW, slider.percentY);
  }

  /** 某个动作当前生效的按键文案：自定义优先，否则展示默认键集合 */
  function keyLabelFor(scene, action) {
    var keymap = (scene.settings && scene.settings.keymap) || {};
    if (keymap[action]) return Kart.InputController.keyName(keymap[action]);
    var defaults = (Kart.CONFIG.input.defaults || {})[action] || [];
    var names = [];
    for (var i = 0; i < defaults.length; i++) {
      names.push(Kart.InputController.keyName(defaults[i]));
    }
    return names.join('/') || '--';
  }

  var SettingsMenu = {
    layout: layout,

    /** 滑杆触点 x → 0~1 音量 */
    volumeFromX: function (info, tab, x) {
      var l = layout(info, tab);
      for (var i = 0; i < l.rows.length; i++) {
        var row = l.rows[i];
        if (!row.slider) continue;
        var ratio = (x - row.slider.trackX) / row.slider.trackW;
        return Math.max(0, Math.min(1, ratio));
      }
      return null;
    },

    draw: function (ctx, scene, info) {
      var tab = scene.settingsTab || 'game';
      var l = layout(info, tab);
      var scale = l.scale;
      var settings = scene.settings;
      var swW = Math.round(40 * scale);
      var swH = Math.round(22 * scale);

      ctx.save();
      ctx.fillStyle = 'rgba(4,10,8,0.78)';
      ctx.fillRect(0, 0, info.width, info.height);

      roundRect(ctx, l.x, l.y, l.cardW, l.cardH, Math.round(16 * scale));
      ctx.fillStyle = 'rgba(8,18,14,0.96)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(123,224,168,0.32)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2f7f4';
      ctx.font = '700 ' + Math.round(16 * scale) + 'px ' + FONT;
      ctx.fillText('设置', info.width * 0.5, l.y + Math.round(24 * scale));

      // 页签：游戏 / 辅助
      for (var t = 0; t < l.tabs.length; t++) {
        var item = l.tabs[t];
        var on = item.id === l.tab;
        roundRect(ctx, item.x, item.y, item.w, item.h, item.h * 0.5);
        ctx.fillStyle = on ? '#7be0a8' : 'rgba(233,245,238,0.08)';
        ctx.fill();
        if (!on) {
          ctx.strokeStyle = 'rgba(233,245,238,0.22)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.textAlign = 'center';
        ctx.fillStyle = on ? '#062018' : 'rgba(233,245,238,0.72)';
        ctx.font = '700 ' + Math.round(11 * scale) + 'px ' + FONT;
        ctx.fillText(item.label, item.x + item.w * 0.5,
          item.y + item.h * 0.5 + 0.5);
      }

      // 分隔线
      var lineY = l.y + Math.round(80 * scale);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(l.x + l.inset, lineY);
      ctx.lineTo(l.x + l.cardW - l.inset, lineY);
      ctx.stroke();

      // 行：左侧名称 + 说明，右侧开关 / 档位 / 滑杆
      // 矮屏优先隐藏副说明，而不是把字号压到看不清；名称字号保底 11px
      var showDesc = l.rowH >= Math.round(30 * scale);
      var nameFont = '600 ' + Math.round(Math.min(13 * scale,
        Math.max(11 * scale, l.rowH * 0.40))) + 'px ' + FONT;
      var descFont = '500 ' + Math.round(Math.max(9,
        Math.min(10 * scale, l.rowH * 0.28))) + 'px ' + FONT;
      for (var i = 0; i < l.rows.length; i++) {
        var row = l.rows[i];

        ctx.textAlign = 'left';
        ctx.fillStyle = '#e9f5ee';
        ctx.font = nameFont;
        ctx.fillText(row.name, row.x,
          row.y + row.h * (showDesc ? 0.35 : 0.5));

        if (showDesc) {
          ctx.fillStyle = 'rgba(233,245,238,0.58)';
          ctx.font = descFont;
          ctx.fillText(row.desc, row.x, row.y + row.h * 0.72);
        }

        if (row.segments) {
          for (var s = 0; s < row.segments.length; s++) {
            var seg = row.segments[s];
            var active = settings[row.key] === seg.value;
            roundRect(ctx, seg.x, seg.y, seg.w, seg.h, seg.h * 0.5);
            ctx.fillStyle = active ? '#7be0a8' : 'rgba(233,245,238,0.10)';
            ctx.fill();
            ctx.textAlign = 'center';
            ctx.fillStyle = active ? '#062018' : 'rgba(233,245,238,0.72)';
            ctx.font = (active ? '700 ' : '500 ') +
              Math.round(10 * scale) + 'px ' + FONT;
            ctx.fillText(seg.label, seg.x + seg.w * 0.5,
              seg.y + seg.h * 0.5 + 0.5);
          }
          ctx.textAlign = 'left';
        } else if (row.slider) {
          drawSlider(ctx, row,
            typeof settings.volume === 'number' ? settings.volume : 0.5, scale);
        } else if (row.action) {
          // 按键页签：右侧显示当前生效键位，捕获中高亮等待输入
          var capturing = scene.keyCapture === row.action;
          var chip = row.chip;
          roundRect(ctx, chip.x, chip.y, chip.w, chip.h, chip.h * 0.5);
          ctx.fillStyle = capturing
            ? '#7be0a8'
            : 'rgba(233,245,238,0.10)';
          ctx.fill();
          if (!capturing) {
            ctx.strokeStyle = 'rgba(233,245,238,0.24)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.textAlign = 'center';
          ctx.fillStyle = capturing ? '#062018' : 'rgba(233,245,238,0.88)';
          ctx.font = '600 ' + Math.round(10 * scale) + 'px ' + FONT;
          ctx.fillText(capturing ? '按下按键…' : keyLabelFor(scene, row.action),
            chip.x + chip.w * 0.5, chip.y + chip.h * 0.5 + 0.5);
          ctx.textAlign = 'left';
        } else if (row.type === 'reset') {
          var rw = Math.round(52 * scale);
          var rh = Math.min(Math.round(20 * scale), Math.max(14, row.h - 6));
          var rx = row.x + row.w - rw;
          var ry = row.y + (row.h - rh) * 0.5;
          roundRect(ctx, rx, ry, rw, rh, rh * 0.5);
          ctx.fillStyle = 'rgba(239,123,106,0.18)';
          ctx.fill();
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ef9b8d';
          ctx.font = '600 ' + Math.round(10 * scale) + 'px ' + FONT;
          ctx.fillText('重置', rx + rw * 0.5, ry + rh * 0.5 + 0.5);
          ctx.textAlign = 'left';
        } else {
          var on = !!settings[row.key];
          drawSwitch(ctx, row.x + row.w - swW, row.y + (row.h - swH) * 0.5,
            swW, swH, on);
        }

        if (i < l.rows.length - 1) {
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.beginPath();
          ctx.moveTo(row.x, row.y + row.h);
          ctx.lineTo(row.x + row.w, row.y + row.h);
          ctx.stroke();
        }
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(233,245,238,0.58)';
      ctx.font = '500 ' + Math.round(11 * scale) + 'px ' + FONT;
      var hintText = l.tab === 'keys'
        ? (scene.keyCapture
          ? '请按下要绑定的按键 · Esc 取消'
          : '点击右侧键位后按下新键替换')
        : '点击开关 / 档位 / 滑杆 · 点击空白处关闭';
      ctx.fillText(hintText, info.width * 0.5, l.hintY);

      roundRect(ctx, l.close.x, l.close.y, l.close.w, l.close.h, l.close.h * 0.5);
      ctx.fillStyle = '#7be0a8';
      ctx.fill();
      ctx.fillStyle = '#062018';
      ctx.font = '700 ' + Math.round(12 * scale) + 'px ' + FONT;
      ctx.fillText('完成', l.close.x + l.close.w * 0.5,
        l.close.y + l.close.h * 0.5 + 0.5);

      ctx.restore();
    },

    /**
     * 命中判定
     * @returns {{tab:string}|{key:string,value?:*}|
     *           {close:boolean}|null}
     *          key=设置项；value=档位 / 滑杆命中的具体值；tab=页签
     */
    hitTest: function (scene, info, x, y) {
      var tab = (scene && scene.settingsTab) || 'game';
      var l = layout(info, tab);

      for (var t = 0; t < l.tabs.length; t++) {
        var tabRect = l.tabs[t];
        if (x >= tabRect.x && x <= tabRect.x + tabRect.w &&
          y >= tabRect.y && y <= tabRect.y + tabRect.h) {
          return { tab: tabRect.id };
        }
      }

      for (var i = 0; i < l.rows.length; i++) {
        var row = l.rows[i];
        if (row.segments) {
          for (var s = 0; s < row.segments.length; s++) {
            var seg = row.segments[s];
            // 档位按钮视觉只有 22px 高，命中区扩到整行，矮屏上更好点
            if (x >= seg.x && x <= seg.x + seg.w &&
              y >= row.y && y <= row.y + row.h) {
              return { key: row.key, value: seg.value };
            }
          }
          continue;
        }
        if (row.slider) {
          var hit = row.slider.hit;
          if (x >= hit.x && x <= hit.x + hit.w &&
            y >= hit.y && y <= hit.y + hit.h) {
            return {
              key: row.key,
              value: SettingsMenu.volumeFromX(info, tab, x)
            };
          }
          continue;
        }
        if (row.action) {
          if (x >= row.x && x <= row.x + row.w &&
            y >= row.y && y <= row.y + row.h) {
            return { key: 'keycapture', action: row.action };
          }
          continue;
        }
        if (x >= row.x && x <= row.x + row.w && y >= row.y && y <= row.y + row.h) {
          return { key: row.key };
        }
      }
      var c = l.close;
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
        return { close: true };
      }
      return null;
    }
  };

  Kart.SettingsMenu = SettingsMenu;
})(typeof globalThis !== 'undefined' ? globalThis : this);
