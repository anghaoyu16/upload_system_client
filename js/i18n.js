(function () {
  'use strict';
  var STORE_KEY = 'appLang';
  var LANGS = [{ code: 'zh-CN', label: '简体中文' }, { code: 'en-US', label: 'English' }, { code: 'lzh', label: '文言（華夏）' }, { code: 'zh-CN-neko', label: '中文(小猫娘)' }];
  var lang = 'zh-CN';
  try { lang = localStorage.getItem(STORE_KEY) || 'zh-CN'; } catch (e) {}
  if (!LANGS.some(function (x) { return x.code === lang; })) lang = 'zh-CN';

  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1 };
  var SKIP_ATTR = 'data-i18n-skip';
  var ATTRS = ['placeholder', 'title', 'aria-label'];

  function dict() {
    var packs = window.LANG_PACKS || {};
    if (lang === 'zh-CN') return null;
    return packs[lang] || null;
  }
  function translateString(raw) {
    if (typeof raw !== 'string' || !raw) return raw;
    var d = dict();
    if (!d) return raw;
    var m = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m) return raw;
    var lead = m[1], core = m[2], trail = m[3];
    if (!core) return raw;
    var t = null;
    if (Object.prototype.hasOwnProperty.call(d, core)) t = d[core];
    if (t == null) {
      var rules = (window.LANG_RULES && window.LANG_RULES[lang]) || null;
      if (rules) {
        for (var i = 0; i < rules.length; i++) {
          var rule = rules[i];
          if (!rule || !rule[0]) continue;
          try {
            var nv = core.replace(rule[0], rule[1]);
            if (nv !== core) { t = nv; break; }
          } catch (e) {}
        }
      }
    }
    if (t == null) return raw;
    return lead + t + trail;
  }
  function isSkippedEl(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAGS[el.tagName]) return true;
    if (el.hasAttribute && el.hasAttribute(SKIP_ATTR)) return true;
    if (el.getAttribute && el.getAttribute('contenteditable') === 'true') return true;
    var cls = el.className;
    if (typeof cls === 'string' && /(?:^|\s)(?:xterm|monaco|CodeMirror|ace_editor|ql-editor)(?:\s|$)/.test(cls)) return true;
    return false;
  }
  function translateTextNode(node) {
    var parent = node.parentNode;
    if (!parent || parent.nodeType !== 1 || isSkippedEl(parent)) return;
    if (lang === 'zh-CN') {
      if (typeof node.__i18nSrc === 'string' && node.nodeValue !== node.__i18nSrc) node.nodeValue = node.__i18nSrc;
      return;
    }
    var cur = node.nodeValue;
    if (cur == null) return;
    if (typeof node.__i18nSrc === 'undefined') node.__i18nSrc = cur;
    var out = translateString(node.__i18nSrc);
    if (out !== cur) node.nodeValue = out;
  }
  function translateAttrs(el) {
    if (!el || el.nodeType !== 1 || isSkippedEl(el)) return;
    if (!el.__i18nAttrs) el.__i18nAttrs = {};
    for (var i = 0; i < ATTRS.length; i++) {
      var name = ATTRS[i];
      var cur = el.getAttribute(name);
      if (cur == null) continue;
      if (lang === 'zh-CN') {
        if (typeof el.__i18nAttrs[name] === 'string' && cur !== el.__i18nAttrs[name]) el.setAttribute(name, el.__i18nAttrs[name]);
        continue;
      }
      var orig = el.__i18nAttrs[name];
      if (typeof orig !== 'string') orig = cur;
      el.__i18nAttrs[name] = orig;
      var out = translateString(orig);
      if (out !== cur) el.setAttribute(name, out);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { translateTextNode(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      if (isSkippedEl(root)) return;
      translateAttrs(root);
    }
    var child = root.firstChild;
    while (child) {
      var next = child.nextSibling;
      if (child.nodeType === 3) translateTextNode(child);
      else if (child.nodeType === 1) {
        if (!isSkippedEl(child)) {
          translateAttrs(child);
          walk(child);
        }
      }
      child = next;
    }
  }
  var mo = new MutationObserver(function (muts) {
    if (lang === 'zh-CN') return;
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === 'childList') {
        for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
      } else if (m.type === 'attributes') {
        var el = m.target;
        if (el && el.nodeType === 1) {
          var attrName = m.attributeName;
          if (el.__i18nAttrs && typeof el.__i18nAttrs[attrName] === 'string') {
            var stored = el.__i18nAttrs[attrName];
            var curAttr = el.getAttribute(attrName);
            if (curAttr === stored || curAttr === translateString(stored)) continue;
            delete el.__i18nAttrs[attrName];
          }
          if (!isSkippedEl(el)) translateAttrs(el);
        }
      }
    }
  });

  function updateSelector() {
    var val = document.getElementById('lang-select-val');
    if (val) {
      for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === lang) val.textContent = LANGS[i].label;
    }
    var opts = document.querySelectorAll('#lang-select-menu .ip-selector-opt');
    for (var j = 0; j < opts.length; j++) opts[j].classList.toggle('active', opts[j].getAttribute('data-val') === lang);
  }
  function setLang(code) {
    if (!LANGS.some(function (x) { return x.code === code; })) code = 'zh-CN';
    lang = code;
    try { localStorage.setItem(STORE_KEY, code); } catch (e) {}
    try { document.documentElement.setAttribute('lang', code === 'en-US' ? 'en' : code === 'lzh' ? 'lzh' : 'zh-CN'); } catch (e) {}
    try { walk(document.head); } catch (e) {}
    try { walk(document.body); } catch (e) {}
    updateSelector();
    try { window.dispatchEvent(new CustomEvent('app-language-changed', { detail: { lang: lang } })); } catch (e) {}
  }
  function bindSelector() {
    var btn = document.getElementById('lang-select-btn');
    var menu = document.getElementById('lang-select-menu');
    if (!btn || !menu) return;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.style.display !== 'none';
      menu.style.display = open ? 'none' : 'block';
      btn.classList.toggle('active', !open);
    });
    menu.addEventListener('click', function (e) {
      e.stopPropagation();
      var opt = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
      if (!opt) return;
      var code = opt.getAttribute('data-val');
      menu.style.display = 'none';
      btn.classList.remove('active');
      setLang(code);
    });
    document.addEventListener('click', function () {
      menu.style.display = 'none';
      btn.classList.remove('active');
    });
    updateSelector();
  }
  function boot() {
    bindSelector();
    try { document.documentElement.setAttribute('lang', lang === 'en-US' ? 'en' : lang === 'lzh' ? 'lzh' : 'zh-CN'); } catch (e) {}
    if (lang !== 'zh-CN') {
      try { walk(document.head); } catch (e) {}
      try { walk(document.body); } catch (e) {}
    }
    try {
      mo.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ['placeholder', 'title', 'aria-label']
      });
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.i18n = {
    getLang: function () { return lang; },
    setLang: setLang,
    t: function (s) { var d = dict(); return (d && Object.prototype.hasOwnProperty.call(d, s)) ? d[s] : s; },
    langs: LANGS
  };
})();
