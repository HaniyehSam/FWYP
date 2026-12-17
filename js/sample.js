// A made-up family so the game isn't empty the first time you open it.
// Replace it with your own life in edit, or tap "start over" for a clean game.
// Milestones: [date, what happened, kind, { blur, end }]. blur: months either way. end: it lasted until then.
// Pictures: [date, blur].
const SAMPLE = {
  you: {
    milestones: [
      ['1983-08', 'started school'],
      ['1987', 'learned to ride a bike', '', { blur: 12 }],
      ['1991-03', 'got my first kiss'],
      ['1995-06', 'finished school', 'school'],
      ['1996', 'lived in Berlin', 'moved', { blur: 12, end: '2003' }],
      ['1999-10', 'started my first job', 'job'],
      ['2002', 'travelled to Japan alone'],
      ['2005-08-20', 'got married', 'married'],
      ['2008-03-02', 'had my first child', 'child'],
      ['2014', 'bought a flat'],
      ['2016', 'went to therapy', 'therapy', { blur: 12 }],
      ['2019-05', 'ran a marathon'],
    ],
    photos: [['1978', 12], ['1984'], ['1990', 24], ['1996'], ['2005-08-20'], ['2012', 24], ['2020']],
  },
  mother: {
    milestones: [
      ['1950-09', 'started school'],
      ['1958', 'won a singing contest'],
      ['1962-07', 'finished school', 'school'],
      ['1963', 'worked at a bakery', 'job', { blur: 12, end: '1966' }],
      ['1964', "moved out of her parents' house", 'moved', { blur: 12 }],
      ['1966-05-14', 'got married', 'married'],
      ['1968-10', 'had her first child', 'child'],
      ['1975', 'became a teacher'],
      ['1976-12-13', 'had me', 'child'],
      ['1989-11', 'saw the Wall come down'],
      ['2004', 'retired'],
    ],
    photos: [['1946', 24], ['1953', 12], ['1961'], ['1966-05-14'], ['1977', 12], ['1990'], ['2006', 24]],
  },
  father: {
    milestones: [
      ['1949-09', 'started school'],
      ['1957', 'left school', 'school'],
      ['1957-09', 'started an apprenticeship as a mechanic', 'job'],
      ['1961', 'bought his first motorbike'],
      ['1963', 'moved to the city', 'moved', { blur: 12 }],
      ['1966-05-14', 'got married', 'married'],
      ['1968-10', 'had his first child', 'child'],
      ['1972', 'ran his own garage', '', { end: '1995' }],
      ['1976-12-13', 'had me', 'child'],
    ],
    photos: [['1945', 24], ['1955', 12], ['1962'], ['1966-05-14'], ['1975', 12], ['1988'], ['2001', 12]],
  },
  // Out loud: what each of them says they won. `by` is whose claim it is.
  challenges: [
    { by: 'mother', value: 'age:married', wins: 'lower', why: 'I had a family at your age.' },
    { by: 'you', value: 'age:moved', wins: 'lower', why: 'I got out first.' },
    { by: 'father', value: 'count:child', wins: 'higher', answers: { you: { says: 'dispute', note: 'it is not a race' } } },
  ],
};
