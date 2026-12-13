/*!
 * tests/helpers/mock-web-audio.js — WebAudio 节点模拟（仅测试用）
 * ---------------------------------------------------------------------------
 * 目的：在 Node 里执行 H5AudioEngine 的真实合成路径，捕获 API 用法错误
 *       （例如把 GainNode 当成 AudioParam 调用 setTargetAtTime）。
 *
 * 严格按 WebAudio 规范建模：
 *   - GainNode 只有 gain 参数，节点本身没有 setTargetAtTime
 *   - OscillatorNode 有 frequency / detune 参数
 *   - BiquadFilterNode 有 frequency / Q / gain 参数
 *   - AudioBufferSourceNode 有 buffer / loop / start / stop
 *
 * 所有 AudioParam 的方法会记录调用轨迹，便于断言目标值与时间常数。
 */
'use strict';

function makeParam(name) {
  return {
    name: name,
    value: 0,
    calls: [],
    setValueAtTime: function (value, time) {
      this.value = value;
      this.calls.push({ method: 'setValueAtTime', value: value, time: time });
    },
    exponentialRampToValueAtTime: function (value, time) {
      this.value = value;
      this.calls.push({
        method: 'exponentialRampToValueAtTime', value: value, time: time
      });
    },
    setTargetAtTime: function (value, time, constant) {
      this.value = value;
      this.calls.push({
        method: 'setTargetAtTime', value: value, time: time,
        timeConstant: constant
      });
    },
    linearRampToValueAtTime: function (value, time) {
      this.value = value;
      this.calls.push({
        method: 'linearRampToValueAtTime', value: value, time: time
      });
    }
  };
}

function makeNode(type) {
  return {
    nodeType: type,
    connect: function () { return this; },
    disconnect: function () {}
  };
}

function createMockAudioContextClass(instances) {
  function MockAudioContext() {
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = 'running';
    this.destination = makeNode('destination');
    this.resumeCalls = 0;
    this.suspendCalls = 0;
    this.created = {
      gains: [],
      oscillators: [],
      filters: [],
      sources: [],
      buffers: [],
      shapers: []
    };
    instances.push(this);
  }

  MockAudioContext.prototype.createGain = function () {
    var node = makeNode('gain');
    node.gain = makeParam('gain');
    this.created.gains.push(node);
    return node;
  };

  MockAudioContext.prototype.createOscillator = function () {
    var node = makeNode('oscillator');
    node.type = 'sine';
    node.frequency = makeParam('frequency');
    node.detune = makeParam('detune');
    node.started = false;
    node.stopped = false;
    node.start = function () { this.started = true; };
    node.stop = function () { this.stopped = true; };
    this.created.oscillators.push(node);
    return node;
  };

  MockAudioContext.prototype.createBiquadFilter = function () {
    var node = makeNode('biquad');
    node.type = 'lowpass';
    node.frequency = makeParam('frequency');
    node.Q = makeParam('Q');
    node.gain = makeParam('gain');
    this.created.filters.push(node);
    return node;
  };

  MockAudioContext.prototype.createWaveShaper = function () {
    var node = makeNode('wave-shaper');
    node.curve = null;
    node.oversample = 'none';
    this.created.shapers.push(node);
    return node;
  };

  MockAudioContext.prototype.createBufferSource = function () {
    var node = makeNode('buffer-source');
    node.buffer = null;
    node.loop = false;
    node.started = false;
    node.stopped = false;
    node.start = function () { this.started = true; };
    node.stop = function () { this.stopped = true; };
    this.created.sources.push(node);
    return node;
  };

  MockAudioContext.prototype.createBuffer = function (channels, length, rate) {
    var data = new Float32Array(length);
    var buffer = {
      numberOfChannels: channels,
      length: length,
      sampleRate: rate,
      getChannelData: function () { return data; }
    };
    this.created.buffers.push(buffer);
    return buffer;
  };

  MockAudioContext.prototype.resume = function () {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  };

  MockAudioContext.prototype.suspend = function () {
    this.suspendCalls += 1;
    this.state = 'suspended';
    return Promise.resolve();
  };

  return MockAudioContext;
}

/**
 * 安装模拟 AudioContext 到 globalThis
 * @returns {{instances:Array, restore:()=>void}}
 */
function installMockWebAudio() {
  var instances = [];
  var originalAudioContext = globalThis.AudioContext;
  var originalWebkit = globalThis.webkitAudioContext;

  globalThis.AudioContext = createMockAudioContextClass(instances);
  delete globalThis.webkitAudioContext;

  return {
    instances: instances,
    restore: function () {
      if (originalAudioContext === undefined) delete globalThis.AudioContext;
      else globalThis.AudioContext = originalAudioContext;

      if (originalWebkit === undefined) delete globalThis.webkitAudioContext;
      else globalThis.webkitAudioContext = originalWebkit;
    }
  };
}

module.exports = { installMockWebAudio: installMockWebAudio };
