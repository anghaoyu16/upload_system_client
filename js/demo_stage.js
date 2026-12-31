/* 演示模式背景层：支持功能/动画/自定义样式更新 */
(function () {
  'use strict';
  var api = window.demoStage;
  var PRESETS = { aurora: '', grid: 'ds-grid', waves: 'ds-waves', particles: 'ds-particles', plain: 'ds-plain' };

  function initParticles() {
    var box = document.getElementById('ds-particles');
    if (!box || box.childElementCount) return;
    var html = '';
    for (var i = 0; i < 26; i++) {
      var left = Math.round(Math.random() * 1000) / 10;
      var size = 2 + Math.round(Math.random() * 5);
      var dur = 9 + Math.round(Math.random() * 14);
      var delay = -Math.round(Math.random() * 18);
      html += '<i style="left:' + left + '%;width:' + size + 'px;height:' + size + 'px;animation-duration:' + dur + 's;animation-delay:' + delay + 's"></i>';
    }
    box.innerHTML = html;
  }

  function apply(data) {
    data = data || {};
    var body = document.body;
    Object.keys(PRESETS).forEach(function (k) { if (PRESETS[k]) body.classList.remove(PRESETS[k]); });
    var preset = PRESETS[data.preset] !== undefined ? data.preset : 'aurora';
    if (PRESETS[preset]) body.classList.add(PRESETS[preset]);
    if (preset === 'particles') initParticles();
    body.classList.toggle('ds-centered', !!data.centered);
    if (data.theme) body.style.setProperty('--ds-theme', String(data.theme));
    var titleEl = document.getElementById('ds-title');
    if (titleEl && data.title != null) titleEl.textContent = String(data.title);
    var subEl = document.getElementById('ds-sub');
    if (subEl && data.subtitle != null) subEl.textContent = String(data.subtitle);
    var badgeEl = document.getElementById('ds-badge');
    var badgeTxt = document.getElementById('ds-badge-txt');
    if (data.badge === false) { if (badgeEl) badgeEl.style.display = 'none'; }
    else if (data.badge) { if (badgeEl) badgeEl.style.display = ''; if (badgeTxt) badgeTxt.textContent = String(data.badge); }
    var imgEl = document.getElementById('ds-image');
    if (imgEl && data.image !== undefined) {
      if (data.image) { imgEl.style.backgroundImage = 'url("' + String(data.image).replace(/"/g, '%22') + '")'; imgEl.style.opacity = data.imageOpacity != null ? data.imageOpacity : 0.55; }
      else { imgEl.style.backgroundImage = ''; imgEl.style.opacity = 0; }
    }
    var st = document.getElementById('ds-custom-style');
    if (st && data.css !== undefined) st.textContent = String(data.css || '');
    var hint = document.getElementById('ds-hint');
    if (hint && data.hint === false) hint.style.display = 'none';
  }

  function tuneMarquee() {
    var tracks = document.querySelectorAll('#ds-marquee .ds-mtrack');
    var total = tracks.length || 1;
    Array.prototype.forEach.call(tracks, function (track, idx) {
      var grp = track.querySelector('.ds-mgroup');
      if (!grp) return;
      var w = grp.getBoundingClientRect().width;
      if (w <= 0) return;
      var dur = Math.max(8, Math.round(w / 36));
      track.style.animationDuration = dur + 's';
      // 每行相同完整列表，错开初始滚动位置
      track.style.animationDelay = (-(idx * dur / total)).toFixed(2) + 's';
    });
  }
  tuneMarquee();
  requestAnimationFrame(tuneMarquee);
  window.addEventListener('load', tuneMarquee);

  if (api && api.onData) api.onData(apply);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); if (api && api.exit) api.exit(); }
  });
})();
