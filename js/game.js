// The fight itself: your verdicts, "who did it first" duels and the age quiz.
// Works on simple lists of milestones: { age, kind, title, verdict } where age is in years.
const Game = (() => {
  'use strict';

  // Milestones that can be compared head to head. The label finishes "first to …".
  const KINDS = [
    { id: 'school', label: 'finished school' },
    { id: 'job', label: 'first job' },
    { id: 'moved', label: 'moved out' },
    { id: 'married', label: 'got married' },
    { id: 'child', label: 'first child' },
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

  // A random question from the given pool, avoiding the last few asked.
  function question(pool, recent) {
    const fresh = pool.filter(q => !recent.includes(q.key));
    const list = fresh.length ? fresh : pool;
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  }

  const points = (guess, answer) => Math.max(0, 5 - Math.abs(guess - answer));

  return { KINDS, kindLabel, score, duels, question, points };
})();
