# Fight! You vs. Your Parents

*"I never want to be like my parents."*

Drag through your life and fight your mother, your father, or Mozart, age for age.
Who moved out first? Who got married younger? Who had more going on at 24?

Made for phones first. Open `index.html` in a browser, nothing to install.
Everything is saved on your device.

The first time you open it, a made-up sample family is already filled in so there is
something to fight with (`js/sample.js`). Change it to your own life in **edit**, or tap
**edit → start over** for a clean game.

## How to play

- **Drag up and down** to live through the years. Both sides show the same age:
  the picture closest to that age and the latest milestones.
- **Pick your opponent** from the names at the top, or swipe sideways to go to the next
  fight: your people first, then the famous ones. **+ add** adds someone from your family
  or a friend.
- **Two at once:** tap **vs. one** at the start of the names to switch to **vs. two**. Now
  you fight two people side by side. Tapping a name brings them in, swiping moves to the
  next pair. Tap **vs. two** to go back.
- **Judge it:** tap a milestone to give it your verdict. Once is a win (✓), twice is a
  loss (✗), three times takes the verdict away. A win is a point for whoever did it, a
  loss is a point for everyone else. Only your verdicts count, so the same life can
  score completely differently for your sister.
- **Who did it first:** give a milestone a type (finished school, first job, moved out,
  got married, first child). Whoever got there youngest gets a small **first** next to it.
- **Quiz:** first choose who it's about, then guess how old they were when something
  happened. Exact is 5 points, each year off costs one.

## Adding your life

Tap **edit**. Each fighter has pictures and milestones.

- Write milestones so they finish the sentence "At 24, I …": *moved to Berlin*,
  *got married*.
- Dates can be vague: `1968-05-20`, `1968-05` or just `1968`. Tick **≈** for "around".
- Pictures need the date they were taken. Just the year is fine.

## Sending it to your family (approvals)

1. Tap **edit → send to family**. On a phone this opens the share menu, so you can send the
   file straight to the family chat. On a computer it downloads.
2. Your mother opens the game, taps **open a file** and chooses **add what is new**.
3. Everything you added about her lands in **to approve**. She taps **keep** or **drop**. Nothing
   counts in the fight until she approves it.

People are matched by their birth date, so your "mother" is her "you".
**replace my whole game** loads the file as it is instead (for moving to a new phone).

## Keys (on a computer)

| key | |
|---|---|
| ↑ ↓ | a month back / forward (Shift: a year) |
| Page Up / Down | five years |
| ← → | previous / next fight |
| 2 | fight one or two people |
| T | back to your today |
| Q | quiz |
| E | edit |

## Famous people

Lady Diana, Mozart, Elvis, Marie Curie, Einstein, John Lennon and Frida Kahlo come with
their milestones (`js/figures.js`). They have no pictures: the old Diana press photos
are not licensed, so they are not part of this game. You can add your own pictures of
any fighter in the editor.

To add someone famous, add an entry to `js/figures.js`.

## Files

```
index.html          the screens
css/style.css       the look
js/store.js         saving on the device
js/dates.js         exact and vague dates
js/figures.js       famous opponents
js/sample.js        the sample family
js/game.js          verdicts, duels, quiz scoring
js/app.js           everything you see and touch
original/           the first port of the 2016 Processing prototype
```
