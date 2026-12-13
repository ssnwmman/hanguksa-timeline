// View for 역사 수사 파일. Rules commit synchronously in rules.js; this file only draws state,
// turns taps into legal actions, and stages feedback.
(async function () {
  const t = await window.GAI18n;
  const K = window.GAKernel(window.GAME_RULES);
  const R = window.GAME_RULES;
  const C = R.card;
  const IMG = window.HK_IMG || {};
  const params = new URLSearchParams(location.search);
  const FAST = params.has('fast');
  const $ = (id) => document.getElementById(id);
  const canvas = $('stage');
  const g = canvas.getContext('2d');
  const snd = window.HKSound;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  let reducedPref = localStorage.getItem('hk-reduced') === '1';
  const reduced = () => reducedPref || reducedQuery.matches || FAST;
  let reaction = { pose: 'idle', start: 0 };
  let revision = 0;
  let seniorFrame = null;
  let fresh = { cell: null, pinned: null, lines: [], wrong: null };
  // Long eras page the wall (while pinning) and the suspect list, so every button stays on screen.
  const pages = { wall: 0, list: 0, key: '' };
  // Eight per page on every screen, so a page holds the same events wherever the game is played.
  const wallPer = () => 8;
  const listPer = () => 8;
  const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
  function tabs(kind, labels, at) {
    const bar = el('div', 'page-tabs');
    if (labels.length < 2) return bar;
    if (labels.length > 5) {
      const step = (d, txt) => { const b = el('button', 'page-tab', txt); b.type = 'button'; b.dataset.gaUi = `${kind}-page`; b.dataset.page = `${kind}:${(at + d + labels.length) % labels.length}`; return b; };
      bar.append(step(-1, '◀'), el('span', 'page-now', `${labels[at]} (${at + 1}/${labels.length})`), step(1, '▶'));
      return bar;
    }
    labels.forEach((label, i) => {
      const b = el('button', 'page-tab' + (i === at ? ' on' : ''), label); b.type = 'button';
      b.dataset.gaUi = `${kind}-page`; b.dataset.page = `${kind}:${i}`; b.setAttribute('aria-pressed', String(i === at));
      bar.append(b);
    });
    return bar;
  }
  // A fixed ?seed= replays one run; otherwise every new run and every retry shuffles the files and checks afresh.
  const seed = () => Number(params.get('seed')) || (1 + Math.floor(Math.random() * 2 ** 30));
  const chosen = { era: params.has('era') ? Number(params.get('era')) : null };
  // The game's own Restart (and the pause menu's) deals a fresh shuffle unless the URL fixes the seed.
  window.__GA_RESTART_ARGS__ = () => (params.get('seed') ? null : [seed()]);
  // ---------- campaign: every era won opens the final edition ----------
  const campaignDone = () => R.data.eras.every((_, i) => (record()[i] ?? []).some((r) => r.won));
  const eraInfo = (i) => (i === R.FINAL ? { name: t('final.name'), span: '1910 ~ 1987' } : R.data.eras[i]);
  let confirmYes = null;
  let lastAnswer = null; // the result of the check question just answered
  // After an answer the same question stays up, marked right or wrong, until the toast fades; then the next one comes.
  let quizHold = null;
  const QUIZ_HOLD_MS = 1200;
  function ask(text, yes, action) {
    $('confirm-text').textContent = text; confirmYes = yes;
    const b = $('confirm-yes');
    if (action) b.dataset.gaAction = action; else delete b.dataset.gaAction;
    $('confirm').hidden = false; b.focus();
  }
  function closeAsk() { $('confirm').hidden = true; confirmYes = null; delete $('confirm-yes').dataset.gaAction; }
  function wipe() {
    for (const key of ['hk-record2', 'hk-final-announced', 'hk-final']) localStorage.removeItem(key);
    window.HK_FINAL_OPEN = false; chosen.era = null; K.api.reset(seed());
  }

  const S = () => K.S;
  const file = () => K.S?.files?.[K.S.fi] ?? null;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const rot = (id) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((h % 5) - 2) * 0.6; };
  function delta(meter, value, shown) { const d = el('span', 'delta', shown); d.dataset.gaDelta = meter; d.dataset.gaValue = value; return d; }

  // ---------- clue cells ----------
  function cellBody(id, kind, f) {
    const v = R.clue(id, kind, f);
    const box = el('div', 'cell-body');
    if (!v) { box.append(el('span', 'cell-text', '—')); return box; } // only under a test rule swap
    if (kind === 'img' || kind === 'map') {
      const src = IMG[(kind === 'img' ? 'i/' : 'm/') + (v.img ?? v.map)];
      if (src) { const im = el('img', 'cell-img'); im.src = src; im.alt = v.cap || t(`kind.${kind}`); im.dataset.zoom = v.cap || ''; box.append(im); }
      if (v.cap) box.append(el('span', 'cell-cap', v.cap));
    } else if (v.names) box.append(el('span', 'cell-names', v.names.join(' · ')));
    else if (kind === 'desc' && v.text.includes('\n')) {
      // The full card text, one source line per bullet.
      const lines = v.text.split('\n'), shownLines = f ? lines : lines.slice(0, 3);
      if (shownLines.length < lines.length) shownLines[2] += ' …';
      const ul = el('ul', 'cell-lines'); for (const line of shownLines) ul.append(el('li', '', line)); box.append(ul);
    } else box.append(el('span', kind === 'date' ? 'cell-date' : 'cell-text', v.text));
    return box;
  }
  function openCell(id, kind, f = null) {
    const c = el('div', `cell open k-${kind}`);
    c.dataset.kind = kind;
    const label = el('span', 'cell-kind', t(`kind.${kind}`));
    // A cause or result clue describes what led to the hidden event, or what it led to: it is not the event itself.
    const hint = kind === 'why' || kind === 'res' ? [el('span', 'cell-note', t(`kind.${kind}Note`))] : [];
    c.append(label, ...hint, cellBody(id, kind, f));
    if (fresh.cell === kind) c.classList.add('just-open');
    return c;
  }

  // ---------- HUD ----------
  function hud() {
    const s = S();
    const f = file();
    // While the last wrong pick is shown, the broken trust stamps stay on screen with the retraction.
    const retracting = s.phase === 'post' && s.pageResult === 'retracted' && !!s.reveal;
    $('goal').textContent = t(retracting ? 'goal.retracted' : s.phase === 'play' ? (s.stage === 'pin' ? 'goal.pin' : s.final ? 'goal.finalFile' : 'goal.file') : s.final && s.phase === 'done' ? 'goal.finalDone' : `goal.${s.phase}`, { goal: s.goal, score: s.score });
    const meters = document.querySelector('.meters');
    meters.hidden = s.phase !== 'play' && !retracting;
    const stars = f ? f.stars : 0;
    $('star-row').replaceChildren(...Array.from({ length: 5 }, (_, i) => el('i', i < stars ? 'on' : 'off', '★')));
    $('stars').setAttribute('aria-label', `${t('hud.stars')} ${stars}/5`);
    $('trust-row').replaceChildren(...Array.from({ length: s.trustMax || 3 }, (_, i) => el('i', i < s.trust ? 'on' : 'broken')));
    $('trust').dataset.gaValue = s.trust; $('trust').dataset.gaMax = s.trustMax;
    $('trust').setAttribute('aria-label', `${t('hud.trust')} ${s.trust}/${s.trustMax}`);
    $('trust').classList.toggle('low', s.trust <= 1 && s.phase === 'play');
    $('stars').hidden = !!s.final; $('trust').hidden = !!s.final;
    $('left').dataset.gaValue = s.score;
    $('left').textContent = !s.files?.length ? '' : s.final ? t('hud.finalLeft', { n: Math.min(s.fi + 1, s.files.length), total: s.files.length, score: s.score, goal: s.goal })
      : t('hud.left', { n: Math.min(s.fi + 1, s.files.length), total: s.files.length, score: s.score });
    $('mute').textContent = snd.muted ? '🔇' : '🔊';
    $('mute').setAttribute('aria-pressed', String(!snd.muted));
    $('motion').textContent = reducedPref ? '▬' : '〰';
    $('motion').setAttribute('aria-pressed', String(reducedPref));
    document.body.classList.toggle('reduced', reduced());
  }

  // ---------- scenes ----------
  function show(id) { document.body.dataset.scene = id; for (const s of ['desk', 'case', 'quiz', 'end']) $(s).hidden = s !== id; }

  function renderDesk() {
    show('desk');
    const rec = record();
    const won = R.data.eras.filter((_, i) => (rec[i] ?? []).some((r) => r.won)).length;
    const best = localStorage.getItem('hk-final-best');
    $('campaign').textContent = t(won >= R.data.eras.length ? 'final.ready' : 'final.progress', { n: won, total: R.data.eras.length }) + (best !== null ? t('final.bestLine', { best }) : '');
    $('final-open').hidden = !S().finalOpen;
    $('eras').replaceChildren(...R.data.eras.map((e, i) => {
      const li = el('li');
      const b = el('button', 'era'); b.type = 'button';
      b.dataset.gaAction = `era-${i}`; b.dataset.gaWorldObject = `era-${i}`;
      if (i === 0) { const cue = el('span', 'first-cue', t('desk.firstCue')); cue.dataset.gaPrompt = 'era-0'; b.append(cue); }
      b.append(el('b', '', e.name), el('small', '', e.span));
      const n = R.filesIn(i), trust = R.trustFor(n);
      const pv = el('span', 'era-preview', t('desk.preview', { n, trust })); pv.dataset.gaPreview = ''; pv.dataset.gaImpact = 'low';
      if (trust !== 3) pv.append(delta('trust', trust < 3 ? '-1..-1' : `${trust - 3}..${trust - 3}`, t(trust < 3 ? 'desk.shortTrust' : 'desk.longTrust', { n: trust - 3 })));
      b.append(pv);
      const last = rec[i]?.at(-1);
      if (last) b.append(el('em', '', t('desk.best', { score: Math.max(...rec[i].map((r) => r.score)) })));
      if (rec[i]?.some((r) => r.won)) b.append(el('span', 'done', t('end.won')));
      li.append(b);
      return li;
    }));
  }

  function renderQuiz() {
    show('quiz');
    const s = S();
    if (quizHold) return renderHeldQuiz(s);
    hideVerdict();
    if (s.phase !== 'pre' && s.phase !== 'post') return render();
    const test = s.tests[s.phase];
    const qi = test.qs.findIndex((q) => q.chosen === null);
    const q = test.qs[qi];
    $('quiz-title').textContent = s.phase === 'pre' ? t('quiz.pre') : s.pageResult === 'complete' ? t('quiz.postWon') : t('quiz.post');
    $('quiz-ask').textContent = t('quiz.ask', { n: qi + 1, total: test.qs.length });
    const la = lastAnswer && lastAnswer.which === s.phase && qi > 0 ? lastAnswer : null;
    $('quiz-last').textContent = la ? t(la.right ? 'quiz.lastRight' : 'quiz.lastWrong', { n: qi, title: C(la.card).t }) : '';
    $('quiz-last').className = 'quiz-last' + (la ? (la.right ? ' right' : ' wrong') : '');
    $('quiz-cells').replaceChildren(...q.kinds.map((k) => openCell(q.card, k)));
    $('quiz-body').replaceChildren(...q.options.map((id) => {
      const b = el('button', `clip suspect c${C(id).c}`); b.type = 'button';
      b.style.setProperty('--rot', `${rot(id)}deg`);
      b.dataset.gaAction = `q:${id}`; b.dataset.gaWorldObject = `option-${id}`; b.setAttribute('aria-describedby', 'quiz-preview');
      b.append(el('span', 'cat'), el('span', 'ttl', C(id).t));
      return b;
    }));
  }

  // The question just answered, with the pick and the right answer marked; nothing can be tapped.
  function hideVerdict() { const v = $('verdict'); if (v && !v.hidden) { v.hidden = true; delete v.dataset.turn; } }
  function renderHeldQuiz(s) {
    const { which, card } = quizHold;
    const test = s.tests?.[which];
    const qi = test ? test.qs.findIndex((q) => q.card === card && q.chosen !== null) : -1;
    // A restored or reset game drops a hold that no longer matches it.
    if (qi < 0 || quizHold.turn !== s.turn) { quizHold = null; return render(); }
    const q = test.qs[qi];
    const right = q.chosen === q.card;
    $('quiz-title').textContent = which === 'pre' ? t('quiz.pre') : s.pageResult === 'complete' ? t('quiz.postWon') : t('quiz.post');
    $('quiz-ask').textContent = t('quiz.ask', { n: qi + 1, total: test.qs.length });
    $('quiz-last').textContent = t(right ? 'quiz.lastRight' : 'quiz.lastWrong', { n: qi + 1, title: C(q.card).t });
    $('quiz-last').className = 'quiz-last ' + (right ? 'right' : 'wrong');
    // The verdict slams onto the screen as a big stamp over a light dim, for the length of the hold.
    const v = $('verdict');
    if (v.dataset.turn !== String(quizHold.turn)) {
      v.dataset.turn = String(quizHold.turn);
      v.className = 'verdict ' + (right ? 'right' : 'wrong');
      v.replaceChildren(el('div', 'verdict-stamp', t(right ? 'quiz.right' : 'quiz.wrong')));
      v.hidden = false;
    }
    $('quiz-cells').replaceChildren(...q.kinds.map((k) => openCell(q.card, k)));
    $('quiz-body').replaceChildren(...q.options.map((id) => {
      const b = el('button', `clip suspect c${C(id).c}` + (id === q.card ? ' is-answer' : id === q.chosen ? ' picked-wrong' : ''));
      b.type = 'button'; b.disabled = true;
      b.style.setProperty('--rot', `${rot(id)}deg`);
      b.append(el('span', 'cat'), el('span', 'ttl', C(id).t));
      if (id === q.card) b.append(el('span', 'q-mark', '⭕'));
      else if (id === q.chosen) b.append(el('span', 'q-mark', '❌'));
      return b;
    }));
  }

  function renderCase() {
    show('case');
    const s = S();
    const f = file() ?? s.files[s.files.length - 1];
    const era = eraInfo(s.era);
    $('era-name').textContent = era.name; $('era-span').textContent = era.span;
    $('wall-sum').textContent = t('wall.summary', { n: s.pinned.length, first: C(s.pinned[0]).d, last: C(s.pinned.at(-1)).d });
    const pinning = s.phase === 'play' && s.stage === 'pin' && !s.reveal;
    document.body.classList.toggle('pinning', pinning || (!FAST && !reduced() && performance.now() < wallHoldUntil && s.phase === 'play'));
    // wall timeline
    const rail = $('rail');
    const keep = rail.scrollTop;
    rail.replaceChildren();
    const key = `${s.era}:${s.fi}:${s.stage}`;
    if (key !== pages.key) { pages.key = key; pages.list = 0; pages.wall = 0; }
    const per = wallPer(), wallPages = chunk(s.pinned.map((_, i) => i), per);
    pages.wall = Math.min(pages.wall, wallPages.length - 1);
    const showWall = pinning ? new Set(wallPages[pages.wall]) : null;
    const rows = s.pinned.map((id, idx) => {
      if (showWall && !showWall.has(idx)) return null;
      const c = C(id);
      const row = el('div', `pin-card c${c.c}`);
      row.dataset.card = id; row.dataset.gaWorldObject = id; row.tabIndex = 0;
      row.style.setProperty('--rot', `${rot(id)}deg`);
      row.append(el('span', 'cat'), el('span', 'date', c.d), el('span', 'ttl', c.t));
      if (fresh.pinned === id) row.classList.add(fresh.wrong === id ? 'smudged' : 'just-pinned');
      rail.append(row);
      return row;
    });
    if (pinning) {
      for (let i = 1; i < rows.length; i++) {
        if (!rows[i - 1]) continue;
        const gap = el('button', 'gap'); gap.type = 'button';
        gap.dataset.gaAction = `pin:${i}`; gap.dataset.gaWorldObject = `gap-${i}`;
        gap.setAttribute('aria-label', `${t('gap.here')}: ${C(s.pinned[i - 1]).t} / ${C(s.pinned[i]).t}`);
        gap.setAttribute('aria-describedby', 'pin-preview');
        gap.append(el('span', '', t('gap.label')));
        rows[i - 1].append(gap); rows[i - 1].classList.add('has-gap');
      }
      const pv = el('p', 'pin-preview tray-hint'); pv.id = 'pin-preview'; pv.dataset.gaPreview = '';
      // The range covers every cause/result partner the era has, so it does not reveal whether one is on the wall.
      const partners = Math.max(1, R.data.cards.filter((c) => c.era === s.era && (R.isLink(c.id, f.answer) || R.isLink(f.answer, c.id))).length);
      if (s.final) pv.append(document.createTextNode(t('final.pinPreview')));
      else pv.append(document.createTextNode(t('preview.pin')), delta('score', `-1..${2 * partners}`, `−1 ~ +${2 * partners}`), document.createTextNode(t('preview.pinTail')));
      if (s.fi >= R.trialFiles(s) && !s.final) pv.append(document.createTextNode(t('preview.pinTrust')), delta('trust', '-1..0', t('preview.trustLoss')));
      const label = (ids) => { const ys = ids.flatMap((i) => (C(s.pinned[i]).d.match(/\d{4}/g) ?? []).map(Number)); return `${Math.min(...ys)}~${Math.max(...ys)}`; };
      rail.prepend(pv, tabs('wall', wallPages.map(label), pages.wall));
    }
    rail.scrollTop = keep;
    // the case file
    const shown = f.answer;
    $('file-no').textContent = t('file.no', { n: Math.min(s.fi + 1, s.files.length), total: s.files.length });
    // Final edition: each file asks for the result (or the next event) of the event before it on the thread.
    let ask = $('chain-ask');
    if (!ask) { ask = el('p', 'chain-ask'); ask.id = 'chain-ask'; $('file-no').after(ask); }
    ask.hidden = !(s.final && f.prev);
    if (s.final && f.prev) ask.replaceChildren(el('b', '', `「${C(f.prev).t}」`), document.createTextNode(t(f.step === 'link' ? 'chain.askResult' : 'chain.askNext')));
    const title = $('file-title');
    title.className = 'file-title' + (f.solved ? ' solved' : ' blackout');
    title.textContent = '';
    title.removeAttribute('aria-label');
    if (f.solved) title.textContent = C(f.answer).t;
    else { const ink = el('span', '', t('file.blackout')); ink.setAttribute('aria-hidden', 'true'); title.append(ink); title.setAttribute('aria-label', t('file.hidden')); }
    const stampKey = ['stamp.social', 'stamp.front', 'stamp.extra'][s.stamp];
    $('file-stamp').textContent = s.final ? t('final.stampLine', { score: s.score, goal: s.goal }) : s.fi >= 2 || s.stamp ? t(stampKey) : t('stamp.locked');
    $('file-stamp').className = `page-stamp s${s.stamp}` + (s.fi < 2 ? ' locked' : '');
    const censored = f.censored ?? [];
    const covered = R.KINDS.filter((k) => !f.open.includes(k) && !censored.includes(k) && R.clue(f.answer, k, f));
    const cells = [...f.open.map((k) => openCell(shown, k, f))];
    const live = s.phase === 'play' && s.stage === 'file' && !s.reveal;
    for (const k of covered) {
      const b = el('button', `cell covered k-${k}`); b.type = 'button';
      b.dataset.kind = k;
      if (live) { b.dataset.gaAction = `open:${k}`; b.dataset.gaWorldObject = `cell-${k}`; } else b.disabled = true;
      b.append(el('span', 'cell-kind', t(`kind.${k}`)));
      const pv = el('span', 'cell-cost'); pv.dataset.gaPreview = ''; pv.dataset.gaImpact = 'low';
      if (s.final) pv.append(document.createTextNode(t('preview.open')), el('b', 'delta', k === 'date' ? t('final.dateCost') : t('final.cellCost')));
      else pv.append(document.createTextNode(t('preview.open')), el('b', 'delta', `★−${R.cost(k)}`));
      b.append(pv);
      cells.push(b);
    }
    // Cells the censor blacked out stay on the file as dead ink.
    for (const k of censored) {
      const d = el('div', `cell censored k-${k}`); d.dataset.kind = k;
      d.append(el('span', 'cell-kind', t(`kind.${k}`)), el('span', 'cell-censor', t('chain.censored')));
      cells.push(d);
    }
    // Covered cells (the choices) come first so they stay in view; opened clues follow.
    if (s.final) $('cells').replaceChildren(...cells);
    // The newest clue sits right under the choices, so a paid clue never opens out of sight.
    else $('cells').replaceChildren(...cells.slice(f.open.length), ...cells.slice(0, f.open.length).reverse());
    document.body.classList.toggle('final-run', !!s.final);
    // suspects
    const list = $('suspect-list');
    if (s.stage === 'file') {
      // The whole era in 가나다 order; one shared preview says what an accusation can win or cost.
      const head = [];
      if (live) {
        const pv = el('p', 'accuse-preview tray-hint'); pv.id = 'accuse-preview'; pv.dataset.gaPreview = '';
        const scoop = f.stars >= R.SCOOP && s.fi >= 2 && f.suspects.filter((y) => !f.struck.includes(y)).length > 1, g = f.stars + (scoop ? [1, 2, 3][s.stamp] : 0);
        pv.append(document.createTextNode(t('preview.accuseHead')), delta('score', `0..${g}`, t('preview.gain', { n: g })));
        if (s.final) { pv.replaceChildren(document.createTextNode(t('final.accusePreview', { goal: s.goal }))); }
        else if (s.fi < R.trialFiles(s)) pv.append(document.createTextNode(t('preview.accuseTrial')), el('b', 'delta', '★−2'));
        else pv.append(document.createTextNode(t('preview.accuse')), delta('trust', '-1..0', t('preview.trustLoss')), el('b', 'delta', ' ★−1'));
        head.push(pv);
      }
      const listPages = chunk(f.suspects, listPer());
      pages.list = Math.min(pages.list, listPages.length - 1);
      // A page whose events are all struck out turns to the first page that still has a live suspect.
      const liveOn = (p) => p.some((id) => !f.struck.includes(id));
      if (!liveOn(listPages[pages.list])) { const k = listPages.findIndex(liveOn); if (k >= 0) pages.list = k; }
      const first = (id) => C(id).t.trim()[0];
      head.push(tabs('list', listPages.map((p) => `${first(p[0])}~${first(p.at(-1))}`), pages.list));
      list.replaceChildren(...head, ...listPages[pages.list].map((id) => {
        const struck = f.struck.includes(id);
        const b = el('button', `clip suspect c${C(id).c}` + (struck ? ' struck' : '')); b.type = 'button';
        b.append(el('span', 'cat'), el('span', 'ttl', C(id).t));
        if (struck) { b.disabled = true; b.append(el('span', 'x-mark', t('suspect.struck'))); }
        else if (live) {
          b.dataset.gaAction = `accuse:${id}`; b.dataset.gaWorldObject = `suspect-${id}`;
          b.setAttribute('aria-describedby', 'accuse-preview');
        } else b.disabled = true;
        if (fresh.wrong === id) b.classList.add('snapped');
        return b;
      }));
      $('suspect-hint').textContent = live ? t(s.final ? 'suspect.hintFinal' : s.fi < R.trialFiles(s) ? 'suspect.hint' : 'suspect.hintLater') : '';
    } else {
      list.replaceChildren();
      $('suspect-hint').textContent = pinning ? t('suspect.pinHint', { title: C(f.answer).t }) : '';
    }
    requestAnimationFrame(drawLines);
  }

  function drawLines() {
    const svg = $('lines');
    const s = S();
    if (!s || $('case').hidden) return;
    const box = svg.getBoundingClientRect();
    const parts = [];
    for (const { from, to } of s.lines) {
      const a = document.querySelector(`.rail [data-card="${from}"]`), b = document.querySelector(`.rail [data-card="${to}"]`);
      if (!a || !b) continue;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const x = ra.left - box.left + 6, ya = ra.top + ra.height / 2 - box.top, yb = rb.top + rb.height / 2 - box.top;
      const bend = Math.min(26, 8 + Math.abs(yb - ya) / 8);
      const fresh2 = fresh.lines.some((l) => l.from === from && l.to === to) ? ' class="fresh"' : '';
      parts.push(`<path${fresh2} d="M${x} ${ya} C ${x - bend} ${ya}, ${x - bend} ${yb}, ${x} ${yb}"/><circle cx="${x}" cy="${ya}" r="3"/><circle cx="${x}" cy="${yb}" r="3"/>`);
    }
    svg.innerHTML = parts.join('');
  }

  function renderEnd() {
    show('end');
    const s = S();
    const won = K.api.status() === 'won';
    const stamp = $('end-stamp');
    stamp.textContent = t(won ? 'end.won' : 'end.lost'); stamp.className = `end-stamp ${won ? 'won' : 'lost'}`;
    stamp.hidden = !!s.final;
    $('end-title').textContent = eraInfo(s.era).name;
    const fin = !!s.final;
    document.querySelector('.end-note table.score').hidden = fin;
    $('end-change').hidden = fin; $('wipe').hidden = !fin;
    document.querySelector('#end [data-ga-restart]').textContent = t(fin ? 'final.retry' : 'action.retry');
    $('end-best').hidden = fin;
    const anim = $('final-anim');
    anim.hidden = !fin;
    if (fin) {
      stamp.textContent = t(won ? 'final.wonStamp' : 'final.lostStamp');
      anim.className = `final-anim ${won ? 'win' : 'lose'}`;
      if (anim.dataset.turn !== String(s.turn)) {
        anim.dataset.turn = String(s.turn);
        const papers = Array.from({ length: 14 }, (_, i) => { const p = el('i', 'paper', '역사일보'); p.style.setProperty('--i', i); return p; });
        const bits = Array.from({ length: 24 }, (_, i) => { const p = el('b', 'bit'); p.style.setProperty('--i', i); return p; });
        anim.replaceChildren(el('div', 'sky'), el('div', 'bldg', ''), el('div', 'sign', t('final.company')), ...papers, ...(won ? bits : []), el('div', 'big-stamp', t(won ? 'final.wonStamp' : 'final.lostStamp')));
      }
    }
    const solved = s.files.filter((f) => f.solved).length;
    $('end-line').textContent = fin ? t(won ? 'final.won' : s.lossCause === 'closing-time' ? 'final.lostClosed' : 'final.lost', { score: s.score, goal: s.goal, solved, total: s.files.length })
      : s.lossCause === 'closing-time' ? t('end.closed')
      : t(won ? 'end.lineWon' : 'end.lineLost', { score: s.score, solved, total: s.files.length, lines: s.lines.length, stamp: t(['stamp.none', 'stamp.front', 'stamp.extra'][s.bestStamp]) });
    const pre = s.tests.pre.score ?? { right: 0, total: 0 }, post = s.tests.post.score ?? { right: 0, total: 0 };
    $('pre-total').textContent = `${pre.right}/${pre.total}`; $('post-total').textContent = `${post.right}/${post.total}`;
    const diff = post.right - pre.right;
    const best = Math.max(0, ...(record()[s.era] ?? []).slice(0, -1).map((r) => r.score));
    $('end-best').textContent = won && s.score > best ? t('end.newBest', { score: s.score }) : best ? t('end.best', { score: best }) : '';
    $('end-change').textContent = diff > 0 ? t('end.up', { d: diff }) : diff < 0 ? t('end.down', { d: -diff }) : t('end.same');
    const box = $('end-missed');
    box.replaceChildren();
    const unsolved = s.final ? (s.files[s.fi] && !s.files[s.fi].solved ? [s.files[s.fi].answer] : []) : s.files.filter((f) => !f.solved).map((f) => f.answer);
    const missed = [...new Set([...s.mistakes, ...unsolved])];
    // The last check answer is shown on the result screen, since the result opens at once.
    const la = $('end-last');
    if (lastAnswer && lastAnswer.which === 'post' && s.phase === 'done') {
      la.hidden = false; la.className = 'end-last ' + (lastAnswer.right ? 'right' : 'wrong');
      la.textContent = t(lastAnswer.right ? 'end.lastRight' : 'end.lastWrong', { title: C(lastAnswer.card).t });
    } else la.hidden = true;
    if (missed.length) {
      box.append(el('p', '', t('end.missed')));
      for (const id of missed) { const b = el('button', '', C(id).t); b.type = 'button'; b.addEventListener('click', () => openSheet(id)); box.append(b); }
    }
    if (won) delete $('end-line').dataset.gaCause; else $('end-line').dataset.gaCause = s.lossCause;
  }

  let renderedFor = null, renderedTurn = -1, wallHoldUntil = 0;
  function render() {
    const s = S();
    if (!quizHold) hideVerdict();
    renderedFor = s; renderedTurn = s.turn;
    hud();
    if (s.phase === 'desk') renderDesk();
    else if (s.reveal && s.phase === 'play') renderCase();
    else if (s.reveal && s.phase === 'post' && s.files.length) renderCase();
    else if (quizHold || s.phase === 'pre' || s.phase === 'post') renderQuiz();
    else if (s.phase === 'done') renderEnd();
    else renderCase();
    $('bubble').textContent = t(s.speaker, { p: s.tests?.pre?.score?.right ?? 0, n: s.tests?.pre?.score?.total ?? 3, name: s.speakerArg || '' });
    if (s.reveal) { if ($('sheet').hidden || !$('sheet-close').dataset.gaAction) openSheet(s.reveal, true); }
    else if ($('sheet-close').dataset.gaAction) closeSheet();
    if (s.lastAction) $('goal').dataset.gaConfirmed = s.lastAction; else delete $('goal').dataset.gaConfirmed;
  }

  // ---------- original card sheet ----------
  function openSheet(id, ruled = false) {
    if (ruled) $('sheet-close').dataset.gaAction = 'continue'; else delete $('sheet-close').dataset.gaAction;
    const c = C(id);
    const s = S();
    const ev = ruled ? s.events.find((e) => e.kind === 'wrong' || e.kind === 'misplace') : null;
    $('sheet-why').textContent = !ev ? '' : ev.kind === 'wrong' ? t('sheet.wrong') : t('sheet.misplace');
    $('sheet-why').hidden = !ev;
    $('sheet-date').textContent = c.d;
    $('sheet-page').textContent = c.p ? `교과서 p.${c.p}` : '';
    $('sheet-title').textContent = c.t;
    $('sheet-body').replaceChildren(...c.b.map((x) => el('li', '', x)));
    const rel = $('sheet-rel'); rel.replaceChildren();
    if (c.why) { const w = el('div', 'w'); w.append(el('b', '', t('sheet.why')), document.createTextNode(c.why)); rel.append(w); }
    if (c.res) { const r = el('div', 'r'); r.append(el('b', '', t('sheet.res')), document.createTextNode(c.res)); rel.append(r); }
    const src = c.img ? IMG['i/' + c.img] : c.maps?.length ? IMG['m/' + c.maps[0][0]] : null;
    $('sheet-fig').hidden = !src;
    if (src) { $('sheet-img').src = src; $('sheet-img').alt = c.cap || (c.maps?.[0]?.[1] ?? ''); $('sheet-cap').textContent = c.cap || c.maps?.[0]?.[1] || ''; }
    $('sheet-preview').textContent = t(ruled && s.phase === 'post' ? 'sheet.nextEnd' : 'sheet.next');
    $('sheet').hidden = false;
    $('sheet-close').focus({ preventScroll: true });
  }
  const closeSheet = () => { $('sheet').hidden = true; delete $('sheet-close').dataset.gaAction; };
  const dismiss = () => { if ($('sheet-close').dataset.gaAction) act('continue'); else closeSheet(); };
  $('sheet-close').addEventListener('click', (e) => { if (!e.currentTarget.dataset.gaAction) closeSheet(); });
  $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) dismiss(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden) { e.stopImmediatePropagation(); dismiss(); } }, true);
  // Tap a pinned card on the wall to re-read its original card.
  $('rail').addEventListener('click', (e) => {
    const p = e.target.closest('.pin-card');
    if (p && !e.target.closest('[data-ga-action]')) openSheet(p.dataset.card);
  });

  // ---------- input ----------
  function act(id) { return id ? K.api.step(id) : false; }
  document.body.addEventListener('pointerdown', (e) => e.target.closest('[data-ga-action]')?.setAttribute('aria-pressed', 'true'));
  document.body.addEventListener('click', (e) => {
    const zi = e.target.closest('img[data-zoom]');
    if (zi) { $('zoom-img').src = zi.src; $('zoom-img').alt = zi.alt; $('zoom-cap').textContent = zi.dataset.zoom; $('zoom').hidden = false; return; }
    if (e.target.closest('#zoom')) { $('zoom').hidden = true; return; }
    if (e.target.closest('[data-ga-restart]')) { restart(); return; }
    if (e.target.closest('#confirm-no')) { closeAsk(); return; }
    if (e.target.closest('#confirm-yes')) {
      const yes = confirmYes, act2 = $('confirm-yes').dataset.gaAction; closeAsk();
      if (act2) { chosen.era = Number(act2.slice(4)); act(act2); } else yes?.();
      return;
    }
    if (e.target.closest('#final-open')) { ask(t('final.confirm'), null, `era-${R.FINAL}`); return; }
    if (e.target.closest('#wipe')) { ask(t('final.wipeConfirm'), wipe); return; }
    const pg = e.target.closest('[data-page]');
    if (pg) { const [kind, n] = pg.dataset.page.split(':'); pages[kind] = Number(n); render(); return; }
    if (e.target.closest('#to-desk')) { K.api.reset(seed()); chosen.era = null; return; }
    if (e.target.closest('#mute')) { snd.setMuted(!snd.muted); hud(); return; }
    if (e.target.closest('#motion')) { reducedPref = !reducedPref; localStorage.setItem('hk-reduced', reducedPref ? '1' : '0'); hud(); return; }
    const a = e.target.closest('[data-ga-action]');
    if (a) {
      const id = a.getAttribute('data-ga-action');
      if (id.startsWith('era-')) chosen.era = Number(id.slice(4));
      // While the wall is held in view after a pin, a tap ends the hold and shows the next file instead of acting blind.
      if (performance.now() < wallHoldUntil && id.startsWith('accuse:')) { wallHoldUntil = 0; render(); return; }
      act(id);
    }
  });
  $('rail').addEventListener('scroll', () => requestAnimationFrame(drawLines), { passive: true });

  function restart() {
    K.api.reset(seed());
    if (chosen.era != null) K.api.step(`era-${chosen.era}`);
  }

  // ---------- learning record ----------
  function record() { try { return JSON.parse(localStorage.getItem('hk-record2') || '{}'); } catch { return {}; } }
  function saveRecord(s) {
    const rec = record();
    (rec[s.era] ??= []).push({ pre: s.tests.pre.score.right, post: s.tests.post.score.right, total: s.tests.post.score.total, score: s.score, won: s.pageResult === 'complete', at: Date.now() });
    rec[s.era] = rec[s.era].slice(-10);
    localStorage.setItem('hk-record2', JSON.stringify(rec));
  }

  // ---------- feedback ----------
  function linkBanner(texts) {
    if (FAST) return;
    const b = $('link-banner'); b.replaceChildren(...texts.map((x) => el('p', '', x)));
    b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
    clearTimeout(linkBanner.timer); linkBanner.timer = setTimeout(() => { b.classList.remove('go'); b.replaceChildren(); }, 1700);
  }
  function ceremony(text, kind = '') {
    if (FAST) return;
    const c = $('ceremony'); c.textContent = text;
    c.className = 'ga-toast' + (kind ? ` answer-${kind}` : '');
    void c.offsetWidth; c.classList.add('go');
    // The toast leaves no hidden text behind once it has faded.
    clearTimeout(ceremony.timer); ceremony.timer = setTimeout(() => { c.textContent = ''; c.classList.remove('go'); }, 1200);
  }
  // Each audible event marks its visible impact with a fresh occurrence id (also while muted).
  const session = Math.random().toString(36).slice(2, 8); let occ = 0;
  function mark(impact, role) { const id = `${session}/${++occ}/${role}`; const n = document.querySelector(impact); if (n) n.dataset.gaAudioOccurrence = id; return { role, occurrence: id }; }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-ga-ui="start"]')) snd.open(mark('#world', 'ack')); }, true);
  let lastStepAt = performance.now();
  K.on(() => { lastStepAt = performance.now(); });
  K.on((ev, action) => {
    if (ev === 'step') {
      revision += 1;
      if (action.id === 'wait') return;
      fresh = { cell: null, pinned: null, lines: [], wrong: null };
      { const lb = $('link-banner'); clearTimeout(linkBanner.timer); lb.classList.remove('go'); lb.replaceChildren(); }
      if (action.id === 'continue') { render(); return; }
      const s = S();
      let pose = 'idle';
      const sounds = [], links = [];
      for (const e of s.events) {
        if (e.kind === 'open') { fresh.cell = e.clue; sounds.push(() => snd.pick(mark('#world', 'ack'))); pose = 'idle'; }
        if (e.kind === 'solve') {
          pose = 'up';
          if (e.bonus) { sounds.push(() => snd.chain(mark('#world', 'contact'))); ceremony(t(e.stamp >= 2 ? 'stamp.extra' : 'stamp.front')); pose = 'clap'; }
          else sounds.push(() => snd.stamp(mark('#world', 'contact')));
        }
        if (e.kind === 'wrong') { fresh.wrong = e.card; sounds.push(() => snd.snap(mark('#world', 'mistake'))); pose = 'wrong'; }
        if (e.kind === 'stamp') { fresh.pinned = e.card; sounds.push(() => snd.stamp(mark('#world', 'contact'))); pose = 'up'; }
        if (e.kind === 'misplace') { fresh.pinned = e.card; fresh.wrong = e.card; sounds.push(() => snd.smudge(mark('#world', 'mistake'))); pose = 'wrong'; }
        if (e.kind === 'link') { fresh.lines.push({ from: e.from, to: e.to }); sounds.push(() => snd.thread()); pose = 'clap'; links.push(t(s.final ? 'ceremony.linkFinal' : 'ceremony.link', { from: C(e.from).t, to: C(e.to).t })); }
        if (e.kind === 'era-complete') pose = 'clap';
        if (e.kind === 'retracted') { pose = 'wrong'; ceremony(t('ceremony.retracted')); }
        if (e.kind === 'answer') {
          lastAnswer = e;
          sounds.push(() => (e.right ? snd.right(mark('#world', 'ack')) : snd.wrong(mark('#world', 'mistake'))));
          // The last post-check answer opens the result screen at once, so its cause shows right away.
          if (!FAST && s.phase !== 'done') {
            quizHold = { which: e.which, card: e.card, turn: s.turn };
            clearTimeout(renderQuiz.timer); renderQuiz.timer = setTimeout(() => { quizHold = null; hideVerdict(); render(); }, QUIZ_HOLD_MS);
          }
        }
        if (e.kind === 'test-done' && e.which === 'post') {
          saveRecord(s);
          if (campaignDone() && !localStorage.getItem('hk-final-announced')) {
            localStorage.setItem('hk-final-announced', '1'); window.HK_FINAL_OPEN = true;
            setTimeout(() => ask(t('final.announce'), () => { chosen.era = null; K.api.reset(seed()); }), FAST ? 0 : 1400);
          }
        }
        if (e.kind === 'final-won' || e.kind === 'final-lost') {
          localStorage.setItem('hk-final', e.kind);
          // The best final-edition score is kept across a game reset.
          if (s.score > Number(localStorage.getItem('hk-final-best') ?? -1)) localStorage.setItem('hk-final-best', String(s.score));
        }
      }
      if (action.id.startsWith('era-')) sounds.push(() => snd.page(mark('#world', 'ack')));
      if (K.api.status() === 'won') { pose = 'clap'; sounds.push(() => snd.bell(mark('#world', 'win'))); }
      if (K.api.status() === 'lost') sounds.push(() => snd.lost(mark('#world', 'loss')));
      if (s.events.some((e) => e.kind === 'stamp' || e.kind === 'misplace') && matchMedia('not ((min-width: 820px) and (min-aspect-ratio: 1/1))').matches) {
        wallHoldUntil = performance.now() + 1200; setTimeout(render, 1250);
      }
      if (links.length) linkBanner(links);
      reaction = { pose, start: performance.now() };
      render();
      for (const play of sounds) play();
      if (fresh.cell && S().final) { const k = fresh.cell; const show = () => document.querySelector(`.cell.open.k-${k}`)?.scrollIntoView({ block: 'nearest', behavior: 'auto' }); requestAnimationFrame(show); setTimeout(show, 380); }
      if (fresh.pinned) requestAnimationFrame(() => document.querySelector(`.rail [data-card="${fresh.pinned}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }));
    } else {
      fresh = { cell: null, pinned: null, lines: [], wrong: null };
      reaction = { pose: 'idle', start: performance.now() };
      closeSheet();
      render();
    }
  });

  // ---------- canvas ----------
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function frame(now) {
    const W = innerWidth, H = innerHeight;
    let page = null;
    if (!$('case').hidden) { const r = $('board').getBoundingClientRect(); page = { x: r.left, y: r.top, w: r.width, h: r.height }; }
    if (S() && (S() !== renderedFor || S().turn !== renderedTurn)) render();   // state changed without a notification
    window.HKArt.drawDesk(g, W, H, page, now);
    const box = $('senior').getBoundingClientRect();
    const age = now - reaction.start;
    const pose = reduced() ? reaction.pose : (age < 1600 ? reaction.pose : 'idle');
    const size = box.height * 0.95;
    window.HKArt.drawSenior(g, box.left + box.width / 2, box.bottom - 2, size, pose, reduced() ? 0 : now);
    seniorFrame = { x: box.left, y: box.top, width: box.width, height: box.height, pose };
    requestAnimationFrame(frame);
  }

  addEventListener('resize', () => { resize(); render(); });
  resize();
  window.HK_FINAL_OPEN = campaignDone();
  K.api.reset(seed());
  window.__GA__ = K.api;
  window.__GA_ART_STAGE__ = () => {
    const f = seniorFrame; if (!f) return { scene: 'archive-desk', subjects: [] };
    const root = { x: f.x + f.width / 2, y: f.y + f.height };
    return { scene: 'archive-desk', subjects: [{ id: 'senior', kind: 'actor', layer: canvas, bounds: { x: f.x, y: f.y, width: f.width, height: f.height }, height: f.height,
      face: { x: f.x + f.width * 0.3, y: f.y, width: f.width * 0.4, height: f.height * 0.4 }, root, contact: { point: root, surface: root } }] };
  };
  window.__GA_LIFE__ = () => ({ actors: seniorFrame ? [{ id: 'senior', role: 'mentor', x: seniorFrame.x + seniorFrame.width / 2, y: seniorFrame.y, height: seniorFrame.height,
    state: seniorFrame.pose, action: S()?.lastAction ?? undefined, revision }] : [] });
  if (chosen.era != null) K.api.step(`era-${chosen.era}`);
  render();
  requestAnimationFrame(frame);
  // The idle 'wait' action: taken only after 10 s with no other step, so quick play is never interleaved.
  setInterval(() => {
    if (document.visibilityState === 'visible' && document.documentElement.dataset.gaState !== 'paused' && K.api.status() === 'playing' && S().phase === 'desk' && performance.now() - lastStepAt >= 10000) K.api.step('wait');
  }, 500);
})();
