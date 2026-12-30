(function () {
  'use strict';
  if (window.__autoMarqueeInit) return;
  window.__autoMarqueeInit = true;
  var GAP = 48;
  var CAND_SEL = 'div,span,p,li,td,th,label,h1,h2,h3,h4,h5,h6,a';
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, SVG: 1, BUTTON: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1, IMG: 1, CANVAS: 1, VIDEO: 1, IFRAME: 1, OPTION: 1 };
  var SKIP_ANCESTOR = '.xterm,.monaco,.CodeMirror,.ace_editor,[contenteditable="true"],[data-mq-skip],.mq-inner';

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.getClientRects().length === 0) return false;
    var cs = getComputedStyle(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    return true;
  }
  function isWrappable(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.classList.contains('mq-wrap')) return false;
    if (el.closest && el.closest(SKIP_ANCESTOR)) return false;
    if (SKIP_TAGS[el.tagName]) return false;
    if (el.closest && el.closest('.mq-wrap')) return false;
    if (el.querySelector && el.querySelector('button,a,input,select,textarea,canvas,video,svg,script,style,iframe,[contenteditable="true"]')) return false;
    var cs = getComputedStyle(el);
    if (!cs) return false;
    if (cs.display === 'flex' || cs.display === 'inline-flex' || cs.display === 'grid' || cs.display === 'inline-grid' || cs.display === 'table' || cs.display === 'table-cell') return false;
    if (cs.whiteSpace !== 'nowrap' && cs.whiteSpace !== 'pre') return false;
    if (!(cs.overflowX === 'hidden' || cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis')) return false;
    return true;
  }
  function hasText(el) { return !!(el.textContent && el.textContent.trim()); }
  function unwrap(el) {
    var inner = el.querySelector(':scope > .mq-inner');
    if (inner) {
      var copy1 = inner.querySelector(':scope > .mq-copy');
      if (copy1) { while (copy1.firstChild) el.insertBefore(copy1.firstChild, inner); }
      el.removeChild(inner);
    }
    el.classList.remove('mq-wrap', 'mq-active');
    el.style.removeProperty('--mq-dur');
    el.style.removeProperty('--mq-gap');
  }
  function apply(el) {
    if (!isVisible(el) || !hasText(el)) return;
    var cw = el.clientWidth;
    if (cw <= 0) return;
    if (el.scrollWidth <= cw + 2) return;
    var nodes = Array.prototype.slice.call(el.childNodes);
    var inner = document.createElement('span');
    inner.className = 'mq-inner';
    var copy1 = document.createElement('span');
    copy1.className = 'mq-copy';
    for (var i = 0; i < nodes.length; i++) copy1.appendChild(nodes[i]);
    var copy2 = copy1.cloneNode(true);
    copy2.setAttribute('aria-hidden', 'true');
    var ids = copy2.querySelectorAll('[id]');
    for (var k = 0; k < ids.length; k++) ids[k].removeAttribute('id');
    inner.appendChild(copy1);
    inner.appendChild(copy2);
    el.appendChild(inner);
    el.style.setProperty('--mq-gap', GAP + 'px');
    el.classList.add('mq-wrap');
    var copyW = copy1.getBoundingClientRect().width;
    var textW = Math.max(0, copyW - GAP);
    if (textW <= cw + 2) { unwrap(el); return; }
    var dur = Math.max(3, Math.min(30, copyW / 32));
    el.style.setProperty('--mq-dur', dur.toFixed(2) + 's');
    el.classList.add('mq-active');
  }
  function checkEl(el) {
    if (!el || el.nodeType !== 1 || !el.isConnected) return;
    if (el.classList && el.classList.contains('mq-wrap')) {
      if (!el.querySelector(':scope > .mq-inner')) {
        el.classList.remove('mq-wrap', 'mq-active');
      } else {
        var copy1 = el.querySelector(':scope > .mq-copy');
        var cw = el.clientWidth;
        if (copy1 && cw > 0) {
          var textW = Math.max(0, copy1.getBoundingClientRect().width - GAP);
          if (textW <= cw + 2) unwrap(el);
          else {
            var dur = Math.max(3, Math.min(30, (textW + GAP) / 32));
            el.style.setProperty('--mq-dur', dur.toFixed(2) + 's');
          }
        }
        return;
      }
    }
    if (!isWrappable(el)) return;
    apply(el);
  }
  function scanOne(el) {
    checkEl(el);
    if (!el || !el.querySelectorAll) return;
    var list = el.querySelectorAll(CAND_SEL);
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.closest && c.closest('.mq-wrap') && !c.classList.contains('mq-wrap')) continue;
      checkEl(c);
    }
  }
  function scan(root) {
    if (!root) return;
    if (root.nodeType === 1 && root.matches && root.matches(CAND_SEL)) checkEl(root);
    if (root.nodeType === 1 || root.nodeType === 9 || root.nodeType === 11) {
      var list = root.querySelectorAll ? root.querySelectorAll(CAND_SEL) : [];
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.closest && c.closest('.mq-wrap') && !c.classList.contains('mq-wrap')) continue;
        checkEl(c);
      }
    }
  }
  function cleanupRoot() {
    var wraps = document.querySelectorAll('.mq-wrap');
    for (var i = 0; i < wraps.length; i++) {
      if (!wraps[i].isConnected) continue;
      if (!wraps[i].querySelector(':scope > .mq-inner')) wraps[i].classList.remove('mq-wrap', 'mq-active');
    }
  }
  var pending = [];
  var fullScan = false;
  var timer = null;
  function queueEl(el) {
    if (!el || el.nodeType !== 1) return;
    if (pending.indexOf(el) < 0) pending.push(el);
  }
  function schedule(root, full) {
    if (full) fullScan = true;
    else if (root && root.nodeType === 1) queueEl(root);
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      var doFull = fullScan;
      var els = pending.slice();
      fullScan = false;
      pending.length = 0;
      cleanupRoot();
      if (doFull) { scan(document.body); return; }
      for (var i = 0; i < els.length; i++) scanOne(els[i]);
    }, 360);
  }
  function boot() {
    schedule(null, true);
    setTimeout(function () { scan(document.body); }, 1400);
    window.addEventListener('resize', function () { schedule(null, true); });
    window.addEventListener('app-language-changed', function () {
      setTimeout(function () { cleanupRoot(); scan(document.body); }, 400);
    });
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var m = muts[i];
        if (m.type === 'attributes') {
          var t = m.target;
          if (t && t.nodeType === 1 && (t.classList.contains('page') || t.classList.contains('settings-panel') || t.id === 'page-container')) {
            schedule(null, true);
            return;
          }
          continue;
        }
        if (m.type === 'childList') {
          var j;
          if (m.removedNodes && m.removedNodes.length) {
            for (j = 0; j < m.removedNodes.length; j++) {
              var rn = m.removedNodes[j];
              if (rn.nodeType === 1 && rn.classList && (rn.classList.contains('mq-inner') || rn.classList.contains('mq-copy'))) continue;
              schedule(m.target);
            }
          }
          for (j = 0; j < m.addedNodes.length; j++) {
            var an = m.addedNodes[j];
            if (an.nodeType === 1) {
              if (an.classList && (an.classList.contains('mq-inner') || an.classList.contains('mq-copy'))) continue;
              schedule(an);
              if (an.parentElement) schedule(an.parentElement);
            } else if (an.nodeType === 3) {
              if (m.target && m.target.nodeType === 1) schedule(m.target);
            }
          }
        }
      }
    });
    try { mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  window.autoMarquee = { scan: scan, schedule: schedule };
})();
