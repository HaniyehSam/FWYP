# Fight! You vs. Your Parents

*"I never want to be like my parents."*

Drag through your life and fight your mother, your father, your sister, your kids, or
Beethoven, age for age. Who moved out first? Who got married younger? Who had more going
on at 24?

Play it at https://haniyehsam.github.io/FWYP/, or open `index.html` in a browser.
There's nothing to install. It's made for phones first, and everything is saved on your
device.

The first time you open it, a made-up sample family is already filled in so there is
something to fight with (`js/sample.js`). Change it to your own life in **edit**, or tap
**edit → start over** for a clean game.

## How to play

- **The timeline:** everyone gets a lane, side by side. Time runs up, so newer things are
  on top and older ones below. The line across the middle is the age you're looking at,
  and it's the same age for everyone.
- **Drag up and down** to live through the years. Pinch (or Ctrl + wheel, or + and -) to
  see more or fewer years at once.
- **Bars and dots:** each picture and milestone is a dot at its best guess, on a thin bar
  that shows how far off the date could be. A thick bar is something that lasted, like
  living somewhere. Squares are pictures and circles are milestones. The faint ones
  haven't happened yet at this age.
- **Pictures on the line:** any picture whose bar crosses the line sits on it. Vague
  dates overlap, so you often see two or three pictures next to each other. The last
  picture before the line stays there too and fades as the years go by.
- **Who you fight:** tap the names at the top to bring people in or take them out. You
  can have two lanes next to yours. Swipe sideways and the last lane moves on to the next
  person, your people first and then the famous ones. **+ add** adds someone from your
  family, or a friend.
- **Judge it:** tap a milestone to give it your verdict. Once is a win (✓), twice is a
  loss (✗), three times takes the verdict away. A win is a point for whoever did it, a
  loss is a point for everyone else. Only your verdicts count, so the same life can
  score completely differently for your sister.
- **Who did it first:** give a milestone a type (finished school, first job, moved out,
  got married, had a child, got divorced, went to therapy). Whoever got there youngest
  gets a small **first** next to it.
- **Out loud:** your verdicts stay in your head. Out loud is where you tell the family
  what you think you won, up to five challenges like "age at first marriage, younger
  wins" or "number of children, more wins". You decide which way wins. Everyone in your
  family is compared with you, age for age, up to the age the younger one has reached.
  If two dates are so vague they could be either way round, it's **too close to call**.
  When the file goes round, the others can answer **fair**, **no** (with a reason if they
  like) or **my own claim**, which starts a challenge of their own. You only get the point
  if the one who lost hasn't said no. These points are counted separately from the ones
  in your head.
- **Quiz:** first choose who it's about, then guess how old they were when something
  happened. Exact is 5 points, each year off costs one.

## Adding your life

Tap **edit**. Each fighter has pictures and milestones.

- Write milestones so they finish the sentence "At 24, I …": *moved to Berlin*,
  *got married*.
- Dates can be vague: `1968-05-20`, `1968-05` or just `1968`. Then say how sure you are:
  sure, ± 3 months, ± 1 year, ± 2 years or ± 5 years. That's the bar on the timeline.
- Did it last, like a job or living in a city? Fill in **until**.
- Pictures need the date they were taken. Just the year is fine.
- **only me** keeps a picture or milestone on your phone: it isn't sent to the family and
  isn't used in challenges.

## Sending it to your family (approvals)

1. Tap **edit → send to family**. On a phone this opens the share menu, so you can send the
   file straight to the family chat. On a computer it downloads.
2. Your mother opens the game, taps **open a file** and chooses **add what is new**.
3. Everything you added about her lands in **to approve**. She taps **keep** or **drop**. Nothing
   counts in the fight until she approves it. What you said out loud, and your answers to
   what the others said, come along in the same file.

People are matched by their birth date, so your "mother" is her "you".
**replace my whole game** loads the file as it is instead (for moving to a new phone).

## Keys (on a computer)

| key | |
|---|---|
| ↑ ↓ | a month later / earlier (Shift: a year) |
| Page Up / Down | five years later / earlier |
| + - | zoom in / out |
| ← → | previous / next person in the last lane |
| T | back to your today |
| Q | quiz |
| C | out loud |
| E | edit |

## Famous people

Lady Diana, Mozart, Beethoven, Elvis, Marie Curie, Einstein, John Lennon and Frida Kahlo
come with their milestones (`js/figures.js`). They have no pictures, because the old
Diana press photos aren't licensed. You can add your own pictures of
any fighter in the editor.

To add someone famous, add an entry to `js/figures.js`.

## Files

```
index.html          the screens
css/style.css       the look
js/store.js         saving on the device
js/dates.js         exact and vague dates, and how sure they are
js/figures.js       famous opponents
js/sample.js        the sample family
js/game.js          verdicts, duels, challenges, quiz scoring
js/app.js           everything you see and touch
original/           the first port of the 2016 Processing prototype
```
