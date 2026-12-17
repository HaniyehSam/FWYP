(() => {
  'use strict';

  const { DAY, YEAR } = Dates;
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
  const upperFirst = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // Birthdates carried over from the Android prototype.
  const DEFAULTS = () => ({
    version: 3,
    lanes: ['mother'],
    challenges: [], // out loud: what someone says they won, and what the others answer
    quizBest: 0,
    hinted: false,
    verdicts: {}, // your judgement per milestone: 'win' or 'loss'
    fighters: [
      { id: 'you', label: 'me', birth: '1976-12-13', color: '#111111', photos: [], milestones: [] },
      { id: 'mother', label: 'my mother', birth: '1944-05-13', color: '#8e1b1b', photos: [], milestones: [] },
      { id: 'father', label: 'my father', birth: '1943-07-29', color: '#1d3b70', photos: [], milestones: [] },
    ],
  });

  // ---------- state ----------

  let state = DEFAULTS();
  let current = 0;
  let dirty = true;
  const urls = new Map();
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
      f.milestones = s.milestones.map(([date, title, kind, more]) => Object.assign({ id: uid(), date, title, kind: kind || '' }, more || {}));
      for (const [date, blur] of s.photos) {
        const blob = await samplePicture(f, date, blur);
        const p = { id: uid(), date, size: blob.size };
        if (blur) p.blur = blur;
        await Store.set('photo:' + p.id, blob);
        f.photos.push(p);
      }
    }
    const birthOf = id => (state.fighters.find(f => f.id === id) || {}).birth;
    state.challenges = SAMPLE.challenges.map(c => ({
      id: uid(),
      by: birthOf(c.by),
      value: c.value,
      wins: c.wins,
      why: c.why || '',
      made: Dates.iso(Dates.todayMs()),
      answers: Object.fromEntries(Object.entries(c.answers || {}).map(([id, a]) => [birthOf(id), a])),
    }));
    state.sampled = true;
    await Store.set('state', state);
  }

  function samplePicture(f, date, blur) {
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
    g.fillText(blur ? `sample · ± ${blur / 12} y` : 'sample', c.width / 2, c.height / 2 + 26);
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
    // it's your diary: "me", "my mother"
    s.fighters.forEach((f, i) => {
      if (f.famous) return;
      if (i === 0 && f.label === 'you') f.label = 'me';
      else if (/^your /.test(f.label || '')) f.label = 'my ' + f.label.slice(5);
    });
    s.verdicts = s.verdicts || {};
    // version 3: lanes instead of "vs. one / vs. two", and challenges
    if (s.version < 3) {
      s.version = 3;
      s.lanes = [s.opponent, s.pair ? s.second : null].filter(Boolean);
      delete s.opponent; delete s.pair; delete s.second;
    }
    s.lanes = s.lanes || [];
    s.challenges = Array.isArray(s.challenges) ? s.challenges : [];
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
  const family = () => fighters().filter(f => !f.famous);

  // The lanes next to yours: one or two people. Tap a name to bring them in or take them out.
  function foes() {
    const list = (state.lanes || []).map(id => opponents().find(f => f.id === id)).filter(Boolean);
    if (!list.length && opponents()[0]) list.push(opponents()[0]);
    return list.slice(0, 2);
  }
  const opp = () => foes()[0] || null;

  // Everyone you can fight, in the order of the names at the top: your people, then the famous.
  const keyOf = f => f.famous ? 'famous:' + f.famous : f.id;
  const everyone = () => [...opponents().filter(f => !f.famous).map(f => f.id), ...FIGURES.map(g => 'famous:' + g.key)];
  const fighterFor = k => k.startsWith('famous:') ? famousFighter(k.slice(7)) : opponents().find(f => f.id === k);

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

  // Everything on someone's timeline, in days since they were born.
  // best: the best guess. from/to: how far off it could be. end: when it stopped, if it lasted.
  let itemCache = null; // only while drawing one frame
  function itemsOf(f) {
    if (!f) return [];
    if (itemCache && itemCache.has(f)) return itemCache.get(f).map(x => Object.assign({}, x));
    const list = itemsFresh(f);
    if (itemCache) itemCache.set(f, list.map(x => Object.assign({}, x)));
    return list;
  }
  function itemsFresh(f) {
    const b = birthMs(f);
    const d = t => (t - b) / DAY;
    const out = [];
    for (const m of milesOf(f)) {
      const s = Dates.span(m.date, m.blur);
      if (!s) continue;
      const e = Dates.valid(m.end) ? Dates.span(m.end, m.blur) : null;
      out.push({
        type: 'mile', m, key: vkey(f, m), kind: m.kind || '', title: m.title,
        best: d(s.best), from: d(s.from), startTo: d(s.to), to: d(e ? e.to : s.to),
        end: e && e.best > s.best ? d(e.best) : null,
        verdict: state.verdicts[vkey(f, m)] || '',
      });
    }
    for (const p of photosOf(f)) {
      const s = Dates.span(p.date, p.blur);
      out.push({ type: 'photo', p, key: 'p:' + p.id, best: d(s.best), from: d(s.from), to: d(s.to) });
    }
    return out.filter(x => x.to >= 0);
  }

  const timeline = f => itemsOf(f).filter(x => x.type === 'mile' && x.best >= 0)
    .map(x => Object.assign(x, { d: x.best, age: x.best / YEAR }));
  const reached = (f, day = current) => timeline(f).filter(x => x.d <= day).sort((a, b) => a.d - b.d);
  const maxDay = () => Math.max(lived(you()), ...foes().map(lived), 1);

  function setDay(d) {
    const next = clamp(Math.round(d), 0, maxDay());
    if (next !== current) { current = next; dirty = true; }
  }

  // Straight to one person, e.g. from the quiz.
  function setOpponent(id) {
    state.lanes = [id];
    fightChanged();
  }

  // Tap a name: in or out of the fight. Two lanes next to yours at most; the newest pushes out the oldest.
  function toggleLane(id) {
    const now = foes().map(f => f.id);
    if (now.includes(id)) {
      if (now.length < 2) return;
      state.lanes = now.filter(x => x !== id);
    } else {
      state.lanes = [...now, id].slice(-2);
    }
    fightChanged();
  }

  function fightChanged() {
    lastScore = null;
    lastReached = [null, null, null];
    save();
    buildLanes();
    buildPager();
    setDay(current);
    dirty = true;
  }

  // Swipe: the last lane moves on to the next person who isn't already in the fight.
  function stepOpponent(dir) {
    const lanes = foes();
    const list = everyone();
    if (!lanes.length || list.length < 2) return;
    let i = list.indexOf(keyOf(lanes[lanes.length - 1]));
    for (let n = 0; n < list.length; n++) {
      i = ((i + dir) % list.length + list.length) % list.length;
      const f = fighterFor(list[i]);
      if (f && !lanes.includes(f)) { lanes[lanes.length - 1] = f; break; }
    }
    state.lanes = lanes.map(f => f.id);
    fightChanged();
  }

  // "my mother" -> "your mother": the title speaks to you.
  const yourWord = f => f.famous ? f.label : (f.label || 'someone').replace(/^my /i, 'your ');
  function vsText() {
    const names = foes().map(yourWord);
    return 'you vs. ' + (names.length > 1 ? names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1] : names[0] || 'nobody');
  }

  // ---------- intro ----------

  // The title runs through everyone you could fight, then settles on your parents.
  const TITLES = ['Your Parents', 'Your Siblings', 'Your Children', 'Your Family', 'Beethoven', 'Your Parents'];

  function intro() {
    const splash = $('#splash');
    const info = $('#info');
    const arena = $('#arena');
    const sub = $('#splash .sub');
    let t = 0;
    const roll = setInterval(() => {
      t++;
      if (t >= TITLES.length) { clearInterval(roll); return; }
      sub.textContent = 'You vs. ' + TITLES[t];
      sub.classList.toggle('settled', t === TITLES.length - 1);
    }, 650);
    const toInfo = () => { clearInterval(roll); splash.hidden = true; info.hidden = false; };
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
  // One lane per person, side by side. Time runs up: newer on top, older below.
  // The line across the middle is the age you are looking at. Everything that could be
  // from that age sits on the line: pictures, side by side, however vague their dates.

  const lanes = [];

  function buildLanes() {
    const wrap = $('#lanes');
    wrap.textContent = '';
    lanes.length = 0;
    [you(), ...foes()].forEach(f => {
      const lane = el('section', 'lane');
      const head = el('header', 'l-head');
      const name = el('h2', 'l-name', f.label);
      const when = el('div', 'l-when');
      head.append(name, when);
      const pics = el('div', 'l-pics');
      const labs = el('ol', 'l-labs');
      const count = el('div', 'l-count');
      count.title = 'points, in your eyes';
      lane.append(labs, pics, head, count);
      wrap.append(lane);
      lanes.push({ f, lane, name, when, pics, labs, count, picEls: new Map(), labEls: new Map(), layout: null });
    });
    wrap.style.setProperty('--n', lanes.length);
    $('#vs').textContent = vsText();
  }

  // Your people first, then everyone famous. A name that is in the fight is underlined.
  function buildPager() {
    const pager = $('#pager');
    pager.textContent = '';
    const on = new Set(foes());
    opponents().filter(f => !f.famous).forEach(f => {
      const dot = button(f.label || '?', 'dot' + (on.has(f) ? ' on' : ''), () => toggleLane(f.id));
      dot.style.setProperty('--c', f.color);
      pager.append(dot);
    });
    const add = button('+ add', 'dot add', addFamily);
    add.title = 'add someone from your family, or a friend';
    add.setAttribute('aria-label', 'add someone from your family, or a friend');
    pager.append(add);
    pager.append(el('span', 'sep', '·'));
    FIGURES.forEach(g => {
      const dot = button(g.label, 'dot famous' + ([...on].some(f => f.famous === g.key) ? ' on' : ''), () => toggleLane(famousFighter(g.key).id));
      dot.style.setProperty('--c', g.color);
      pager.append(dot);
    });
    const first = pager.querySelector('.on');
    if (first) first.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  // Bars side by side so they don't sit on top of each other: each one takes the first free track.
  function tracks(items) {
    const gap = 14 * dpp();
    const ends = [];
    [...items].sort((a, b) => a.from - b.from).forEach(x => {
      const top = Math.max(x.to, x.end || 0);
      let t = ends.findIndex(e => e + gap < x.from);
      if (t < 0) { t = ends.length; ends.push(top); } else ends[t] = top;
      x.track = t;
    });
    return Math.max(1, ends.length);
  }

  // The pictures on the line: everything whose dates could be now, and the last one before it.
  function picsOn(items) {
    const ph = items.filter(x => x.type === 'photo');
    const on = ph.filter(x => x.from <= current && current <= x.to + 1);
    const last = ph.filter(x => x.best <= current).sort((a, b) => b.best - a.best)[0];
    const list = on.map(x => ({ x, held: false }));
    if (last && !on.includes(last)) list.push({ x: last, held: true });
    return list.sort((a, b) => Math.abs(a.x.best - current) - Math.abs(b.x.best - current)).slice(0, 3)
      .sort((a, b) => a.x.track - b.x.track);
  }

  // Where everything goes in one lane, in pixels from the stage's top left.
  function layLane(L, i, n, W, H) {
    const f = L.f;
    const lw = W / n;
    const x0 = i * lw;
    const cy = H / 2;
    const y = day => cy - (day - current) / dpp();
    const items = itemsOf(f);
    const nt = tracks(items);
    const step = Math.min(9, (lw * 0.28) / nt);
    const barX = t => x0 + 12 + t * step;
    const labX = x0 + 12 + nt * step + 6;

    // pictures, centred on the line
    const on = picsOn(items);
    const k = on.length;
    const side = k ? Math.min((lw - 20 - (k - 1) * 6) / k, H * 0.34, 170) : 0;
    const rowW = k * side + (k - 1) * 6;
    const pics = on.map(({ x, held }, j) => {
      const half = Math.max(1, (x.to - x.from) / 2);
      const near = held ? Math.max(0.3, 1 - Math.max(0, (current - x.best) / YEAR - 1) * 0.08)
        : 1 - 0.55 * Math.min(1, Math.abs(current - x.best) / half);
      return { x, held, left: x0 + (lw - rowW) / 2 + j * (side + 6), top: cy - side / 2, side, alpha: near };
    });
    const bandBottom = k ? cy + side / 2 + (side >= 90 ? 26 : 8) : cy + 4;

    // what already happened gets words, newest first, just under the line and the pictures
    const labs = items.filter(x => x.type === 'mile' && x.best <= current && x.best >= 0)
      .sort((a, b) => b.best - a.best).slice(0, 7)
      .map((x, j) => ({ x, trueY: y(x.best), latest: j === 0, top: 0, shown: false }));
    return { f, x0, lw, H, cy, y, items, barX, labX, pics, labs, bandBottom };
  }

  const ink = (a = 1) => `rgba(255,255,255,${a})`;

  function drawStage(W, H) {
    ctx.clearRect(0, 0, W, H);
    const cy = H / 2;
    for (const L of lanes) {
      const g = L.layout;
      const { x0, lw, y, f } = g;
      ctx.fillStyle = f.color;
      ctx.fillRect(x0, 0, lw, H);
      // before they were born and after today: no life there yet
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      const top = clamp(y(lived(f)), 0, H);
      if (top > 0) ctx.fillRect(x0, 0, lw, top);
      const bottom = clamp(y(0), 0, H);
      if (bottom < H) ctx.fillRect(x0, bottom, lw, H - bottom);
      if (x0 > 0) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x0, 0, 1, H); }

      // the bars: a thin line is how far off a date could be, a thick one is something that lasted
      for (const x of g.items) {
        const yTop = y(Math.max(x.to, x.end || 0));
        const yBot = y(x.from);
        if (yBot < -10 || yTop > H + 10) continue;
        const bx = g.barX(x.track) + 0.5;
        const ahead = x.best > current;
        const a = ahead ? 0.35 : 0.9;
        ctx.strokeStyle = ink(a);
        ctx.fillStyle = ink(a);
        if (yBot - yTop > 1) {
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(bx, yTop); ctx.lineTo(bx, yBot); ctx.stroke();
        }
        if (x.end != null) {
          ctx.fillStyle = ink(ahead ? 0.3 : 0.7);
          ctx.fillRect(bx - 2.5, y(x.end), 5, y(x.best) - y(x.end));
          ctx.fillStyle = ink(a);
        }
        const by = y(x.best);
        ctx.beginPath();
        if (x.type === 'photo') ctx.rect(bx - 3.5, by - 3.5, 7, 7);
        else ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // ages along the right edge: every year a tick, every five a number
    ctx.fillStyle = ink(0.55);
    ctx.strokeStyle = ink(0.55);
    ctx.lineWidth = 1;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const span = cy * dpp();
    const every = pxPerYear < 30 ? 10 : 5;
    for (let k = Math.max(0, Math.floor((current - span) / YEAR) - 1); k <= Math.ceil((current + span) / YEAR) + 1; k++) {
      const yy = Math.round(cy - (k * YEAR - current) / dpp()) + 0.5;
      const big = k % every === 0;
      if (!big && pxPerYear < 30) continue;
      ctx.globalAlpha = big ? 1 : 0.6;
      ctx.beginPath(); ctx.moveTo(W - (big ? 10 : 5), yy); ctx.lineTo(W, yy); ctx.stroke();
      if (big) ctx.fillText(String(k), W - 13, yy);
    }
    ctx.globalAlpha = 1;

    // the line
    ctx.strokeStyle = ink(1);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
  }

  // A leader from the dot to its words when they had to move down.
  function drawLeaders(H) {
    ctx.strokeStyle = ink(0.4);
    ctx.lineWidth = 1;
    for (const L of lanes) {
      const g = L.layout;
      for (const l of g.labs) {
        if (!l.shown) continue;
        const ly = l.top + 8;
        if (Math.abs(ly - l.trueY) < 4) continue;
        const bx = g.barX(l.x.track);
        ctx.beginPath(); ctx.moveTo(bx + 4, Math.min(l.trueY, H)); ctx.lineTo(g.labX - 3, ly); ctx.stroke();
      }
    }
  }

  // Words and pictures on top of the drawing. Elements are kept and moved, not rebuilt.
  function placeLane(L, won, slot) {
    const g = L.layout;
    const f = L.f;
    L.lane.style.left = g.x0 + 'px';
    L.lane.style.width = g.lw + 'px';

    const alive = lived(f);
    L.lane.classList.toggle('future', current > alive);
    const at = Dates.iso(dateAt(f, current));
    L.when.textContent = current > alive
      ? (Dates.valid(f.until) ? `died at ${yearsAt(f, alive)}` : `${at.slice(0, 4)} · not yet`)
      : exactBirth(f) ? at : '~' + at.slice(0, 4);

    const seenPics = new Set();
    for (const p of g.pics) {
      const id = p.x.p.id;
      seenPics.add(id);
      let node = L.picEls.get(id);
      if (!node) {
        node = el('figure', 'l-pic');
        const img = el('img');
        img.alt = '';
        img.draggable = false;
        img.src = urls.get(id) || '';
        node.append(img, el('figcaption'));
        L.pics.append(node);
        L.picEls.set(id, node);
        node.classList.add('in');
      }
      node.style.transform = `translate(${p.left - g.x0}px, ${p.top}px)`;
      node.style.width = node.style.height = p.side + 'px';
      node.style.opacity = p.alpha.toFixed(2);
      node.classList.toggle('held', p.held);
      node.lastChild.textContent = p.side >= 90 ? `${Dates.pretty(p.x.p.date)}${p.x.p.blur > 0 ? ' ±' : ''} · at ${Dates.ageText(f.birth, p.x.p.date, p.x.p.blur)}` : '';
    }
    for (const [id, node] of L.picEls) if (!seenPics.has(id)) { node.remove(); L.picEls.delete(id); }

    const seenLabs = new Set();
    const width = Math.max(40, g.x0 + g.lw - g.labX - 8);
    const bottom = g.H - 64; // leave the points alone
    let floor = g.bandBottom;
    for (const l of g.labs) {
      // the two newest always get words, even when they happened long before
      if (floor > bottom || (l.trueY - 8 > bottom && g.labs.indexOf(l) >= 2)) break;
      const x = l.x;
      const key = x.key;
      seenLabs.add(key);
      let li = L.labEls.get(key);
      if (!li) {
        li = el('li', 'lab');
        li.dataset.key = key;
        li.title = 'tap to judge: a win, a loss, or no verdict';
        L.labs.append(li);
        L.labEls.set(key, li);
        if (lastReached[slot] != null) li.classList.add('in');
      }
      const sig = `${x.verdict}|${l.latest}|${wasFirst(f, x)}|${x.title}`;
      if (li.dataset.sig !== sig) {
        li.dataset.sig = sig;
        li.className = 'lab' + (l.latest ? ' latest' : '') + (x.verdict ? ' ' + x.verdict : '') + (li.classList.contains('in') ? ' in' : '');
        li.textContent = '';
        const age = el('span', 'm-age', `at ${Dates.ageText(f.birth, x.m.date, x.m.blur)}${x.end != null ? '–' + Math.floor(x.end / YEAR) : ''}`);
        if (x.verdict) age.prepend(el('span', 'verdict', x.verdict === 'win' ? '✓ ' : '✗ '));
        if (wasFirst(f, x)) age.append(el('span', 'first', 'first'));
        li.append(age, el('span', 'm-title', x.title));
      }
      li.style.width = width + 'px';
      const h = li.offsetHeight;
      l.top = Math.max(l.trueY - 8, floor);
      if (l.top + h > g.H - 8) l.top = floor;
      if (l.top + h > g.H - 8 && !l.latest) { li.remove(); L.labEls.delete(key); seenLabs.delete(key); break; }
      l.shown = true;
      floor = l.top + h + 6;
      li.style.transform = `translate(${g.labX - g.x0}px, ${l.top}px)`;
    }
    for (const [key, li] of L.labEls) if (!seenLabs.has(key)) { li.remove(); L.labEls.delete(key); }

    if (lastReached[slot] != null && g.labs.length && lastReached[slot] < reached(f).length) bump(L.lane, 'hit');
    lastReached[slot] = reached(f).length;
    L.count.textContent = won;
    if (lastScore && won > lastScore[slot]) bump(L.count, 'pop');
  }

  function bump(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }

  // Who did it first: the youngest of everyone on screen to reach this kind of milestone.
  let onScreen = [];
  function wasFirst(f, x) {
    if (!x.kind) return false;
    const ages = onScreen.map(g => {
      const t = timeline(g).filter(t => t.kind === x.kind).sort((a, b) => a.d - b.d)[0];
      return t ? t.age : null;
    });
    const mine = ages[onScreen.indexOf(f)];
    const others = ages.filter((a, i) => a != null && onScreen[i] !== f);
    return Math.abs(mine - x.age) < 1e-9 && others.length > 0 && others.every(a => a > mine);
  }

  // Hardly any words: the player does the talking. Just how to play, until they've got it.
  function hint(side) {
    if (!state.hinted) return 'drag up and down · tap a name to bring them in';
    if (!state.judged && side.some(f => reached(f).length)) return 'tap a line: win, loss, nothing';
    return '';
  }

  // How old you are at this point: years and days, all the days, and how far from today.
  const plural = (n, w) => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`;
  function showAge() {
    const years = Math.floor(current / YEAR);
    const days = Math.floor(current - years * YEAR);
    $('#age-num').textContent = years;
    $('#age-yd').textContent = `${years === 1 ? 'year' : 'years'}, ${plural(days, 'day')}`;
    $('#age-days').textContent = `${plural(Math.floor(current), 'day')} old`;
    const off = current - lived(you());
    const span = d => d >= YEAR - 1 ? plural(Math.round(d / YEAR), 'year') : plural(Math.round(d), 'day');
    const when = $('#age-when');
    when.textContent = Math.abs(off) < 1 ? 'today' : off < 0 ? `${span(-off)} ago` : `in ${span(off)}`;
    when.classList.toggle('on', Math.abs(off) < 1);
  }

  function render() {
    dirty = false;
    itemCache = new Map();
    showAge();
    const side = lanes.map(L => L.f);
    onScreen = side;
    const won = side.length > 1 ? Game.score(...side.map(f => reached(f))) : [0];
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (W && H) {
      lanes.forEach((L, i) => { L.layout = layLane(L, i, lanes.length, W, H); });
      drawStage(W, H);
      lanes.forEach((L, i) => placeLane(L, won[i] || 0, i));
      drawLeaders(H);
    }
    lastScore = won;
    $('#thought').textContent = hint(side);
    updateBadge();
    itemCache = null;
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

  // ---------- stage ----------

  const stage = $('#stage');
  const ruler = $('#ruler');
  const ctx = ruler.getContext('2d');

  // How many pixels a year takes. Pinch, Ctrl + wheel, or + and - to zoom.
  let pxPerYear = 60;
  const dpp = () => YEAR / pxPerYear;
  function zoom(k) {
    const next = clamp(pxPerYear * k, 12, 240);
    if (next !== pxPerYear) { pxPerYear = next; state.zoom = next; save(); dirty = true; }
  }

  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const r = stage.getBoundingClientRect();
    ruler.width = Math.max(1, Math.round(r.width * dpr));
    ruler.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  }

  // ---------- input ----------

  const overlayOpen = () => !$('#editor').hidden || !$('#sheet').hidden;

  function bindInput() {
    const arena = $('#arena');
    let drag = null;
    let vel = 0;
    let coasting = false;
    let draggedAt = 0;
    const touches = new Map();
    let pinch = null;

    arena.addEventListener('click', e => {
      const li = e.target.closest('.lab');
      if (!li || performance.now() - draggedAt < 250) return;
      judge(li.dataset.key);
    });

    arena.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button, input, label, a')) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        // two fingers: zoom, no dragging
        const [p, q] = [...touches.values()];
        pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), px: pxPerYear };
        drag = null;
        return;
      }
      drag = { x0: e.clientX, y0: e.clientY, y: e.clientY, t: performance.now(), axis: null, id: e.pointerId };
      vel = 0;
      coasting = false;
    });

    arena.addEventListener('pointermove', e => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size === 2) {
        const [p, q] = [...touches.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (pinch.d > 0) zoom((pinch.px * d / pinch.d) / pxPerYear);
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x0;
      const dy = e.clientY - drag.y0;
      if (!drag.axis && Math.hypot(dx, dy) > 8) {
        drag.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
        try { arena.setPointerCapture(e.pointerId); } catch (_) {}
        arena.classList.add('dragging');
      }
      if (drag.axis === 'y') {
        // the timeline follows your finger: pull down to see what came later
        const now = performance.now();
        const step = e.clientY - drag.y;
        setDay(current + step * dpp());
        const dt = Math.max(1, now - drag.t);
        vel = 0.8 * vel + 0.2 * (step * dpp() / dt);
        drag.y = e.clientY;
        drag.t = now;
        hinted();
      } else if (drag.axis === 'x') {
        $('#lanes').style.setProperty('--drag', clamp(dx, -80, 80) * 0.5 + 'px');
      }
    });

    const end = e => {
      if (e) touches.delete(e.pointerId);
      if (touches.size < 2) pinch = null;
      if (!drag || (e && e.pointerId !== drag.id)) return;
      arena.classList.remove('dragging');
      if (drag.axis) draggedAt = performance.now();
      if (drag.axis === 'x') {
        // swipe sideways: the last lane moves on to the next person
        const dx = e ? e.clientX - drag.x0 : 0;
        $('#lanes').style.setProperty('--drag', '0px');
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
      if (e.ctrlKey) { zoom(Math.exp(-e.deltaY * unit * 0.01)); return; }
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      setDay(current - e.deltaY * unit * dpp() * 0.6);
      hinted();
    }, { passive: false });

    document.addEventListener('keydown', e => {
      if ($('#arena').hidden || overlayOpen()) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const big = e.shiftKey ? YEAR : 30;
      switch (e.key) {
        case 'ArrowUp': setDay(current + big); break;
        case 'ArrowDown': setDay(current - big); break;
        case 'PageUp': setDay(current + YEAR * 5); break;
        case 'PageDown': setDay(current - YEAR * 5); break;
        case 'Home': setDay(0); break;
        case 'End': setDay(maxDay()); break;
        case 'ArrowRight': stepOpponent(1); break;
        case 'ArrowLeft': stepOpponent(-1); break;
        case '+': case '=': zoom(1.25); break;
        case '-': case '_': zoom(0.8); break;
        case 't': case 'T': setDay(lived(you())); break;
        case 'e': case 'E': openEditor(); break;
        case 'q': case 'Q': openQuiz(); break;
        case 'c': case 'C': openLoud(); break;
        default: return;
      }
      coasting = false;
      hinted();
      e.preventDefault();
    });

    $('#go-today').addEventListener('click', () => { coasting = false; setDay(lived(you())); });
    $('#open-editor').addEventListener('click', () => openEditor(proposalCount() ? 'proposals' : undefined));
    $('#open-quiz').addEventListener('click', openQuiz);
    $('#open-loud').addEventListener('click', () => openLoud());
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

  // ---------- out loud (challenges) ----------
  // The verdicts above stay in your head. Here you say out loud what you think you won,
  // up to five things. Everyone in the family is held against it, age for age, and
  // when the file goes round they can say it's fair, say no, or answer with a claim of their own.

  const MAX_LOUD = 5;
  const personOf = ref => family().find(f => sameDay(f.birth, ref)) || null;
  const answerOf = (c, f) => {
    const k = Object.keys(c.answers || {}).find(r => sameDay(r, f.birth));
    return k ? c.answers[k] : null;
  };
  const mineLoud = () => state.challenges.filter(c => personOf(c.by) === you());
  const theirsLoud = () => state.challenges.filter(c => personOf(c.by) !== you());

  // Someone's life as the comparison sees it: only what the family can see.
  function sideOf(f) {
    return {
      lived: lived(f),
      items: itemsOf(f).filter(x => x.type === 'mile' && !x.m.only && x.best >= 0)
        .map(x => ({ kind: x.kind, best: x.best, from: x.from, to: x.startTo })),
    };
  }

  // Who wins each pair. A point only counts if the loser hasn't said no.
  function loudResults(c) {
    const by = personOf(c.by);
    if (!by) return [];
    return family().filter(f => f !== by).map(o => {
      const r = Game.compare(c.value, c.wins, sideOf(by), sideOf(o));
      const winner = r && r.winner != null ? (r.winner === 0 ? by : o) : null;
      const loser = winner ? (winner === by ? o : by) : null;
      const said = answerOf(c, o);
      const counts = !!winner && !(loser === o && said && said.says !== 'accept');
      return { by, o, r, winner, loser, said, counts };
    });
  }

  function loudScore() {
    const pts = new Map(family().map(f => [f, 0]));
    for (const c of state.challenges) {
      for (const x of loudResults(c)) if (x.counts) pts.set(x.winner, pts.get(x.winner) + 1);
    }
    return pts;
  }

  // "19 vs 22", "~19 vs ~20", "2 vs 1"
  function loudValue(c, side) {
    if (side == null) return 'not yet';
    if (typeof side === 'number') return String(side);
    const vague = side.to - side.from > 2;
    return (vague ? '~' : '') + Math.floor(side.best / YEAR);
  }

  function loudLine(c, x) {
    const name = f => f === you() ? 'me' : f.label;
    const { r } = x;
    let vs = `${loudValue(c, r.a)} vs ${loudValue(c, r.b)}`;
    // same age in years but someone still won: show the months too
    if (r.why === 'won' && r.a && r.b && typeof r.a === 'object' && Math.floor(r.a.best / YEAR) === Math.floor(r.b.best / YEAR)) {
      const ym = d => `${Math.floor(d / YEAR)}y ${Math.floor((d % YEAR) / (YEAR / 12))}m`;
      vs = `${ym(r.a.best)} vs ${ym(r.b.best)}`;
    }
    if (r.why === 'open') return `${name(x.o)}: nobody yet, up to ${Math.floor(r.upTo / YEAR)}`;
    if (r.why === 'even') return `${name(x.o)}: even · ${vs}`;
    if (r.why === 'close') return `${name(x.o)}: too close to call · ${vs}`;
    return `${name(x.o)}: ${name(x.winner)} ${x.winner === you() ? 'win' : 'wins'} · ${vs}`;
  }

  function answerText(a) {
    if (!a) return '';
    if (a.says === 'accept') return 'fair';
    if (a.says === 'counter') return 'answered with a claim of their own';
    return 'says no' + (a.note ? `: “${a.note}”` : '');
  }

  function openLoud() {
    if (!family().some(f => f !== you())) {
      openSheet(el('h2', null, 'Out loud'), el('p', 'muted', 'Add someone from your family first. Challenges are between the people in your family.'));
      return;
    }
    renderLoud();
  }

  function renderLoud(form) {
    const nodes = [el('h2', null, 'Out loud')];
    nodes.push(el('p', 'muted', 'Say what you think you won. Everyone in your family is compared with you, age for age. Send the file and they can push back.'));

    const score = el('div', 'loud-score');
    for (const [f, n] of loudScore()) {
      const s = el('span', 'loud-pts');
      s.style.setProperty('--c', f.color);
      s.append(el('strong', null, String(n)), ' ' + (f === you() ? 'me' : f.label));
      score.append(s);
    }
    nodes.push(score);

    const mine = mineLoud();
    nodes.push(el('h3', null, `what I say · ${mine.length} of ${MAX_LOUD}`));
    if (!mine.length) nodes.push(el('p', 'muted', 'Nothing yet.'));
    mine.forEach(c => nodes.push(loudCard(c, true)));
    if (form) nodes.push(loudForm(form));
    else if (mine.length < MAX_LOUD) nodes.push(button('say something', 'primary wide', () => renderLoud({})));

    const theirs = theirsLoud();
    if (theirs.length) {
      nodes.push(el('h3', null, 'what they say'));
      theirs.forEach(c => nodes.push(loudCard(c, false)));
    }
    const keep = $('#sheet').hidden ? 0 : $('#sheet .sheet-panel').scrollTop;
    openSheet(...nodes);
    $('#sheet .sheet-panel').scrollTop = keep;
  }

  function loudCard(c, mine) {
    const by = personOf(c.by);
    const card = el('section', 'loud');
    card.style.setProperty('--c', by ? by.color : '#888');
    const v = Game.value(c.value);
    const head = el('p', 'loud-head');
    head.append(el('strong', null, `${v ? v.label : '?'}, ${Game.winsText(c.value, c.wins)}`));
    if (!mine) head.append(el('span', 'loud-by', ` · says ${by ? by.label : 'someone'}`));
    card.append(head);
    if (c.why) card.append(el('p', 'loud-why', `“${c.why}”`));

    const list = el('ul', 'loud-list');
    for (const x of loudResults(c)) {
      const li = el('li', x.counts ? 'counts' : '');
      li.append(el('span', null, loudLine(c, x)));
      const a = answerText(x.said);
      if (a) li.append(el('span', 'loud-ans', a));
      list.append(li);
    }
    card.append(list);

    if (mine) {
      card.append(button('take it back', 'loud-x', () => {
        state.challenges = state.challenges.filter(x => x !== c);
        changed();
        renderLoud();
      }));
    } else {
      card.append(answerRow(c));
    }
    return card;
  }

  // Your answer to someone else's claim.
  function answerRow(c) {
    const row = el('div', 'loud-answer');
    const now = answerOf(c, you());
    const set = a => {
      c.answers = c.answers || {};
      for (const k of Object.keys(c.answers)) if (sameDay(k, you().birth)) delete c.answers[k];
      if (a) c.answers[you().birth] = a;
      changed();
      renderLoud();
    };
    const pick = (label, says, fn) => {
      const b = button(label, 'loud-pick' + (now && now.says === says ? ' on' : ''), fn);
      row.append(b);
    };
    pick('fair', 'accept', () => set(now && now.says === 'accept' ? null : { says: 'accept' }));
    pick('no', 'dispute', () => {
      const note = input('text', now && now.says === 'dispute' ? now.note : '', () => {}, { placeholder: 'why not? (you can leave it empty)', maxLength: 120 });
      const say = button('say it', 'loud-pick on', () => set({ says: 'dispute', note: note.value.trim() }));
      note.addEventListener('keydown', e => { if (e.key === 'Enter') say.click(); });
      row.textContent = '';
      row.append(note, say);
      note.focus();
    });
    if (mineLoud().length < MAX_LOUD || (now && now.says === 'counter')) {
      pick('my own claim', 'counter', () => renderLoud({ value: c.value, wins: c.wins === 'lower' ? 'higher' : 'lower', answers: c }));
    }
    return row;
  }

  // Say something: what, which way wins, and why.
  function loudForm(pre) {
    const box = el('section', 'loud loud-form');
    box.style.setProperty('--c', you().color);
    const what = el('select');
    Game.VALUES.forEach(v => what.append(new Option(v.label, v.id, false, v.id === pre.value)));
    const way = el('select');
    const fillWay = keep => {
      const v = Game.value(what.value);
      const was = keep || way.value || Game.usual(v.id);
      way.textContent = '';
      ['lower', 'higher'].forEach(w => way.append(new Option(Game.WINS[v.type][w], w, false, w === was)));
    };
    fillWay(pre.wins);
    what.addEventListener('change', () => fillWay(Game.usual(what.value)));
    const why = input('text', '', () => {}, { placeholder: 'why (you can leave it empty)', maxLength: 120 });
    const err = el('p', 'loud-err');
    const say = button('say it', 'primary', () => {
      if (mineLoud().some(c => c.value === what.value && c.wins === way.value)) {
        err.textContent = 'You already said that one.';
        return;
      }
      state.challenges.push({
        id: uid(), by: you().birth, value: what.value, wins: way.value, why: why.value.trim(),
        made: Dates.iso(Dates.todayMs()), answers: {},
      });
      if (pre.answers) {
        const c = pre.answers;
        c.answers = c.answers || {};
        for (const k of Object.keys(c.answers)) if (sameDay(k, you().birth)) delete c.answers[k];
        c.answers[you().birth] = { says: 'counter', note: '' };
      }
      changed();
      renderLoud();
    });
    box.append(
      field('what', what),
      field('which way', way),
      field('why', why),
      err,
      el('div', 'loud-go'));
    box.lastChild.append(say, button('never mind', null, () => renderLoud()));
    setTimeout(() => what.focus(), 0);
    return box;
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
  function dateField(value, onChange, placeholder, plain) {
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
    wrap.append(txt);
    if (plain) chk.checked = false;
    else wrap.append(around);
    return wrap;
  }

  // How sure is this date? A "~" from before counts as a year either way.
  function sureField(item, onChange) {
    const sel = el('select', 'sure');
    sel.setAttribute('aria-label', 'how sure');
    const now = (Dates.span(item.date || '2000', item.blur) || { months: 0 }).months;
    Dates.SURE.forEach(o => sel.append(new Option(o.label, o.months, false, o.months === now)));
    if (!Dates.SURE.some(o => o.months === now)) sel.append(new Option(`± ${now} months`, now, false, true));
    sel.addEventListener('change', () => {
      item.blur = +sel.value;
      item.date = String(item.date || '').replace(/^\s*~\s*/, '');
      onChange();
    });
    return sel;
  }

  // Only me: stays on this phone. It isn't sent to the family and isn't used in challenges.
  function onlyMe(item, onChange) {
    const wrap = el('label', 'only');
    const chk = el('input');
    chk.type = 'checkbox';
    chk.checked = !!item.only;
    chk.addEventListener('change', () => { if (chk.checked) item.only = true; else delete item.only; onChange(); });
    wrap.append(chk, el('span', null, 'only me'));
    wrap.title = 'keep it on this phone: not sent to the family, not used in challenges';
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
      field('called', input('text', f.label, v => { f.label = v; if (tabBtn) tabBtn.textContent = v || 'new'; changed(); }, { maxLength: 40, placeholder: f === you() ? 'me' : 'my grandmother' })),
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
      const photoNote = d => Dates.valid(d) ? `at ${Dates.ageText(f.birth, d, p.blur)}` : 'when was it taken?';
      const note = el('span', 'ed-age', photoNote(p.date));
      note.classList.toggle('warn', !Dates.valid(p.date));
      const date = dateField(p.date, v => {
        p.date = v;
        note.textContent = photoNote(v);
        note.classList.toggle('warn', !Dates.valid(v));
        changed();
      }, 'YYYY', true);
      const sure = sureField(p, () => { note.textContent = photoNote(p.date); changed(); });
      const del = button('remove', 'x', async () => {
        await dropPhoto(f, p);
        changed();
        renderEditor();
      });
      del.title = 'remove picture';
      card.append(img, date, sure, note, onlyMe(p, changed), del);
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
    const who = f === you() ? 'I' : (f.label || 'they');
    ms.append(el('p', 'ed-none', `Write them so they finish the sentence “At 24, ${who} …”, e.g. “moved to Berlin”, “got married”. Not sure of the date? Say how sure you are. Did it last, like living somewhere? Add when it ended. Pick a type to make it a duel and to use it in challenges.`));

    const list = el('div', 'ed-miles');
    f.milestones.filter(m => !m.status).forEach(m => {
      const row = el('div', 'ed-mile');
      const ageNote = () => Dates.valid(m.date) ? `at ${Dates.ageText(f.birth, m.date, m.blur)}` + (Dates.valid(m.end) ? `–${Dates.ageText(f.birth, m.end).replace('~', '')}` : '') : '';
      const note = el('span', 'ed-age', ageNote());
      const date = dateField(m.date, v => { m.date = v; note.textContent = ageNote(); changed(); }, 'YYYY-MM-DD', true);
      const sure = sureField(m, () => { note.textContent = ageNote(); changed(); });
      const end = dateField(m.end, v => {
        if (v) m.end = v; else delete m.end;
        note.textContent = ageNote();
        changed();
      }, 'until (if it lasted)', true);
      end.classList.add('end');
      const title = input('text', m.title, v => { m.title = v; changed(); }, { placeholder: 'what happened', maxLength: 80 });
      const kind = el('select', 'kind');
      kind.setAttribute('aria-label', 'duel type');
      kind.append(new Option('no duel', ''));
      Game.KINDS.forEach(k => kind.append(new Option(k.label, k.id, false, m.kind === k.id)));
      kind.addEventListener('change', () => { m.kind = kind.value; changed(); });
      const del = button('remove', 'x', () => { f.milestones = f.milestones.filter(q => q !== m); changed(); renderEditor(); });
      del.title = 'remove milestone';
      const tail = el('span', 'ed-mile-end');
      tail.append(onlyMe(m, changed), del);
      row.append(date, sure, end, note, title, kind, tail);
      list.append(row);
    });
    ms.append(list);
    return ms;
  }

  async function removeFighter(f) {
    if (!confirm(`Remove ${f.label || 'this fighter'} and their pictures and milestones?`)) return;
    for (const p of [...f.photos]) await dropPhoto(f, p);
    state.fighters = state.fighters.filter(x => x !== f);
    state.lanes = (state.lanes || []).filter(id => id !== f.id);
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
      group.append(el('h3', 'prop-who', f === you() ? 'about me' : `about ${f.label}`));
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
      version: 3,
      lanes: state.lanes,
      verdicts: state.verdicts, // your own; ignored when someone else adds your file
      challenges: state.challenges, // what everyone said out loud, and the answers
      fighters: [],
    };
    for (const f of fighters()) {
      const g = JSON.parse(JSON.stringify(f));
      // "only me" stays on this phone
      g.milestones = g.milestones.filter(m => !m.status && !m.only);
      g.photos = g.photos.filter(p => !p.status && !p.only);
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
        const { n, loud } = await merge(data);
        closeSheet();
        if (n) openEditor('proposals');
        else if (loud) { closeEditor(); openLoud(); }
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
    const from = data.fighters[0] && !['you', 'me'].includes(data.fighters[0].label) ? data.fighters[0].label : '';
    for (const g of data.fighters) {
      const match = g.famous
        ? state.fighters.find(f => f.famous === g.famous)
        : state.fighters.find(f => !f.famous && sameDay(f.birth, g.birth));

      if (!match) {
        const f = { id: uid(), famous: g.famous, label: g.label, birth: g.birth, until: g.until || '', color: g.color || nextColor(), proposed: true, photos: [], milestones: [] };
        if (!g.famous) f.milestones = (g.milestones || []).map(m => incoming(m));
        for (const p of g.photos || []) {
          if (!p.data) continue;
          const blob = await blobFromData(p);
          const id = uid();
          await Store.set('photo:' + id, blob);
          urls.set(id, URL.createObjectURL(blob));
          f.photos.push(withBlur({ id, date: p.date || '', size: blob.size }, p));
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
          match.milestones.push(Object.assign(incoming(m), { status: 'proposed', from }));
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
        match.photos.push(withBlur({ id, date: p.date || '', size: blob.size, status: 'proposed' }, p));
        n++;
      }
    }
    const loud = mergeChallenges(data.challenges);
    save();
    dirty = true;
    return { n, loud };
  }

  // Only the fields this game knows, from someone else's file.
  const withBlur = (to, from) => {
    if (+from.blur > 0) to.blur = Math.min(120, +from.blur);
    return to;
  };
  function incoming(m) {
    const out = withBlur({ id: uid(), date: m.date, title: m.title, kind: m.kind || '' }, m);
    if (Dates.valid(m.end)) out.end = m.end;
    return out;
  }

  // Challenges: new ones come in as they are. For ones we both have, everyone's
  // answers come from the file, except yours, which only you can give.
  function mergeChallenges(list) {
    let n = 0;
    const me = you().birth;
    for (const c of Array.isArray(list) ? list : []) {
      if (!c || !c.id || !Game.value(c.value) || !Dates.valid(c.by)) continue;
      const answers = {};
      for (const [ref, a] of Object.entries(c.answers || {})) {
        if (!Dates.valid(ref) || !a || !['accept', 'dispute', 'counter'].includes(a.says)) continue;
        answers[ref] = { says: a.says, note: String(a.note || '').slice(0, 120) };
      }
      const have = state.challenges.find(x => x.id === c.id);
      if (!have) {
        state.challenges.push({ id: c.id, by: c.by, value: c.value, wins: c.wins === 'higher' ? 'higher' : 'lower', why: String(c.why || '').slice(0, 120), made: c.made || '', answers });
        n++;
        continue;
      }
      have.answers = have.answers || {};
      for (const [ref, a] of Object.entries(answers)) {
        if (sameDay(ref, me)) continue;
        const old = have.answers[ref];
        if (!old || old.says !== a.says || old.note !== a.note) { have.answers[ref] = a; n++; }
      }
    }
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
    data.challenges = data.challenges || [];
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
    pxPerYear = clamp(+state.zoom || 60, 12, 240);
    buildLanes();
    buildPager();
    current = lived(you());
    bindInput();
    bindEditor();
    bindSheet();
    resize();
    requestAnimationFrame(frame);
  }

  start();
})();
