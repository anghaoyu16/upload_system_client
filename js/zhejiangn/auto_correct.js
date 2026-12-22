(async function autoCorrectHelper() {
  if (window.__ziAutoCorrectApi) { try { window.__ziAutoCorrectApi.setEnabled(true); } catch (e) {} return; }
  let enabled = true;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = s => String(s || '').replace(/<[^>]+>/g, ' ')
    .replace(/&[a-zA-Z#0-9]+;/g, ' ').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, ' ')
    .replace(/\s+/g, ' ').trim();

  //========== 1. 解析本地题库 ==========
  function harvest(list, out) {
    if (!Array.isArray(list)) return out;
    for (const it of list) {
      if (!it) continue;
      if (Array.isArray(it.SubjectList)) { harvest(it.SubjectList, out); continue; }
      if (Array.isArray(it.Subjects)) { harvest(it.Subjects, out); continue; }
      const text = it.SubjectText || it.subjectText || it.subjectName || it.SubjectName
        || it.question || it.Question || it.text || '';
      const ans = it.answer || it.Answer || it.txtAnswer || it.correctAnswer || it.standardAnswer || '';
      if (!ans) continue;
      const rawOpts = it.Options || it.options || it.SubjectOptions || it.subjectOptions || [];
      let keys;
      if (Array.isArray(rawOpts) && rawOpts.length) {
        keys = rawOpts.map((p, q) => norm(String(p?.key || p?.Key || p?.orderView || p?.OrderView || String.fromCharCode(65 + q))));
      } else if (it.optionA || it.optionB || it.OptionA || it.OptionB) {
        keys = ['A', 'B', 'C', 'D', 'E', 'F'].filter(k => it['option' + k] || it['Option' + k]);
      }
      out.push({ text: norm(text), ans: String(ans).toUpperCase(), type: String(it.t ?? it.type ?? ''), keys: keys || [] });
      if (Array.isArray(it.SmallSubject)) harvest(it.SmallSubject, out);
    }
    return out;
  }

  let LIST = [], total = 0;
  const candidates = Array.from(new Set((performance.getEntriesByType('resource') || []).map(e => e.name)))
    .filter(n => /\.json($|[/?#])/i.test(n) || /exam|question|subject|practice/i.test(n))
    .filter(n => !/eapi\.cantaicloud\.com\/api\//i.test(n));
  for (const url of candidates) {
    try {
      const resp = await fetch(url, { cache: 'reload' });
      if (!resp.ok) continue;
      const raw = await resp.text();
      let data;
      try { data = JSON.parse(raw); } catch {
        const m = raw.match(/(?:practicejson|examData|examJson|questions|data)\s*=\s*([\s\S]*)/i);
        if (!m) continue; try { data = JSON.parse(m[1].replace(/;\s*$/, '').trim()); } catch { continue; }
      }
      const root = Array.isArray(data) ? data
        : Array.isArray(data?.data) ? data.data
        : Array.isArray(data?.SubjectList) ? data.SubjectList
        : Array.isArray(data?.subjectList) ? data.subjectList : [];
      const list = harvest(root, []);
      if (list.length) { LIST = list; total = list.length; break; }
    } catch { }
  }
  if (!total) { console.warn('[自动正确] 未定位到本地试题文件，脚本终止'); return; }
  console.log('[自动正确] 已解析 ' + total + ' 题：单选点击即纠，多选在确认答案时改为正确答案');

  //========== 2. DOM 定位 ==========
  const card = () => document.querySelector('main.question-card');
  const optsOf = () => [...(card()?.querySelectorAll('div.options button') || [])].filter(b => !b.disabled);
  const progress = () => { const m = (document.querySelector('.question-progress')?.innerText || '').match(/(\d+)\s*[/]/); return m ? +m[1] : 0; };
  const isJudge = it => /判断/.test(it.type) || it.type === '2';
  const isMulti = it => /多选/.test(it.type) || it.type === '1';

  let prog = false, busy = false;
  const clickNative = b => { if (b && !b.disabled) { prog = true; b.click(); prog = false; } };

  //========== 3. 核心：把"当前题"强制改成正确答案 ==========
  async function forceRight() {
    if (busy) return;
    busy = true;
    try {
      const p = progress();
      const item = LIST[p - 1];
      const opts = optsOf();
      if (!p || !item || !opts.length) return;          // 已判分的题自动跳过

      const letters = item.ans.replace(/[^A-FT]/gi, '').toUpperCase();
      const picks = isJudge(item) ? letters.replace(/T/g, 'A').replace(/F/g, 'B').split('') : letters.split('');
      const keys = item.keys.length ? item.keys : opts.map((_, i) => String.fromCharCode(65 + i));
      const wantIdxs = picks.map(ch => keys.indexOf(ch)).filter(i => i >= 0);

      if (isMulti(item)) {                              // 多选：还原标准答案集合并确认
        for (let i = 0; i < opts.length; i++) {
          const isSel = opts[i].classList.contains('selected');
          if (isSel !== wantIdxs.includes(i)) { clickNative(opts[i]); await sleep(2); }
        }
        let ok = null;
        for (let t = 0; t < 25; t++) { ok = card()?.querySelector('button.submit-answer'); if (ok && !ok.disabled) break; await sleep(3); }
        if (ok && !ok.disabled) clickNative(ok);
      } else {                                          // 单选/判断：直接点对的那项
        const target = opts[wantIdxs[0]];
        if (target && !target.classList.contains('selected')) clickNative(target);
      }
      console.log('[自动正确] 第' + p + '题 判为 ' + picks.join(','));
    } finally { busy = false; }
  }

  //========== 4. 点击规则 ==========
  document.addEventListener('click', e => {
    if (!enabled || prog) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    const item = LIST[progress() - 1];

    // A) 多选题：点"确认答案"时才强制改成正确答案（此前自由勾选不干涉）
    if (item && isMulti(item) && t.closest('button.submit-answer')) {
      e.stopPropagation();
      e.preventDefault();
      forceRight();
      return;
    }
    // B) 单选/判断题：点任意选项都吞掉，换成点正确项
    if ((!item || !isMulti(item)) && t.closest('div.options button')) {
      e.stopPropagation();
      e.preventDefault();
      forceRight();
    }
  }, true);
  window.__ziAutoCorrectApi = { setEnabled: function (v) { enabled = !!v; console.log('[自动正确] 已' + (enabled ? '启用' : '停用')); } };
})();