//作业上传系统 小工具
(function () {
  'use strict';
  function onReady(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  function el(id) { return document.getElementById(id); }

  var GRID_SEL = '.widgets-grid';

  function buildGrid() {
    var page = el('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widgets-grid">' +
        '<div class="widget-entry" id="w-entry-soundlab" data-w="soundlab">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-music"></i></div>' +
          '<div class="widget-entry-name">音效合成器</div>' +
        '</div>' +
      '</div>';
    page.querySelector('.widget-entry').addEventListener('click', openSoundLab);
  }

  /* ============ Sound Lab · 音效合成器 ============ */
  var defaults = {
    wave: 'square', duration: .5, startFreq: 800, endFreq: 200,
    freqMode: 'exponential', volume: .35,
    attack: .01, decay: .1, sustain: .5, release: .2,
    filter: 'allpass', cutoff: 4000, q: 1,
    delay: false, delayTime: .2, feedback: .3,
    reverb: false, reverbMix: .3, distortion: false
  };

  var presets = {
    '按钮点击': { wave: 'sine', duration: .1, startFreq: 1000, endFreq: 500, volume: .25, attack: .001, decay: .04, sustain: 0, release: .04 },
    '成功提示': { wave: 'sine', duration: .5, startFreq: 520, endFreq: 1100, volume: .3, attack: .01, decay: .1, sustain: .5, release: .2 },
    '错误提示': { wave: 'square', duration: .3, startFreq: 220, endFreq: 110, volume: .25, attack: .001, decay: .08, sustain: .3, release: .15 },
    '激光射击': { wave: 'sawtooth', duration: .35, startFreq: 1800, endFreq: 60, volume: .3, attack: .001, decay: .1, sustain: .1, release: .15, filter: 'lowpass', cutoff: 3500 },
    '金币收集': { wave: 'sine', duration: .3, startFreq: 1000, endFreq: 1800, volume: .25, attack: .001, decay: .08, sustain: .2, release: .1 },
    '游戏跳跃': { wave: 'square', duration: .35, startFreq: 180, endFreq: 950, volume: .2, attack: .005, decay: .15, sustain: .2, release: .15 },
    '爆炸': { wave: 'sawtooth', duration: .7, startFreq: 180, endFreq: 35, volume: .4, attack: .001, decay: .3, sustain: .1, release: .3, filter: 'lowpass', cutoff: 800, distortion: true },
    '警告': { wave: 'square', duration: .4, startFreq: 880, endFreq: 660, volume: .2, attack: .005, decay: .05, sustain: .7, release: .1 },
    '水滴': { wave: 'sine', duration: .4, startFreq: 1300, endFreq: 250, volume: .25, attack: .001, decay: .15, sustain: 0, release: .2 },
    '能量充能': { wave: 'sawtooth', duration: 1, startFreq: 100, endFreq: 2000, volume: .2, attack: .2, decay: .2, sustain: .8, release: .3, filter: 'lowpass', cutoff: 3000 },
    '复古游戏': { wave: 'square', duration: .5, startFreq: 300, endFreq: 700, volume: .2, attack: .001, decay: .1, sustain: .4, release: .2 },
    '科幻回声': { wave: 'sine', duration: .6, startFreq: 500, endFreq: 1200, volume: .25, attack: .05, decay: .15, sustain: .5, release: .4, delay: true, reverb: true }
  };

  var context = null, currentNodes = [], live = false;

  function getContext() {
    if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === 'suspended') context.resume();
    return context;
  }
  function getParams() {
    var p = {};
    for (var key in defaults) {
      var e = el('slab-' + key);
      p[key] = e.type === 'checkbox' ? e.checked : (e.type === 'range' ? Number(e.value) : e.value);
    }
    return p;
  }
  function setParams(p) {
    for (var key in p) {
      var e = el('slab-' + key);
      if (!e) continue;
      if (e.type === 'checkbox') e.checked = p[key]; else e.value = p[key];
    }
    update();
  }
  function createImpulse(c) {
    var length = c.sampleRate * 2, buf = c.createBuffer(2, length, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    }
    return buf;
  }
  function makeCurve() {
    var curve = new Float32Array(44100);
    for (var i = 0; i < curve.length; i++) {
      var x = i / (curve.length - 1) * 2 - 1;
      curve[i] = (3.5 * x) / (1 + 3.5 * Math.abs(x));
    }
    return curve;
  }
  function build(c, p, destination, start) {
    start = start || 0;
    var osc = c.createOscillator(), gain = c.createGain();
    osc.type = p.wave;
    osc.frequency.setValueAtTime(p.startFreq, start);
    if (p.freqMode === 'linear') osc.frequency.linearRampToValueAtTime(p.endFreq, start + p.duration);
    else if (p.freqMode === 'exponential') osc.frequency.exponentialRampToValueAtTime(Math.max(1, p.endFreq), start + p.duration);
    var a = Math.min(p.attack, p.duration);
    var d = Math.min(p.decay, Math.max(0, p.duration - a));
    var sustainEnd = Math.max(a + d, p.duration);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.linearRampToValueAtTime(p.volume, start + a);
    gain.gain.linearRampToValueAtTime(Math.max(.0001, p.volume * p.sustain), start + a + d);
    gain.gain.setValueAtTime(Math.max(.0001, p.volume * p.sustain), start + sustainEnd);
    gain.gain.linearRampToValueAtTime(.0001, start + sustainEnd + p.release);
    var node = osc;
    if (p.filter !== 'allpass') {
      var f = c.createBiquadFilter();
      f.type = p.filter; f.frequency.value = p.cutoff; f.Q.value = p.q;
      node.connect(f); node = f;
    }
    if (p.distortion) {
      var dist = c.createWaveShaper();
      dist.curve = makeCurve(); dist.oversample = '4x';
      node.connect(dist); node = dist;
    }
    node.connect(gain);
    var output = gain;
    if (p.delay) {
      var delay = c.createDelay(2), fb = c.createGain(), wet = c.createGain(), mix = c.createGain();
      delay.delayTime.value = p.delayTime; fb.gain.value = p.feedback; wet.gain.value = .45;
      gain.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet);
      mix.gain.value = 1; gain.connect(mix); wet.connect(mix); output = mix;
    }
    if (p.reverb) {
      var conv = c.createConvolver(), rwet = c.createGain(), rdry = c.createGain(), mix2 = c.createGain();
      conv.buffer = createImpulse(c); rwet.gain.value = p.reverbMix; rdry.gain.value = 1 - p.reverbMix;
      output.connect(rdry); output.connect(conv); conv.connect(rwet);
      rdry.connect(mix2); rwet.connect(mix2); output = mix2;
    }
    output.connect(destination);
    osc.start(start);
    osc.stop(start + p.duration + p.release + .05);
    return { osc: osc, gain: gain, stop: function () { try { osc.stop(); } catch (e) {} } };
  }
  function play() {
    stop();
    var c = getContext(), p = getParams();
    var master = c.createGain(); master.gain.value = 1; master.connect(c.destination);
    currentNodes = [build(c, p, master, c.currentTime + .02)];
    live = true;
    el('slab-status').textContent = '正在播放音效...';
    setTimeout(function () { if (live) { live = false; el('slab-status').textContent = '播放完成'; } }, (p.duration + p.release + .1) * 1000);
  }
  function stop() {
    live = false;
    currentNodes.forEach(function (n) { n.stop(); });
    currentNodes = [];
    el('slab-status').textContent = '已停止';
  }
  function writeWav(buffer) {
    var chans = buffer.numberOfChannels, len = buffer.length, sr = buffer.sampleRate;
    var bytes = 44 + len * chans * 2, ab = new ArrayBuffer(bytes), view = new DataView(ab);
    function str(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, chans, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * chans * 2, true);
    view.setUint16(32, chans * 2, true); view.setUint16(34, 16, true); str(36, 'data');
    view.setUint32(40, bytes - 44, true);
    var offset = 44;
    var data = Array.from({ length: chans }, function (_, i) { return buffer.getChannelData(i); });
    for (var i = 0; i < len; i++) {
      for (var ch = 0; ch < chans; ch++) {
        var s = Math.max(-1, Math.min(1, data[ch][i]));
        view.setInt16(offset, s < 0 ? s * 32768 : s * 32767, true);
        offset += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }
  function exportWav() {
    var btn = el('slab-export');
    btn.disabled = true;
    el('slab-status').textContent = '正在渲染 WAV...';
    (function () {
      var p = getParams(), sr = 44100;
      var length = Math.ceil((p.duration + p.release + 2) * sr);
      var offline = new OfflineAudioContext(1, length, sr);
      var output = offline.createGain(); output.connect(offline.destination);
      build(offline, p, output, 0);
      offline.startRendering().then(function (rendered) {
        var url = URL.createObjectURL(writeWav(rendered));
        var a = document.createElement('a');
        a.href = url; a.download = 'sound-effect.wav'; a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
        el('slab-status').textContent = 'WAV 导出完成！';
        btn.disabled = false;
      }).catch(function () { btn.disabled = false; el('slab-status').textContent = '导出失败'; });
    })();
  }
  function update() {
    var ids = ['duration', 'startFreq', 'endFreq', 'volume', 'attack', 'decay', 'sustain', 'release', 'cutoff', 'q', 'delayTime', 'feedback', 'reverbMix'];
    ids.forEach(function (id) {
      var val = Number(el('slab-' + id).value);
      var suffix = id.indexOf('freq') >= 0 ? ' Hz' : (/^(duration|attack|decay|release|delayTime)$/.test(id) ? ' s' : '');
      el('slab-' + id + 'Val').textContent = val.toFixed(2) + suffix;
    });
    draw();
  }
  function draw() {
    var cv = el('slab-visualizer');
    if (!cv) return;
    var ctx2 = cv.getContext('2d'), w = cv.width, h = cv.height, p = getParams();
    ctx2.clearRect(0, 0, w, h);
    ctx2.strokeStyle = '#263b57'; ctx2.lineWidth = 1;
    for (var i = 0; i < 5; i++) { ctx2.beginPath(); ctx2.moveTo(0, i * h / 4); ctx2.lineTo(w, i * h / 4); ctx2.stroke(); }
    var a = p.attack, b = p.decay, s = p.sustain, r = p.release, total = p.duration + r;
    var pts = [[0, 0], [a, p.volume], [a + b, p.volume * s], [p.duration, p.volume * s], [total, 0]];
    function env(t) {
      for (var i = 1; i < pts.length; i++) {
        if (t <= pts[i][0]) {
          var p0 = pts[i - 1], p1 = pts[i];
          return p0[1] + (p1[1] - p0[1]) * (t - p0[0]) / Math.max(.001, p1[0] - p0[0]);
        }
      }
      return 0;
    }
    ctx2.beginPath();
    for (var x = 0; x < w; x++) {
      var t = x / w * total, envv = env(t);
      var freq = p.startFreq + (p.endFreq - p.startFreq) * Math.min(1, t / Math.max(.001, p.duration));
      var phase = t * freq * Math.PI * 2, wave = 0;
      switch (p.wave) {
        case 'sine': wave = Math.sin(phase); break;
        case 'square': wave = Math.sin(phase) >= 0 ? 1 : -1; break;
        case 'sawtooth': wave = 2 * ((phase / (2 * Math.PI)) % 1) - 1; break;
        case 'triangle': wave = 2 / Math.PI * Math.asin(Math.sin(phase)); break;
      }
      var y = h / 2 - wave * envv * 65;
      if (x === 0) ctx2.moveTo(x, y); else ctx2.lineTo(x, y);
    }
    ctx2.strokeStyle = '#66aaff'; ctx2.lineWidth = 2; ctx2.stroke();
    ctx2.beginPath();
    pts.forEach(function (pt, idx) {
      var px = pt[0] / total * w, py = h / 2 - pt[1] * 65;
      if (idx === 0) ctx2.moveTo(px, py); else ctx2.lineTo(px, py);
    });
    ctx2.strokeStyle = '#8ce6cc'; ctx2.lineWidth = 2;
    ctx2.setLineDash([5, 5]); ctx2.stroke(); ctx2.setLineDash([]);
  }

  function rangeControl(configs) {
    var out = '';
    configs.forEach(function (cfg) {
      out += '<div class="slab-control"><label>' + cfg.label + ' <span class="slab-value" id="slab-' + cfg.id + 'Val"></span></label>' +
        '<input id="slab-' + cfg.id + '" type="range" min="' + cfg.min + '" max="' + cfg.max + '" step="' + (cfg.step || 'any') + '" value="' + cfg.val + '"></div>';
    });
    return out;
  }

  function buildSoundLabHTML() {
    return '' +
      '<div class="slab-layout"><div style="min-width:0">' +
      '<section class="slab-panel"><h3>01 / WAVEFORM · 波形</h3><div class="slab-grid2">' +
        '<div class="slab-control"><label>振荡器波形</label><select id="slab-wave">' +
          '<option value="sine">Sine · 正弦波</option><option value="square" selected>Square · 方波</option>' +
          '<option value="sawtooth">Sawtooth · 锯齿波</option><option value="triangle">Triangle · 三角波</option></select></div>' +
        rangeControl([{ id: 'duration', label: '音效时长', min: .05, max: 5, step: .05, val: .5 }]) +
      '</div></section>' +
      '<section class="slab-panel"><h3>02 / FREQUENCY · 频率控制</h3><div class="slab-grid2">' +
        rangeControl([
          { id: 'startFreq', label: '起始频率', min: 20, max: 5000, val: 800 },
          { id: 'endFreq', label: '结束频率', min: 20, max: 5000, val: 200 }
        ]) +
        '<div class="slab-control"><label>频率变化</label><select id="slab-freqMode">' +
          '<option value="exponential">指数变化</option><option value="linear">线性变化</option><option value="none">保持不变</option></select></div>' +
        rangeControl([{ id: 'volume', label: '音量', min: 0, max: 1, step: .01, val: .35 }]) +
      '</div></section>' +
      '<section class="slab-panel"><h3>03 / ADSR ENVELOPE · 音量包络</h3><div class="slab-adsr">' +
        rangeControl([
          { id: 'attack', label: 'Attack', min: .001, max: 2, step: .01, val: .01 },
          { id: 'decay', label: 'Decay', min: .001, max: 2, step: .01, val: .1 },
          { id: 'sustain', label: 'Sustain', min: 0, max: 1, step: .01, val: .5 },
          { id: 'release', label: 'Release', min: .01, max: 3, step: .01, val: .2 }
        ]) + '</div><p class="slab-small">Attack：起音 · Decay：衰减 · Sustain：持续 · Release：释放</p></section>' +
      '<section class="slab-panel"><h3>04 / FILTER · 滤波器</h3><div class="slab-grid2">' +
        '<div class="slab-control"><label>滤波类型</label><select id="slab-filter">' +
          '<option value="allpass">关闭</option><option value="lowpass">Low Pass · 低通</option>' +
          '<option value="highpass">High Pass · 高通</option><option value="bandpass">Band Pass · 带通</option></select></div>' +
        rangeControl([
          { id: 'cutoff', label: '截止频率', min: 100, max: 10000, val: 4000 },
          { id: 'q', label: '共振 Q', min: .1, max: 20, step: .1, val: 1 }
        ]) +
      '</div></section>' +
      '<section class="slab-panel"><h3>05 / EFFECTS · 音效效果</h3>' +
        '<div class="slab-effect"><span>Delay · 延迟</span><input type="checkbox" id="slab-delay"></div>' +
        '<div class="slab-grid2" style="padding:12px 0">' +
          rangeControl([
            { id: 'delayTime', label: '延迟时间', min: .05, max: .8, step: .01, val: .2 },
            { id: 'feedback', label: '延迟反馈', min: 0, max: .85, step: .01, val: .3 }
          ]) +
        '</div>' +
        '<div class="slab-effect"><span>Reverb · 混响</span><input type="checkbox" id="slab-reverb"></div>' +
        '<div class="slab-grid2" style="padding:12px 0">' +
          rangeControl([{ id: 'reverbMix', label: '混响强度', min: 0, max: 1, step: .01, val: .3 }]) +
          '<div class="slab-control"><label>Distortion · 失真</label><input type="checkbox" id="slab-distortion" style="width:20px;height:20px"></div>' +
        '</div>' +
      '</section>' +
      '<section class="slab-panel"><h3>06 / PREVIEW · 波形预览</h3>' +
        '<canvas id="slab-visualizer" width="900" height="180" style="display:block;width:100%;height:145px;background:#111c2c;border:1px solid var(--border);border-radius:9px"></canvas>' +
        '<p class="slab-small">示意波形，根据当前频率和包络参数绘制</p>' +
        '<div class="slab-actions">' +
          '<button type="button" class="primary" id="slab-play"><i class="fa-solid fa-play"></i> 播放音效</button>' +
          '<button type="button" id="slab-stop"><i class="fa-solid fa-stop"></i> 停止</button>' +
          '<button type="button" id="slab-export"><i class="fa-solid fa-download"></i> 导出 WAV</button>' +
          '<button type="button" id="slab-reset"><i class="fa-solid fa-rotate-left"></i> 重置</button>' +
        '</div><p class="slab-small" id="slab-status">准备就绪</p>' +
      '</section></div>' +
      '<aside><section class="slab-panel"><h3>PRESETS · 预设音效</h3>' +
        '<div class="slab-presets" id="slab-presets"></div></section>' +
        '<section class="slab-panel"><h3>INFO · 参数说明</h3><p class="slab-small">' +
        'Frequency：决定音调高低。<br><br>Waveform：决定声音的音色。<br><br>' +
        'ADSR：决定声音随时间的变化。<br><br>Filter：改变声音的频率分布。<br><br>' +
        'Delay：产生重复回声。<br><br>Reverb：模拟空间反射。<br><br>Distortion：增加谐波失真。</p></section></aside>' +
      '</div>';
  }

  function bindSoundLab() {
    var presetsBox = el('slab-presets');
    Object.keys(presets).forEach(function (name) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = name;
      btn.onclick = function () { stop(); setParams(Object.assign({}, defaults, presets[name])); };
      presetsBox.appendChild(btn);
    });
    el('slab-play').onclick = function () { if (window.playSoundFx) window.playSoundFx('tttMove'); play(); };
    el('slab-stop').onclick = function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); stop(); };
    el('slab-export').onclick = function () { if (window.playSoundFx) window.playSoundFx('toast'); exportWav(); };
    el('slab-reset').onclick = function () { if (window.playSoundFx) window.playSoundFx('dialogIn'); stop(); setParams(defaults); };
    for (var id in defaults) {
      var e = el('slab-' + id);
      if (e) { e.addEventListener('input', update); e.addEventListener('change', update); }
    }
    setParams(defaults);
  }

  function openSoundLab() {
    if (window.playSoundFx) window.playSoundFx('dialogIn');
    var page = el('page-widgets');
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="slab-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-wave-square"></i> 音效合成器 · Sound Lab</span></div>' +
        '<div class="widget-view-body">' + buildSoundLabHTML() + '</div>' +
      '</div>';
    el('slab-back').addEventListener('click', function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); buildGrid(); });
    bindSoundLab();
  }

  onReady(function () {
    buildGrid();
    var showTab = true;
    try { showTab = localStorage.getItem('showWidgetsTab') !== '0'; } catch (e) {}
    var btn = document.querySelector('.sidebar-btn[data-page="widgets"]');
    if (btn && !showTab) btn.style.display = 'none';
  });
})();(function () {
  'use strict';
  function onReady(fn) { if (document.readyState !== 'loading') fn(); else document.addEventListener('DOMContentLoaded', fn); }
  function el(id) { return document.getElementById(id); }

  var GRID_SEL = '.widgets-grid';

  function buildGrid() {
    var page = el('page-widgets');
    if (!page) return;
    page.innerHTML =
      '<div class="widgets-grid">' +
        '<div class="widget-entry" id="w-entry-soundlab" data-w="soundlab">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-music"></i></div>' +
          '<div class="widget-entry-name">音效合成器</div>' +
        '</div>' +
      '</div>';
    page.querySelector('.widget-entry').addEventListener('click', openSoundLab);
  }

  /* ============ Sound Lab · 音效合成器 ============ */
  var defaults = {
    wave: 'square', duration: .5, startFreq: 800, endFreq: 200,
    freqMode: 'exponential', volume: .35,
    attack: .01, decay: .1, sustain: .5, release: .2,
    filter: 'allpass', cutoff: 4000, q: 1,
    delay: false, delayTime: .2, feedback: .3,
    reverb: false, reverbMix: .3, distortion: false
  };

  var presets = {
    '按钮点击': { wave: 'sine', duration: .1, startFreq: 1000, endFreq: 500, volume: .25, attack: .001, decay: .04, sustain: 0, release: .04 },
    '成功提示': { wave: 'sine', duration: .5, startFreq: 520, endFreq: 1100, volume: .3, attack: .01, decay: .1, sustain: .5, release: .2 },
    '错误提示': { wave: 'square', duration: .3, startFreq: 220, endFreq: 110, volume: .25, attack: .001, decay: .08, sustain: .3, release: .15 },
    '激光射击': { wave: 'sawtooth', duration: .35, startFreq: 1800, endFreq: 60, volume: .3, attack: .001, decay: .1, sustain: .1, release: .15, filter: 'lowpass', cutoff: 3500 },
    '金币收集': { wave: 'sine', duration: .3, startFreq: 1000, endFreq: 1800, volume: .25, attack: .001, decay: .08, sustain: .2, release: .1 },
    '游戏跳跃': { wave: 'square', duration: .35, startFreq: 180, endFreq: 950, volume: .2, attack: .005, decay: .15, sustain: .2, release: .15 },
    '爆炸': { wave: 'sawtooth', duration: .7, startFreq: 180, endFreq: 35, volume: .4, attack: .001, decay: .3, sustain: .1, release: .3, filter: 'lowpass', cutoff: 800, distortion: true },
    '警告': { wave: 'square', duration: .4, startFreq: 880, endFreq: 660, volume: .2, attack: .005, decay: .05, sustain: .7, release: .1 },
    '水滴': { wave: 'sine', duration: .4, startFreq: 1300, endFreq: 250, volume: .25, attack: .001, decay: .15, sustain: 0, release: .2 },
    '能量充能': { wave: 'sawtooth', duration: 1, startFreq: 100, endFreq: 2000, volume: .2, attack: .2, decay: .2, sustain: .8, release: .3, filter: 'lowpass', cutoff: 3000 },
    '复古游戏': { wave: 'square', duration: .5, startFreq: 300, endFreq: 700, volume: .2, attack: .001, decay: .1, sustain: .4, release: .2 },
    '科幻回声': { wave: 'sine', duration: .6, startFreq: 500, endFreq: 1200, volume: .25, attack: .05, decay: .15, sustain: .5, release: .4, delay: true, reverb: true }
  };

  var context = null, currentNodes = [], live = false;

  function getContext() {
    if (!context) context = new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === 'suspended') context.resume();
    return context;
  }
  function getParams() {
    var p = {};
    for (var key in defaults) {
      var e = el('slab-' + key);
      p[key] = e.type === 'checkbox' ? e.checked : (e.type === 'range' ? Number(e.value) : e.value);
    }
    return p;
  }
  function setParams(p) {
    for (var key in p) {
      var e = el('slab-' + key);
      if (!e) continue;
      if (e.type === 'checkbox') e.checked = p[key]; else e.value = p[key];
    }
    update();
  }
  function createImpulse(c) {
    var length = c.sampleRate * 2, buf = c.createBuffer(2, length, c.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    }
    return buf;
  }
  function makeCurve() {
    var curve = new Float32Array(44100);
    for (var i = 0; i < curve.length; i++) {
      var x = i / (curve.length - 1) * 2 - 1;
      curve[i] = (3.5 * x) / (1 + 3.5 * Math.abs(x));
    }
    return curve;
  }
  function build(c, p, destination, start) {
    start = start || 0;
    var osc = c.createOscillator(), gain = c.createGain();
    osc.type = p.wave;
    osc.frequency.setValueAtTime(p.startFreq, start);
    if (p.freqMode === 'linear') osc.frequency.linearRampToValueAtTime(p.endFreq, start + p.duration);
    else if (p.freqMode === 'exponential') osc.frequency.exponentialRampToValueAtTime(Math.max(1, p.endFreq), start + p.duration);
    var a = Math.min(p.attack, p.duration);
    var d = Math.min(p.decay, Math.max(0, p.duration - a));
    var sustainEnd = Math.max(a + d, p.duration);
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.linearRampToValueAtTime(p.volume, start + a);
    gain.gain.linearRampToValueAtTime(Math.max(.0001, p.volume * p.sustain), start + a + d);
    gain.gain.setValueAtTime(Math.max(.0001, p.volume * p.sustain), start + sustainEnd);
    gain.gain.linearRampToValueAtTime(.0001, start + sustainEnd + p.release);
    var node = osc;
    if (p.filter !== 'allpass') {
      var f = c.createBiquadFilter();
      f.type = p.filter; f.frequency.value = p.cutoff; f.Q.value = p.q;
      node.connect(f); node = f;
    }
    if (p.distortion) {
      var dist = c.createWaveShaper();
      dist.curve = makeCurve(); dist.oversample = '4x';
      node.connect(dist); node = dist;
    }
    node.connect(gain);
    var output = gain;
    if (p.delay) {
      var delay = c.createDelay(2), fb = c.createGain(), wet = c.createGain(), mix = c.createGain();
      delay.delayTime.value = p.delayTime; fb.gain.value = p.feedback; wet.gain.value = .45;
      gain.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet);
      mix.gain.value = 1; gain.connect(mix); wet.connect(mix); output = mix;
    }
    if (p.reverb) {
      var conv = c.createConvolver(), rwet = c.createGain(), rdry = c.createGain(), mix2 = c.createGain();
      conv.buffer = createImpulse(c); rwet.gain.value = p.reverbMix; rdry.gain.value = 1 - p.reverbMix;
      output.connect(rdry); output.connect(conv); conv.connect(rwet);
      rdry.connect(mix2); rwet.connect(mix2); output = mix2;
    }
    output.connect(destination);
    osc.start(start);
    osc.stop(start + p.duration + p.release + .05);
    return { osc: osc, gain: gain, stop: function () { try { osc.stop(); } catch (e) {} } };
  }
  function play() {
    stop();
    var c = getContext(), p = getParams();
    var master = c.createGain(); master.gain.value = 1; master.connect(c.destination);
    currentNodes = [build(c, p, master, c.currentTime + .02)];
    live = true;
    el('slab-status').textContent = '正在播放音效...';
    setTimeout(function () { if (live) { live = false; el('slab-status').textContent = '播放完成'; } }, (p.duration + p.release + .1) * 1000);
  }
  function stop() {
    live = false;
    currentNodes.forEach(function (n) { n.stop(); });
    currentNodes = [];
    el('slab-status').textContent = '已停止';
  }
  function writeWav(buffer) {
    var chans = buffer.numberOfChannels, len = buffer.length, sr = buffer.sampleRate;
    var bytes = 44 + len * chans * 2, ab = new ArrayBuffer(bytes), view = new DataView(ab);
    function str(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); view.setUint32(4, bytes - 8, true); str(8, 'WAVE'); str(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, chans, true);
    view.setUint32(24, sr, true); view.setUint32(28, sr * chans * 2, true);
    view.setUint16(32, chans * 2, true); view.setUint16(34, 16, true); str(36, 'data');
    view.setUint32(40, bytes - 44, true);
    var offset = 44;
    var data = Array.from({ length: chans }, function (_, i) { return buffer.getChannelData(i); });
    for (var i = 0; i < len; i++) {
      for (var ch = 0; ch < chans; ch++) {
        var s = Math.max(-1, Math.min(1, data[ch][i]));
        view.setInt16(offset, s < 0 ? s * 32768 : s * 32767, true);
        offset += 2;
      }
    }
    return new Blob([ab], { type: 'audio/wav' });
  }
  function exportWav() {
    var btn = el('slab-export');
    btn.disabled = true;
    el('slab-status').textContent = '正在渲染 WAV...';
    (function () {
      var p = getParams(), sr = 44100;
      var length = Math.ceil((p.duration + p.release + 2) * sr);
      var offline = new OfflineAudioContext(1, length, sr);
      var output = offline.createGain(); output.connect(offline.destination);
      build(offline, p, output, 0);
      offline.startRendering().then(function (rendered) {
        var url = URL.createObjectURL(writeWav(rendered));
        var a = document.createElement('a');
        a.href = url; a.download = 'sound-effect.wav'; a.click();
        setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
        el('slab-status').textContent = 'WAV 导出完成！';
        btn.disabled = false;
      }).catch(function () { btn.disabled = false; el('slab-status').textContent = '导出失败'; });
    })();
  }
  function update() {
    var ids = ['duration', 'startFreq', 'endFreq', 'volume', 'attack', 'decay', 'sustain', 'release', 'cutoff', 'q', 'delayTime', 'feedback', 'reverbMix'];
    ids.forEach(function (id) {
      var val = Number(el('slab-' + id).value);
      var suffix = id.indexOf('freq') >= 0 ? ' Hz' : (/^(duration|attack|decay|release|delayTime)$/.test(id) ? ' s' : '');
      el('slab-' + id + 'Val').textContent = val.toFixed(2) + suffix;
    });
    draw();
  }
  function draw() {
    var cv = el('slab-visualizer');
    if (!cv) return;
    var ctx2 = cv.getContext('2d'), w = cv.width, h = cv.height, p = getParams();
    ctx2.clearRect(0, 0, w, h);
    ctx2.strokeStyle = '#263b57'; ctx2.lineWidth = 1;
    for (var i = 0; i < 5; i++) { ctx2.beginPath(); ctx2.moveTo(0, i * h / 4); ctx2.lineTo(w, i * h / 4); ctx2.stroke(); }
    var a = p.attack, b = p.decay, s = p.sustain, r = p.release, total = p.duration + r;
    var pts = [[0, 0], [a, p.volume], [a + b, p.volume * s], [p.duration, p.volume * s], [total, 0]];
    function env(t) {
      for (var i = 1; i < pts.length; i++) {
        if (t <= pts[i][0]) {
          var p0 = pts[i - 1], p1 = pts[i];
          return p0[1] + (p1[1] - p0[1]) * (t - p0[0]) / Math.max(.001, p1[0] - p0[0]);
        }
      }
      return 0;
    }
    ctx2.beginPath();
    for (var x = 0; x < w; x++) {
      var t = x / w * total, envv = env(t);
      var freq = p.startFreq + (p.endFreq - p.startFreq) * Math.min(1, t / Math.max(.001, p.duration));
      var phase = t * freq * Math.PI * 2, wave = 0;
      switch (p.wave) {
        case 'sine': wave = Math.sin(phase); break;
        case 'square': wave = Math.sin(phase) >= 0 ? 1 : -1; break;
        case 'sawtooth': wave = 2 * ((phase / (2 * Math.PI)) % 1) - 1; break;
        case 'triangle': wave = 2 / Math.PI * Math.asin(Math.sin(phase)); break;
      }
      var y = h / 2 - wave * envv * 65;
      if (x === 0) ctx2.moveTo(x, y); else ctx2.lineTo(x, y);
    }
    ctx2.strokeStyle = '#66aaff'; ctx2.lineWidth = 2; ctx2.stroke();
    ctx2.beginPath();
    pts.forEach(function (pt, idx) {
      var px = pt[0] / total * w, py = h / 2 - pt[1] * 65;
      if (idx === 0) ctx2.moveTo(px, py); else ctx2.lineTo(px, py);
    });
    ctx2.strokeStyle = '#8ce6cc'; ctx2.lineWidth = 2;
    ctx2.setLineDash([5, 5]); ctx2.stroke(); ctx2.setLineDash([]);
  }

  function rangeControl(configs) {
    var out = '';
    configs.forEach(function (cfg) {
      out += '<div class="slab-control"><label>' + cfg.label + ' <span class="slab-value" id="slab-' + cfg.id + 'Val"></span></label>' +
        '<input id="slab-' + cfg.id + '" type="range" min="' + cfg.min + '" max="' + cfg.max + '" step="' + (cfg.step || 'any') + '" value="' + cfg.val + '"></div>';
    });
    return out;
  }

  function buildSoundLabHTML() {
    return '' +
      '<div class="slab-layout"><div style="min-width:0">' +
      '<section class="slab-panel"><h3>01 / WAVEFORM · 波形</h3><div class="slab-grid2">' +
        '<div class="slab-control"><label>振荡器波形</label><select id="slab-wave">' +
          '<option value="sine">Sine · 正弦波</option><option value="square" selected>Square · 方波</option>' +
          '<option value="sawtooth">Sawtooth · 锯齿波</option><option value="triangle">Triangle · 三角波</option></select></div>' +
        rangeControl([{ id: 'duration', label: '音效时长', min: .05, max: 5, step: .05, val: .5 }]) +
      '</div></section>' +
      '<section class="slab-panel"><h3>02 / FREQUENCY · 频率控制</h3><div class="slab-grid2">' +
        rangeControl([
          { id: 'startFreq', label: '起始频率', min: 20, max: 5000, val: 800 },
          { id: 'endFreq', label: '结束频率', min: 20, max: 5000, val: 200 }
        ]) +
        '<div class="slab-control"><label>频率变化</label><select id="slab-freqMode">' +
          '<option value="exponential">指数变化</option><option value="linear">线性变化</option><option value="none">保持不变</option></select></div>' +
        rangeControl([{ id: 'volume', label: '音量', min: 0, max: 1, step: .01, val: .35 }]) +
      '</div></section>' +
      '<section class="slab-panel"><h3>03 / ADSR ENVELOPE · 音量包络</h3><div class="slab-adsr">' +
        rangeControl([
          { id: 'attack', label: 'Attack', min: .001, max: 2, step: .01, val: .01 },
          { id: 'decay', label: 'Decay', min: .001, max: 2, step: .01, val: .1 },
          { id: 'sustain', label: 'Sustain', min: 0, max: 1, step: .01, val: .5 },
          { id: 'release', label: 'Release', min: .01, max: 3, step: .01, val: .2 }
        ]) + '</div><p class="slab-small">Attack：起音 · Decay：衰减 · Sustain：持续 · Release：释放</p></section>' +
      '<section class="slab-panel"><h3>04 / FILTER · 滤波器</h3><div class="slab-grid2">' +
        '<div class="slab-control"><label>滤波类型</label><select id="slab-filter">' +
          '<option value="allpass">关闭</option><option value="lowpass">Low Pass · 低通</option>' +
          '<option value="highpass">High Pass · 高通</option><option value="bandpass">Band Pass · 带通</option></select></div>' +
        rangeControl([
          { id: 'cutoff', label: '截止频率', min: 100, max: 10000, val: 4000 },
          { id: 'q', label: '共振 Q', min: .1, max: 20, step: .1, val: 1 }
        ]) +
      '</div></section>' +
      '<section class="slab-panel"><h3>05 / EFFECTS · 音效效果</h3>' +
        '<div class="slab-effect"><span>Delay · 延迟</span><input type="checkbox" id="slab-delay"></div>' +
        '<div class="slab-grid2" style="padding:12px 0">' +
          rangeControl([
            { id: 'delayTime', label: '延迟时间', min: .05, max: .8, step: .01, val: .2 },
            { id: 'feedback', label: '延迟反馈', min: 0, max: .85, step: .01, val: .3 }
          ]) +
        '</div>' +
        '<div class="slab-effect"><span>Reverb · 混响</span><input type="checkbox" id="slab-reverb"></div>' +
        '<div class="slab-grid2" style="padding:12px 0">' +
          rangeControl([{ id: 'reverbMix', label: '混响强度', min: 0, max: 1, step: .01, val: .3 }]) +
          '<div class="slab-control"><label>Distortion · 失真</label><input type="checkbox" id="slab-distortion" style="width:20px;height:20px"></div>' +
        '</div>' +
      '</section>' +
      '<section class="slab-panel"><h3>06 / PREVIEW · 波形预览</h3>' +
        '<canvas id="slab-visualizer" width="900" height="180" style="display:block;width:100%;height:145px;background:#111c2c;border:1px solid var(--border);border-radius:9px"></canvas>' +
        '<p class="slab-small">示意波形，根据当前频率和包络参数绘制</p>' +
        '<div class="slab-actions">' +
          '<button type="button" class="primary" id="slab-play"><i class="fa-solid fa-play"></i> 播放音效</button>' +
          '<button type="button" id="slab-stop"><i class="fa-solid fa-stop"></i> 停止</button>' +
          '<button type="button" id="slab-export"><i class="fa-solid fa-download"></i> 导出 WAV</button>' +
          '<button type="button" id="slab-reset"><i class="fa-solid fa-rotate-left"></i> 重置</button>' +
        '</div><p class="slab-small" id="slab-status">准备就绪</p>' +
      '</section></div>' +
      '<aside><section class="slab-panel"><h3>PRESETS · 预设音效</h3>' +
        '<div class="slab-presets" id="slab-presets"></div></section>' +
        '<section class="slab-panel"><h3>INFO · 参数说明</h3><p class="slab-small">' +
        'Frequency：决定音调高低。<br><br>Waveform：决定声音的音色。<br><br>' +
        'ADSR：决定声音随时间的变化。<br><br>Filter：改变声音的频率分布。<br><br>' +
        'Delay：产生重复回声。<br><br>Reverb：模拟空间反射。<br><br>Distortion：增加谐波失真。</p></section></aside>' +
      '</div>';
  }

  function bindSoundLab() {
    var presetsBox = el('slab-presets');
    Object.keys(presets).forEach(function (name) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = name;
      btn.onclick = function () { stop(); setParams(Object.assign({}, defaults, presets[name])); };
      presetsBox.appendChild(btn);
    });
    el('slab-play').onclick = function () { if (window.playSoundFx) window.playSoundFx('tttMove'); play(); };
    el('slab-stop').onclick = function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); stop(); };
    el('slab-export').onclick = function () { if (window.playSoundFx) window.playSoundFx('toast'); exportWav(); };
    el('slab-reset').onclick = function () { if (window.playSoundFx) window.playSoundFx('dialogIn'); stop(); setParams(defaults); };
    for (var id in defaults) {
      var e = el('slab-' + id);
      if (e) { e.addEventListener('input', update); e.addEventListener('change', update); }
    }
    setParams(defaults);
  }

  function openSoundLab() {
    if (window.playSoundFx) window.playSoundFx('dialogIn');
    var page = el('page-widgets');
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="slab-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-wave-square"></i> 音效合成器 · Sound Lab</span></div>' +
        '<div class="widget-view-body">' + buildSoundLabHTML() + '</div>' +
      '</div>';
    el('slab-back').addEventListener('click', function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); buildGrid(); });
    bindSoundLab();
  }

  onReady(function () {
    buildGrid();
    var showTab = true;
    try { showTab = localStorage.getItem('showWidgetsTab') !== '0'; } catch (e) {}
    var btn = document.querySelector('.sidebar-btn[data-page="widgets"]');
    if (btn && !showTab) btn.style.display = 'none';
  });
})();