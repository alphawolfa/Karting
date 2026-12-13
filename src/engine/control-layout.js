/*!
 * engine/control-layout.js — 触控按钮布局（输入命中与绘制共用同一份几何）
 * ---------------------------------------------------------------------------
 * 纯计算，不接触宿主。输入层用它做命中判定，UI 层用它画按钮，保证两者永远一致。
 *
 * 布局：左下 / 右下 两个转向键（命中区域其实是整半屏，按钮只是视觉提示）
 *       漂移键在底部中央、速度表上方，左右拇指都够得到
 *       道具键在漂移键右侧，不再叠在屏幕中央，避免遮挡玩家车辆
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  var ControlLayout = {
    /**
     * @param {Object} config
     * @param {number} width CSS 像素
     * @param {number} height CSS 像素
     * @param {boolean} [leftHanded] 左手布局：所有非居中按钮左右镜像
     * @returns {{steerRadius:number, driftRadius:number,
     *            left:Object, right:Object, drift:Object,
     *            reverse:Object, nitro:Object, item:Object}} 每个按钮 {x,y,r}
     */
    compute: function (config, width, height, leftHanded) {
      var steerCfg = config.ui.steerButton;
      var driftCfg = config.ui.driftButton;
      var reverseCfg = config.ui.reverseButton;
      var nitroCfg = config.ui.nitroButton;
      var itemCfg = config.ui.itemButton;

      var steerRadius = clamp(height * steerCfg.radiusRatio,
        steerCfg.minRadius, steerCfg.maxRadius);
      var driftRadius = clamp(height * driftCfg.radiusRatio,
        driftCfg.minRadius, driftCfg.maxRadius);
      var reverseRadius = clamp(height * reverseCfg.radiusRatio,
        reverseCfg.minRadius, reverseCfg.maxRadius);
      var nitroRadius = clamp(height * nitroCfg.radiusRatio,
        nitroCfg.minRadius, nitroCfg.maxRadius);
      var itemRadius = clamp(height * itemCfg.radiusRatio,
        itemCfg.minRadius, itemCfg.maxRadius);

      var steerY = height - steerCfg.bottom - steerRadius;
      var left = { x: steerCfg.margin + steerRadius, y: steerY, r: steerRadius };
      var right = { x: width - steerCfg.margin - steerRadius, y: steerY, r: steerRadius };

      var drift = {
        x: width * 0.5,
        y: steerY - driftRadius - driftCfg.gap,
        r: driftRadius
      };

      // 倒车 / 氮气：分别叠在左、右转向键上方，拇指不用挪位就能按到
      var reverse = {
        x: left.x,
        y: steerY - steerRadius - reverseRadius - reverseCfg.gap,
        r: reverseRadius
      };
      var nitro = {
        x: right.x,
        y: steerY - steerRadius - nitroRadius - nitroCfg.gap,
        r: nitroRadius
      };

      // 道具键：放在漂移键右侧，不再占用屏幕中心（中心是玩家车所在位置）；
      // 与漂移键保持一个明确间隙，避免两个按钮的命中区互相挤占
      var item = {
        x: drift.x + driftRadius + itemRadius + itemCfg.gap,
        y: drift.y,
        r: itemRadius
      };

      // 左手布局：镜像左右两侧的按钮；道具键跟着漂移键换到左侧
      if (leftHanded) {
        left.x = width - left.x;
        right.x = width - right.x;
        reverse.x = width - reverse.x;
        nitro.x = width - nitro.x;
        item.x = width - item.x;
      }

      return {
        steerRadius: steerRadius,
        driftRadius: driftRadius,
        left: left,
        right: right,
        drift: drift,
        reverse: reverse,
        nitro: nitro,
        item: item
      };
    }
  };

  Kart.ControlLayout = ControlLayout;
})(typeof globalThis !== 'undefined' ? globalThis : this);
