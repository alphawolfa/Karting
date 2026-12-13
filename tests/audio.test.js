/*!
 * tests/audio.test.js — 音效系统单元测试
 * ---------------------------------------------------------------------------
 * 运行：node --test tests/
 *
 * 覆盖两层：
 *   1) engine/audio.js  SoundDirector —— 纯逻辑的边沿调度（不依赖浏览器）
 *   2) adapter/h5-audio.js H5AudioEngine —— WebAudio 合成路径（用节点模拟）
 *
 * 设计要点：模拟 AudioContext 严格区分 AudioNode 与 AudioParam，
 *           因此"把 GainNode 当 AudioParam 用"这类错误会直接让测试失败。
 */
'use strict';

var describe = require('node:test').describe;
var it = require('node:test').it;
var beforeEach = require('node:test').beforeEach;
var afterEach = require('node:test').afterEach;
var assert = require('node:assert/strict');
var path = require('path');

var installMockWebAudio = require('./helpers/mock-web-audio.js').installMockWebAudio;

var SRC = path.join(__dirname, '..', 'src');
require(path.join(SRC, 'config.js'));
require(path.join(SRC, 'engine/audio.js'));
require(path.join(SRC, 'adapter/h5-audio.js'));

var Kart = globalThis.Kart;
var config = Kart.CONFIG;

/* ============================ 测试辅助 ============================ */

function createAdapterSpy() {
  var spy = {
    calls: { enabled: [], sfx: [], engines: [] },
    audioSetEnabled: function (value) {
      spy.calls.enabled.push(value);
    },
    audioSfx: function (name, opts) {
      spy.calls.sfx.push({ name: name, opts: opts });
    },
    audioEngine: function (state) {
      spy.calls.engines.push(state);
    }
  };
  return spy;
}

function sfxNames(spy) {
  return spy.calls.sfx.map(function (item) { return item.name; });
}

function makeScene(options) {
  options = options || {};
  var race = Object.assign({
    state: 'countdown',
    countdown: 3,
    isCountdown: function () { return this.state === 'countdown'; }
  }, options.race || {});
  var player = Object.assign({
    forwardSpeed: 0,
    drifting: false,
    slip: 0,
    driftLevel: 0,
    nitroActive: false,
    boostTime: 0,
    offTrack: false
  }, options.player || {});
  var racer = Object.assign({
    lap: 0,
    finished: false
  }, options.racer || {});

  return { race: race, player: player, playerRacer: racer };
}

/** 走完倒计时进入比赛，并清空此前的音效记录 */
function startRacing(director, spy, scene) {
  director.update(scene);           // 3
  scene.race.state = 'racing';
  scene.race.countdown = 0;
  director.update(scene);           // GO
  spy.calls.sfx.length = 0;
  spy.calls.engines.length = 0;
}

function lastItem(list) {
  return list[list.length - 1];
}

/* ============================ SoundDirector ============================ */

