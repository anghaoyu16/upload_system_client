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
    if (data.centered !== undefined) body.classList.toggle('ds-centered', !!data.centered);
    if (data.shift !== undefined) body.classList.toggle('ds-shift', !!data.shift);
    if (data.about !== undefined) {
      body.classList.toggle('ds-about', !!data.about);
      body.classList.toggle('ds-about-center', !!(data.about && data.about.centered));
      renderAbout(data.about);
    }
    if (data.theme) body.style.setProperty('--ds-theme', String(data.theme));
    var titleEl = document.getElementById('ds-title');
    if (titleEl && data.title != null) {
      titleEl.textContent = String(data.title);
      titleEl.setAttribute('data-text', String(data.title));
      try { titleEl.animate([{ opacity: .3, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 420, easing: 'cubic-bezier(.22,.61,.36,1)' }); } catch (e) {}
    }
    var subEl = document.getElementById('ds-sub');
    if (subEl && data.subtitle != null) {
      subEl.textContent = String(data.subtitle);
      try { subEl.animate([{ opacity: .3, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 480, easing: 'cubic-bezier(.22,.61,.36,1)' }); } catch (e) {}
    }
    var mqEl = document.getElementById('ds-marquee');
    if (mqEl && data.marquee !== undefined) mqEl.classList.toggle('ds-marquee-off', !data.marquee);
    if (data.progress) renderProgress(data.progress);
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

  var _aboutSig = '';
  function renderAbout(about) {
    var el = document.getElementById('ds-about');
    if (!el) return;
    if (!about) { if (_aboutSig) { el.innerHTML = ''; _aboutSig = ''; } return; }
    var sig = JSON.stringify(about);
    if (sig === _aboutSig) return;
    _aboutSig = sig;
    var h = '';
    if (about.heading) h += '<div class="dsa-heading">' + String(about.heading).replace(/</g, '&lt;') + '</div>';
    if (about.logoImage) h += '<img class="dsa-logo-img" src="' + String(about.logoImage).replace(/"/g, '%22') + '" alt="logo">';
    if (about.logo) h += '<div class="dsa-logo">' + String(about.logo).replace(/</g, '&lt;') + '</div>';
    if (about.title) h += '<div class="dsa-title">' + String(about.title).replace(/</g, '&lt;') + '</div>';
    var lines = Array.isArray(about.lines) ? about.lines : [];
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (typeof ln === 'string') h += '<div class="dsa-line">' + String(ln).replace(/</g, '&lt;') + '</div>';
      else h += '<div class="dsa-line' + (ln.small ? ' small' : '') + '">' + (ln.icon ? '<i class="fa-solid ' + ln.icon + '"></i>' : '') + String(ln.text || '').replace(/</g, '&lt;') + '</div>';
    }
    el.innerHTML = h;
    try { el.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 620, easing: 'cubic-bezier(.22,.61,.36,1)' }); } catch (e) {}
  }

  function renderProgress(prog) {
    var box = document.getElementById('ds-progress');
    if (!box || !prog) return;
    if (!box._jumpBound) {
      box._jumpBound = true;
      box.addEventListener('click', function (e) {
        var it = e.target && e.target.closest ? e.target.closest('.ds-prog-item') : null;
        if (!it) return;
        var idx = parseInt(it.getAttribute('data-i'), 10);
        if (!isFinite(idx)) return;
        if (api && api.jump) { try { api.jump(idx); } catch (err) {} }
      });
    }
    var parts = Array.isArray(prog.parts) ? prog.parts : null;
    if (parts && parts.length) {
      var sig = parts.join('\u0001');
      if (box.getAttribute('data-parts') !== sig) {
        box.setAttribute('data-parts', sig);
        var h = '';
        for (var i = 0; i < parts.length; i++) {
          h += '<div class="ds-prog-item" data-i="' + i + '" title="' + String(parts[i]).replace(/"/g, '&quot;') + '"><div class="ds-prog-bar"><i class="ds-prog-fill"></i></div></div>';
        }
        box.innerHTML = h;
      }
    }
    var active = (typeof prog.active === 'number') ? prog.active : -1;
    var percent = (typeof prog.percent === 'number') ? prog.percent : (active >= 0 ? 0 : 100);
    var items = box.querySelectorAll('.ds-prog-item');
    for (var j = 0; j < items.length; j++) {
      var isDone = j < active;
      var isActive = j === active;
      items[j].classList.toggle('done', isDone);
      items[j].classList.toggle('active', isActive);
      var fill = items[j].querySelector('.ds-prog-fill');
      if (fill) {
        if (isActive) fill.style.width = Math.max(0, Math.min(100, percent)) + '%';
        else if (isDone) fill.style.width = '0%';
        else fill.style.width = '0%';
      }
    }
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
