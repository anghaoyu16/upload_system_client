// 作业上传系统 专业计算器
(function () {
  'use strict';

  var page = null;
  var ICO_BACK = '<i class="fa-solid fa-delete-left"></i>';

  var state = {
    mode: 'standard',
    keyFn: null,
    cleanup: null,
    ratesNotify: null,
    sci: { expr: '', ans: 0, deg: true, done: false, lastExpr: '', lastResult: NaN },
    prog: { cur: 0, acc: 0, op: null, fresh: true, base: 'DEC', err: false },
    graph: { expr: 'sin(x)', cx: 0, cy: 0, scale: 40 },
    conv: { mem: {} },
    rates: { loading: false, online: false, lastOk: 0, cb: null },
    ratesCache: null
  };

  /* ---------- 通用工具 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function sfx(n) {
    try { if (window.playSoundFx) window.playSoundFx(n); } catch (e) {}
  }
  function fmt(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '错误';
    if (n === 0) return '0';
    var r = parseFloat(n.toPrecision(12));
    if (Math.abs(r) >= 1e12 || Math.abs(r) < 1e-9) {
      return r.toExponential(8).replace(/\.?0+e/, 'e');
    }
    return String(r);
  }
  function groupNum(s) {
    if (s === '错误' || /[eE]/.test(s)) return s;
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var p = s.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + p.join('.');
  }
  function parseNumText(v) {
    v = String(v == null ? '' : v).trim().replace(/[,，\s]/g, '');
    if (v === '') return null;
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)) return NaN;
    return Number(v);
  }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function fmtTime(t) {
    var d = new Date(t);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ---------- 表达式解析（科学 / 函数绘图共用） ---------- */
  function calcCompile(src, opts) {
    opts = opts || {};
    var s = String(src == null ? '' : src)
      .replace(/[，,]/g, '.')
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/√/g, 'sqrt')
      .replace(/\s+/g, '');
    if (!s) throw new Error('表达式为空');
    var pos = 0;
    var DEG = !!opts.deg;
    var FUNCS = {
      sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, sinh: 1, cosh: 1, tanh: 1,
      ln: 1, log: 1, sqrt: 1, abs: 1, exp: 1, floor: 1, ceil: 1, round: 1, sign: 1,
      cbrt: 1, log2: 1, log10: 1
    };

    function peek() { return s.charAt(pos); }
    function isDigit(c) { return c >= '0' && c <= '9'; }
    function isAlpha(c) { return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }

    function parseNumber() {
      var m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(pos));
      if (!m) throw new Error('数字格式错误');
      pos += m[0].length;
      return { t: 'num', v: parseFloat(m[0]) };
    }
    function parseIdent() {
      var m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(pos));
      if (!m) throw new Error('无法识别：' + peek());
      var raw = m[0];
      var name = raw.toLowerCase();
      pos += raw.length;
      if (FUNCS[name]) {
        if (peek() !== '(') throw new Error(name + ' 后需要括号');
        pos++;
        var arg = parseExpr();
        if (peek() !== ')') throw new Error('缺少右括号');
        pos++;
        return { t: 'call', name: name, a: arg };
      }
      if (name === 'ans') return { t: 'var', name: 'ans' };
      if (name === 'x') return { t: 'var', name: 'x' };
      if (name === 'pi') return { t: 'num', v: Math.PI };
      if (name === 'e') return { t: 'num', v: Math.E };
      throw new Error('未知符号：' + raw);
    }
    function parsePrimary() {
      var c = peek();
      if (c === '') throw new Error('表达式不完整');
      if (isDigit(c) || c === '.') return parseNumber();
      if (c === 'π') { pos++; return { t: 'num', v: Math.PI }; }
      if (c === '(') {
        pos++;
        var e = parseExpr();
        if (peek() !== ')') throw new Error('缺少右括号');
        pos++;
        return e;
      }
      if (isAlpha(c)) return parseIdent();
      throw new Error('无法识别：' + c);
    }
    function parsePostfix() {
      var n = parsePrimary();
      while (peek() === '!') { pos++; n = { t: 'fact', a: n }; }
      return n;
    }
    function parsePower() {
      var base = parsePostfix();
      if (peek() === '^') {
        pos++;
        return { t: 'pow', a: base, b: parseUnary() };
      }
      return base;
    }
    function parseUnary() {
      var c = peek();
      if (c === '-') { pos++; return { t: 'neg', a: parseUnary() }; }
      if (c === '+') { pos++; return parseUnary(); }
      return parsePower();
    }
    function parseTerm() {
      var n = parseUnary();
      for (;;) {
        var c = peek();
        if (c === '*') { pos++; n = { t: 'bin', op: '*', a: n, b: parseUnary() }; }
        else if (c === '/') { pos++; n = { t: 'bin', op: '/', a: n, b: parseUnary() }; }
        else if (c && (isDigit(c) || isAlpha(c) || c === '(' || c === 'π')) {
          n = { t: 'bin', op: '*', a: n, b: parseUnary() };
        } else break;
      }
      return n;
    }
    function parseExpr() {
      var n = parseTerm();
      for (;;) {
        var c = peek();
        if (c === '+') { pos++; n = { t: 'bin', op: '+', a: n, b: parseTerm() }; }
        else if (c === '-') { pos++; n = { t: 'bin', op: '-', a: n, b: parseTerm() }; }
        else break;
      }
      return n;
    }

    function factorial(v) {
      if (typeof v !== 'number' || !isFinite(v) || v < 0 || Math.floor(v) !== v || v > 170) return NaN;
      var r = 1;
      for (var i = 2; i <= v; i++) r *= i;
      return r;
    }
    function ev(n, env) {
      switch (n.t) {
        case 'num': return n.v;
        case 'var': return n.name === 'x' ? env.x : env.ans;
        case 'neg': return -ev(n.a, env);
        case 'fact': return factorial(ev(n.a, env));
        case 'pow': return Math.pow(ev(n.a, env), ev(n.b, env));
        case 'bin': {
          var a = ev(n.a, env), b = ev(n.b, env);
          if (n.op === '+') return a + b;
          if (n.op === '-') return a - b;
          if (n.op === '*') return a * b;
          return b === 0 ? NaN : a / b;
        }
        case 'call': {
          var v = ev(n.a, env);
          var k = DEG ? Math.PI / 180 : 1;
          switch (n.name) {
            case 'sin': return Math.sin(v * k);
            case 'cos': return Math.cos(v * k);
            case 'tan': return Math.tan(v * k);
            case 'asin': return DEG ? Math.asin(v) / k : Math.asin(v);
            case 'acos': return DEG ? Math.acos(v) / k : Math.acos(v);
            case 'atan': return DEG ? Math.atan(v) / k : Math.atan(v);
            case 'sinh': return Math.sinh(v);
            case 'cosh': return Math.cosh(v);
            case 'tanh': return Math.tanh(v);
            case 'ln': return Math.log(v);
            case 'log': return Math.log(v) / Math.LN10;
            case 'log10': return Math.log(v) / Math.LN10;
            case 'log2': return Math.log(v) / Math.LN2;
            case 'sqrt': return Math.sqrt(v);
            case 'cbrt': return Math.cbrt(v);
            case 'abs': return Math.abs(v);
            case 'exp': return Math.exp(v);
            case 'floor': return Math.floor(v);
            case 'ceil': return Math.ceil(v);
            case 'round': return Math.round(v);
            case 'sign': return Math.sign(v);
          }
          return NaN;
        }
      }
      return NaN;
    }

    var ast = parseExpr();
    if (pos < s.length) throw new Error('多余字符：' + s.charAt(pos));
    return function (env) { return ev(ast, env || {}); };
  }
  function calcEval(src, opts) {
    opts = opts || {};
    var fn = calcCompile(src, opts);
    return fn({ x: opts.x != null ? opts.x : 0, ans: opts.ans != null ? opts.ans : 0 });
  }
  function prettyExpr(e) {
    return String(e).replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  }

  /* ---------- 左侧导航 ---------- */
  var NAV = [
    { type: 'title', text: '计算' },
    { id: 'standard', label: '普通', icon: 'fa-calculator' },
    { id: 'scientific', label: '科学', icon: 'fa-square-root-variable' },
    { id: 'programmer', label: '程序员', icon: 'fa-code' },
    { type: 'divider' },
    { id: 'graph', label: '函数绘图', icon: 'fa-chart-line' },
    { type: 'divider' },
    { type: 'title', text: '单位换算' },
    { id: 'conv:currency', label: '货币', icon: 'fa-coins' },
    { id: 'conv:volume', label: '体积', icon: 'fa-flask' },
    { id: 'conv:length', label: '长度', icon: 'fa-ruler-horizontal' },
    { id: 'conv:weight', label: '重量', icon: 'fa-weight-hanging' },
    { id: 'conv:temperature', label: '温度', icon: 'fa-temperature-half' },
    { id: 'conv:energy', label: '能量', icon: 'fa-bolt' },
    { id: 'conv:area', label: '面积', icon: 'fa-vector-square' },
    { id: 'conv:speed', label: '速度', icon: 'fa-gauge-high' },
    { id: 'conv:time', label: '时间', icon: 'fa-clock' },
    { id: 'conv:power', label: '功率', icon: 'fa-plug' },
    { id: 'conv:data', label: '数据', icon: 'fa-database' },
    { id: 'conv:pressure', label: '压强', icon: 'fa-gauge' },
    { id: 'conv:angle', label: '角度', icon: 'fa-compass' }
  ];

  function buildNavHTML() {
    var h = '';
    NAV.forEach(function (item) {
      if (item.type === 'title') h += '<div class="pcalc-nav-title">' + esc(item.text) + '</div>';
      else if (item.type === 'divider') h += '<div class="pcalc-nav-divider"></div>';
      else h += '<button type="button" class="pcalc-nav-item" data-mode="' + esc(item.id) + '"><i class="fa-solid ' + item.icon + '"></i><span>' + esc(item.label) + '</span></button>';
    });
    return h;
  }

  function markNav() {
    if (!page) return;
    Array.prototype.forEach.call(page.querySelectorAll('.pcalc-nav-item'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-mode') === state.mode);
    });
  }

  function setMode(id) {
    if (state.cleanup) { try { state.cleanup(); } catch (e) {} state.cleanup = null; }
    state.keyFn = null;
    state.mode = id;
    markNav();
    var main = $('pcalc-main');
    if (!main) return;
    main.scrollTop = 0;
    if (id === 'standard') renderStandard(main);
    else if (id === 'scientific') renderScientific(main);
    else if (id === 'programmer') renderProgrammer(main);
    else if (id === 'graph') renderGraph(main);
    else if (id.indexOf('conv:') === 0) renderConvert(main, id.slice(5));
  }

  /* =========================================================
     普通计算器
     ========================================================= */
  var STD_KEYS = [
    { k: 'C', cls: 'fn', label: 'C' },
    { k: 'back', cls: 'fn', icon: 'fa-delete-left', title: '退格' },
    { k: '%', cls: 'fn', label: '%' },
    { k: '÷', cls: 'op', label: '÷' },
    { k: '7', label: '7' }, { k: '8', label: '8' }, { k: '9', label: '9' }, { k: '×', cls: 'op', label: '×' },
    { k: '4', label: '4' }, { k: '5', label: '5' }, { k: '6', label: '6' }, { k: '−', cls: 'op', label: '−' },
    { k: '1', label: '1' }, { k: '2', label: '2' }, { k: '3', label: '3' }, { k: '+', cls: 'op', label: '+' },
    { k: '±', cls: 'fn', label: '±' }, { k: '0', label: '0' }, { k: '.', label: '.' }, { k: '=', cls: 'eq', label: '=' }
  ];
  function stdCalc(a, b, o) {
    if (o === '+') return a + b;
    if (o === '−') return a - b;
    if (o === '×') return a * b;
    if (o === '÷') return b === 0 ? NaN : a / b;
    return b;
  }
  function stdLoadHist() {
    try {
      var h = JSON.parse(localStorage.getItem('widgetsCalcHistory') || '[]');
      return Array.isArray(h) ? h : [];
    } catch (e) { return []; }
  }
  function stdSaveHist(hist) {
    try { localStorage.setItem('widgetsCalcHistory', JSON.stringify(hist.slice(0, 50))); } catch (e) {}
  }
  function stdEsc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderStandard(main) {
    var keysHtml = '';
    STD_KEYS.forEach(function (k) {
      keysHtml += '<button type="button" class="calc-key ' + (k.cls || '') + '" data-k="' + esc(k.k) + '"' +
        (k.title ? ' title="' + esc(k.title) + '"' : '') + '>' +
        (k.icon ? '<i class="fa-solid ' + k.icon + '"></i>' : esc(k.label)) + '</button>';
    });
    main.innerHTML =
      '<div class="pcalc-pane std-pane">' +
        '<div class="calc-layout">' +
          '<section class="calc-main">' +
            '<div class="calc-display">' +
              '<div class="calc-expr" id="std-expr"></div>' +
              '<div class="calc-value" id="std-value">0</div>' +
            '</div>' +
            '<div class="calc-keys" id="std-keys">' + keysHtml + '</div>' +
          '</section>' +
          '<aside class="calc-side">' +
            '<section class="slab-panel calc-hist-panel">' +
              '<div class="calc-hist-head"><span>历史记录</span>' +
                '<button type="button" class="calc-hist-clear" id="std-hist-clear" title="清空历史"><i class="fa-solid fa-trash-can"></i></button></div>' +
              '<div class="calc-hist-list" id="std-hist"></div>' +
            '</section>' +
          '</aside>' +
        '</div>' +
      '</div>';

    var exprEl = $('std-expr'), valEl = $('std-value'), histEl = $('std-hist');
    var cur = '0', acc = null, op = null, fresh = true, errored = false;
    var hist = stdLoadHist();

    function render() {
      valEl.textContent = errored ? '错误' : groupNum(cur);
      valEl.classList.toggle('calc-error', errored);
      valEl.classList.toggle('calc-shrink', !errored && groupNum(cur).length > 14);
    }
    function renderHist() {
      if (!hist.length) { histEl.innerHTML = '<div class="calc-hist-empty">暂无历史记录</div>'; return; }
      histEl.innerHTML = hist.map(function (h, i) {
        return '<button type="button" class="calc-hist-item" data-i="' + i + '" title="点击填入结果">' +
          '<span class="calc-hist-expr">' + stdEsc(h.e) + '</span>' +
          '<span class="calc-hist-res">' + stdEsc(h.r) + '</span></button>';
      }).join('');
    }
    function pushHist(e, r) {
      hist.unshift({ e: e, r: r });
      if (hist.length > 50) hist.length = 50;
      stdSaveHist(hist);
      renderHist();
    }
    function resetAll() {
      cur = '0'; acc = null; op = null; fresh = true; errored = false;
      exprEl.textContent = '';
    }
    function showError() {
      cur = '错误'; acc = null; op = null; fresh = true; errored = true;
      exprEl.textContent = '';
    }
    function inputDigit(d) {
      if (errored) resetAll();
      if (fresh) { cur = d; fresh = false; }
      else {
        if (cur.replace('-', '').replace('.', '').length >= 14) return;
        cur = cur === '0' ? d : cur + d;
      }
      render();
    }
    function inputDot() {
      if (errored) resetAll();
      if (fresh) { cur = '0.'; fresh = false; }
      else if (cur.indexOf('.') < 0) cur += '.';
      render();
    }
    function backspace() {
      if (errored) { resetAll(); render(); return; }
      if (fresh) return;
      cur = cur.slice(0, -1);
      if (cur === '' || cur === '-') cur = '0';
      render();
    }
    function toggleSign() {
      if (errored || cur === '0') return;
      cur = cur.charAt(0) === '-' ? cur.slice(1) : '-' + cur;
      render();
    }
    function percent() {
      if (errored) return;
      var v = parseFloat(cur);
      if (isNaN(v)) return;
      if ((op === '+' || op === '−') && acc !== null) v = acc * v / 100;
      else v = v / 100;
      cur = fmt(v);
      fresh = false;
      render();
    }
    function setOp(next) {
      if (errored) return;
      var v = parseFloat(cur);
      if (isNaN(v)) return;
      if (op !== null && acc !== null && !fresh) {
        var r = stdCalc(acc, v, op);
        if (!isFinite(r)) { showError(); render(); return; }
        pushHist(fmt(acc) + ' ' + op + ' ' + fmt(v) + ' =', fmt(r));
        acc = parseFloat(fmt(r));
        cur = fmt(r);
      } else {
        acc = v;
      }
      op = next;
      fresh = true;
      exprEl.textContent = fmt(acc) + ' ' + op;
      render();
    }
    function equals() {
      if (errored) return;
      if (op === null || acc === null) return;
      var v = parseFloat(cur);
      var r = stdCalc(acc, v, op);
      if (!isFinite(r)) { showError(); render(); return; }
      var e = fmt(acc) + ' ' + op + ' ' + fmt(v) + ' =';
      var rs = fmt(r);
      pushHist(e, rs);
      exprEl.textContent = e;
      cur = rs; acc = null; op = null; fresh = true;
      render();
    }
    function press(k) {
      sfx('click');
      if (/^[0-9]$/.test(k)) inputDigit(k);
      else if (k === '.') inputDot();
      else if (k === 'C') { resetAll(); render(); }
      else if (k === 'back') backspace();
      else if (k === '%') percent();
      else if (k === '±') toggleSign();
      else if (k === '+' || k === '−' || k === '×' || k === '÷') setOp(k);
      else if (k === '=') equals();
    }

    $('std-keys').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.calc-key') : null;
      if (!b || !b.hasAttribute('data-k')) return;
      b.blur();
      press(b.getAttribute('data-k'));
    });
    histEl.addEventListener('click', function (e) {
      var it = e.target.closest ? e.target.closest('.calc-hist-item') : null;
      if (!it) return;
      var i = Number(it.getAttribute('data-i'));
      if (!hist[i]) return;
      sfx('click');
      errored = false; cur = hist[i].r; acc = null; op = null; fresh = true;
      exprEl.textContent = '';
      render();
    });
    $('std-hist-clear').onclick = function () {
      hist = [];
      stdSaveHist(hist);
      renderHist();
    };

    state.keyFn = function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      if (/^[0-9]$/.test(k)) { press(k); e.preventDefault(); }
      else if (k === '.' || k === ',') { press('.'); e.preventDefault(); }
      else if (k === '+') { press('+'); e.preventDefault(); }
      else if (k === '-') { press('−'); e.preventDefault(); }
      else if (k === '*') { press('×'); e.preventDefault(); }
      else if (k === '/') { press('÷'); e.preventDefault(); }
      else if (k === 'Enter' || k === '=') { press('='); e.preventDefault(); }
      else if (k === 'Backspace') { press('back'); e.preventDefault(); }
      else if (k === 'Escape' || k === 'Delete') { press('C'); e.preventDefault(); }
      else if (k === '%') { press('%'); e.preventDefault(); }
    };

    renderHist();
    render();
  }

  /* =========================================================
     科学计算器
     ========================================================= */
  var SCI_FUNCS = { sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1, ln: 1, log: 1 };
  var SCI_KEYS = [
    { a: 'deg', label: 'DEG', cls: 'fn sci-deg', id: 'sci-deg', title: '角度 / 弧度切换' },
    { a: 'sin', label: 'sin' }, { a: 'cos', label: 'cos' }, { a: 'tan', label: 'tan' }, { a: 'pi', label: 'π' },
    { a: 'asin', label: 'asin' }, { a: 'acos', label: 'acos' }, { a: 'atan', label: 'atan' }, { a: 'ln', label: 'ln' }, { a: 'log', label: 'log' },
    { a: 'sqrt', label: '√' }, { a: 'sq', label: 'x²' }, { a: 'pow', label: 'xʸ' }, { a: 'fact', label: 'n!' }, { a: 'e', label: 'e' },
    { a: 'lp', label: '(' }, { a: 'rp', label: ')' }, { a: 'inv', label: '1/x' },
    { a: 'back', icon: 'fa-delete-left', cls: 'fn', title: '退格' }, { a: 'clear', label: 'C', cls: 'fn' },
    { a: '7', label: '7' }, { a: '8', label: '8' }, { a: '9', label: '9' }, { a: 'div', label: '÷', cls: 'op' }, { a: 'ans', label: 'Ans' },
    { a: '4', label: '4' }, { a: '5', label: '5' }, { a: '6', label: '6' }, { a: 'mul', label: '×', cls: 'op' }, { a: 'pct', label: '%' },
    { a: '1', label: '1' }, { a: '2', label: '2' }, { a: '3', label: '3' }, { a: 'sub', label: '−', cls: 'op' }, { a: 'neg', label: '±' },
    { a: '0', label: '0' }, { a: 'dot', label: '.' }, { a: 'e10', label: '×10ˣ' }, { a: 'add', label: '+', cls: 'op' }, { a: 'eq', label: '=', cls: 'eq' }
  ];

  function sciToggleNeg(s) {
    if (!s.expr) { s.expr = '-'; return; }
    if (/-(\d+\.?\d*)$/.test(s.expr)) s.expr = s.expr.replace(/-(\d+\.?\d*)$/, '$1');
    else if (/(\d+\.?\d*)$/.test(s.expr)) s.expr = s.expr.replace(/(\d+\.?\d*)$/, '-$1');
    else s.expr += '-';
  }

  function renderScientific(main) {
    var keysHtml = '';
    SCI_KEYS.forEach(function (k) {
      keysHtml += '<button type="button" class="calc-key ' + (k.cls || '') + '" data-a="' + esc(k.a) + '"' +
        (k.id ? ' id="' + k.id + '"' : '') + (k.title ? ' title="' + esc(k.title) + '"' : '') + '>' +
        (k.icon ? '<i class="fa-solid ' + k.icon + '"></i>' : esc(k.label)) + '</button>';
    });
    main.innerHTML =
      '<div class="pcalc-pane sci-pane">' +
        '<div class="sci-wrap">' +
          '<div class="sci-display">' +
            '<div class="sci-expr" id="sci-expr"></div>' +
            '<div class="sci-val" id="sci-val">0</div>' +
          '</div>' +
          '<div class="sci-keys" id="sci-keys">' + keysHtml + '</div>' +
        '</div>' +
      '</div>';
    var exprEl = $('sci-expr'), valEl = $('sci-val'), degBtn = $('sci-deg');
    var s = state.sci;

    function render() {
      if (degBtn) {
        degBtn.textContent = s.deg ? 'DEG' : 'RAD';
        degBtn.classList.toggle('sci-rad', !s.deg);
      }
      if (s.done) {
        exprEl.textContent = s.lastExpr + ' =';
        var ok = isFinite(s.lastResult);
        valEl.textContent = ok ? fmt(s.lastResult) : '错误';
        valEl.classList.toggle('calc-error', !ok);
        valEl.classList.toggle('calc-shrink', ok && fmt(s.lastResult).length > 14);
        return;
      }
      exprEl.textContent = prettyExpr(s.expr);
      if (!s.expr) {
        valEl.textContent = '0';
        valEl.classList.remove('calc-error', 'calc-shrink');
        return;
      }
      try {
        var v = calcEval(s.expr, { deg: s.deg, ans: s.ans });
        if (typeof v === 'number' && isFinite(v)) {
          var txt = fmt(v);
          valEl.textContent = txt;
          valEl.classList.toggle('calc-shrink', txt.length > 14);
          valEl.classList.remove('calc-error');
        } else {
          valEl.textContent = '';
        }
      } catch (err) {
        valEl.textContent = '';
      }
    }
    function equals() {
      if (!s.expr) return;
      s.lastExpr = prettyExpr(s.expr);
      try {
        var v = calcEval(s.expr, { deg: s.deg, ans: s.ans });
        if (typeof v !== 'number' || !isFinite(v)) throw new Error('bad');
        s.ans = v;
        s.lastResult = v;
      } catch (err) {
        s.lastResult = NaN;
      }
      s.done = true;
      s.expr = '';
    }
    function press(a) {
      if (a === 'deg') { s.deg = !s.deg; render(); return; }
      sfx('click');
      if (a === 'clear') { s.expr = ''; s.done = false; render(); return; }
      if (a === 'eq') { equals(); render(); return; }
      if (s.done) {
        if (['add', 'sub', 'mul', 'div', 'pow', 'pct', 'neg', 'sq', 'fact'].indexOf(a) >= 0) s.expr = 'Ans';
        else s.expr = '';
        s.done = false;
      }
      if (a === 'back') { s.expr = s.expr.slice(0, -1); render(); return; }
      if (/^[0-9]$/.test(a)) s.expr += a;
      else if (a === 'dot') {
        if (!/\.\d*$/.test(s.expr)) s.expr += (/\d$/.test(s.expr) ? '.' : '0.');
      }
      else if (a === 'add') s.expr += '+';
      else if (a === 'sub') s.expr += '-';
      else if (a === 'mul') s.expr += '*';
      else if (a === 'div') s.expr += '/';
      else if (a === 'pow') s.expr += '^';
      else if (a === 'sq') s.expr += '^2';
      else if (a === 'fact') s.expr += '!';
      else if (a === 'pi') s.expr += 'π';
      else if (a === 'e') s.expr += 'e';
      else if (a === 'lp') s.expr += '(';
      else if (a === 'rp') s.expr += ')';
      else if (a === 'inv') s.expr += '1/(';
      else if (a === 'e10') s.expr += '*10^';
      else if (a === 'pct') s.expr += '/100';
      else if (a === 'ans') s.expr += 'Ans';
      else if (a === 'sqrt') s.expr += '√(';
      else if (a === 'neg') sciToggleNeg(s);
      else if (SCI_FUNCS[a]) s.expr += a + '(';
      render();
    }

    $('sci-keys').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.calc-key') : null;
      if (!b || !b.hasAttribute('data-a')) return;
      b.blur();
      press(b.getAttribute('data-a'));
    });

    state.keyFn = function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      if (/^[0-9]$/.test(k)) { press(k); e.preventDefault(); }
      else if (k === '.') { press('dot'); e.preventDefault(); }
      else if (k === '+') { press('add'); e.preventDefault(); }
      else if (k === '-') { press('sub'); e.preventDefault(); }
      else if (k === '*') { press('mul'); e.preventDefault(); }
      else if (k === '/') { press('div'); e.preventDefault(); }
      else if (k === '^') { press('pow'); e.preventDefault(); }
      else if (k === '!') { press('fact'); e.preventDefault(); }
      else if (k === '(') { press('lp'); e.preventDefault(); }
      else if (k === ')') { press('rp'); e.preventDefault(); }
      else if (k === '%') { press('pct'); e.preventDefault(); }
      else if (k === 'Enter' || k === '=') { press('eq'); e.preventDefault(); }
      else if (k === 'Backspace') { press('back'); e.preventDefault(); }
      else if (k === 'Escape' || k === 'Delete') { press('clear'); e.preventDefault(); }
    };

    render();
  }

  /* =========================================================
     程序员计算器
     ========================================================= */
  var BASE_VAL = { HEX: 16, DEC: 10, OCT: 8, BIN: 2 };
  var BASE_NAME = { HEX: '十六进制', DEC: '十进制', OCT: '八进制', BIN: '二进制' };
  var BASE_ORDER = ['HEX', 'DEC', 'OCT', 'BIN'];
  var PROG_KEYS = [
    { k: 'AND', cls: 'op' }, { k: 'OR', cls: 'op' }, { k: 'XOR', cls: 'op' }, { k: 'NOT', cls: 'op' }, { k: '<<', cls: 'op' }, { k: '>>', cls: 'op' },
    { k: 'A', hex: 1 }, { k: 'B', hex: 1 }, { k: 'C', hex: 1 }, { k: 'D', hex: 1 }, { k: 'E', hex: 1 }, { k: 'F', hex: 1 },
    { k: '7', val: 7 }, { k: '8', val: 8 }, { k: '9', val: 9 }, { k: '÷', cls: 'op' },
    { k: 'back', cls: 'fn', icon: 'fa-delete-left', title: '退格' }, { k: 'clear', cls: 'fn', label: 'C' },
    { k: '4', val: 4 }, { k: '5', val: 5 }, { k: '6', val: 6 }, { k: '×', cls: 'op' }, { k: '−', cls: 'op' }, { k: '+', cls: 'op' },
    { k: '1', val: 1 }, { k: '2', val: 2 }, { k: '3', val: 3 }, { k: '0', val: 0 }, { k: '=', cls: 'eq span2' }
  ];

  function progBin(u) {
    if (u === 0) return '0';
    var b = u.toString(2);
    while (b.length % 4) b = '0' + b;
    return b.replace(/(\d{4})(?=\d)/g, '$1 ');
  }
  function progBaseStr(v, base) {
    var u = v >>> 0;
    if (base === 'HEX') return u.toString(16).toUpperCase();
    if (base === 'OCT') return u.toString(8);
    if (base === 'BIN') return progBin(u);
    return String(v | 0);
  }
  function progApply(a, b, o) {
    a = a >>> 0; b = b >>> 0;
    if (o === 'AND') return (a & b) >>> 0;
    if (o === 'OR') return (a | b) >>> 0;
    if (o === 'XOR') return (a ^ b) >>> 0;
    if (o === '<<') return (a << (b & 31)) >>> 0;
    if (o === '>>') return (a >>> (b & 31)) >>> 0;
    if (o === '+') return (a + b) >>> 0;
    if (o === '−') return (a - b) >>> 0;
    if (o === '×') return Math.imul(a, b) >>> 0;
    if (o === '÷') return b === 0 ? null : Math.floor(a / b) >>> 0;
    return b;
  }

  function renderProgrammer(main) {
    var baseHtml = BASE_ORDER.map(function (b) {
      return '<button type="button" class="prog-base" data-base="' + b + '">' + BASE_NAME[b] + '</button>';
    }).join('');
    var rowsHtml = BASE_ORDER.map(function (b) {
      return '<div class="prog-row" data-base="' + b + '"><span class="prog-tag">' + BASE_NAME[b] + '</span><span class="prog-num" id="prog-' + b.toLowerCase() + '">0</span></div>';
    }).join('');
    var keysHtml = '';
    PROG_KEYS.forEach(function (k) {
      keysHtml += '<button type="button" class="calc-key ' + (k.cls || '') + '" data-k="' + esc(k.k) + '"' +
        (k.hex ? ' data-val="' + parseInt(k.k, 16) + '"' : '') + (k.val != null ? ' data-val="' + k.val + '"' : '') +
        (k.title ? ' title="' + esc(k.title) + '"' : '') + '>' +
        (k.icon ? '<i class="fa-solid ' + k.icon + '"></i>' : esc(k.label || k.k)) + '</button>';
    });
    main.innerHTML =
      '<div class="pcalc-pane prog-pane">' +
        '<div class="prog-wrap">' +
          '<div class="prog-bases" id="prog-bases">' + baseHtml + '</div>' +
          '<div class="prog-display" id="prog-display">' +
            '<div class="prog-expr" id="prog-expr"></div>' + rowsHtml +
          '</div>' +
          '<div class="prog-keys" id="prog-keys">' + keysHtml + '</div>' +
        '</div>' +
      '</div>';

    var p = state.prog;
    var elHex = $('prog-hex'), elDec = $('prog-dec'), elOct = $('prog-oct'), elBin = $('prog-bin'), elExpr = $('prog-expr');

    function progReset() {
      p.cur = 0; p.acc = 0; p.op = null; p.fresh = true; p.err = false;
    }
    function render() {
      var u = p.err ? 0 : (p.cur >>> 0);
      elHex.textContent = p.err ? '' : (u.toString(16).toUpperCase());
      elDec.textContent = p.err ? '' : String(p.cur | 0);
      elOct.textContent = p.err ? '' : (u.toString(8));
      elBin.textContent = p.err ? '' : progBin(u);
      elExpr.textContent = p.err ? '错误' : (p.op !== null ? progBaseStr(p.acc, p.base) + ' ' + p.op : '');
      elExpr.classList.toggle('calc-error', p.err);
      Array.prototype.forEach.call(main.querySelectorAll('.prog-row'), function (r) {
        r.classList.toggle('active', r.getAttribute('data-base') === p.base);
      });
      Array.prototype.forEach.call(main.querySelectorAll('.prog-base'), function (b) {
        b.classList.toggle('active', b.getAttribute('data-base') === p.base);
      });
      var bv = BASE_VAL[p.base];
      Array.prototype.forEach.call(main.querySelectorAll('#prog-keys .calc-key[data-val]'), function (b) {
        var val = Number(b.getAttribute('data-val'));
        b.disabled = val >= bv;
      });
    }
    function digit(val) {
      var base = BASE_VAL[p.base];
      if (p.err) progReset();
      if (val >= base) return;
      if (p.fresh) { p.cur = val; p.fresh = false; }
      else p.cur = ((p.cur * base) + val) >>> 0;
    }
    function setOp(o) {
      if (p.err) progReset();
      if (p.op !== null && !p.fresh) {
        var r = progApply(p.acc, p.cur, p.op);
        if (r === null) { p.err = true; return; }
        p.cur = r;
      }
      p.acc = p.cur;
      p.op = o;
      p.fresh = true;
    }
    function equals() {
      if (p.err || p.op === null) return;
      var r = progApply(p.acc, p.cur, p.op);
      if (r === null) { p.err = true; p.op = null; p.fresh = true; return; }
      p.cur = r; p.acc = 0; p.op = null; p.fresh = true;
    }
    function press(k) {
      sfx('click');
      if (k === 'clear') { progReset(); return; }
      if (p.err) progReset();
      if (k === 'back') {
        if (!p.fresh) p.cur = Math.floor((p.cur >>> 0) / BASE_VAL[p.base]) >>> 0;
        return;
      }
      if (k === 'NOT') { p.cur = (~p.cur) >>> 0; p.fresh = true; return; }
      if (k === '=') { equals(); return; }
      if (/^[0-9A-F]$/.test(k)) { digit(parseInt(k, 16)); return; }
      if (['AND', 'OR', 'XOR', '<<', '>>', '+', '−', '×', '÷'].indexOf(k) >= 0) { setOp(k); return; }
    }

    $('prog-bases').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.prog-base') : null;
      if (!b) return;
      sfx('click');
      p.base = b.getAttribute('data-base');
      render();
    });
    $('prog-display').addEventListener('click', function (e) {
      var r = e.target.closest ? e.target.closest('.prog-row') : null;
      if (!r) return;
      sfx('click');
      p.base = r.getAttribute('data-base');
      render();
    });
    $('prog-keys').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.calc-key') : null;
      if (!b || b.disabled) return;
      b.blur();
      press(b.getAttribute('data-k'));
      render();
    });

    state.keyFn = function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key;
      if (/^[0-9a-fA-F]$/.test(k)) { press(k.toUpperCase()); render(); e.preventDefault(); }
      else if (k === '+') { press('+'); render(); e.preventDefault(); }
      else if (k === '-') { press('−'); render(); e.preventDefault(); }
      else if (k === '*') { press('×'); render(); e.preventDefault(); }
      else if (k === '/') { press('÷'); render(); e.preventDefault(); }
      else if (k === 'Enter' || k === '=') { press('='); render(); e.preventDefault(); }
      else if (k === 'Backspace') { press('back'); render(); e.preventDefault(); }
      else if (k === 'Escape' || k === 'Delete') { press('clear'); render(); e.preventDefault(); }
      else if (k === '&') { press('AND'); render(); e.preventDefault(); }
      else if (k === '|') { press('OR'); render(); e.preventDefault(); }
      else if (k === '^') { press('XOR'); render(); e.preventDefault(); }
      else if (k === '~') { press('NOT'); render(); e.preventDefault(); }
      else if (k === '<') { press('<<'); render(); e.preventDefault(); }
      else if (k === '>') { press('>>'); render(); e.preventDefault(); }
    };

    render();
  }

  /* =========================================================
     函数绘图
     ========================================================= */
  function renderGraph(main) {
    var g = state.graph;
    main.innerHTML =
      '<div class="pcalc-pane grph-pane">' +
        '<div class="grph-toolbar">' +
          '<span class="grph-f">f(x) =</span>' +
          '<input id="grph-expr" class="grph-input" value="' + esc(g.expr) + '" spellcheck="false" autocomplete="off">' +
          '<button type="button" class="grph-btn" id="grph-zoom-in" title="放大"><i class="fa-solid fa-magnifying-glass-plus"></i></button>' +
          '<button type="button" class="grph-btn" id="grph-zoom-out" title="缩小"><i class="fa-solid fa-magnifying-glass-minus"></i></button>' +
          '<button type="button" class="grph-btn" id="grph-reset" title="重置视图"><i class="fa-solid fa-arrows-rotate"></i> 重置</button>' +
        '</div>' +
        '<div class="grph-canvas-box"><canvas id="grph-canvas"></canvas><div class="grph-err" id="grph-err"></div></div>' +
        '<div class="grph-hint">拖动平移 · 滚轮缩放 · 支持 sin cos tan asin acos atan ln log sqrt abs exp ^ ! π e 与变量 x（弧度制）</div>' +
      '</div>';
    var cv = $('grph-canvas'), errEl = $('grph-err'), input = $('grph-expr'), box = cv.parentNode;
    var raf = 0;

    function tickText(v, step) {
      var dec = Math.max(0, Math.ceil(-Math.log10(step)));
      var t = v.toFixed(Math.min(6, dec + 1));
      if (t.indexOf('.') >= 0) t = t.replace(/0+$/, '').replace(/\.$/, '');
      return t === '-0' ? '0' : t;
    }
    function draw() {
      if (!cv.isConnected) return;
      var dpr = cv._dpr || 1;
      var W = cv.width / dpr, H = cv.height / dpr;
      if (W < 10 || H < 10) return;
      var ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      var scale = g.scale, cx = g.cx, cy = g.cy;
      function PX(x) { return W / 2 + (x - cx) * scale; }
      function PY(y) { return H / 2 - (y - cy) * scale; }
      var cs = getComputedStyle(page);
      var cLine = (cs.getPropertyValue('--border') || '').trim() || 'rgba(128,128,128,.35)';
      var cText = (cs.getPropertyValue('--text-secondary') || '').trim() || '#98a2b3';
      var cTheme = (cs.getPropertyValue('--theme') || '').trim() || '#2f7cf6';
      var cAxis = (cs.getPropertyValue('--text') || '').trim() || '#667085';

      var raw = 70 / scale;
      var p10 = Math.pow(10, Math.floor(Math.log10(raw)));
      var nn = raw / p10;
      var step = (nn < 1.5 ? 1 : nn < 3.5 ? 2 : nn < 7.5 ? 5 : 10) * p10;
      var x0 = cx - (W / 2) / scale, x1 = cx + (W / 2) / scale;
      var y0 = cy - (H / 2) / scale, y1 = cy + (H / 2) / scale;
      var i, c, px, py;

      // 次网格
      var minor = step / 5;
      if (W / scale / minor < 140 && H / scale / minor < 140) {
        ctx.strokeStyle = cLine;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.beginPath();
        c = Math.ceil(x0 / minor) * minor;
        for (i = 0; i < 300; i++) { px = Math.round(PX(c + i * minor)) + 0.5; if (c + i * minor > x1) break; ctx.moveTo(px, 0); ctx.lineTo(px, H); }
        c = Math.ceil(y0 / minor) * minor;
        for (i = 0; i < 300; i++) { py = Math.round(PY(c + i * minor)) + 0.5; if (c + i * minor > y1) break; ctx.moveTo(0, py); ctx.lineTo(W, py); }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // 主网格
      ctx.strokeStyle = cLine;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1;
      ctx.beginPath();
      c = Math.ceil(x0 / step) * step;
      for (i = 0; i < 200; i++) { px = Math.round(PX(c + i * step)) + 0.5; if (c + i * step > x1) break; ctx.moveTo(px, 0); ctx.lineTo(px, H); }
      c = Math.ceil(y0 / step) * step;
      for (i = 0; i < 200; i++) { py = Math.round(PY(c + i * step)) + 0.5; if (c + i * step > y1) break; ctx.moveTo(0, py); ctx.lineTo(W, py); }
      ctx.stroke();
      ctx.globalAlpha = 1;
      // 坐标轴
      ctx.strokeStyle = cAxis;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (y0 <= 0 && y1 >= 0) { var ay = Math.round(PY(0)) + 0.5; ctx.moveTo(0, ay); ctx.lineTo(W, ay); }
      if (x0 <= 0 && x1 >= 0) { var ax = Math.round(PX(0)) + 0.5; ctx.moveTo(ax, 0); ctx.lineTo(ax, H); }
      ctx.stroke();
      ctx.globalAlpha = 1;
      // 刻度标签
      ctx.fillStyle = cText;
      ctx.font = '11px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      var labelY = Math.min(Math.max(PY(0) + 4, 3), H - 15);
      c = Math.ceil(x0 / step) * step;
      for (i = 0; i < 200; i++) {
        var lx = c + i * step;
        if (lx > x1) break;
        if (Math.abs(lx) > step * 1e-6) ctx.fillText(tickText(lx, step), PX(lx), labelY);
      }
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      var labelX = Math.min(Math.max(PX(0) - 6, 38), W - 3);
      c = Math.ceil(y0 / step) * step;
      for (i = 0; i < 200; i++) {
        var ly = c + i * step;
        if (ly > y1) break;
        if (Math.abs(ly) > step * 1e-6) ctx.fillText(tickText(ly, step), labelX, PY(ly));
      }
      // 曲线
      var fn = null, err = '';
      try { fn = calcCompile(g.expr, { deg: false }); } catch (e) { err = (e && e.message) || '表达式错误'; }
      if (errEl) errEl.textContent = err ? ('表达式错误：' + err) : '';
      if (fn) {
        ctx.strokeStyle = cTheme;
        ctx.lineWidth = 2.2;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        var started = false, prevPy = 0, prevPx = 0;
        for (var xp = 0; xp <= W; xp++) {
          var wx = cx + (xp - W / 2) / scale;
          var wy;
          try { wy = fn({ x: wx, ans: 0 }); } catch (e2) { wy = NaN; }
          if (typeof wy !== 'number' || !isFinite(wy)) { started = false; continue; }
          var pyy = H / 2 - (wy - cy) * scale;
          if (pyy < -H * 3 || pyy > H * 4) { started = false; continue; }
          if (!started || Math.abs(pyy - prevPy) > H * 1.2) { ctx.moveTo(xp, pyy); started = true; }
          else ctx.lineTo(xp, pyy);
          prevPy = pyy; prevPx = xp;
        }
        ctx.stroke();
      }
    }
    function schedule() {
      if (raf) return;
      raf = requestAnimationFrame(function () { raf = 0; draw(); });
    }
    function resize() {
      if (!cv.isConnected) return;
      var w = box.clientWidth || 600, h = box.clientHeight || 360;
      var dpr = window.devicePixelRatio || 1;
      cv.width = Math.max(100, Math.round(w * dpr));
      cv.height = Math.max(100, Math.round(h * dpr));
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';
      cv._dpr = dpr;
      draw();
    }

    input.addEventListener('input', function () { g.expr = input.value; schedule(); });
    var dragging = false, lastX = 0, lastY = 0;
    cv.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      cv.classList.add('dragging');
      e.preventDefault();
    });
    function onMove(e) {
      if (!dragging) return;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      g.cx -= dx / g.scale;
      g.cy += dy / g.scale;
      schedule();
    }
    function onUp() { if (dragging) { dragging = false; cv.classList.remove('dragging'); } }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    cv.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = cv.getBoundingClientRect();
      var mx = e.clientX - r.left, my = e.clientY - r.top;
      var f = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      var ns = Math.max(1e-4, Math.min(1e6, g.scale * f));
      var wx = g.cx + (mx - r.width / 2) / g.scale;
      var wy = g.cy - (my - r.height / 2) / g.scale;
      g.scale = ns;
      g.cx = wx - (mx - r.width / 2) / ns;
      g.cy = wy + (my - r.height / 2) / ns;
      schedule();
    }, { passive: false });
    function zoomBy(f) {
      g.scale = Math.max(1e-4, Math.min(1e6, g.scale * f));
      schedule();
    }
    $('grph-zoom-in').onclick = function () { sfx('click'); zoomBy(1.3); };
    $('grph-zoom-out').onclick = function () { sfx('click'); zoomBy(1 / 1.3); };
    $('grph-reset').onclick = function () { sfx('click'); g.cx = 0; g.cy = 0; g.scale = 40; schedule(); };

    window.addEventListener('resize', resize);
    state.cleanup = function () {
      window.removeEventListener('resize', resize);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      if (raf) cancelAnimationFrame(raf);
    };
    requestAnimationFrame(function () { resize(); });
  }

  /* =========================================================
     单位换算
     ========================================================= */
  var CONV = {
    currency: { name: '货币', icon: 'fa-coins', money: true },
    volume: {
      name: '体积', icon: 'fa-flask', units: [
        { k: 'm3', n: '立方米 (m³)', f: 1000 },
        { k: 'l', n: '升 (L)', f: 1 },
        { k: 'ml', n: '毫升 (mL)', f: 0.001 },
        { k: 'cm3', n: '立方厘米 (cm³)', f: 0.001 },
        { k: 'mm3', n: '立方毫米 (mm³)', f: 0.000001 },
        { k: 'gal-us', n: '加仑 · 美制 (gal)', f: 3.785411784 },
        { k: 'gal-uk', n: '加仑 · 英制 (gal)', f: 4.54609 },
        { k: 'qt-us', n: '夸脱 · 美制 (qt)', f: 0.946352946 },
        { k: 'pt-us', n: '品脱 · 美制 (pt)', f: 0.473176473 },
        { k: 'cup-us', n: '杯 · 美制 (cup)', f: 0.2365882365 },
        { k: 'floz-us', n: '液量盎司 · 美制 (fl oz)', f: 0.0295735295625 },
        { k: 'ft3', n: '立方英尺 (ft³)', f: 28.316846592 },
        { k: 'in3', n: '立方英寸 (in³)', f: 0.016387064 }
      ]
    },
    length: {
      name: '长度', icon: 'fa-ruler-horizontal', units: [
        { k: 'km', n: '千米 (km)', f: 1000 },
        { k: 'm', n: '米 (m)', f: 1 },
        { k: 'dm', n: '分米 (dm)', f: 0.1 },
        { k: 'cm', n: '厘米 (cm)', f: 0.01 },
        { k: 'mm', n: '毫米 (mm)', f: 0.001 },
        { k: 'um', n: '微米 (μm)', f: 0.000001 },
        { k: 'nm', n: '纳米 (nm)', f: 0.000000001 },
        { k: 'mi', n: '英里 (mi)', f: 1609.344 },
        { k: 'yd', n: '码 (yd)', f: 0.9144 },
        { k: 'ft', n: '英尺 (ft)', f: 0.3048 },
        { k: 'in', n: '英寸 (in)', f: 0.0254 },
        { k: 'nmi', n: '海里 (nmi)', f: 1852 },
        { k: 'ly', n: '光年 (ly)', f: 9460730472580800 },
        { k: 'au', n: '天文单位 (AU)', f: 149597870700 }
      ]
    },
    weight: {
      name: '重量', icon: 'fa-weight-hanging', units: [
        { k: 't', n: '吨 (t)', f: 1000 },
        { k: 'kg', n: '千克 (kg)', f: 1 },
        { k: 'g', n: '克 (g)', f: 0.001 },
        { k: 'mg', n: '毫克 (mg)', f: 0.000001 },
        { k: 'ug', n: '微克 (μg)', f: 0.000000001 },
        { k: 'lb', n: '磅 (lb)', f: 0.45359237 },
        { k: 'oz', n: '盎司 (oz)', f: 0.028349523125 },
        { k: 'jin', n: '斤', f: 0.5 },
        { k: 'liang', n: '两', f: 0.05 },
        { k: 'ct', n: '克拉 (ct)', f: 0.0002 },
        { k: 'st', n: '英石 (st)', f: 6.35029318 },
        { k: 'lt', n: '长吨 (long ton)', f: 1016.0469088 },
        { k: 'sht', n: '短吨 (short ton)', f: 907.18474 }
      ]
    },
    temperature: {
      name: '温度', icon: 'fa-temperature-half', units: [
        { k: 'C', n: '摄氏度 (°C)', to: function (v) { return v; }, from: function (v) { return v; } },
        { k: 'F', n: '华氏度 (°F)', to: function (v) { return (v - 32) * 5 / 9; }, from: function (v) { return v * 9 / 5 + 32; } },
        { k: 'K', n: '开尔文 (K)', to: function (v) { return v - 273.15; }, from: function (v) { return v + 273.15; } },
        { k: 'R', n: '兰氏度 (°R)', to: function (v) { return (v - 491.67) * 5 / 9; }, from: function (v) { return (v + 273.15) * 9 / 5; } }
      ]
    },
    energy: {
      name: '能量', icon: 'fa-bolt', units: [
        { k: 'j', n: '焦耳 (J)', f: 1 },
        { k: 'kj', n: '千焦 (kJ)', f: 1000 },
        { k: 'cal', n: '卡路里 (cal)', f: 4.184 },
        { k: 'kcal', n: '千卡 (kcal)', f: 4184 },
        { k: 'wh', n: '瓦时 (Wh)', f: 3600 },
        { k: 'kwh', n: '千瓦时 (kWh)', f: 3600000 },
        { k: 'ev', n: '电子伏特 (eV)', f: 1.602176634e-19 },
        { k: 'btu', n: '英热单位 (BTU)', f: 1055.05585262 },
        { k: 'ftlb', n: '英尺·磅 (ft·lb)', f: 1.35581794833 },
        { k: 'erg', n: '尔格 (erg)', f: 1e-7 }
      ]
    },
    area: {
      name: '面积', icon: 'fa-vector-square', units: [
        { k: 'km2', n: '平方千米 (km²)', f: 1000000 },
        { k: 'ha', n: '公顷 (ha)', f: 10000 },
        { k: 'mu', n: '亩', f: 666.6666666667 },
        { k: 'm2', n: '平方米 (m²)', f: 1 },
        { k: 'dm2', n: '平方分米 (dm²)', f: 0.01 },
        { k: 'cm2', n: '平方厘米 (cm²)', f: 0.0001 },
        { k: 'mm2', n: '平方毫米 (mm²)', f: 0.000001 },
        { k: 'ac', n: '英亩 (ac)', f: 4046.8564224 },
        { k: 'mi2', n: '平方英里 (mi²)', f: 2589988.110336 },
        { k: 'yd2', n: '平方码 (yd²)', f: 0.83612736 },
        { k: 'ft2', n: '平方英尺 (ft²)', f: 0.09290304 },
        { k: 'in2', n: '平方英寸 (in²)', f: 0.00064516 }
      ]
    },
    speed: {
      name: '速度', icon: 'fa-gauge-high', units: [
        { k: 'mps', n: '米/秒 (m/s)', f: 1 },
        { k: 'kmh', n: '千米/时 (km/h)', f: 0.2777777777778 },
        { k: 'mph', n: '英里/时 (mph)', f: 0.44704 },
        { k: 'kn', n: '节 (kn)', f: 0.5144444444444 },
        { k: 'fps', n: '英尺/秒 (ft/s)', f: 0.3048 },
        { k: 'mach', n: '马赫 (Mach)', f: 340.29 },
        { k: 'c', n: '光速 (c)', f: 299792458 }
      ]
    },
    time: {
      name: '时间', icon: 'fa-clock', units: [
        { k: 'ns', n: '纳秒 (ns)', f: 1e-9 },
        { k: 'us', n: '微秒 (μs)', f: 1e-6 },
        { k: 'ms', n: '毫秒 (ms)', f: 0.001 },
        { k: 's', n: '秒 (s)', f: 1 },
        { k: 'min', n: '分钟 (min)', f: 60 },
        { k: 'h', n: '小时 (h)', f: 3600 },
        { k: 'd', n: '天 (d)', f: 86400 },
        { k: 'wk', n: '周', f: 604800 },
        { k: 'mo', n: '月 · 按30天', f: 2592000 },
        { k: 'yr', n: '年 · 按365天', f: 31536000 },
        { k: 'dec', n: '十年', f: 315360000 },
        { k: 'cen', n: '世纪', f: 3153600000 }
      ]
    },
    power: {
      name: '功率', icon: 'fa-plug', units: [
        { k: 'w', n: '瓦 (W)', f: 1 },
        { k: 'kw', n: '千瓦 (kW)', f: 1000 },
        { k: 'mw', n: '兆瓦 (MW)', f: 1000000 },
        { k: 'mw2', n: '毫瓦 (mW)', f: 0.001 },
        { k: 'ps', n: '公制马力 (PS)', f: 735.49875 },
        { k: 'hp', n: '英制马力 (hp)', f: 745.699871582 },
        { k: 'btuh', n: '英热单位/时 (BTU/h)', f: 0.29307107017 },
        { k: 'cals', n: '卡/秒 (cal/s)', f: 4.184 },
        { k: 'kcah', n: '千卡/时 (kcal/h)', f: 1.163 }
      ]
    },
    data: {
      name: '数据', icon: 'fa-database', units: [
        { k: 'bit', n: '比特 (bit)', f: 0.125 },
        { k: 'byte', n: '字节 (Byte)', f: 1 },
        { k: 'kb', n: '千字节 (KB)', f: 1024 },
        { k: 'mb', n: '兆字节 (MB)', f: 1048576 },
        { k: 'gb', n: '吉字节 (GB)', f: 1073741824 },
        { k: 'tb', n: '太字节 (TB)', f: 1099511627776 },
        { k: 'pb', n: '拍字节 (PB)', f: 1125899906842624 }
      ]
    },
    pressure: {
      name: '压强', icon: 'fa-gauge', units: [
        { k: 'pa', n: '帕斯卡 (Pa)', f: 1 },
        { k: 'kpa', n: '千帕 (kPa)', f: 1000 },
        { k: 'mpa', n: '兆帕 (MPa)', f: 1000000 },
        { k: 'bar', n: '巴 (bar)', f: 100000 },
        { k: 'mbar', n: '毫巴 (mbar)', f: 100 },
        { k: 'atm', n: '标准大气压 (atm)', f: 101325 },
        { k: 'mmhg', n: '毫米汞柱 (mmHg)', f: 133.322387415 },
        { k: 'inhg', n: '英寸汞柱 (inHg)', f: 3386.388640341 },
        { k: 'psi', n: '磅力/平方英寸 (psi)', f: 6894.757293168 },
        { k: 'torr', n: '托 (Torr)', f: 133.322368421 }
      ]
    },
    angle: {
      name: '角度', icon: 'fa-compass', units: [
        { k: 'deg', n: '度 (°)', f: 1 },
        { k: 'rad', n: '弧度 (rad)', f: 180 / Math.PI },
        { k: 'grad', n: '梯度 (grad)', f: 0.9 },
        { k: 'turn', n: '转 (turn)', f: 360 },
        { k: 'amin', n: '角分 (′)', f: 1 / 60 },
        { k: 'asec', n: '角秒 (″)', f: 1 / 3600 },
        { k: 'mil', n: '密位 · 北约', f: 0.05625 }
      ]
    }
  };

  var MONEY = [
    { k: 'CNY', n: '人民币 (CNY)' },
    { k: 'USD', n: '美元 (USD)' },
    { k: 'EUR', n: '欧元 (EUR)' },
    { k: 'GBP', n: '英镑 (GBP)' },
    { k: 'JPY', n: '日元 (JPY)' },
    { k: 'HKD', n: '港币 (HKD)' },
    { k: 'MOP', n: '澳门元 (MOP)' },
    { k: 'TWD', n: '新台币 (TWD)' },
    { k: 'KRW', n: '韩元 (KRW)' },
    { k: 'SGD', n: '新加坡元 (SGD)' },
    { k: 'AUD', n: '澳大利亚元 (AUD)' },
    { k: 'CAD', n: '加拿大元 (CAD)' },
    { k: 'CHF', n: '瑞士法郎 (CHF)' },
    { k: 'NZD', n: '新西兰元 (NZD)' },
    { k: 'SEK', n: '瑞典克朗 (SEK)' },
    { k: 'NOK', n: '挪威克朗 (NOK)' },
    { k: 'DKK', n: '丹麦克朗 (DKK)' },
    { k: 'RUB', n: '俄罗斯卢布 (RUB)' },
    { k: 'INR', n: '印度卢比 (INR)' },
    { k: 'THB', n: '泰铢 (THB)' },
    { k: 'MYR', n: '马来西亚林吉特 (MYR)' },
    { k: 'IDR', n: '印尼盾 (IDR)' },
    { k: 'PHP', n: '菲律宾比索 (PHP)' },
    { k: 'VND', n: '越南盾 (VND)' },
    { k: 'BRL', n: '巴西雷亚尔 (BRL)' },
    { k: 'MXN', n: '墨西哥比索 (MXN)' },
    { k: 'ZAR', n: '南非兰特 (ZAR)' },
    { k: 'AED', n: '阿联酋迪拉姆 (AED)' },
    { k: 'SAR', n: '沙特里亚尔 (SAR)' },
    { k: 'TRY', n: '土耳其里拉 (TRY)' },
    { k: 'PLN', n: '波兰兹罗提 (PLN)' },
    { k: 'CZK', n: '捷克克朗 (CZK)' },
    { k: 'HUF', n: '匈牙利福林 (HUF)' },
    { k: 'ILS', n: '以色列新谢克尔 (ILS)' },
    { k: 'EGP', n: '埃及镑 (EGP)' },
    { k: 'PKR', n: '巴基斯坦卢比 (PKR)' },
    { k: 'BDT', n: '孟加拉塔卡 (BDT)' }
  ];

  // 1 CNY = X 外币（离线内置参考值，仅在从未联网成功时兜底）
  var FALLBACK_RATES = {
    CNY: 1, USD: 0.139, EUR: 0.128, GBP: 0.108, JPY: 21.6, HKD: 1.087, MOP: 1.121,
    TWD: 4.48, KRW: 196, SGD: 0.187, AUD: 0.215, CAD: 0.192, CHF: 0.123,
    NZD: 0.236, SEK: 1.47, NOK: 1.53, DKK: 0.955, RUB: 12.6, INR: 11.7,
    THB: 4.82, MYR: 0.62, IDR: 2270, PHP: 8.05, VND: 3540, BRL: 0.78,
    MXN: 2.55, ZAR: 2.6, AED: 0.51, SAR: 0.52, TRY: 4.85, PLN: 0.55,
    CZK: 3.2, HUF: 50, ILS: 0.51, EGP: 6.8, PKR: 39, BDT: 16.6
  };

  function getRatesCache() {
    if (state.ratesCache) return state.ratesCache;
    try {
      var o = JSON.parse(localStorage.getItem('pcalcRates_v1') || 'null');
      if (o && o.rates && typeof o.rates === 'object' && isFinite(o.t)) {
        state.ratesCache = o;
        return o;
      }
    } catch (e) {}
    return null;
  }
  function mergedRates() {
    var r = {}, k;
    for (k in FALLBACK_RATES) r[k] = FALLBACK_RATES[k];
    var c = getRatesCache();
    if (c) {
      for (k in c.rates) {
        var n = Number(c.rates[k]);
        if (isFinite(n) && n > 0) r[k] = n;
      }
    }
    r.CNY = 1;
    return r;
  }
  function normalizeRates(d) {
    if (!d || !d.rates || typeof d.rates.CNY !== 'number') return null;
    var rates = {};
    var count = 0;
    for (var k in d.rates) {
      var n = Number(d.rates[k]);
      if (isFinite(n) && n > 0) { rates[k] = n; count++; }
    }
    rates.CNY = 1;
    if (count < 5) return null;
    return rates;
  }
  function notifyRates() {
    if (typeof state.ratesNotify === 'function') { try { state.ratesNotify(); } catch (e) {} }
  }
  function ensureRates(force, cb) {
    var r = state.rates;
    if (r.loading) { r.cb = cb; return; }
    if (!force && r.online && Date.now() - r.lastOk < 15000) { if (cb) cb(true); return; }
    r.loading = true;
    r.cb = cb;
    notifyRates();
    var urls = [
      'https://open.er-api.com/v6/latest/CNY',
      'https://api.frankfurter.app/latest?from=CNY'
    ];
    function finish(ok) {
      r.loading = false;
      if (ok) { r.online = true; r.lastOk = Date.now(); }
      else r.online = false;
      notifyRates();
      var f = r.cb;
      r.cb = null;
      if (f) f(ok);
    }
    function attempt(i) {
      if (i >= urls.length) { finish(false); return; }
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        attempt(i + 1);
      }, 8000);
      fetch(urls[i], { cache: 'no-store' }).then(function (resp) {
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp.json();
      }).then(function (d) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        var rates = normalizeRates(d);
        if (!rates) { attempt(i + 1); return; }
        state.ratesCache = { rates: rates, t: Date.now() };
        try { localStorage.setItem('pcalcRates_v1', JSON.stringify(state.ratesCache)); } catch (e) {}
        finish(true);
      }).catch(function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        attempt(i + 1);
      });
    }
    attempt(0);
  }
  function rateStat() {
    var r = state.rates;
    var c = getRatesCache();
    if (r.loading) return { text: '正在联网获取最新汇率…', cls: 'loading' };
    if (r.online && c) return { text: '已联网更新 · ' + fmtTime(c.t), cls: 'ok' };
    if (c) return { text: '无法连接互联网 · 使用上次保存的汇率（' + fmtTime(c.t) + '）', cls: 'warn' };
    return { text: '无法连接互联网 · 使用内置离线参考汇率', cls: 'warn' };
  }

  function findUnit(units, k) {
    for (var i = 0; i < units.length; i++) if (units[i].k === k) return units[i];
    return null;
  }
  function convConvert(cat, fromK, toK, v) {
    if (cat === 'currency') {
      var r = mergedRates();
      var rf = r[fromK] || 1, rt = r[toK] || 1;
      return v * rt / rf;
    }
    var cfg = CONV[cat];
    var f = findUnit(cfg.units, fromK), t = findUnit(cfg.units, toK);
    if (!f || !t) return NaN;
    var base = f.to ? f.to(v) : v * f.f;
    return t.from ? t.from(base) : base / t.f;
  }

  function buildUnitSelector(id, units, cur) {
    var options = '', curName = '';
    units.forEach(function (u) {
      if (u.k === cur) curName = u.n;
      options += '<div class="ip-selector-opt' + (u.k === cur ? ' active' : '') + '" data-val="' + esc(u.k) + '">' + esc(u.n) + '</div>';
    });
    return '<div class="ip-selector-w conv-unit" id="' + id + '">' +
      '<button type="button" class="ip-selector-btn"><span class="ip-selector-val">' + esc(curName) + '</span><i class="fa-solid fa-chevron-down"></i></button>' +
      '<div class="ip-selector-menu" style="display:none">' + options + '</div>' +
    '</div>';
  }
  function pcalcCloseMenus() {
    if (!page) return;
    var ms = page.querySelectorAll('.ip-selector-menu.pcalc-open');
    for (var i = 0; i < ms.length; i++) { ms[i].style.display = 'none'; ms[i].classList.remove('pcalc-open'); }
  }

  function renderConvert(main, cat) {

    var cfg = CONV[cat];
    if (!cfg) return;
    var units = cat === 'currency'
      ? MONEY.map(function (m) { return { k: m.k, n: m.n }; })
      : cfg.units;
    var mem = state.conv.mem[cat];
    if (!mem) mem = state.conv.mem[cat] = { from: units[0].k, to: units[1] ? units[1].k : units[0].k, val: '1' };
    if (!findUnit(units, mem.from)) mem.from = units[0].k;
    if (!findUnit(units, mem.to)) mem.to = units[1] ? units[1].k : units[0].k;

    main.innerHTML =
      '<div class="pcalc-pane conv-pane">' +
        '<div class="conv-wrap">' +
          '<div class="conv-head">' +
            '<span class="conv-title"><i class="fa-solid ' + cfg.icon + '"></i> ' + esc(cfg.name) + '换算</span>' +
            '<span class="conv-status" id="conv-status"></span>' +
            '<button type="button" class="conv-refresh" id="conv-refresh" title="刷新汇率"' + (cat === 'currency' ? '' : ' style="display:none"') + '><i class="fa-solid fa-arrows-rotate"></i></button>' +
          '</div>' +
          '<div class="conv-box">' +
            '<div class="conv-row">' +
              '<input id="conv-from-val" class="conv-val" inputmode="decimal" autocomplete="off" spellcheck="false" value="' + esc(mem.val) + '">' +
              buildUnitSelector('conv-from-unit', units, mem.from) +
            '</div>' +
            '<button type="button" class="conv-swap" id="conv-swap" title="交换单位"><i class="fa-solid fa-right-left"></i></button>' +
            '<div class="conv-row">' +
              '<input id="conv-to-val" class="conv-val conv-val-out" readonly tabindex="-1">' +
              buildUnitSelector('conv-to-unit', units, mem.to) +
            '</div>' +
          '</div>' +
          '<div class="conv-note" id="conv-note"></div>' +
        '</div>' +
      '</div>';

    var fromVal = $('conv-from-val'), toVal = $('conv-to-val');
    var note = $('conv-note'), statusEl = $('conv-status'), refreshBtn = $('conv-refresh');
    var fromKey = mem.from, toKey = mem.to;

    function setSelector(id, key) {
      var wrap = $(id);
      if (!wrap) return;
      Array.prototype.forEach.call(wrap.querySelectorAll('.ip-selector-opt'), function (o) {
        o.classList.toggle('active', o.getAttribute('data-val') === key);
      });
      var u = findUnit(units, key);
      var vEl = wrap.querySelector('.ip-selector-val');
      if (vEl) vEl.textContent = u ? u.n : key;
    }
    function bindMenu(id, setter) {
      var wrap = $(id);
      if (!wrap) return;
      var btn = wrap.querySelector('.ip-selector-btn');
      var menu = wrap.querySelector('.ip-selector-menu');
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        sfx('click');
        var wasOpen = menu.classList.contains('pcalc-open');
        pcalcCloseMenus();
        if (!wasOpen) { menu.classList.remove('closing'); menu.classList.add('pcalc-open'); menu.style.display = 'block'; }
      });
      menu.addEventListener('click', function (e) {
        e.stopPropagation();
        var o = e.target.closest ? e.target.closest('.ip-selector-opt') : null;
        if (!o) return;
        var k = o.getAttribute('data-val');
        sfx('click');
        pcalcCloseMenus();
        if (k) setter(k);
      });
    }

    function unitName(k) {
      var u = findUnit(units, k);
      return u ? u.n : k;
    }
    function calculate() {
      mem.val = fromVal.value;
      mem.from = fromKey;
      mem.to = toKey;
      var v = parseNumText(fromVal.value);
      if (v === null) { toVal.value = ''; note.textContent = ''; return; }
      if (isNaN(v)) { toVal.value = ''; note.textContent = '请输入有效的数字'; return; }
      var r = convConvert(cat, mem.from, mem.to, v);
      if (typeof r !== 'number' || !isFinite(r)) { toVal.value = ''; note.textContent = '无法换算'; return; }
      toVal.value = fmt(r);
      note.textContent = fmt(v) + ' ' + unitName(mem.from) + ' = ' + fmt(r) + ' ' + unitName(mem.to);
    }
    function updateStatus() {
      if (cat !== 'currency') return;
      var st = rateStat();
      statusEl.textContent = st.text;
      statusEl.className = 'conv-status ' + st.cls;
      refreshBtn.classList.toggle('spinning', !!state.rates.loading);
    }

    fromVal.addEventListener('input', function () { calculate(); });
    fromVal.addEventListener('focus', function () { try { fromVal.select(); } catch (e) {} });
    bindMenu('conv-from-unit', function (k) { fromKey = k; setSelector('conv-from-unit', k); calculate(); });
    bindMenu('conv-to-unit', function (k) { toKey = k; setSelector('conv-to-unit', k); calculate(); });
    $('conv-swap').onclick = function () {
      sfx('click');
      var a = fromKey;
      fromKey = toKey;
      toKey = a;
      setSelector('conv-from-unit', fromKey);
      setSelector('conv-to-unit', toKey);
      calculate();
    };
    fromVal.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); fromVal.blur(); }
    });

    if (cat === 'currency') {
      updateStatus();
      state.ratesNotify = function () {
        if (!document.body.contains(main)) return;
        updateStatus();
        if (!state.rates.loading) calculate();
      };
      refreshBtn.onclick = function () {
        sfx('click');
        ensureRates(true, function () { updateStatus(); calculate(); });
      };
      ensureRates(false, function () { updateStatus(); calculate(); });
    } else {
      state.ratesNotify = null;
    }
    calculate();
  }

  /* =========================================================
     入口
     ========================================================= */
  var dispatcher = function (e) {
    if (!page || !document.body.contains(page) || !page.querySelector('.pcalc-shell')) {
      document.removeEventListener('keydown', dispatcher);
      state.keyFn = null;
      return;
    }
    if (typeof state.keyFn === 'function') state.keyFn(e);
  };

  function renderShell() {
    page.innerHTML =
      '<div class="widget-view open calc-view">' +
        '<div class="widget-view-head"><span class="back" id="calc-back"><i class="fa-solid fa-arrow-left"></i></span>' +
          '<span class="title"><i class="fa-solid fa-calculator"></i> 计算器</span></div>' +
        '<div class="widget-view-body calc-body">' +
          '<div class="pcalc-shell">' +
            '<nav class="pcalc-nav" id="pcalc-nav">' + buildNavHTML() + '</nav>' +
            '<section class="pcalc-main" id="pcalc-main"></section>' +
          '</div>' +
        '</div>' +
      '</div>';
    $('pcalc-nav').addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.pcalc-nav-item') : null;
      if (!b) return;
      sfx('click');
      setMode(b.getAttribute('data-mode'));
    });
    $('calc-back').addEventListener('click', function () {
      pcalcCloseMenus();
      if (state.cleanup) { try { state.cleanup(); } catch (e) {} state.cleanup = null; }
      document.removeEventListener('keydown', dispatcher);
      state.keyFn = null;
      state.ratesNotify = null;
      sfx('dialogOut');
      if (typeof window.__widgetsBuildGrid === 'function') window.__widgetsBuildGrid();
    });
    setMode('standard');
  }

  window.openProCalculator = function () {
    page = document.getElementById('page-widgets');
    if (!page) return;
    sfx('dialogIn');
    document.removeEventListener('keydown', dispatcher);
    if (state.cleanup) { try { state.cleanup(); } catch (e) {} state.cleanup = null; }
    state.keyFn = null;
    state.ratesNotify = null;
    renderShell();
    document.addEventListener('keydown', dispatcher);
    document.addEventListener('click', pcalcCloseMenus);
    try { ensureRates(false, null); } catch (e) {}
  };
})();