describe('SoundDirector 边沿调度', function () {

  it('倒计时 3/2/1 各响一次，结束后只响一次 GO', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();

    director.update(scene);                 // 3
    scene.race.countdown = 2.5;             // 仍显示 3
    director.update(scene);
    scene.race.countdown = 2;
    director.update(scene);
    scene.race.countdown = 1;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['countdown', 'countdown', 'countdown']);

    scene.race.state = 'racing';
    scene.race.countdown = 0;
    director.update(scene);
    director.update(scene);
    assert.deepEqual(sfxNames(spy).slice(3), ['go']);
  });

  it('持续音映射速度 / 漂移 / 氮气 / 加速 / 出界，并钳制 0~1', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();

    scene.player.forwardSpeed = config.physics.maxSpeed * 0.5;
    scene.player.drifting = true;
    scene.player.slip = 3.5;
    scene.player.nitroActive = true;
    scene.player.boostTime = 0.5;
    scene.player.offTrack = true;
    director.update(scene);

    var state = lastItem(spy.calls.engines);
    assert.equal(state.on, true);
    assert.equal(state.speed, 0.5);
    assert.equal(state.drift, 0.5);
    assert.equal(state.nitro, true);
    assert.equal(state.boost, true);
    assert.equal(state.offTrack, true);

    scene.player.forwardSpeed = -config.physics.maxSpeed * 3;
    scene.player.slip = 100;
    director.update(scene);
    state = lastItem(spy.calls.engines);
    assert.equal(state.speed, 1, '超速与倒车都归一化到 0~1');
    assert.equal(state.drift, 1, '滑移量超过上限时钳制为 1');
  });

  it('过圈播放提示音，最后一圈冲线只播放完赛音', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();
    startRacing(director, spy, scene);

    scene.playerRacer.lap = 1;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['lap']);

    spy.calls.sfx.length = 0;
    scene.playerRacer.lap = 3;
    scene.playerRacer.finished = true;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['finish']);
  });

  it('氮气点火与漂移加速只在边沿触发', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();
    startRacing(director, spy, scene);

    scene.player.nitroActive = true;
    director.update(scene);
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['nitro'], '持续按住不重复点火');

    scene.player.nitroActive = false;
    director.update(scene);
    scene.player.nitroActive = true;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['nitro', 'nitro'], '松开再按可再次点火');

    spy.calls.sfx.length = 0;
    scene.player.boostTime = 0.8;
    director.update(scene);
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['boost'], '加速时长保持时不重复播放');

    scene.player.boostTime = 0.3;
    director.update(scene);
    scene.player.boostTime = 0.9;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['boost', 'boost'], '新的加速可再次触发');
  });

  it('蓄力等级上升逐级触发，并携带等级与音量', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();
    startRacing(director, spy, scene);

    scene.player.driftLevel = 1;
    director.update(scene);
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['tier']);

    scene.player.driftLevel = 3;
    director.update(scene);
    var tierEvents = spy.calls.sfx.filter(function (item) {
      return item.name === 'tier';
    });
    assert.equal(tierEvents.length, 2);
    assert.equal(tierEvents[1].opts.level, 3);
    assert.equal(tierEvents[1].opts.volume, 1, '三级音量封顶为 1');

    spy.calls.sfx.length = 0;
    scene.player.driftLevel = 0;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), [], '降级不发声');
  });

  it('碰撞按冲击强度缩放音量，UI 点击单独发声', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);

    director.impact('kart', 10);
    director.impact('obstacle', 30);
    director.impact('kart', 1);
    director.ui();

    assert.deepEqual(sfxNames(spy), ['impact', 'obstacle', 'impact', 'ui']);
    assert.equal(spy.calls.sfx[0].opts.volume, 0.5);
    assert.equal(spy.calls.sfx[1].opts.volume, 1, '大冲击音量封顶');
    assert.equal(spy.calls.sfx[2].opts.volume, 0.25, '小冲击有最低音量');
  });

  it('关闭音效后停止持续音并屏蔽全部事件，重新开启后恢复', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();
    startRacing(director, spy, scene);

    director.setEnabled(false);
    assert.deepEqual(spy.calls.enabled, [false]);
    assert.equal(lastItem(spy.calls.engines).on, false, '关闭时持续音淡出');

    var engineCount = spy.calls.engines.length;
    director.update(scene);
    director.ui();
    director.impact('kart', 20);
    assert.equal(spy.calls.engines.length, engineCount, '关闭后不再更新持续音');
    assert.deepEqual(sfxNames(spy), [], '关闭后一次性音效也被屏蔽');

    director.setEnabled(true);
    assert.deepEqual(spy.calls.enabled, [false, true]);
    director.update(scene);
    assert.equal(lastItem(spy.calls.engines).on, true, '重新开启后持续音恢复');
  });

  it('reset 清空边沿状态，下一局重新从倒计时 3 开始', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();
    startRacing(director, spy, scene);

    director.reset();
    assert.equal(lastItem(spy.calls.engines).on, false, 'reset 停掉持续音');

    scene.race.state = 'countdown';
    scene.race.countdown = 3;
    scene.playerRacer.lap = 0;
    scene.playerRacer.finished = false;
    scene.player.nitroActive = false;
    scene.player.boostTime = 0;
    scene.player.driftLevel = 0;

    spy.calls.sfx.length = 0;
    director.update(scene);
    assert.deepEqual(sfxNames(spy), ['countdown']);
  });

  it('pause 幂等：只发送一次静音', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);
    var scene = makeScene();
    startRacing(director, spy, scene);

    var before = spy.calls.engines.length;
    director.pause();
    director.pause();
    assert.equal(spy.calls.engines.length, before + 1);
    assert.equal(lastItem(spy.calls.engines).on, false);

    director.update(scene);
    assert.equal(lastItem(spy.calls.engines).on, true, '恢复更新后持续音重新打开');
  });

  it('缺少比赛 / 车辆对象时安全返回', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);

    assert.doesNotThrow(function () {
      director.update({});
      director.update({ race: {} });
    });
    assert.deepEqual(sfxNames(spy), []);
    assert.equal(spy.calls.engines.length, 0);
  });

  it('道具音效原样转发，关闭音效后静默', function () {
    var spy = createAdapterSpy();
    var director = new Kart.SoundDirector(spy, config);

    director.item('pickup');
    director.item('launch', { volume: 0.5 });
    assert.deepEqual(sfxNames(spy), ['pickup', 'launch']);
    assert.equal(spy.calls.sfx[1].opts.volume, 0.5);

    director.setEnabled(false);
    director.item('itemHit');
    assert.equal(spy.calls.sfx.length, 2, '关闭后不再转发');
  });
});

