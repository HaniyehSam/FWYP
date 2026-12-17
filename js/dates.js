// Dates can be exact or vague, written as text:
//   "1968-05-20"  a day
//   "1968-05"     sometime in May 1968
//   "1968"        sometime in 1968
//   "~1968"       around 1968 (a "~" in front works with any of the above)
// On top of that, pictures and milestones can say how sure they are: "blur" is
// how many months either way the real date could be. "~" without a blur counts as a year.
const Dates = (() => {
  'use strict';

  const DAY = 86400000;
  const YEAR = 365.2425;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const todayMs = () => {
    const n = new Date();
    return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
  };

  // -> { ms, from, to, around, precision } or null. `ms` is the middle of the range.
  function read(s) {
    const m = /^\s*(~)?\s*(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?\s*$/.exec(s || '');
    if (!m) return null;
    const y = +m[2], mo = m[3] ? +m[3] : 0, d = m[4] ? +m[4] : 0;
    if (y < 1000 || mo > 12 || (m[3] && mo < 1) || d > 31 || (m[4] && d < 1)) return null;
    let from, to, precision;
    if (d) {
      from = Date.UTC(y, mo - 1, d);
      if (new Date(from).getUTCDate() !== d) return null; // 31 Feb and friends
      to = from + DAY;
      precision = 'day';
    } else if (mo) {
      from = Date.UTC(y, mo - 1, 1);
      to = Date.UTC(y, mo, 1);
      precision = 'month';
    } else {
      from = Date.UTC(y, 0, 1);
      to = Date.UTC(y + 1, 0, 1);
      precision = 'year';
    }
    const ms = precision === 'day' ? from : from + Math.floor((to - from) / 2 / DAY) * DAY;
    return { ms, from, to: to - DAY, around: !!m[1], precision };
  }

  const valid = s => !!read(s);
  const ms = s => { const r = read(s); return r ? r.ms : NaN; };

  // Whole years between two moments, like a birthday count.
  function years(fromMs, toMs) {
    const a = new Date(fromMs), b = new Date(toMs);
    let y = b.getUTCFullYear() - a.getUTCFullYear();
    if (b.getUTCMonth() < a.getUTCMonth() ||
        (b.getUTCMonth() === a.getUTCMonth() && b.getUTCDate() < a.getUTCDate())) y--;
    return y;
  }

  // Age at a date, e.g. "24" or "~24" when the dates are too vague to be sure.
  // Pass the blur of the date too, if it has one.
  function ageText(birth, date, blur) {
    const b = read(birth), d = read(date);
    if (!b || !d) return '';
    if (+blur > 0) return '~' + Math.max(0, years(b.ms, d.ms));
    if (d.to < b.from) return 'before birth';
    const mid = Math.max(0, years(b.ms, d.ms));
    const lo = Math.max(0, years(b.to, d.from));
    const hi = Math.max(0, years(b.from, d.to));
    return (lo !== hi || b.around || d.around ? '~' : '') + mid;
  }

  // "14 Jun 1968", "Jun 1968", "1968", with "around" when marked.
  function pretty(s) {
    const r = read(s);
    if (!r) return '';
    const dt = new Date(r.from);
    const y = dt.getUTCFullYear();
    const txt = r.precision === 'day' ? `${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]} ${y}`
      : r.precision === 'month' ? `${MONTHS[dt.getUTCMonth()]} ${y}` : String(y);
    return r.around ? 'around ' + txt : txt;
  }

  // The whole stretch something could be from: { best, from, to } in ms.
  function span(s, blur) {
    const r = read(s);
    if (!r) return null;
    const months = blur != null && blur !== '' ? +blur || 0 : r.around ? 12 : 0;
    const pad = months * (YEAR / 12) * DAY;
    return { best: r.ms, from: r.from - pad, to: r.to + pad, months };
  }

  // How sure: the choices in the editor, in months either way.
  const SURE = [
    { months: 0, label: 'sure' },
    { months: 3, label: '± 3 months' },
    { months: 12, label: '± 1 year' },
    { months: 24, label: '± 2 years' },
    { months: 60, label: '± 5 years' },
  ];

  const iso = t => new Date(t).toISOString().slice(0, 10);

  return { DAY, YEAR, SURE, read, valid, ms, span, years, ageText, pretty, iso, todayMs };
})();
