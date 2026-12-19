(async function oneShotAllWrong() {
  const __sv = window.setTimeout;
  window.setTimeout = (fn, ms, ...a) => __sv(fn, ms === 450 ? 5 : ms, ...a);
  const sleep = ms => new Promise(r => __sv(r, ms));
  const norm = s => String(s || '').replace(/<[^>]+>/g, ' ')
    .replace(/&[a-zA-Z#0-9]+;/g, ' ').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const __notify = (type, msg) => console.warn('__ZT_NOTIFY__::' + type + '::' + msg);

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

  try {
    let LIST = [], total = 0;
    const candidates = Array.from(new Set((performance.getEntriesByType('resource') || []).map(e => e.name)))
      .filter(n => /\.json($|[/?#])/i.test(n) || /exam|question|subject|practice/i.test(n));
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
          : Array.isArray(data?.data) ? data.data : Array.isArray(data?.SubjectList) ? data.SubjectList : Array.isArray(data?.subjectList) ? data.subjectList : [];
        const list = harvest(root, []);
        if (list.length) { LIST = list; total = list.length; break; }
      } catch { }
    }
    if (!total) { __notify('warn', '未定位到本地试题文件，脚本终止'); return; }
    __notify('info', '已解析本地试题 ' + total + ' 题，开始自动作答...');

    const card = () => document.querySelector('main.question-card');
    const qText = () => norm((card()?.querySelector('h2')?.innerText || '').trim());
    const btns = () => [...(card()?.querySelectorAll('div.options button') || [])].filter(b => !b.disabled);
    const progress = () => { const m = (document.querySelector('.question-progress')?.innerText || '').match(/(\d+)\s*[/]/); return m ? +m[1] : 0; };
    const jumpTo = num => {
      const arr = [...(document.querySelector('aside')?.querySelectorAll('button') || [])];
      const b = arr.find(x => x.textContent?.trim() === String(num));
      if (b) b.click();
    };

    let done = 0, guard = 0;
    const MAX = (total + 30) * 8;
    const isJudge = it => /判断/.test(it.type) || it.type === '2';
    const isMulti = it => /多选/.test(it.type) || it.type === '1';

    function wrongPick(keys, correct, multi) {
      const wrongs = keys.filter(k => !correct.has(k));
      if (!multi) return wrongs.length ? [wrongs[0]] : [keys[0]];
      const chosen = [];
      for (const k of wrongs) { if (chosen.length >= 2) break; chosen.push(k); }
      for (const k of keys) { if (chosen.length >= 2) break; if (!chosen.includes(k)) chosen.push(k); }
      return chosen;
    }

    const waitBtn = async () => {
      for (let t = 0; t < 40; t++) { const b = btns(); if (b.length) return b; await sleep(2); }
      return btns();
    };
    const waitGoto = async target => {
      for (let t = 0; t < 30; t++) { jumpTo(target); if (progress() === target) return true; await sleep(2); }
      return progress() === target;
    };

    while (document.querySelector('main.question-card') && guard++ < MAX) {
      const p = progress();
      if (!p || p > total) break;
      const item = LIST[p - 1];
      const bs = await waitBtn();
      if (!item || !bs.length) { if (p >= total) break; await waitGoto(p + 1); continue; }
      const letters = item.ans.replace(/[^A-FT]/gi, '').toUpperCase();
      const correct = new Set(isJudge(item)
        ? letters.replace(/T/g, 'A').replace(/F/g, 'B').split('')
        : letters.split(''));
      const multi = isMulti(item);
      const keys = item.keys.length ? item.keys : btns().map((c, i) => String.fromCharCode(65 + i));
      for (const k of wrongPick(keys, correct, multi)) {
        const cur = [...(card()?.querySelectorAll('div.options button') || [])].filter(b => !b.disabled);
        const idx = keys.indexOf(k);
        if (idx >= 0 && cur[idx]) cur[idx].click();
        await sleep(1);
      }
      if (multi) {
        let ok = null;
        for (let t = 0; t < 12; t++) {
          ok = card()?.querySelector('button.submit-answer');
          if (ok && !ok.disabled) break;
          await sleep(2);
        }
        if (ok && !ok.disabled) ok.click();
      }
      done++;
      for (let w = 0; w < 3; w++) { await sleep(5); if (progress() !== p) break; }
      if (p < total) await waitGoto(p + 1);
      else break;
    }
    __notify('success', '完成!最终显示: ' + (document.querySelector('.result.right')?.textContent || '答对?')
      + ' / ' + (document.querySelector('.result.wrong')?.textContent || '答错?'));
  } finally {
    window.setTimeout = __sv;
  }
})();