// The fight itself: your verdicts, "who did it first" duels, challenges and the age quiz.
// Works on simple lists of milestones: { age, kind, title, verdict } where age is in years.
const Game = (() => {
  'use strict';

  // Milestones that can be compared head to head. The label finishes "first to …".
  const KINDS = [
    { id: 'school', label: 'finished school' },
    { id: 'job', label: 'first job' },
    { id: 'moved', label: 'moved out' },
    { id: 'married', label: 'got married' },
    { id: 'child', label: 'had a child' },
    { id: 'divorce', label: 'got divorced' },
    { id: 'therapy', label: 'went to therapy' },
  ];
  const kindLabel = id => (KINDS.find(k => k.id === id) || {}).label || '';

  // The fight happens in your head: you judge each milestone.
  // A "win" is a point for whoever did it, a "loss" is a point for everyone else.
  // Milestones without a verdict don't count. Pass only what happened so far, one list per fighter.
  function score(...sides) {
    const s = sides.map(() => 0);
    sides.forEach((list, i) => list.forEach(m => {
      if (m.verdict === 'win') s[i]++;
      else if (m.verdict === 'loss') s.forEach((_, j) => { if (j !== i) s[j]++; });
    }));
    return s;
  }

  // Head-to-head per kind: the earliest milestone of that kind on each side.
  function duels(you, them) {
    const first = (list, id) => list.filter(m => m.kind === id).sort((x, y) => x.age - y.age)[0] || null;
    return KINDS.map(k => {
      const a = first(you, k.id), b = first(them, k.id);
      if (!a && !b) return null;
      const winner = a && b ? (Math.abs(a.age - b.age) < 1 / 365 ? -1 : a.age < b.age ? 0 : 1) : a ? 0 : 1;
      return { kind: k.id, label: k.label, you: a, them: b, winner };
    }).filter(Boolean);
  }

  // ---------- challenges ----------
  // Out loud: someone says "I won this one", everyone else's life is held against it.

  const AGES = {
    school: 'finishing school', job: 'first job', moved: 'moving out', married: 'first marriage',
    child: 'first child', divorce: 'first divorce', therapy: 'first therapy',
  };
  const COUNTS = { married: 'marriages', child: 'children', divorce: 'divorces', moved: 'moves' };

  const VALUES = [
    ...Object.entries(AGES).map(([kind, what]) => ({ id: 'age:' + kind, kind, type: 'age', label: `age at ${what}` })),
    ...Object.entries(COUNTS).map(([kind, what]) => ({ id: 'count:' + kind, kind, type: 'count', label: `number of ${what}` })),
  ];
  const value = id => VALUES.find(v => v.id === id) || null;

  // Which way wins, in words.
  const WINS = {
    age: { lower: 'younger wins', higher: 'older wins' },
    count: { lower: 'fewer wins', higher: 'more wins' },
  };
  const winsText = (id, wins) => { const v = value(id); return v ? WINS[v.type][wins] : ''; };
  const usual = id => { const v = value(id); return v && v.type === 'count' ? 'higher' : 'lower'; };

  // Two lives, age for age, up to the age the younger one has reached.
  // Each side: { lived, items: [{ kind, best, from, to }] } with days since birth.
  // -> { winner: 0 | 1 | null, why: 'won' | 'close' | 'open' | 'even', a, b, upTo }
  function compare(id, wins, A, B) {
    const v = value(id);
    if (!v) return null;
    const upTo = Math.min(A.lived, B.lived);
    const mine = side => side.items.filter(x => x.kind === v.kind && x.best <= upTo).sort((x, y) => x.best - y.best);
    const a = mine(A), b = mine(B);
    const lowerWins = wins !== 'higher';

    if (v.type === 'count') {
      if (a.length === b.length) return { winner: null, why: 'even', a: a.length, b: b.length, upTo };
      const aLower = a.length < b.length;
      return { winner: aLower === lowerWins ? 0 : 1, why: 'won', a: a.length, b: b.length, upTo };
    }

    const fa = a[0] || null, fb = b[0] || null;
    if (!fa && !fb) return { winner: null, why: 'open', a: null, b: null, upTo };
    // Only one of them got there by that age: they were first.
    if (!fa || !fb) {
      const aFirst = !!fa;
      return { winner: aFirst === lowerWins ? 0 : 1, why: 'won', a: fa, b: fb, upTo };
    }
    // Both did. When the dates are so vague they could be either way round, nobody wins.
    if (fa.from <= fb.to && fb.from <= fa.to) return { winner: null, why: 'close', a: fa, b: fb, upTo };
    const aLower = fa.best < fb.best;
    return { winner: aLower === lowerWins ? 0 : 1, why: 'won', a: fa, b: fb, upTo };
  }

  // A random question from the given pool, avoiding the last few asked.
  function question(pool, recent) {
    const fresh = pool.filter(q => !recent.includes(q.key));
    const list = fresh.length ? fresh : pool;
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  }

  const points = (guess, answer) => Math.max(0, 5 - Math.abs(guess - answer));

  return { KINDS, kindLabel, score, duels, VALUES, value, WINS, winsText, usual, compare, question, points };
})();
