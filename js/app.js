(() => {
  'use strict';

  const { DAY, YEAR } = Dates;
  const PX_PER_YEAR = 90;
  const DPP = YEAR / PX_PER_YEAR; // days per pixel on the ruler
  const MAX_PHOTO = 1200;
  const PALETTE = ['#111111', '#8e1b1b', '#1d3b70', '#1f5a3a', '#7a4e10', '#4b2a6b', '#0f5c5c', '#5a3a2a'];

  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const button = (text, cls, onClick) => {
    const b = el('button', cls, text);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const lowerFirst = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
  const upperFirst = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Birthdates carried over from the Android prototype.
  const DEFAULTS = () => ({
    version: 2,
    opponent: 'mother',
    quizBest: 0,
    hinted: false,
    verdicts: {}, // your judgement per milestone: 'win' or 'loss'
    fighters: [
      { id: 'you', label: 'you', birth: '1976-12-13', color: '#111111', photos: [], milestones: [] },
      { id: 'mother', label: 'your mother', birth: '1944-05-13', color: '#8e1b1b', photos: [], milestones: [] },
      { id: 'father', label: 'your father', birth: '1943-07-29', color: '#1d3b70', photos: [], milestones: [] },
    ],
  });

  // ---------- state ----------

  let state = DEFAULTS();
  let current = 0;
  let dirty = true;
  const urls = new Map();
  const cols = [];
  let lastScore = null;
  let lastReached = [null, null, null];

  async function load() {
    try {
      const saved = await Store.get('state');
      if (saved && Array.isArray(saved.fighters) && saved.fighters.length) state = upgrade(saved);
    } catch (e) { console.warn(e); }
    if (!state.sampled && state.fighters.every(f => !f.milestones.length && !f.photos.length)) await addSample();
    for (const f of state.fighters) {
      for (const p of f.photos) {
        try {
          const blob = await Store.get('photo:' + p.id);
          if (blob) urls.set(p.id, URL.createObjectURL(blob));
        } catch (e) { console.warn(e); }
      }
    }
  }

  // The made-up family from sample.js, with plain picture cards so there is something to see.
  async function addSample() {
    for (const f of state.fighters) {
      const s = SAMPLE[f.id];
      if (!s) continue;
      f.milestones = s.milestones.map(([date, title, kind]) => ({ id: uid(), date, title, kind: kind || '' }));
      for (const date of s.photos) {
        const blob = await samplePicture(f, date);
        const p = { id: uid(), date, size: blob.size };
        await Store.set('photo:' + p.id, blob);
        f.photos.push(p);
      }
    }
    state.sampled = true;
    await Store.set('state', state);
  }

  function samplePicture(f, date) {
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 600;
    const g = c.getContext('2d');
    // a light card so it stands out from the fighter's colour
    g.fillStyle = '#ebe7e0';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#111';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // kept narrow: phones show only the middle of the picture
    g.font = '900 44px Arial, sans-serif';
    g.fillText(date.slice(0, 4), c.width / 2, c.height / 2 - 14);
    g.font = '20px Arial, sans-serif';
    g.fillStyle = '#777';
    g.fillText('sample', c.width / 2, c.height / 2 + 26);
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  }

  // Saves from the first web version have no opponent and no version 2 fields.
  function upgrade(s) {
    s.fighters.forEach(f => { f.photos = f.photos || []; f.milestones = f.milestones || []; });
    if (!s.version || s.version < 2) {
      s.version = 2;
      s.opponent = s.fighters[1] ? s.fighters[1].id : '';
    }
    s.quizBest = s.quizBest || 0;
    s.verdicts = s.verdicts || {};
    return s;
  }

  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => Store.set('state', state).catch(e => console.warn(e)), 250);
  }

  // ---------- fighters ----------

  const figure = f => f && f.famous ? FIGURES.find(x => x.key === f.famous) : null;

  // Famous people are always in the list; they join your fighters the first time you pick them.
  function famousFighter(key) {
    let f = state.fighters.find(x => x.famous === key);
    if (!f) {
      const g = FIGURES.find(x => x.key === key);
      f = { id: uid(), famous: g.key, label: g.label, birth: g.birth, until: g.until, color: g.color, photos: [], milestones: [] };
      state.fighters.push(f);
      save();
    }
    return f;
  }
  const you = () => state.fighters[0];
  const fighters = () => state.fighters.filter(f => !f.proposed);
  const opponents = () => fighters().slice(1);
  const opp = () => opponents().find(f => f.id === state.opponent) || opponents()[0] || null;
  // "vs. two": a second opponent next to the first. Defaults to the next one in the list.
  function second() {
    const o = opp();
    if (!state.pair || !o) return null;
    const picked = opponents().find(f => f.id === state.second && f !== o);
    if (picked) return picked;
    const list = everyone();
    return fighterFor(list[(list.indexOf(keyOf(o)) + 1) % list.length]);
  }
  // Everyone you can fight, in the order of the names at the top: your people, then the famous.
  const keyOf = f => f.famous ? 'famous:' + f.famous : f.id;
  const everyone = () => [...opponents().filter(f => !f.famous).map(f => f.id), ...FIGURES.map(g => 'famous:' + g.key)];
  const fighterFor = k => k.startsWith('famous:') ? famousFighter(k.slice(7)) : opponents().find(f => f.id === k);
  const foes = () => [opp(), second()].filter(Boolean);

  // Only approved milestones and pictures take part in the fight.
  const milesOf = f => (figure(f) ? figure(f).milestones : f.milestones.filter(m => !m.status))
    .filter(m => Dates.valid(m.date) && (m.title || '').trim());
  const photosOf = f => f.photos.filter(p => !p.status && Dates.valid(p.date) && urls.has(p.id));

  // ---------- dates ----------

  const birthMs = f => Dates.ms(f.birth);
  const endMs = f => Dates.valid(f.until) ? Math.min(Dates.ms(f.until), Dates.todayMs()) : Dates.todayMs();
  const lived = f => f ? Math.max(0, Math.round((endMs(f) - birthMs(f)) / DAY)) : 0;
  const dayOf = (f, date) => Math.round((Dates.ms(date) - birthMs(f)) / DAY);
  const dateAt = (f, day) => birthMs(f) + Math.round(day) * DAY;
  const yearsAt = (f, day) => Math.max(0, Dates.years(birthMs(f), dateAt(f, day)));
  const exactBirth = f => { const r = Dates.read(f.birth); return r && r.precision === 'day' && !r.around; };

  const vkey = (f, m) => `${f.famous || f.id}|${m.date}|${m.title}`;
  const timeline = f => f ? milesOf(f)
    .map(m => ({ m, d: dayOf(f, m.date), age: dayOf(f, m.date) / YEAR, kind: m.kind, title: m.title, verdict: state.verdicts[vkey(f, m)] || '' }))
    .filter(x => x.d >= 0) : [];
  const reached = (f, day = current) => timeline(f).filter(x => x.d <= day).sort((a, b) => a.d - b.d);
  const maxDay = () => Math.max(lived(you()), ...foes().map(lived), 1);

  function setDay(d) {
    const next = clamp(Math.round(d), 0, maxDay());
    if (next !== current) { current = next; dirty = true; }
  }

  function setOpponent(id) {
    if (!id || id === state.opponent) return;
    const two = second();
    if (two && id === two.id) return; // already in the fight
    if (state.pair) state.second = state.opponent; // the newest pick pushes out the older one
    state.opponent = id;
    fightChanged();
  }

  function fightChanged() {
    lastScore = null;
    lastReached = [null, null, null];
    save();
    buildPager();
    setDay(current);
    dirty = true;
  }

  // Swipe: the next fight. With two opponents, the next pair.
  function stepOpponent(dir) {
    const o = opp();
    const list = everyone();
    if (!o || list.length < 2) return;
    const i = list.indexOf(keyOf(o));
    const step = state.pair ? 2 * dir : dir;
    state.opponent = fighterFor(list[((i + step) % list.length + list.length) % list.length]).id;
    state.second = null;
    fightChanged();
  }

  function togglePair() {
    state.pair = !state.pair;
    state.second = null;
    fightChanged();
  }

  // ---------- intro ----------

  function intro() {
    const splash = $('#splash');
    const info = $('#info');
    const arena = $('#arena');
    const toInfo = () => { splash.hidden = true; info.hidden = false; };
    const toArena = () => { info.hidden = true; arena.hidden = false; resize(); dirty = true; };
    splash.addEventListener('click', toInfo);
    info.addEventListener('click', toArena);
    document.addEventListener('keydown', e => {
      if (!splash.hidden && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toInfo(); }
      else if (!info.hidden && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); toArena(); }
    });
    $('#show-info').addEventListener('click', () => { arena.hidden = true; info.hidden = false; });
  }

  // ---------- arena ----------

  // You on the left, then one or two opponents.
  function buildColumns() {
    const wrap = $('#fighters');
    wrap.textContent = '';
    cols.length = 0;
    for (let slot = 0; slot < 3; slot++) {
      const col = el('section', 'fighter');
      const head = el('header', 'f-head');
      const name = el('h2', 'f-name');
      const when = el('div', 'f-when');
      head.append(name, when);

      const fig = el('figure', 'f-photo');
      const pol = el('div', 'pic');
      const img = el('img');
      img.alt = '';
      img.draggable = false;
      const empty = el('div', 'f-empty', 'no picture at this age');
      const cap = el('figcaption');
      pol.append(img, cap);
      fig.append(pol, empty);

      const list = el('ol', 'f-miles');
      const count = el('div', 'f-count');
      count.title = 'points, in your eyes';
      col.append(head, fig, list, count);
      wrap.append(col);
      cols.push({ col, name, when, pol, img, empty, cap, list, count, photoId: null });
    }
    buildPager();
  }

  // Your people first, then everyone famous: one tap to fight them.
  function buildPager() {
    const pager = $('#pager');
    pager.textContent = '';
    const on = new Set(foes());
    const mode = button(state.pair ? 'vs. two' : 'vs. one', 'mode', togglePair);
    mode.title = state.pair ? 'fight one person' : 'fight two people at once';
    pager.append(mode, el('span', 'sep', '·'));
    opponents().filter(f => !f.famous).forEach(f => {
      const dot = button(f.label || '?', 'dot' + (on.has(f) ? ' on' : ''), () => setOpponent(f.id));
      dot.style.setProperty('--c', f.color);
      pager.append(dot);
    });
    const add = button('+ add', 'dot add', addFamily);
    add.title = 'add someone from your family, or a friend';
    add.setAttribute('aria-label', 'add someone from your family, or a friend');
    pager.append(add);
    pager.append(el('span', 'sep', '·'));
    FIGURES.forEach(g => {
      const dot = button(g.label, 'dot famous' + ([...on].some(f => f.famous === g.key) ? ' on' : ''), () => setOpponent(famousFighter(g.key).id));
      dot.style.setProperty('--c', g.color);
      pager.append(dot);
    });
    const first = pager.querySelector('.on');
    if (first) first.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function renderFighter(f, slot, won) {
    const c = cols[slot];
    if (!f) {
      c.col.style.setProperty('--c', '#555');
      c.col.classList.add('nobody');
      c.name.textContent = 'nobody';
      c.when.textContent = '';
      c.pol.hidden = true;
      c.empty.hidden = false;
      c.empty.textContent = 'pick an opponent up top';
      c.cap.textContent = '';
      c.list.textContent = '';
      c.count.textContent = '';
      return;
    }
    c.col.classList.remove('nobody');
    c.empty.textContent = 'no picture at this age';
    c.col.style.setProperty('--c', f.color);
    const alive = lived(f);
    const future = current > alive;
    c.col.classList.toggle('future', future);
    c.name.textContent = f.label;

    const at = Dates.iso(dateAt(f, current));
    c.when.textContent = future
      ? (Dates.valid(f.until) ? `died at ${yearsAt(f, alive)}` : `${at.slice(0, 4)} · not yet`)
      : exactBirth(f) ? at : '~' + at.slice(0, 4);

    // closest picture taken at or before this age
    let best = null;
    for (const p of photosOf(f)) {
      const d = dayOf(f, p.date);
      if (d <= current && (!best || d > best.d)) best = { p, d };
    }
    if (best) {
      if (c.photoId !== best.p.id) {
        c.img.src = urls.get(best.p.id);
        c.photoId = best.p.id;
        c.img.classList.remove('in');
        void c.img.offsetWidth;
        c.img.classList.add('in');
      }
      const gap = (current - best.d) / YEAR;
      c.img.style.opacity = Math.max(0.3, 1 - Math.max(0, gap - 1) * 0.08).toFixed(2);
      c.pol.hidden = false;
      c.empty.hidden = true;
      c.cap.textContent = `${Dates.pretty(best.p.date)} · at ${Dates.ageText(f.birth, best.p.date)}`;
    } else {
      c.pol.hidden = true;
      c.img.removeAttribute('src');
      c.photoId = null;
      c.empty.hidden = false;
      c.cap.textContent = '';
    }

    const r = reached(f);
    c.list.textContent = '';
    r.slice(-3).reverse().forEach((x, k) => {
      const li = el('li', (k === 0 ? 'latest ' : '') + (x.verdict || ''));
      li.dataset.key = vkey(f, x.m);
      li.dataset.kind = x.kind || '';
      li.title = 'tap to judge: a win, a loss, or no verdict';
      li.append(el('span', 'm-age', `at ${Dates.ageText(f.birth, x.m.date)}`), el('span', 'm-title', x.m.title));
      if (x.verdict) li.append(el('span', 'verdict', x.verdict === 'win' ? '✓' : '✗'));
      c.list.append(li);
    });

    if (lastReached[slot] != null && r.length > lastReached[slot]) bump(c.col, 'hit');
    lastReached[slot] = r.length;

    c.count.textContent = won;
    if (lastScore && won > lastScore[slot]) bump(c.count, 'pop');
  }

  function bump(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }

  function line(f, x) {
    return `${f === you() ? 'I' : f.label} ${lowerFirst(x.m.title.trim())}`;
  }

  // One sentence under the fight: a duel, what happened this year, or the score.
  function thought(y, o, won) {
    const age = Math.floor(current / YEAR);
    if (!o) return 'Nobody to fight. Pick someone at the top.';
    const nothing = !milesOf(y).length && !milesOf(o).length && !photosOf(y).length && !photosOf(o).length;
    if (nothing) return 'No evidence yet. Tap edit and add milestones and pictures, or pick someone famous at the top.';

    if (!state.judged && (reached(y).length || reached(o).length)) {
      return 'Tap a note to judge it. A win or a loss, in your eyes. Only your verdicts count.';
    }

    const recent = (f) => reached(f).filter(x => current - x.d <= YEAR);
    const mine = recent(y).pop();
    const theirs = recent(o).pop();

    // who did it first?
    const latest = [mine, theirs].filter(x => x && x.kind).sort((a, b) => b.d - a.d)[0];
    if (latest) {
      const du = Game.duels(timeline(y), timeline(o)).find(d => d.kind === latest.kind);
      if (du && du.you && du.them) {
        const w = du.winner === 0 ? 'I was first!' : du.winner === 1 ? `${upperFirst(o.label)} was first.` : 'Same age. A draw.';
        return `${upperFirst(du.label)}: me at ${Dates.ageText(y.birth, du.you.m.date)}, ${o.label} at ${Dates.ageText(o.birth, du.them.m.date)}. ${w}`;
      }
    }

    if (current > lived(y)) {
      return `I haven't been ${age} yet.` + (theirs ? ` At ${age}, ${line(o, theirs)}.` : '');
    }
    if (current > lived(o) && Dates.valid(o.until)) {
      return `${upperFirst(o.label)} didn't live to be ${age}.` + (mine ? ` At ${age}, ${line(y, mine)}.` : '');
    }
    if (theirs && mine) return `At ${age}, ${line(o, theirs)}. And ${line(y, mine)}.`;
    if (theirs) return `At ${age}, ${line(o, theirs)}.`;
    if (mine) return `At ${age}, ${line(y, mine)}.`;
    const lead = won[0] > won[1] ? 'I am ahead.' : won[1] > won[0] ? `${upperFirst(o.label)} is ahead.` : 'Dead even.';
    return `By ${age}, in my eyes: me ${won[0]}, ${o.label} ${won[1]}. ${lead}`;
  }

  // The same, with two opponents.
  function thoughtThree(y, o, two, won) {
    const all = [y, o, two];
    const age = Math.floor(current / YEAR);
    const name = f => f === y ? 'me' : f.label;
    if (!state.judged && all.some(f => reached(f).length)) {
      return 'Tap a note to judge it. A win or a loss, in your eyes. Only your verdicts count.';
    }
    const recent = all.map(f => reached(f).filter(x => current - x.d <= YEAR).pop()).map((x, i) => x && { f: all[i], x });

    // who did it first, of the three?
    const latest = recent.filter(r => r && r.x.kind).sort((a, b) => b.x.d - a.x.d)[0];
    if (latest) {
      const kind = latest.x.kind;
      const firsts = all.map(f => ({ f, x: timeline(f).filter(t => t.kind === kind).sort((a, b) => a.d - b.d)[0] })).filter(r => r.x);
      if (firsts.length > 1) {
        firsts.sort((a, b) => a.x.age - b.x.age);
        const who = firsts[0].f === y ? 'I was first!' : `${upperFirst(firsts[0].f.label)} was first.`;
        return `${upperFirst(Game.kindLabel(kind))}: ` + firsts.map(r => `${name(r.f)} at ${Dates.ageText(r.f.birth, r.x.m.date)}`).join(', ') + `. ${who}`;
      }
    }
    const now = recent.filter(Boolean);
    if (now.length) return `At ${age}, ` + now.map(r => line(r.f, r.x)).join('. And ') + '.';
    const best = Math.max(...won);
    const leaders = all.filter((f, i) => won[i] === best);
    const lead = leaders.length > 1 ? 'Nobody is ahead.' : leaders[0] === y ? 'I am ahead.' : `${upperFirst(leaders[0].label)} is ahead.`;
    return `By ${age}, in my eyes: ` + all.map((f, i) => `${name(f)} ${won[i]}`).join(', ') + `. ${lead}`;
  }

  function render() {
    dirty = false;
    $('#age-num').textContent = Math.floor(current / YEAR);

    const y = you();
    const o = opp();
    const two = second();
    const side = [y, o, two].filter(Boolean);
    const won = side.length > 1 ? Game.score(...side.map(f => reached(f))) : [0];
    renderFighter(y, 0, won[0]);
    renderFighter(o, 1, won[1] || 0);
    $('#fighters').classList.toggle('three', !!two);
    cols[2].col.hidden = !two;
    if (two) renderFighter(two, 2, won[2]);
    lastScore = won;

    $('#thought').textContent = !state.hinted
      ? 'Drag up and down to live through the years. Swipe sideways for the next fight.'
      : two ? thoughtThree(y, o, two, won) : thought(y, o, won);
    updateBadge();
    drawRuler();
  }

  // Tap a note: win, loss, no verdict.
  function judge(key) {
    const next = { '': 'win', win: 'loss', loss: '' }[state.verdicts[key] || ''];
    if (next) state.verdicts[key] = next;
    else delete state.verdicts[key];
    state.judged = true;
    save();
    dirty = true;
  }

  function hinted() {
    if (!state.hinted) { state.hinted = true; save(); dirty = true; }
  }

  // ---------- ruler ----------

  const ruler = $('#ruler');
  const ctx = ruler.getContext('2d');

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = ruler.getBoundingClientRect();
    ruler.width = Math.max(1, Math.round(r.width * dpr));
    ruler.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  }

  function drawRuler() {
    const w = ruler.clientWidth;
    const h = ruler.clientHeight;
    if (!w || !h) return;
    const cy = h / 2;
    const y = day => cy + (day - current) / DPP;
    ctx.clearRect(0, 0, w, h);

    const ink = getComputedStyle(document.body).getPropertyValue('--muted').trim() || '#888';
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const from = Math.floor((current - cy * DPP) / YEAR) - 1;
    const to = Math.ceil((current + cy * DPP) / YEAR) + 1;
    for (let k = Math.max(0, from); k <= to; k++) {
      const yy = Math.round(y(k * YEAR)) + 0.5;
      const big = k % 5 === 0;
      ctx.globalAlpha = big ? 0.9 : 0.45;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(big ? 14 : 7, yy);
      ctx.stroke();
      if (big) ctx.fillText(String(k), 18, yy);
    }
    ctx.globalAlpha = 1;

    // now line
    ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--ink').trim() || '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();
  }

  // ---------- input ----------

  const overlayOpen = () => !$('#editor').hidden || !$('#sheet').hidden;

  function bindInput() {
    const arena = $('#arena');
    let drag = null;
    let vel = 0;
    let coasting = false;
    let draggedAt = 0;

    arena.addEventListener('click', e => {
      const li = e.target.closest('.f-miles li');
      if (!li || performance.now() - draggedAt < 250) return;
      judge(li.dataset.key);
    });

    arena.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button, input, label, a')) return;
      drag = { x0: e.clientX, y0: e.clientY, y: e.clientY, t: performance.now(), axis: null, id: e.pointerId };
      vel = 0;
      coasting = false;
    });

    arena.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.axis && Math.hypot(dx, dy) > 8) {
        drag.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
        try { arena.setPointerCapture(e.pointerId); } catch (_) {}
        arena.classList.add('dragging');
      }
      if (drag.axis === 'y') {
        const now = performance.now();
        const step = e.clientY - drag.y;
        setDay(current - step * DPP);
        const dt = Math.max(1, now - drag.t);
        vel = 0.8 * vel + 0.2 * (-step * DPP / dt);
        drag.y = e.clientY;
        drag.t = now;
        hinted();
      } else if (drag.axis === 'x') {
        $('#fighters').style.setProperty('--drag', clamp(dx, -80, 80) * 0.5 + 'px');
      }
    });

    const end = e => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      arena.classList.remove('dragging');
      if (drag.axis) draggedAt = performance.now();
      if (drag.axis === 'x') {
        // swipe sideways: next or previous opponent
        const dx = e ? e.clientX - drag.x0 : 0;
        $('#fighters').style.setProperty('--drag', '0px');
        if (dx < -50) stepOpponent(1);
        else if (dx > 50) stepOpponent(-1);
      } else if (drag.axis === 'y' && performance.now() - drag.t < 80 && Math.abs(vel) > 0.05) {
        coasting = true;
        let last = performance.now();
        const coast = now => {
          if (!coasting) return;
          const dt = now - last;
          last = now;
          setDay(current + vel * dt);
          vel *= Math.pow(0.94, dt / 16);
          if (Math.abs(vel) > 0.01 && current > 0 && current < maxDay()) requestAnimationFrame(coast);
          else coasting = false;
        };
        requestAnimationFrame(coast);
      }
      drag = null;
    };
    arena.addEventListener('pointerup', end);
    arena.addEventListener('pointercancel', end);

    arena.addEventListener('wheel', e => {
      e.preventDefault();
      coasting = false;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      setDay(current + e.deltaY * unit * DPP * 0.6);
      hinted();
    }, { passive: false });

    document.addEventListener('keydown', e => {
      if ($('#arena').hidden || overlayOpen()) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const big = e.shiftKey ? YEAR : 30;
      switch (e.key) {
        case 'ArrowDown': setDay(current + big); break;
        case 'ArrowUp': setDay(current - big); break;
        case 'PageDown': setDay(current + YEAR * 5); break;
        case 'PageUp': setDay(current - YEAR * 5); break;
        case 'Home': setDay(0); break;
        case 'End': setDay(maxDay()); break;
        case 'ArrowRight': stepOpponent(1); break;
        case 'ArrowLeft': stepOpponent(-1); break;
        case '2': togglePair(); break;
        case 't': case 'T': setDay(lived(you())); break;
        case 'e': case 'E': openEditor(); break;
        case 'q': case 'Q': openQuiz(); break;
        default: return;
      }
      coasting = false;
      hinted();
      e.preventDefault();
    });

    $('#go-today').addEventListener('click', () => { coasting = false; setDay(lived(you())); });
    $('#open-editor').addEventListener('click', () => openEditor(proposalCount() ? 'proposals' : undefined));
    $('#open-quiz').addEventListener('click', openQuiz);
    window.addEventListener('resize', resize);
  }

  // ---------- sheets (small pop-ups) ----------

  function openSheet(...nodes) {
    const body = $('#sheet-body');
    body.textContent = '';
    body.append(...nodes.filter(Boolean));
    $('#sheet').hidden = false;
    const first = body.querySelector('button.primary') || body.querySelector('input, button');
    if (first) first.focus({ preventScroll: true });
  }
  function closeSheet() {
    $('#sheet').hidden = true;
    dirty = true;
  }
  function bindSheet() {
    $('#sheet-x').addEventListener('click', closeSheet);
    $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });
  }

  // ---------- add a fighter ----------

  function nextColor() {
    const used = state.fighters.map(f => f.color);
    return PALETTE.find(c => !used.includes(c)) || PALETTE[state.fighters.length % PALETTE.length];
  }

  function addFamily() {
    const f = { id: uid(), label: '', birth: '', color: nextColor(), photos: [], milestones: [] };
    state.fighters.push(f);
    save();
    openEditor(f.id);
  }

  // ---------- quiz ----------

  let quiz = { score: 0, asked: 0, recent: [], who: null };

  function quizPool() {
    const pool = [];
    const who = quiz.who === 'all' ? opponents() : opponents().filter(f => f.id === quiz.who);
    for (const f of who) {
      for (const x of timeline(f)) {
        pool.push({ key: `${f.id}|${x.m.date}|${x.m.title}`, f, m: x.m, d: x.d, answer: yearsAt(f, x.d) });
      }
    }
    return pool;
  }

  // First: who is the quiz about?
  function openQuiz() {
    const list = el('div', 'pick-list');
    const pick = (label, sub, color, onPick) => {
      const b = button('', 'pick', onPick);
      b.style.setProperty('--c', color);
      b.append(el('span', 'pick-name', label), el('span', 'pick-sub', sub));
      list.append(b);
    };
    const start = who => { quiz = { score: 0, asked: 0, recent: [], who }; askQuestion(); };
    opponents().filter(f => !f.famous).forEach(f => {
      const n = timeline(f).length;
      pick(f.label, n ? `${n} things to guess` : 'nothing added yet', f.color, () => start(f.id));
    });
    FIGURES.forEach(g => pick(g.label, `${g.milestones.length} things to guess`, g.color, () => start(famousFighter(g.key).id)));
    pick('everyone, mixed', '', '#8a837a', () => start('all'));
    openSheet(el('h2', null, 'Quiz about who?'), list);
  }

  function askQuestion() {
    const q = Game.question(quizPool(), quiz.recent);
    if (!q) {
      const f = opponents().find(x => x.id === quiz.who);
      openSheet(
        el('h2', null, 'Guess the age'),
        el('p', 'muted', f ? `There is nothing to ask about ${f.label} yet. Add their milestones in edit first.` : 'There is nothing to ask yet.'),
        button('someone else', 'primary wide', openQuiz));
      return;
    }
    quiz.recent = [q.key, ...quiz.recent].slice(0, 8);
    const maxAge = Math.max(1, Math.floor(lived(q.f) / YEAR));
    let guess = clamp(25, 0, maxAge);

    const num = el('output', 'q-num', String(guess));
    const slider = el('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = maxAge;
    slider.value = guess;
    slider.setAttribute('aria-label', 'your guess');
    const set = v => { guess = clamp(v, 0, maxAge); num.textContent = guess; slider.value = guess; };
    slider.addEventListener('input', () => set(+slider.value));
    const stepper = el('div', 'q-stepper');
    stepper.append(button('younger', 'q-step', () => set(guess - 1)), num, button('older', 'q-step', () => set(guess + 1)));

    const who = el('p', 'q-who', q.f.label);
    who.style.setProperty('--c', q.f.color);
    const actions = el('div', 'q-actions');
    const go = button('that’s my guess', 'primary wide', () => reveal(q, guess, actions, stepper, slider));
    actions.append(go);

    openSheet(
      el('p', 'q-meta', `question ${quiz.asked + 1} · ${quiz.score} points`),
      who,
      el('p', 'q-what', `“${q.m.title}”`),
      el('p', 'q-ask', 'At what age?'),
      stepper,
      slider,
      actions);
  }

  function reveal(q, guess, actions, stepper, slider) {
    const pts = Game.points(guess, q.answer);
    quiz.score += pts;
    quiz.asked++;
    if (quiz.score > state.quizBest) { state.quizBest = quiz.score; save(); }
    const off = Math.abs(guess - q.answer);
    const verdict = off === 0 ? 'Spot on!' : off === 1 ? 'So close.' : off <= 3 ? 'Not bad.' : 'Way off.';
    const approx = Dates.ageText(q.f.birth, q.m.date).startsWith('~') ? 'about ' : '';
    stepper.classList.add('done');
    slider.disabled = true;
    stepper.querySelectorAll('button').forEach(b => { b.disabled = true; });

    const res = el('div', 'q-result' + (off === 0 ? ' perfect' : ''));
    res.append(
      el('p', 'q-verdict', verdict),
      el('p', null, `${upperFirst(q.f.label)} was ${approx}${q.answer}. You said ${guess}. +${pts}`),
      el('p', 'q-meta', `${quiz.score} points · best ever ${state.quizBest}`));
    actions.textContent = '';
    actions.append(
      res,
      button('next question', 'primary wide', askQuestion),
      button('someone else', 'wide', openQuiz),
      button('see it in the fight', 'wide', () => {
        closeSheet();
        setOpponent(q.f.id);
        setDay(q.d);
      }));
    actions.querySelector('.primary').focus();
  }

  // ---------- editor ----------

  let edTab = null; // a fighter id, or 'proposals'

  function openEditor(tab) {
    edTab = tab || (opp() ? opp().id : you().id);
    $('#editor').hidden = false;
    renderEditor();
  }

  function closeEditor() {
    $('#editor').hidden = true;
    // fighters added but never filled in are dropped
    state.fighters = state.fighters.filter((f, i) => i === 0 || f.proposed || f.famous || Dates.valid(f.birth) || (f.label || '').trim());
    state.fighters.forEach(f => {
      if (!Dates.valid(f.birth)) f.birth = f.birth || '1970';
      if (!(f.label || '').trim()) f.label = 'someone';
      f.milestones.sort((a, b) => (Dates.ms(a.date) || 0) - (Dates.ms(b.date) || 0));
    });
    save();
    lastScore = null;
    lastReached = [null, null, null];
    buildPager();
    setDay(current);
    dirty = true;
  }

  function changed() {
    save();
    dirty = true;
  }

  function field(label, input, note) {
    const wrap = el('label', 'fld');
    wrap.append(el('span', 'fld-label', label), input);
    if (note) wrap.append(note);
    return wrap;
  }

  function input(type, value, onInput, attrs = {}) {
    const i = el('input');
    i.type = type;
    i.value = value == null ? '' : value;
    Object.assign(i, attrs);
    i.addEventListener('input', () => onInput(i.value, i));
    return i;
  }

  // A date field that takes "1968-05-20", "1968-05", "1968" and an "around" tick.
  function dateField(value, onChange, placeholder) {
    const wrap = el('span', 'datef');
    const raw = String(value || '');
    const txt = input('text', raw.replace(/^\s*~\s*/, ''), () => emit(), { placeholder: placeholder || 'YYYY-MM-DD', inputMode: 'numeric', maxLength: 10 });
    const around = el('label', 'around');
    const chk = el('input');
    chk.type = 'checkbox';
    chk.checked = /^\s*~/.test(raw);
    chk.addEventListener('change', () => emit());
    around.append(chk, el('span', null, '≈'));
    around.title = 'around this date';
    const emit = () => {
      const v = txt.value.trim();
      onChange(v ? (chk.checked ? '~' : '') + v : '');
      txt.classList.toggle('bad', !!v && !Dates.valid(v));
    };
    txt.classList.toggle('bad', !!txt.value && !Dates.valid(txt.value));
    wrap.append(txt, around);
    return wrap;
  }

  function renderEditor() {
    const tabs = $('#ed-tabs');
    const body = $('#ed-body');
    tabs.textContent = '';
    body.textContent = '';

    const visible = fighters();
    if (edTab !== 'proposals' && !visible.some(f => f.id === edTab)) edTab = visible[0].id;
    if (edTab === 'proposals' && !proposalCount()) edTab = visible[0].id;

    visible.forEach(f => {
      const t = button(f.label || 'new', 'ed-tab' + (f.id === edTab ? ' on' : ''), () => { edTab = f.id; renderEditor(); });
      t.style.setProperty('--c', f.color);
      tabs.append(t);
    });
    const n = proposalCount();
    if (n) {
      const t = button(`to approve (${n})`, 'ed-tab proposals' + (edTab === 'proposals' ? ' on' : ''), () => { edTab = 'proposals'; renderEditor(); });
      tabs.append(t);
    }

    if (edTab === 'proposals') { renderProposals(body); return; }

    const f = visible.find(x => x.id === edTab);
    body.style.setProperty('--c', f.color);
    if (figure(f)) renderFamous(body, f);
    else renderPerson(body, f, tabs);
    body.append(renderPhotos(f));
    if (!figure(f)) body.append(renderMilestones(f));
    if (f !== you()) {
      body.append(button(`remove ${f.label || 'this fighter'}`, 'danger remove', () => removeFighter(f)));
    }
  }

  function renderPerson(body, f, tabs) {
    const bornNote = el('span', 'ed-age', Dates.pretty(f.birth));
    const born = dateField(f.birth, v => {
      if (Dates.valid(v) && Dates.ms(v) <= Dates.todayMs()) { f.birth = v; changed(); }
      bornNote.textContent = Dates.pretty(v) || 'e.g. 1944-05-13, or just 1944';
    }, '1944-05-13 or 1944');
    const untilNote = el('span', 'ed-age', Dates.pretty(f.until) || 'only if no longer here');
    const until = dateField(f.until, v => {
      if (!v || Dates.valid(v)) { f.until = v; changed(); }
      untilNote.textContent = Dates.pretty(v) || 'only if no longer here';
    }, 'YYYY or YYYY-MM-DD');
    const tabBtn = [...tabs.children].find(t => t.classList.contains('on'));

    const who = el('div', 'ed-who');
    who.append(
      field('called', input('text', f.label, v => { f.label = v; if (tabBtn) tabBtn.textContent = v || 'new'; changed(); }, { maxLength: 40, placeholder: f === you() ? 'you' : 'your grandmother' })),
      field('born', born, bornNote),
      field('until', until, untilNote),
      field('colour', input('color', f.color, v => {
        f.color = v;
        body.style.setProperty('--c', v);
        if (tabBtn) tabBtn.style.setProperty('--c', v);
        changed();
      }))
    );
    body.append(who);
    if (!f.label && f !== you()) setTimeout(() => who.querySelector('input').focus(), 0);
  }

  function renderFamous(body, f) {
    const g = figure(f);
    const head = el('div', 'ed-famous');
    head.append(
      el('h3', null, `${g.label} · ${g.birth.slice(0, 4)}–${g.until.slice(0, 4)}`),
      el('p', 'ed-none', g.bio + ' Their milestones come with the game. You can add your own pictures below.'));
    const list = el('ol', 'ed-readonly');
    g.milestones.forEach(m => {
      const li = el('li');
      li.append(el('span', 'ed-age', `at ${Dates.ageText(g.birth, m.date)}`), el('span', null, m.title));
      list.append(li);
    });
    head.append(list);
    body.append(head);
  }

  function renderPhotos(f) {
    const ph = el('section', 'ed-sec');
    const phHead = el('div', 'ed-sec-head');
    phHead.append(el('h3', null, 'pictures'));
    const add = el('label', 'btn', 'add pictures');
    const file = el('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.multiple = true;
    file.hidden = true;
    file.addEventListener('change', async () => {
      add.classList.add('busy');
      for (const fl of file.files) await addPhoto(f, fl);
      add.classList.remove('busy');
      changed();
      renderEditor();
    });
    add.append(file);
    phHead.append(add);
    ph.append(phHead);

    const grid = el('div', 'ed-photos');
    const mine = f.photos.filter(p => !p.status);
    if (!mine.length) grid.append(el('p', 'ed-none', 'No pictures yet. Add some from different ages, then type when each was taken. Just the year is fine.'));
    [...mine].sort((a, b) => (Dates.ms(a.date) || 0) - (Dates.ms(b.date) || 0)).forEach(p => {
      const card = el('div', 'ed-photo');
      const img = el('img');
      img.src = urls.get(p.id) || '';
      img.alt = '';
      const photoNote = d => Dates.valid(d) ? `at ${Dates.ageText(f.birth, d)}` : 'when was it taken?';
      const note = el('span', 'ed-age', photoNote(p.date));
      note.classList.toggle('warn', !Dates.valid(p.date));
      const date = dateField(p.date, v => {
        p.date = v;
        note.textContent = photoNote(v);
        note.classList.toggle('warn', !Dates.valid(v));
        changed();
      }, 'YYYY');
      const del = button('remove', 'x', async () => {
        await dropPhoto(f, p);
        changed();
        renderEditor();
      });
      del.title = 'remove picture';
      card.append(img, date, note, del);
      grid.append(card);
    });
    ph.append(grid);
    return ph;
  }

  function renderMilestones(f) {
    const ms = el('section', 'ed-sec');
    const msHead = el('div', 'ed-sec-head');
    msHead.append(el('h3', null, 'milestones'));
    const addM = button('add milestone', 'btn', () => {
      f.milestones.push({ id: uid(), date: '', title: '', kind: '' });
      changed();
      renderEditor();
      const rows = $('#ed-body').querySelectorAll('.ed-mile .datef input[type=text]');
      if (rows.length) rows[rows.length - 1].focus();
    });
    msHead.append(addM);
    ms.append(msHead);
    const who = f === you() ? 'you' : (f.label || 'they');
    ms.append(el('p', 'ed-none', `Write them so they finish the sentence “At 24, ${who} …”, e.g. “moved to Berlin”, “got married”. Not sure of the date? Type just the year and tick ≈. Pick a type to make it a head-to-head duel.`));

    const list = el('div', 'ed-miles');
    f.milestones.filter(m => !m.status).forEach(m => {
      const row = el('div', 'ed-mile');
      const note = el('span', 'ed-age', Dates.valid(m.date) ? `at ${Dates.ageText(f.birth, m.date)}` : '');
      const date = dateField(m.date, v => { m.date = v; note.textContent = Dates.valid(v) ? `at ${Dates.ageText(f.birth, v)}` : ''; changed(); }, 'YYYY-MM-DD');
      const title = input('text', m.title, v => { m.title = v; changed(); }, { placeholder: 'what happened', maxLength: 80 });
      const kind = el('select', 'kind');
      kind.setAttribute('aria-label', 'duel type');
      kind.append(new Option('no duel', ''));
      Game.KINDS.forEach(k => kind.append(new Option(k.label, k.id, false, m.kind === k.id)));
      kind.addEventListener('change', () => { m.kind = kind.value; changed(); });
      const del = button('remove', 'x', () => { f.milestones = f.milestones.filter(q => q !== m); changed(); renderEditor(); });
      del.title = 'remove milestone';
      row.append(date, title, kind, note, del);
      list.append(row);
    });
    ms.append(list);
    return ms;
  }

  async function removeFighter(f) {
    if (!confirm(`Remove ${f.label || 'this fighter'} and their pictures and milestones?`)) return;
    for (const p of [...f.photos]) await dropPhoto(f, p);
    state.fighters = state.fighters.filter(x => x !== f);
    if (state.opponent === f.id) state.opponent = opponents()[0] ? opponents()[0].id : '';
    changed();
    edTab = null;
    renderEditor();
  }

  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, MAX_PHOTO / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(bmp.width * k);
      cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      bmp.close && bmp.close();
      return await new Promise(res => cv.toBlob(b => res(b || file), 'image/jpeg', 0.86));
    } catch (e) {
      return file;
    }
  }

  async function addPhoto(f, file) {
    if (!file.type.startsWith('image/')) return;
    const blob = await shrink(file);
    const id = uid();
    await Store.set('photo:' + id, blob).catch(e => console.warn(e));
    urls.set(id, URL.createObjectURL(blob));
    f.photos.push({ id, date: '', size: blob.size });
  }

  async function dropPhoto(f, p) {
    f.photos = f.photos.filter(q => q !== p);
    if (urls.has(p.id)) URL.revokeObjectURL(urls.get(p.id));
    urls.delete(p.id);
    await Store.del('photo:' + p.id).catch(() => {});
  }

  // ---------- approvals ----------
  // Someone sends you their file. What they added about people you also have
  // arrives as "to approve"; nothing counts in the fight until you say yes.

  function proposalCount() {
    let n = 0;
    for (const f of state.fighters) {
      if (f.proposed) { n++; continue; }
      n += f.milestones.filter(m => m.status).length + f.photos.filter(p => p.status).length;
    }
    return n;
  }

  function updateBadge() {
    const n = proposalCount();
    const b = $('#badge');
    b.hidden = !n;
    b.textContent = n;
  }

  function renderProposals(body) {
    body.style.setProperty('--c', '#e0b46b');
    body.append(el('p', 'ed-none', 'Sent to you in a file. Nothing here is in the fight until you approve it.'));
    const all = button('approve everything', 'primary', () => {
      state.fighters.forEach(f => {
        delete f.proposed;
        f.milestones.forEach(m => delete m.status);
        f.photos.forEach(p => delete p.status);
      });
      changed();
      renderEditor();
    });
    body.append(all);

    const yes = (fn) => button('keep', 'yes', () => { fn(); changed(); renderEditor(); });
    const no = (fn) => button('drop', 'no', async () => { await fn(); changed(); renderEditor(); });

    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const newcomers = state.fighters.filter(f => f.proposed);
    if (newcomers.length) {
      const group = el('section', 'ed-sec');
      group.append(el('h3', null, 'new fighters'));
      newcomers.forEach(f => {
        const row = el('div', 'prop');
        const what = [
          !figure(f) && f.milestones.length ? plural(f.milestones.length, 'milestone') : '',
          f.photos.length ? plural(f.photos.length, 'picture') : '',
        ].filter(Boolean).join(', ');
        const name = el('strong', null, f.label);
        name.style.color = f.color;
        const text = el('span', 'prop-text');
        text.append(name, `, born ${Dates.pretty(f.birth)}` + (what ? ` · ${what}` : ''));
        row.append(
          text,
          yes(() => { delete f.proposed; f.milestones.forEach(m => delete m.status); f.photos.forEach(p => delete p.status); }),
          no(async () => { for (const p of [...f.photos]) await dropPhoto(f, p); state.fighters = state.fighters.filter(x => x !== f); }));
        group.append(row);
      });
      body.append(group);
    }

    for (const f of state.fighters) {
      if (f.proposed) continue;
      const ms = f.milestones.filter(m => m.status);
      const ps = f.photos.filter(p => p.status);
      if (!ms.length && !ps.length) continue;
      const group = el('section', 'ed-sec');
      group.style.setProperty('--c', f.color);
      group.append(el('h3', 'prop-who', f === you() ? 'about you' : `about ${f.label}`));
      ms.forEach(m => {
        const row = el('div', 'prop');
        row.append(
          el('span', 'ed-age', Dates.valid(m.date) ? `at ${Dates.ageText(f.birth, m.date)}` : '?'),
          el('span', 'prop-text', m.title + (m.from ? ` (from ${m.from})` : '')),
          yes(() => { delete m.status; }),
          no(() => { f.milestones = f.milestones.filter(q => q !== m); }));
        group.append(row);
      });
      ps.forEach(p => {
        const row = el('div', 'prop');
        const img = el('img', 'prop-img');
        img.src = urls.get(p.id) || '';
        img.alt = '';
        row.append(
          img,
          el('span', 'prop-text', Dates.valid(p.date) ? `${Dates.pretty(p.date)} · at ${Dates.ageText(f.birth, p.date)}` : 'picture, no date'),
          yes(() => { delete p.status; }),
          no(() => dropPhoto(f, p)));
        group.append(row);
      });
      body.append(group);
    }
  }

  // ---------- send / open files ----------

  const toDataURL = blob => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

  async function exportAll() {
    const out = {
      app: 'fight-your-parents',
      version: 2,
      opponent: state.opponent,
      verdicts: state.verdicts, // your own; ignored when someone else adds your file
      fighters: [],
    };
    for (const f of fighters()) {
      const g = JSON.parse(JSON.stringify(f));
      g.milestones = g.milestones.filter(m => !m.status);
      g.photos = g.photos.filter(p => !p.status);
      for (const p of g.photos) {
        const blob = await Store.get('photo:' + p.id).catch(() => null);
        if (blob) p.data = await toDataURL(blob);
      }
      out.fighters.push(g);
    }
    const name = `fight-your-parents-${Dates.iso(Dates.todayMs())}.json`;
    const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
    // On phones: the share menu, so the file can go straight to the family chat.
    try {
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Fight! You vs. Your Parents' });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function openFile(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch (e) {
      alert('That file could not be read.');
      return;
    }
    if (!data || !Array.isArray(data.fighters) || !data.fighters.length) { alert('That file is not a save from this game.'); return; }
    upgrade(data);

    openSheet(
      el('h2', null, 'Open this file?'),
      el('p', 'muted', `“${file.name}” has ${data.fighters.length} fighters in it.`),
      button('add what is new, I approve each thing', 'primary wide', async () => {
        const n = await merge(data);
        closeSheet();
        if (n) openEditor('proposals');
        else alert('Nothing new in that file.');
      }),
      button('replace my whole game with it', 'danger wide', async () => {
        if (!confirm('Replace all your fighters, pictures and milestones with this file?')) return;
        await replaceAll(data);
        closeSheet();
        renderEditor();
      }));
  }

  async function blobFromData(p) {
    return (await fetch(p.data)).blob();
  }

  const sameDay = (a, b) => Dates.valid(a) && Dates.valid(b) && Dates.ms(a) === Dates.ms(b);
  const norm = s => String(s || '').trim().toLowerCase();

  // People are matched by birth date: your "mother" is her "you".
  async function merge(data) {
    let n = 0;
    const from = data.fighters[0] && data.fighters[0].label !== 'you' ? data.fighters[0].label : '';
    for (const g of data.fighters) {
      const match = g.famous
        ? state.fighters.find(f => f.famous === g.famous)
        : state.fighters.find(f => !f.famous && sameDay(f.birth, g.birth));

      if (!match) {
        const f = { id: uid(), famous: g.famous, label: g.label, birth: g.birth, until: g.until || '', color: g.color || nextColor(), proposed: true, photos: [], milestones: [] };
        if (!g.famous) f.milestones = (g.milestones || []).map(m => ({ id: uid(), date: m.date, title: m.title, kind: m.kind || '' }));
        for (const p of g.photos || []) {
          if (!p.data) continue;
          const blob = await blobFromData(p);
          const id = uid();
          await Store.set('photo:' + id, blob);
          urls.set(id, URL.createObjectURL(blob));
          f.photos.push({ id, date: p.date || '', size: blob.size });
        }
        state.fighters.push(f);
        n++;
        continue;
      }

      if (!g.famous) {
        for (const m of g.milestones || []) {
          if (!(m.title || '').trim()) continue;
          const dup = match.milestones.some(x => norm(x.title) === norm(m.title) && (sameDay(x.date, m.date) || x.date === m.date));
          if (dup) continue;
          match.milestones.push({ id: uid(), date: m.date, title: m.title, kind: m.kind || '', status: 'proposed', from });
          n++;
        }
      }
      for (const p of g.photos || []) {
        if (!p.data) continue;
        const blob = await blobFromData(p);
        const dup = match.photos.some(x => x.size === blob.size && (x.date === p.date || sameDay(x.date, p.date)));
        if (dup) continue;
        const id = uid();
        await Store.set('photo:' + id, blob);
        urls.set(id, URL.createObjectURL(blob));
        match.photos.push({ id, date: p.date || '', size: blob.size, status: 'proposed' });
        n++;
      }
    }
    save();
    dirty = true;
    return n;
  }

  async function replaceAll(data) {
    await wipePhotos();
    for (const f of data.fighters) {
      for (const p of f.photos) {
        if (p.data) {
          const blob = await blobFromData(p);
          await Store.set('photo:' + p.id, blob);
          urls.set(p.id, URL.createObjectURL(blob));
          p.size = blob.size;
          delete p.data;
        }
      }
    }
    delete data.app;
    state = data;
    await Store.set('state', state);
    edTab = null;
    lastScore = null;
    lastReached = [null, null, null];
    dirty = true;
  }

  async function wipePhotos() {
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear();
    const keys = await Store.keys().catch(() => []);
    for (const k of keys || []) if (String(k).startsWith('photo:')) await Store.del(k).catch(() => {});
  }

  function bindEditor() {
    $('#ed-close').addEventListener('click', closeEditor);
    $('#editor').addEventListener('click', e => { if (e.target.id === 'editor') closeEditor(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#editor').hidden && $('#sheet').hidden) closeEditor(); });
    $('#export').addEventListener('click', exportAll);
    $('#import').addEventListener('change', e => {
      const fl = e.target.files[0];
      e.target.value = '';
      if (fl) openFile(fl);
    });
    $('#reset').addEventListener('click', async () => {
      if (!confirm('Delete all pictures and milestones and start over?')) return;
      await wipePhotos();
      state = DEFAULTS();
      state.sampled = true; // a clean game, no sample family
      await Store.set('state', state);
      edTab = null;
      renderEditor();
      dirty = true;
    });
  }

  // ---------- loop ----------

  function frame() {
    if (dirty && !$('#arena').hidden) render();
    requestAnimationFrame(frame);
  }

  async function start() {
    intro();
    await load();
    buildColumns();
    current = lived(you());
    bindInput();
    bindEditor();
    bindSheet();
    resize();
    requestAnimationFrame(frame);
  }

  start();
})();