/* ============================ H5AudioEngine ============================ */

describe('H5AudioEngine 合成', function () {
  var mock = null;

  beforeEach(function () {
    mock = installMockWebAudio();
  });

  afterEach(function () {
    mock.restore();
  });

  function createEngine() {
    var engine = new Kart.H5AudioEngine(config.audio);
    engine.unlock();
    return engine;
  }

  it('unlock 创建上下文、总线和噪声缓冲，重复调用不重建', function () {
    var engine = new Kart.H5AudioEngine(config.audio);
    assert.equal(engine.ctx, null, '构造时不创建 AudioContext');

    engine.unlock();
    assert.ok(engine.ctx);
    assert.equal(mock.instances.length, 1);
    assert.equal(engine.master.gain.value, config.audio.masterVolume);
    assert.equal(engine.engineBus.gain.value, config.audio.engineVolume);
    assert.ok(engine.noiseBuffer);
    assert.equal(engine.noiseBuffer.sampleRate, engine.ctx.sampleRate);
    assert.equal(engine.noiseBuffer.length,
      Math.floor(engine.ctx.sampleRate * 1.5));

    var ctx = engine.ctx;
    engine.unlock();
    assert.equal(engine.ctx, ctx);
    assert.equal(mock.instances.length, 1, '手势重复触发不会重建上下文');
  });

  it('unlock 会恢复挂起的上下文', function () {
    var engine = createEngine();
    engine.ctx.state = 'suspended';
    engine.unlock();
    assert.equal(engine.ctx.state, 'running');
    assert.equal(engine.ctx.resumeCalls, 1);
  });

  it('setEnabled 切换总音量目标值', function () {
    var engine = createEngine();

    engine.setEnabled(false);
    var call = lastItem(engine.master.gain.calls);
    assert.equal(call.method, 'setTargetAtTime');
    assert.equal(call.value, 0);

    engine.setEnabled(true);
    call = lastItem(engine.master.gain.calls);
    assert.equal(call.value, config.audio.masterVolume);
  });

  it('18 种一次性音效创建正确的节点数量', function () {
    var engine = createEngine();
    var ctx = engine.ctx;
    var expected = {
      countdown: { oscillators: 1, sources: 0 },
      go: { oscillators: 1, sources: 0 },
      lap: { oscillators: 2, sources: 0 },
      finish: { oscillators: 4, sources: 0 },
      impact: { oscillators: 1, sources: 1 },
      obstacle: { oscillators: 1, sources: 1 },
      boost: { oscillators: 1, sources: 1 },
      nitro: { oscillators: 1, sources: 1 },
      tier: { oscillators: 2, sources: 0 },
      ui: { oscillators: 1, sources: 0 },
      pickup: { oscillators: 2, sources: 0 },
      launch: { oscillators: 1, sources: 1 },
      shieldUp: { oscillators: 2, sources: 0 },
      itemHit: { oscillators: 1, sources: 1 },
      shieldBlock: { oscillators: 2, sources: 0 },
      drop: { oscillators: 1, sources: 1 },
      nitroFill: { oscillators: 2, sources: 1 },
      bananaHit: { oscillators: 2, sources: 0 }
    };

    Object.keys(expected).forEach(function (name) {
      var oscBefore = ctx.created.oscillators.length;
      var srcBefore = ctx.created.sources.length;
      engine.sfx(name, { volume: 0.8, level: 3 });
      assert.equal(ctx.created.oscillators.length - oscBefore,
        expected[name].oscillators, name + ' 振荡器数量');
      assert.equal(ctx.created.sources.length - srcBefore,
        expected[name].sources, name + ' 噪声源数量');
    });
  });

  it('未解锁或已静音时不创建任何音效节点', function () {
    var engine = new Kart.H5AudioEngine(config.audio);
    var thrown = null;
    try {
      engine.sfx('go');
      engine.engine({ on: true, speed: 1 });
    } catch (e) {
      thrown = e;
    }
    assert.equal(thrown, null, '未解锁调用不抛错');
    assert.equal(engine.ctx, null);

    var ready = createEngine();
    ready.setEnabled(false);
    var oscBefore = ready.ctx.created.oscillators.length;
    ready.sfx('go');
    assert.equal(ready.ctx.created.oscillators.length, oscBefore,
      '静音后不再创建音效节点');
  });

  it('持续音创建一次并映射速度 / 漂移 / 氮气 / 出界', function () {
    var engine = createEngine();
    var ctx = engine.ctx;

    engine.engine({
      on: true, speed: 0.5, drift: 0.4,
      nitro: true, boost: true, offTrack: true
    });

    assert.ok(engine._engine);
    assert.equal(ctx.created.oscillators.length, 4,
      '三层振荡 + 点火脉冲 LFO');
    assert.equal(ctx.created.sources.length, 4,
      '排气 / 胎噪 / 氮气 / 出界四路噪声');
    assert.equal(ctx.created.shapers.length, 1, '软削波失真节点');

    var e = engine._engine;
    var freq = 55 + 0.5 * 175 + 14;
    assert.equal(e.o1.frequency.value, freq);
    assert.equal(e.o2.frequency.value, freq);
    assert.equal(e.o3.frequency.value, freq * 2);
    assert.equal(e.lfo.frequency.value, freq, '点火脉冲跟随转速');
    assert.equal(e.filter.frequency.value, 500 + 0.5 * 2600 + 250);
    assert.ok(Math.abs(e.base.gain.value - (0.045 + 0.5 * 0.085)) < 1e-9);
    assert.ok(Math.abs(e.exhaust.gain.gain.value -
      (0.02 + 0.5 * 0.055)) < 1e-9, '排气嘶吼随转速增大');
    // 关键回归点：drift / nitro / off 是 { gain: GainNode }，
    // 增益参数在 gain.gain，而不是节点本身
    assert.ok(Math.abs(e.drift.gain.gain.value - 0.4 * 0.12) < 1e-9);
    assert.equal(e.nitro.gain.gain.value, 0.07);
    assert.equal(e.off.gain.gain.value, 0.09);
  });

  it('关闭持续音时各声部平滑归零，重复调用不重建节点', function () {
    var engine = createEngine();
    var ctx = engine.ctx;
    engine.engine({ on: true, speed: 0.8, drift: 0.5 });

    var e = engine._engine;
    var oscCount = ctx.created.oscillators.length;
    var srcCount = ctx.created.sources.length;

    engine.engine({ on: false, speed: 0, drift: 0 });
    assert.equal(e.base.gain.value, 0.0001);
    assert.equal(e.exhaust.gain.gain.value, 0.0001);
    assert.equal(e.drift.gain.gain.value, 0.0001);
    assert.equal(e.nitro.gain.gain.value, 0.0001);
    assert.equal(e.off.gain.gain.value, 0.0001);

    engine.engine({ on: true, speed: 0.3, drift: 0.1 });
    assert.equal(engine._engine, e);
    assert.equal(ctx.created.oscillators.length, oscCount);
    assert.equal(ctx.created.sources.length, srcCount);
  });

  it('速度与漂移量超出范围时钳制到 0~1', function () {
    var engine = createEngine();
    engine.engine({ on: true, speed: 5, drift: 5 });

    var e = engine._engine;
    assert.equal(e.o1.frequency.value, 55 + 175);
    assert.ok(Math.abs(e.drift.gain.gain.value - 0.12) < 1e-9);
  });

  it('总开关关闭时持续音也保持静音', function () {
    var engine = createEngine();
    engine.setEnabled(false);
    engine.engine({ on: true, speed: 1, drift: 1 });

    var e = engine._engine;
    assert.equal(e.base.gain.value, 0.0001);
    assert.equal(e.exhaust.gain.gain.value, 0.0001);
    assert.equal(e.drift.gain.gain.value, 0.0001);
    assert.equal(e.nitro.gain.gain.value, 0.0001);
    assert.equal(e.off.gain.gain.value, 0.0001);
  });

  it('suspend / resume 只在状态需要时调用上下文', function () {
    var engine = createEngine();

    engine.suspend();
    assert.equal(engine.ctx.state, 'suspended');
    assert.equal(engine.ctx.suspendCalls, 1);

    engine.resume();
    assert.equal(engine.ctx.state, 'running');
    assert.equal(engine.ctx.resumeCalls, 1);

    engine.resume();
    assert.equal(engine.ctx.resumeCalls, 1, '运行中重复 resume 不重复调用');
  });

  it('无 WebAudio 环境时全部接口静默降级', function () {
    var savedAudioContext = globalThis.AudioContext;
    var savedWebkit = globalThis.webkitAudioContext;
    delete globalThis.AudioContext;
    delete globalThis.webkitAudioContext;

    try {
      var engine = new Kart.H5AudioEngine(config.audio);
      assert.doesNotThrow(function () {
        engine.unlock();
        engine.setEnabled(false);
        engine.setEnabled(true);
        engine.sfx('countdown');
        engine.engine({ on: true, speed: 0.5, drift: 0.2 });
        engine.suspend();
        engine.resume();
      });
      assert.equal(engine.ctx, null);
      assert.equal(engine._engine, null);
    } finally {
      globalThis.AudioContext = savedAudioContext;
      globalThis.webkitAudioContext = savedWebkit;
    }
  });
});
