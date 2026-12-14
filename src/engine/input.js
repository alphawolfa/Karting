/*!
 * engine/input.js — 输入聚合（触摸 + 键盘 → 统一控制量）
 * ---------------------------------------------------------------------------
 * 只依赖 PlatformAdapter，不直接监听任何宿主事件。
 *
 * 触摸分区：屏幕左半 → 左转，右半 → 右转；
 *          漂移 / 氮气 / 倒车 / 道具四个圆形按钮优先命中（不参与转向）。
 *          设置开启「左手布局」时，转向分区与按钮位置一起左右镜像。
 * 虚拟按钮只是视觉提示，转向命中区域放大到半屏，拇指不必精确落在圆内。
 * 左右同时按下 → 相互抵消（steer = 0），避免误触时车辆抽搐。
 *
 * 键盘：←→/A D 转向，↓ 漂移，空格/W/↑ 氮气，S 倒车，E 道具，Esc/P 暂停，R 重开。
 *       以上为默认键位，可在 设置 → 按键 中自定义（自定义后该动作只使用自定义键）。
 * 赛道面板打开时由场景接管按下事件：←→↑↓（含 A D W S）切换赛道，Enter 开赛。
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  // 可绑定的按键：字母 / 方向键 / 空格 / 数字 / 修饰键 / 常用符号。
  // 排除 Esc、P（暂停）、R（重开）以及 Enter，避免与全局快捷键冲突。
  var BINDABLE = /^(Key[A-Z]|Arrow(Up|Down|Left|Right)|Space|Digit[0-9]|Numpad[0-9]|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Comma|Period|Slash|Semicolon|Quote|Bracket(Left|Right)|Backslash|Minus|Equal|CapsLock)$/;

  var KEY_NAMES = {
    Space: '空格',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    ShiftLeft: '左Shift',
    ShiftRight: '右Shift',
    ControlLeft: '左Ctrl',
    ControlRight: '右Ctrl',
    AltLeft: '左Alt',
    AltRight: '右Alt',
    CapsLock: 'Caps',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Semicolon: ';',
    Quote: "'",
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Minus: '-',
    Equal: '='
  };

  function keyName(code) {
    if (!code) return '--';
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    if (code.indexOf('Key') === 0) return code.slice(3);
    if (code.indexOf('Digit') === 0) return code.slice(5);
    if (code.indexOf('Numpad') === 0) return '小键盘' + code.slice(6);
    return code;
  }

  function isBindableCode(code) {
    return !!code && BINDABLE.test(code) &&
      code !== 'KeyP' && code !== 'KeyR';
  }

  function InputController(adapter, config, settings) {
    this.adapter = adapter;
    this.config = config;
    this.settings = settings || null;

    this.left = false;
    this.right = false;
    this.drift = false;
    this.nitro = false;
    this.reverse = false;
    this.item = false;   // 道具键：按住只触发一次由场景做边沿检测
    this.steer = 0;      // 连续量 -1 ~ 1，供车辆物理使用

    this._touches = {};  // touchId -> 'left' | 'right' | 'drift' | 'nitro' | 'reverse' | 'item'
    this._keys = {};     // KeyboardEvent.code -> true
    this.itemButtonEnabled = true; // 道具键未显示时（计时赛 / 关闭道具）不参与命中
    this._tapHandlers = [];
    this._pauseHandlers = [];
    this._moveHandlers = [];
    this._endHandlers = [];
    this._keyHandlers = [];

    var self = this;

    this.adapter.onTouchStart(function (points, event, changed) {
      self._applyTouches(points);
      // UI 点击坐标取「本次新按下的手指」：多指时 points[0] 可能是早已按住的手指，
      // 会导致另一根手指点按钮时命中错误位置（H5 适配层通过 changed 传入）
      var tap = changed && changed.length
        ? changed[0]
        : (points && points.length ? points[points.length - 1] : null);
      self._emitTap(tap ? tap.x : -1, tap ? tap.y : -1);
    });
    this.adapter.onTouchMove(function (points) {
      self._applyTouches(points);
      self._emitTouchMove(points);
    });
    this.adapter.onTouchEnd(function (points) {
      self._applyTouches(points);
      self._emitTouchEnd(points);
    });

    this.adapter.onKeyDown(function (key) {
      self._setKey(key.code, true);
      if (key.repeat) return;
      self._emitKey(key.code);
      if (key.code === 'KeyR') self._emitTap(-1, -1);
      else if (key.code === 'Escape' || key.code === 'KeyP') self._emitPause();
    });
    this.adapter.onKeyUp(function (key) { self._setKey(key.code, false); });
  }

  /**
   * 用当前触点集合重建分区（touchmove / touchend 都走这里，天然处理多指）
   * @param {Array<{id:number,x:number,y:number}>} points
   */
  InputController.prototype._applyTouches = function (points) {
    var info = this.adapter.getSystemInfo();
    var leftHanded = !!(this.settings && this.settings.leftHanded);
    var layout = Kart.ControlLayout.compute(
      this.config, info.width, info.height, leftHanded
    );
    var halfWidth = info.width * 0.5;

    // 圆形功能键优先：命中判定比视觉半径略大，手指偏一点也能按到
    // 道具键只在比赛且开启道具补给时出现；隐藏时不能留下不可见的命中死区
    var buttons = [
      { zone: 'drift', x: layout.drift.x, y: layout.drift.y, r: layout.drift.r },
      { zone: 'nitro', x: layout.nitro.x, y: layout.nitro.y, r: layout.nitro.r },
      { zone: 'reverse', x: layout.reverse.x, y: layout.reverse.y, r: layout.reverse.r }
    ];
    if (this.itemButtonEnabled) {
      buttons.push({
        zone: 'item', x: layout.item.x, y: layout.item.y, r: layout.item.r
      });
    }

    var map = {};
    for (var i = 0; i < points.length; i++) {
      var point = points[i];
      var zone = null;

      for (var b = 0; b < buttons.length; b++) {
        var button = buttons[b];
        var dx = point.x - button.x;
        var dy = point.y - button.y;
        var radius = button.r * 1.15;
        if (dx * dx + dy * dy <= radius * radius) {
          zone = button.zone;
          break;
        }
      }

      map[point.id] = zone ||
        ((point.x < halfWidth) !== leftHanded ? 'left' : 'right');
    }

    this._touches = map;
    this._recompute();
  };

  InputController.prototype._setKey = function (code, pressed) {
    if (pressed) this._keys[code] = true;
    else delete this._keys[code];
    this._recompute();
  };

  /** 道具键是否参与触摸命中（计时赛 / 关闭道具补给时关闭，避免隐形按钮吞掉转向） */
  InputController.prototype.setItemButtonEnabled = function (enabled) {
    this.itemButtonEnabled = !!enabled;
  };

  /**
   * 某动作当前是否有按键按下：
   * 有自定义键时只看自定义键，否则看该动作的默认键集合
   */
  InputController.prototype._actionPressed = function (action) {
    var keymap = (this.settings && this.settings.keymap) || {};
    var custom = keymap[action];
    if (custom) return !!this._keys[custom];
    var defaults = (this.config && this.config.input &&
      this.config.input.defaults) || {};
    var list = defaults[action] || [];
    for (var i = 0; i < list.length; i++) {
      if (this._keys[list[i]]) return true;
    }
    return false;
  };

  InputController.prototype._recompute = function () {
    var touchLeft = false;
    var touchRight = false;
    var touchDrift = false;
    var touchNitro = false;
    var touchReverse = false;
    var touchItem = false;

    for (var id in this._touches) {
      var zone = this._touches[id];
      if (zone === 'left') touchLeft = true;
      else if (zone === 'right') touchRight = true;
      else if (zone === 'drift') touchDrift = true;
      else if (zone === 'nitro') touchNitro = true;
      else if (zone === 'item') touchItem = true;
      else touchReverse = true;
    }

    var keyLeft = this._actionPressed('left');
    var keyRight = this._actionPressed('right');
    var keyDrift = this._actionPressed('drift');
    var keyNitro = this._actionPressed('nitro');
    var keyReverse = this._actionPressed('reverse');
    var keyItem = this._actionPressed('item');

    this.left = touchLeft || keyLeft;
    this.right = touchRight || keyRight;
    this.drift = touchDrift || keyDrift;
    this.nitro = touchNitro || keyNitro;
    this.reverse = touchReverse || keyReverse;
    this.item = touchItem || keyItem;
    this.steer = (this.right ? 1 : 0) - (this.left ? 1 : 0);
  };

  /** 点击/重开键回调（结算面板、赛道选择用），带屏幕坐标；键盘触发为 (-1,-1) */
  InputController.prototype.onTap = function (handler) {
    this._tapHandlers.push(handler);
  };

  InputController.prototype._emitTap = function (x, y) {
    for (var i = 0; i < this._tapHandlers.length; i++) {
      this._tapHandlers[i](x, y);
    }
  };

  /** 触摸移动回调（points 为当前全部触点）：设置面板拖动滑杆使用 */
  InputController.prototype.onTouchMove = function (handler) {
    this._moveHandlers.push(handler);
  };

  InputController.prototype._emitTouchMove = function (points) {
    for (var i = 0; i < this._moveHandlers.length; i++) {
      this._moveHandlers[i](points);
    }
  };

  /** 触摸结束回调（points 为剩余触点，可能为空） */
  InputController.prototype.onTouchEnd = function (handler) {
    this._endHandlers.push(handler);
  };

  InputController.prototype._emitTouchEnd = function (points) {
    for (var i = 0; i < this._endHandlers.length; i++) {
      this._endHandlers[i](points);
    }
  };

  /** 暂停键（Esc / P）回调：每次按下触发一次，由场景做暂停/继续切换 */
  InputController.prototype.onPause = function (handler) {
    this._pauseHandlers.push(handler);
  };

  /** 按键回调：面板导航用，每次按下（非长按重复）触发一次，参数为 KeyboardEvent.code */
  InputController.prototype.onKey = function (handler) {
    this._keyHandlers.push(handler);
  };

  InputController.prototype._emitKey = function (code) {
    for (var i = 0; i < this._keyHandlers.length; i++) {
      this._keyHandlers[i](code);
    }
  };

  InputController.prototype._emitPause = function () {
    for (var i = 0; i < this._pauseHandlers.length; i++) {
      this._pauseHandlers[i]();
    }
  };

  /** 切后台/暂停时清空，防止按键卡住 */
  InputController.prototype.clear = function () {
    this._touches = {};
    this._keys = {};
    this._recompute();
  };

  InputController.keyName = keyName;
  InputController.isBindableCode = isBindableCode;

  Kart.InputController = InputController;
})(typeof globalThis !== 'undefined' ? globalThis : this);
