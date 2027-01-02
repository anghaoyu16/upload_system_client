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
        '<div class="widget-entry" id="w-entry-convert" data-w="convert">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-right-left"></i></div>' +
          '<div class="widget-entry-name">格式转化</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-screenshot" data-w="screenshot">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-expand"></i></div>' +
          '<div class="widget-entry-name">截图工具</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-record" data-w="record">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-video"></i></div>' +
          '<div class="widget-entry-name">录制工具</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-imageedit" data-w="imageedit">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-pen-ruler"></i></div>' +
          '<div class="widget-entry-name">图片编辑</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-soundlab" data-w="soundlab">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-wave-square"></i></div>' +
          '<div class="widget-entry-name">音效合成器</div>' +
        '</div>' +
      '</div>';
    var wcv = page.querySelector('#w-entry-convert');
    if (wcv) wcv.addEventListener('click', function () { if (window.openFormatConvert) window.openFormatConvert(); });
    page.querySelector('#w-entry-soundlab').addEventListener('click', openSoundLab);
    var wmusic = page.querySelector('#w-entry-music');
    if (wmusic) wmusic.addEventListener('click', function () { if (window.openMusicSynth) window.openMusicSynth(); });
    var wss = page.querySelector('#w-entry-screenshot');
    if (wss) wss.addEventListener('click', function () { if (window.openScreenshotTool) window.openScreenshotTool(); });
    var wrs = page.querySelector('#w-entry-record');
    if (wrs) wrs.addEventListener('click', function () { if (window.openRecordTool) window.openRecordTool(); });
    var wie = page.querySelector('#w-entry-imageedit');
    if (wie) wie.addEventListener('click', function () {
      if (window.electronAPI && window.electronAPI.imageEditorPickImage) window.electronAPI.imageEditorPickImage();
    });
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
    el('slab-back').addEventListener('click', function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); window.__widgetsBuildGrid ? window.__widgetsBuildGrid() : buildGrid(); });
    bindSoundLab();
  }
  window.openSoundLab = openSoundLab;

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
        '<div class="widget-entry" id="w-entry-convert" data-w="convert">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-right-left"></i></div>' +
          '<div class="widget-entry-name">格式转化</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-screenshot" data-w="screenshot">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-expand"></i></div>' +
          '<div class="widget-entry-name">截图工具</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-record" data-w="record">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-video"></i></div>' +
          '<div class="widget-entry-name">录制工具</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-imageedit" data-w="imageedit">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-pen-ruler"></i></div>' +
          '<div class="widget-entry-name">图片编辑</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-ssh" data-w="ssh">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-network-wired"></i></div>' +
          '<div class="widget-entry-name">SSH 管理</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-remote" data-w="remote">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-tower-broadcast"></i></div>' +
          '<div class="widget-entry-name">远程协助</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-notify" data-w="notify">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-bell"></i></div>' +
          '<div class="widget-entry-name">发送系统通知</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-soundlab" data-w="soundlab">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-wave-square"></i></div>' +
          '<div class="widget-entry-name">音效合成器</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-music" data-w="music">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-music"></i></div>' +
          '<div class="widget-entry-name">音乐合成器</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-calc" data-w="calc">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-calculator"></i></div>' +
          '<div class="widget-entry-name">计算器</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-blocks" data-w="blocks">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-window-restore"></i></div>' +
          '<div class="widget-entry-name">窗口控制工具(实验性)</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-survey" data-w="survey" style="display:none;">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-clipboard-list"></i></div>' +
          '<div class="widget-entry-name">收集表管理</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-userlist" data-w="userlist" style="display:none;">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-users"></i></div>' +
          '<div class="widget-entry-name">用户列表</div>' +
        '</div>' +
        '<div class="widget-entry" id="w-entry-devices" data-w="devices" style="display:none;">' +
          '<div class="widget-entry-icon"><i class="fa-solid fa-network-wired"></i></div>' +
          '<div class="widget-entry-name">查看其他设备状态</div>' +
        '</div>' +
      '</div>';
    page.querySelector('#w-entry-soundlab').addEventListener('click', openSoundLab);
    var wmusic = page.querySelector('#w-entry-music');
    if (wmusic) wmusic.addEventListener('click', function () { if (window.openMusicSynth) window.openMusicSynth(); });
    var wss = page.querySelector('#w-entry-screenshot');
    if (wss) wss.addEventListener('click', function () { if (window.openScreenshotTool) window.openScreenshotTool(); });
    var wrs = page.querySelector('#w-entry-record');
    if (wrs) wrs.addEventListener('click', function () { if (window.openRecordTool) window.openRecordTool(); });
    var wie = page.querySelector('#w-entry-imageedit');
    if (wie) wie.addEventListener('click', function () {
      if (window.electronAPI && window.electronAPI.imageEditorPickImage) window.electronAPI.imageEditorPickImage();
    });
    var wcv2 = page.querySelector('#w-entry-convert');
    if (wcv2) wcv2.addEventListener('click', function () { if (window.openFormatConvert) window.openFormatConvert(); });
    var wremote = page.querySelector('#w-entry-remote');
    if (wremote) wremote.addEventListener('click', function () { if (window.openRemoteAssist) window.openRemoteAssist(); });
    var wssh = page.querySelector('#w-entry-ssh');
    if (wssh) wssh.addEventListener('click', function () { if (window.openSshTool) window.openSshTool(); });
    var wnf = page.querySelector('#w-entry-notify');
    if (wnf) wnf.addEventListener('click', function () { if (window.openNotifyTool) window.openNotifyTool(); });
    var wcalc = page.querySelector('#w-entry-calc');
    if (wcalc) wcalc.addEventListener('click', openCalculator);
    page.querySelector('#w-entry-blocks').addEventListener('click', openBlocksLab);
    var wsv = page.querySelector('#w-entry-survey');
    if (wsv) wsv.addEventListener('click', function () { if (window.openSurveyAdmin) window.openSurveyAdmin(); });
    var wlu = page.querySelector('#w-entry-userlist');
    if (wlu) wlu.addEventListener('click', function () { if (window.openUserList) window.openUserList(); });
    var wdv = page.querySelector('#w-entry-devices');
    if (wdv) wdv.addEventListener('click', function () { if (window.openDevicesStatus) window.openDevicesStatus(); });
    window.__widgetsBuildGrid = function () {
      buildGrid();
      var ret = window.__toolReturnPage;
      if (ret) {
        window.__toolReturnPage = null;
        try { if (typeof window.switchPage === 'function') window.switchPage(ret); } catch (e) {}
      }
    };
  }

  /* ============ Blocks Lab · 窗口控制工具（主体结构，积木逻辑待实现） ============ */
  var blkRunTimer = null;
  var blkStop = false;
  var blkQHandler = null;
  var wblkDragSrc = null;

  function openBlocksLab() {
    if (window.playSoundFx) window.playSoundFx('dialogIn');
    removeBlkQ();
    var page = el('page-widgets');
    page.innerHTML =
      '<div class="widget-view open">' +
        '<div class="widget-view-head"><span class="back" id="wblk-back"><i class="fa-solid fa-arrow-left"></i></span>' +
        '<span class="title"><i class="fa-solid fa-window-restore"></i> 窗口控制工具(实验性)</span></div>' +
        '<div class="widget-view-body wblk-body">' +
          '<div class="wblk-palette">' +
            '<div class="wblk-palette-title">积木分类</div>' +
            '<div class="wblk-cat active">事件</div>' +
            '<div class="wblk-cat">窗口</div>' +
            '<div class="wblk-cat">移动</div>' +
            '<div class="wblk-cat">控制</div>' +
            '<div class="wblk-block-list">' +
              '<div class="wblk-block" data-type="start" data-cat="event"><i class="fa-solid fa-flag"></i> 当程序开始时</div>' +
              '<div class="wblk-block" data-type="setw" data-cat="window"><i class="fa-solid fa-arrows-left-right"></i> 设置窗口宽度 <b>800</b> px</div>' +
              '<div class="wblk-block" data-type="seth" data-cat="window"><i class="fa-solid fa-arrows-up-down"></i> 设置窗口高度 <b>600</b> px</div>' +
              '<div class="wblk-block" data-type="incw" data-cat="window"><i class="fa-solid fa-arrows-left-right-to-line"></i> 窗口宽度增加 <b>100</b> px</div>' +
              '<div class="wblk-block" data-type="inch" data-cat="window"><i class="fa-solid fa-arrows-up-down-to-line"></i> 窗口高度增加 <b>100</b> px</div>' +
              '<div class="wblk-block wblk-type-start" data-type="move" data-cat="move"><i class="fa-solid fa-arrows-up-down-left-right"></i> 移动窗口 x <b>100</b> y <b>100</b></div>' +
            '<div class="wblk-block" data-type="incpos" data-cat="move"><i class="fa-solid fa-location-arrow"></i> 将窗口 <select><option>X</option><option>Y</option></select> 轴位置增加 <b>100</b> px</div>' +
            '<div class="wblk-block" data-type="moveto" data-cat="move"><i class="fa-solid fa-location-crosshairs"></i> 在 <b>1</b> 秒内移到 x <b>0</b> y <b>0</b></div>' +
            '<div class="wblk-block wblk-type-start" data-type="sizein" data-cat="window"><i class="fa-solid fa-expand"></i> 在 <b>1</b> 秒内 将 <select><option>宽度</option><option>高度</option></select> 增加 <b>100</b> px</div>' +
            '<div class="wblk-block" data-type="wait" data-cat="control"><i class="fa-solid fa-hourglass-half"></i> 等待 <b>1</b> 秒</div>' +
            '<div class="wblk-block wblk-type-start" data-type="repeat" data-cat="control"><i class="fa-solid fa-rotate"></i> 重复 <b>10</b> 次</div>' +
              '<div class="wblk-block" data-type="stop" data-cat="control"><i class="fa-solid fa-stop"></i> 停止运行</div>' +
              '<div class="wblk-note">拖动积木至右侧拼装程序</div>' +
            '</div>' +
          '</div>' +
          '<div class="wblk-main">' +
            '<div class="wblk-toolbar">' +
              '<button class="wblk-run" id="wblk-run"><i class="fa-solid fa-play"></i> 运行</button>' +
              '<button class="wblk-stop" id="wblk-stop"><i class="fa-solid fa-stop"></i> 停止</button>' +
              '<button class="wblk-clear" id="wblk-clear"><i class="fa-solid fa-broom"></i> 清空</button>' +
              '<span class="wblk-hint">按 <kbd>Q</kbd> 键停止 · 拖回积木区删除</span>' +
            '</div>' +
            '<div class="wblk-stage" id="wblk-stage">' +
              '<div class="wblk-stage-hint">← 将左侧积木块拖入此处拼装程序<br>拖动拼接 · 点击数字修改 · 拖回积木区删除</div>' +
              '<div class="wblk-build" id="wblk-build"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    el('wblk-back').addEventListener('click', function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); removeBlkQ(); stopBlk(); window.__widgetsBuildGrid ? window.__widgetsBuildGrid() : buildGrid(); });
    bindBlocksLab();
  }
  window.openBlocksLab = openBlocksLab;

  function stopBlk() {
    blkStop = true;
    if (blkRunTimer) { clearInterval(blkRunTimer); blkRunTimer = null; }
  }

  function blkNum(block, idx) {
    var scope = block.querySelector('.wblk-block-h') || block;
    var b = scope.querySelectorAll('b')[idx];
    return b ? (parseInt(b.textContent, 10) || 0) : 0;
  }
  function blkSel(block) {
    var scope = block.querySelector('.wblk-block-h') || block;
    var s = scope.querySelector('select');
    return s ? s.value : '';
  }
  function blkKind(block) {
    var dt = block.getAttribute && block.getAttribute('data-type');
    if (dt) return dt;
    var t = block.textContent.replace(/\s+/g, ' ').trim();
    if (t.indexOf('当程序开始时') >= 0) return 'start';
    if (t.indexOf('设置窗口宽度') >= 0) return 'setw';
    if (t.indexOf('设置窗口高度') >= 0) return 'seth';
    if (t.indexOf('窗口宽度增加') >= 0) return 'incw';
    if (t.indexOf('窗口高度增加') >= 0) return 'inch';
    if (t.indexOf('移动窗口') >= 0) return 'move';
    if (t.indexOf('重复') >= 0) return 'repeat';
    if (t.indexOf('停止运行') >= 0) return 'stop';
    return '';
  }
  function blkDelay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function blkApi() { return window.electronAPI || null; }

  function blkAnimate(sec, step) {
    return new Promise(function (resolve) {
      if (blkStop) return resolve();
      var dur = Math.max(30, (sec || 0) * 1000), start = Date.now();
      (function frame() {
        if (blkStop) return resolve();
        var t = Math.min(1, (Date.now() - start) / dur);
        step(t);
        if (t < 1) setTimeout(frame, 16); else resolve();
      })();
    });
  }
  async function blkApply(op) {
    var api = blkApi();
    if (!api || !api.winGetBounds || !api.winSetBounds) return;
    var b = await api.winGetBounds();
    if (!b) return;
    var b2 = { x: b.x, y: b.y, width: b.width, height: b.height };
    if (op.kind === 'setw') b2.width = Math.max(100, op.nums[0]);
    else if (op.kind === 'seth') b2.height = Math.max(100, op.nums[0]);
    else if (op.kind === 'incw') b2.width = Math.max(100, b2.width + op.nums[0]);
    else if (op.kind === 'inch') b2.height = Math.max(100, b2.height + op.nums[0]);
    else if (op.kind === 'move') { b2.x = Math.round(op.nums[0]); b2.y = Math.round(op.nums[1]); }
    else if (op.kind === 'incpos') {
      var dv = Math.round(op.nums[0]);
      if ((op.sel || 'X').toUpperCase() === 'X') b2.x += dv; else b2.y += dv;
    } else if (op.kind === 'moveto') {
      var tx = Math.round(op.nums[1]), ty = Math.round(op.nums[2]);
      await blkAnimate(op.nums[0], function (t) {
        api.winSetBounds({ x: Math.round(b.x + (tx - b.x) * t), y: Math.round(b.y + (ty - b.y) * t), width: b.width, height: b.height });
      });
      return;
    } else if (op.kind === 'sizein') {
      var iv = Math.round(op.nums[1]);
      var isH = (op.sel || '宽度').indexOf('高') >= 0;
      await blkAnimate(op.nums[0], function (t) {
        var w = isH ? b.width : Math.max(100, b.width + iv * t);
        var h = isH ? Math.max(100, b.height + iv * t) : b.height;
        api.winSetBounds({ x: b.x, y: b.y, width: Math.round(w), height: Math.round(h) });
      });
      return;
    }
    await api.winSetBounds(b2);
  }

  async function blkExec(ops) {
    for (var i = 0; i < ops.length && !blkStop; i++) {
      if (ops[i].kind === 'stop') break;
      if (ops[i].kind === 'wait') {
        await blkDelay(Math.max(0, ops[i].nums[0]) * 1000);
      } else {
        await blkApply(ops[i]);
      }
    }
  }

  function blkCollect(el) {
    var out = [];
    while (el) {
      var k = blkKind(el);
      if (k === 'stop') break;
      var nums = [blkNum(el, 0), blkNum(el, 1), blkNum(el, 2)];
      if (k === 'repeat') {
        var inner = [];
        Array.prototype.forEach.call(el.querySelectorAll(':scope > .wblk-body > .wblk-block'), function (bk) {
          Array.prototype.forEach.call(blkCollect(bk), function (op) { inner.push(op); });
        });
        for (var c = 0; c < Math.max(0, nums[0]) && !blkStop; c++) out = out.concat(inner.slice());
      } else if (k && k !== 'start') {
        out.push({ kind: k, nums: nums, sel: blkSel(el) });
      }
      var nxt = el.querySelector(':scope > .wblk-next > .wblk-block');
      el = nxt || null;
    }
    return out;
  }

  async function runBlkProgram() {
    stopBlk();
    blkStop = false;
    if (!blkApi() || !blkApi().winGetBounds) {
      if (typeof showToast === 'function') showToast('窗口控制工具', '缺少窗口控制接口', 'error', 3000);
      return;
    }
    var build = document.querySelector('.wblk-build');
    var ops = [];
    if (build) {
      var startBlk = build.querySelector('.wblk-block[data-type="start"]');
      if (startBlk) ops = blkCollect(startBlk);
    }
    if (!ops.length) {
      if (typeof showToast === 'function') showToast('窗口控制工具', '请将开始积木拖到舞台并拼接后续积木', 'info', 3000);
      return;
    }
    await blkExec(ops);
    if (!blkStop && typeof showToast === 'function') showToast('窗口控制工具', '运行完成', 'success', 3000);
  }

  function removeBlkQ() {
    if (blkQHandler) { document.removeEventListener('keydown', blkQHandler); blkQHandler = null; }
  }

  function bindBlocksLab() {
    var run = el('wblk-run'), stop = el('wblk-stop'), clearBtn = el('wblk-clear');
    var stage = el('wblk-stage');
    if (run) run.addEventListener('click', function () { if (window.playSoundFx) window.playSoundFx('click'); runBlkProgram(); });
    if (stop) stop.addEventListener('click', function () { stopBlk(); if (typeof showToast === 'function') showToast('窗口控制工具', '已停止', 'info', 3000); });
    if (clearBtn) clearBtn.addEventListener('click', function () {
      var build = document.querySelector('.wblk-build'), h = document.querySelector('.wblk-stage-hint');
      if (build) build.innerHTML = '';
      if (h) h.style.display = '';
    });

    function mk(cls) { var d = document.createElement('div'); d.className = cls; return d; }
    function prepClone(src) {
      var c = src.cloneNode(true);
      c.draggable = true;
      if (c.getAttribute && c.getAttribute('data-type') === 'repeat' && !c.querySelector('.wblk-body')) {
        c.appendChild(mk('wblk-body'));
        c.classList.add('wblk-repeat');
      }
      if (!c.querySelector('.wblk-next')) c.appendChild(mk('wblk-next'));
      c.style.position = '';
      return c;
    }
    function snapTarget(cx, cy, skip) {
      var res = null, best = 32;
      var blocks = stage ? stage.querySelectorAll('.wblk-build .wblk-block') : [];
      Array.prototype.forEach.call(blocks, function (b) {
        if (skip && (b === skip || b.contains(skip))) return;
        var body = b.querySelector('.wblk-body');
        if (body) {
          var rb = body.getBoundingClientRect();
          if (cx >= rb.left - 8 && cx <= rb.right + 8 && cy >= rb.top - 4 && cy <= rb.bottom - 6) {
            res = { block: b, intoBody: true };
            return;
          }
        }
        var r = b.getBoundingClientRect();
        var seam = r.bottom - 10;
        if (cx >= r.left - 12 && cx <= r.right + 12 && Math.abs(cy - seam) <= best) {
          best = Math.abs(cy - seam);
          res = { block: b, intoBody: false };
        }
      });
      return res;
    }
    function placeAt(c, cx, cy, mv) {
      var build = document.querySelector('.wblk-build');
      if (!build) return;
      var h = document.querySelector('.wblk-stage-hint');
      if (h) h.style.display = 'none';
      if (mv) { var old = c.parentNode; if (old === build) build.removeChild(c); else if (old) old.removeChild(c); }
      var t = snapTarget(cx, cy, mv ? c : null);
      if (t) {
        var box = t.intoBody ? t.block.querySelector('.wblk-body') : t.block.querySelector('.wblk-next');
        if (!box) box = t.block.querySelector('.wblk-next');
        c.style.position = ''; c.style.left = ''; c.style.top = '';
        box.appendChild(c);
      } else {
        var p = build.getBoundingClientRect();
        c.style.position = 'absolute';
        c.style.left = Math.max(4, cx - p.left + build.scrollLeft - 40) + 'px';
        c.style.top = Math.max(4, cy - p.top + build.scrollTop - 10) + 'px';
        build.appendChild(c);
      }
      if (window.playSoundFx) window.playSoundFx('click');
    }

    var paletteBlocks = document.querySelectorAll('.wblk-block-list .wblk-block');
    Array.prototype.forEach.call(paletteBlocks, function (blk) {
      blk.draggable = true;
      blk.addEventListener('dragstart', function (e) {
        wblkDragSrc = blk;
        e.dataTransfer.effectAllowed = 'copy';
        try { e.dataTransfer.setData('text/plain', blk.textContent); } catch (err) {}
      });
    });
    var paletteEl = document.querySelector('.wblk-palette');
    if (paletteEl) {
      paletteEl.addEventListener('dragover', function (e) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; paletteEl.classList.add('drag-over'); });
      paletteEl.addEventListener('dragleave', function () { paletteEl.classList.remove('drag-over'); });
      paletteEl.addEventListener('drop', function (e) {
        e.preventDefault();
        paletteEl.classList.remove('drag-over');
        var src = wblkDragSrc;
        wblkDragSrc = null;
        if (!src || !src.closest || src.closest('.wblk-block-list')) return;
        var old = src.parentNode;
        if (old) old.removeChild(src);
        if (window.playSoundFx) window.playSoundFx('click');
      });
    }
    if (stage) {
      stage.addEventListener('dragstart', function (e) {
        var b = e.target.closest ? e.target.closest('.wblk-build .wblk-block') : null;
        if (b) {
          wblkDragSrc = b;
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', b.textContent); } catch (err) {}
        }
      });
      var snapHint = null;
      function ensureSnapHint() { if (!snapHint) { snapHint = mk('wblk-snap-hint'); stage.appendChild(snapHint); } }
      function hideSnapHint() { if (snapHint) snapHint.style.display = 'none'; }
      function showSnapHint(t) {
        ensureSnapHint();
        if (!t || !t.block) { hideSnapHint(); return; }
        var p = stage.getBoundingClientRect();
        var top, left, width;
        if (t.intoBody) {
          var br = t.block.querySelector('.wblk-body').getBoundingClientRect();
          top = br.top + 4 - p.top;
          left = Math.max(0, br.left - p.left + 10);
          width = Math.max(40, br.width - 20);
        } else {
          var r = t.block.getBoundingClientRect();
          var seam = r.bottom - 10;
          top = seam + 2 - p.top;
          left = Math.max(0, r.left - p.left + 6);
          width = Math.max(40, r.width - 12);
        }
        snapHint.style.display = 'block';
        snapHint.style.left = left + 'px';
        snapHint.style.width = width + 'px';
        snapHint.style.top = top + 'px';
      }
      stage.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = (wblkDragSrc && wblkDragSrc.closest('.wblk-block-list')) ? 'copy' : 'move';
        stage.classList.add('drag-over');
        showSnapHint(snapTarget(e.clientX, e.clientY, wblkDragSrc));
      });
      stage.addEventListener('dragend', function () { wblkDragSrc = null; });
      stage.addEventListener('dragleave', function (e) {
        if (!stage.contains(e.relatedTarget)) { stage.classList.remove('drag-over'); hideSnapHint(); }
      });
      stage.addEventListener('drop', function (e) {
        e.preventDefault();
        stage.classList.remove('drag-over');
        hideSnapHint();
        if (!wblkDragSrc) return;
        var src = wblkDragSrc;
        var isPalette = !!(src.closest && src.closest('.wblk-block-list'));
        var c = isPalette ? prepClone(src) : src;
        placeAt(c, e.clientX, e.clientY, !isPalette);
      });
      stage.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || t.tagName !== 'B' || !t.closest('.wblk-build')) return;
        e.preventDefault();
        t.setAttribute('contenteditable', '');
        t.focus();
        var done = function () {
          t.removeAttribute('contenteditable');
          var n = parseInt(t.textContent.replace(/[^\d-]/g, ''), 10);
          t.textContent = isNaN(n) ? 0 : n;
          t.removeEventListener('blur', done);
          t.removeEventListener('keydown', key);
        };
        var key = function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); t.blur(); } };
        t.addEventListener('blur', done);
        t.addEventListener('keydown', key);
      });
    }
    blkQHandler = function (e) {
      if (e.key === 'q' || e.key === 'Q') {
        var pw = el('page-widgets');
        if (pw && pw.querySelector('.wblk-stage')) {
          stopBlk();
          if (typeof showToast === 'function') showToast('窗口控制工具', '已停止运行', 'info', 3000);
        }
      }
    };
    document.addEventListener('keydown', blkQHandler);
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
    el('slab-play').onclick = function () { play(); };
    el('slab-stop').onclick = function () { stop(); };
    el('slab-export').onclick = function () { exportWav(); };
    el('slab-reset').onclick = function () { stop(); setParams(defaults); };
    for (var id in defaults) {
      var e = el('slab-' + id);
      if (e) { e.addEventListener('input', update); e.addEventListener('change', update); }
    }
    setParams(defaults);
  }

  /* ============ Calculator · 计算器（实现见 js/widgets-calc.js） ============ */
  function openCalculator() {
    if (typeof window.openProCalculator === 'function') window.openProCalculator();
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
    el('slab-back').addEventListener('click', function () { if (window.playSoundFx) window.playSoundFx('dialogOut'); window.__widgetsBuildGrid ? window.__widgetsBuildGrid() : buildGrid(); });
    bindSoundLab();
  }
  window.openSoundLab = openSoundLab;

  onReady(function () {
    buildGrid();
    var showTab = true;
    try { showTab = localStorage.getItem('showWidgetsTab') !== '0'; } catch (e) {}
    var btn = document.querySelector('.sidebar-btn[data-page="widgets"]');
    if (btn && !showTab) btn.style.display = 'none';
  });
})();