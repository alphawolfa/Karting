/*!
 * engine/race-state.js — 比赛状态机：倒计时 / 圈数与计时（纯逻辑，可脱离浏览器单测）
 * ---------------------------------------------------------------------------
 * 计圈判定规则（防蹭线）：
 *   1) 必须由「上一帧位置 → 当前帧位置」的位移线段与起终点线相交（跨线瞬间判定）
 *   2) 位移在赛道前进方向上的投影 > 0（只认正向过线，倒车/侧滑不算）
 *   3) 必须先通过赛道中段检查点（s ∈ 40%~60%），才允许计圈
 *      —— 这样在起终点线附近来回蹭、或者开局从发车位蹭过线，都不会加圈
 *
 * 计时规则：
 *   - 第一圈从倒计时结束（GO）开始计时
 *   - 单圈时间 = 相邻两次有效过线的时间差
 */
(function (root) {
  'use strict';

  var Kart = root.Kart || (root.Kart = {});

  function RaceState(opts) {
    this.track = opts.track;
    this.config = opts.config;
    this.totalLaps = this.track.laps;

    this.state = 'countdown';   // countdown | racing | finished
    this.countdown = this.config.race.countdown;
    this.goTimer = 0;           // "GO!" 提示剩余时间
    this.time = 0;              // 比赛已用时（秒），倒计时结束才开始累加
    this.finishTime = 0;

    this.racers = [];
    this.playerRacer = null;
  }

  /**
   * 注册一辆参赛车
   * @param {Object} vehicle Kart.Vehicle
   * @param {{name?:string,isPlayer?:boolean}} [opts]
   */
  RaceState.prototype.addRacer = function (vehicle, opts) {
    opts = opts || {};
    var racer = {
      vehicle: vehicle,
      name: opts.name || '',
      isPlayer: !!opts.isPlayer,
      lap: 0,                 // 已完成圈数
      lapTimes: [],           // 每圈用时
      bestLap: null,
      lapStart: 0,            // 当前圈起始时刻
      finished: false,
      finishTime: 0,
      hasPassedMid: false,    // 是否已通过中段检查点
      preStart: true,         // 是否还停在起点线后方（发车位）
      progress: 0,            // 圈数 + 圈内进度（排名依据，连续变化）
      place: 1                // 名次
    };
    this.racers.push(racer);
    if (racer.isPlayer) this.playerRacer = racer;
    return racer;
  };

  RaceState.prototype.isCountdown = function () {
    return this.state === 'countdown';
  };

  RaceState.prototype.isFinished = function () {
    return this.state === 'finished';
  };

  /**
   * 某辆车是否已完成自己的全部圈数（与比赛整体是否结束无关）。
   * 用于 AI 各自完赛后切换为靠边巡航。
   * @param {Object} vehicle
   * @returns {boolean}
   */
  RaceState.prototype.isRacerFinished = function (vehicle) {
    for (var i = 0; i < this.racers.length; i++) {
      if (this.racers[i].vehicle === vehicle) return !!this.racers[i].finished;
    }
    return false;
  };

  /**
   * 每个固定步长调用一次（必须在车辆物理 step 之后，才能拿到跨线位移）
   * @param {number} dt
   */
  RaceState.prototype.update = function (dt) {
    if (this.state === 'countdown') {
      // 倒计时期间也维护排名：发车位在起点线后方，进度已经能区分先后
      for (var i = 0; i < this.racers.length; i++) {
        this._updateRacer(this.racers[i]);
      }
      this._updateStandings();

      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.state = 'racing';
        this.goTimer = this.config.race.goFlash;
      }
      return;
    }

    if (this.state === 'finished') return;

    this.time += dt;
    if (this.goTimer > 0) {
      this.goTimer = Math.max(0, this.goTimer - dt);
    }

    for (var i = 0; i < this.racers.length; i++) {
      this._updateRacer(this.racers[i]);
    }
    this._updateStandings();
  };

  RaceState.prototype._updateRacer = function (racer) {
    var vehicle = racer.vehicle;
    var length = this.track.length;

    // 排名进度 = 已完成圈数 + 圈内弧长比例。
    // 发车位在起点线"后方"，此时弧长接近全长，用 -1 偏移把它归到第 0 圈起点之前，
    // 让「发车格 → 首次过线」这段也是连续的，避免开局名次跳变。
    if (!racer.finished) {
      racer.progress = racer.lap + vehicle.trackS / length + (racer.preStart ? -1 : 0);
    }

    if (racer.finished) return;

    // 中段检查点：只有完整跑过大半圈，后面对起终点线的穿越才算一圈
    var s = vehicle.trackS;
    if (s > length * 0.4 && s < length * 0.6) {
      racer.hasPassedMid = true;
    }

    if (!this._crossedStartLine(vehicle)) return;

    racer.preStart = false;
    if (racer.hasPassedMid) {
      this._completeLap(racer);
    }
  };

  /** 名次：完赛者按完赛时间在前；未完赛者按 progress 从高到低 */
  RaceState.prototype._updateStandings = function () {
    this.racers.sort(function (a, b) {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return a.finishTime - b.finishTime;
      return b.progress - a.progress;
    });
    for (var i = 0; i < this.racers.length; i++) {
      this.racers[i].place = i + 1;
    }
    this.standings = this.racers;
  };

  /** 位移线段 × 起终点线：相交且方向正确才算过线 */
  RaceState.prototype._crossedStartLine = function (vehicle) {
    var start = this.track.start;
    // 检测线比路宽更宽，避免贴边或轻微出界过线时漏判
    var half = this.track.halfWidth + this.config.race.lineOverhang;

    var ax = start.point.x - start.normal.x * half;
    var ay = start.point.y - start.normal.y * half;
    var bx = start.point.x + start.normal.x * half;
    var by = start.point.y + start.normal.y * half;

    if (!Kart.Geometry.segmentIntersect(
      vehicle.prevX, vehicle.prevY, vehicle.x, vehicle.y,
      ax, ay, bx, by)) {
      return false;
    }

    var dx = vehicle.x - vehicle.prevX;
    var dy = vehicle.y - vehicle.prevY;
    return (dx * start.tangent.x + dy * start.tangent.y) > 0;
  };

  RaceState.prototype._completeLap = function (racer) {
    var lapTime = this.time - racer.lapStart;

    racer.lap += 1;
    racer.lapTimes.push(lapTime);
    if (racer.bestLap === null || lapTime < racer.bestLap) {
      racer.bestLap = lapTime;
    }
    racer.lapStart = this.time;
    racer.hasPassedMid = false;

    if (racer.lap >= this.totalLaps) {
      racer.finished = true;
      racer.finishTime = this.time;
      racer.progress = this.totalLaps;
      if (racer.isPlayer) {
        this.state = 'finished';
        this.finishTime = this.time;
      }
    }
  };

  /** 当前圈已用时 */
  RaceState.prototype.currentLapTime = function (racer) {
    if (this.state === 'countdown') return 0;
    if (racer.finished) {
      return racer.lapTimes.length ? racer.lapTimes[racer.lapTimes.length - 1] : 0;
    }
    return this.time - racer.lapStart;
  };

  /** 总用时（完赛后固定） */
  RaceState.prototype.totalTime = function (racer) {
    if (racer.finished) return racer.finishTime;
    return this.state === 'countdown' ? 0 : this.time;
  };

  /**
   * 奖牌目标时间：总里程 ÷ 配置里的平均速度，换赛道无需逐条标定
   * @returns {{gold:number,silver:number,bronze:number}}
   */
  RaceState.prototype.medalTargets = function () {
    var pace = this.config.race.medals;
    var distance = this.track.length * this.totalLaps;
    return {
      gold: distance / pace.gold,
      silver: distance / pace.silver,
      bronze: distance / pace.bronze
    };
  };

  /**
   * 按完赛总用时换算奖牌等级
   * @param {number} time
   * @returns {number|null} 1=金 2=银 3=铜，未达标为 null
   */
  RaceState.prototype.medalForTime = function (time) {
    if (typeof time !== 'number' || !isFinite(time) || time <= 0) return null;
    var targets = this.medalTargets();
    if (time <= targets.gold) return 1;
    if (time <= targets.silver) return 2;
    if (time <= targets.bronze) return 3;
    return null;
  };

  Kart.RaceState = RaceState;
})(typeof globalThis !== 'undefined' ? globalThis : this);
