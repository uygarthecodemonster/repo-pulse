# Mockups

Three static concepts for the main page of repo-pulse, on synthetic data. Open an `index.html` in a browser; nothing needs to be built or served.

They follow the second version of [DIRECTION.md](../DIRECTION.md). Each one has to show what is wrong, what is moving and what is done, separately and at once; be readable before any text is read; lead every problem to an action; make progress visible as a picture; and feel alive.

| Concept | File | Idea |
|---|---|---|
| 1. Lanes | [`1-lanes/index.html`](1-lanes/index.html) | Three coloured zones side by side: needs you, moving, done. The zone a thing sits in is its state |
| 2. Wall | [`2-wall/index.html`](2-wall/index.html) | One tile per repository, quiet when all is well and lit when not, beside a console that always holds the next action |
| 3. Orbit | [`3-orbit/index.html`](3-orbit/index.html) | One picture. You are at the centre; distance from the centre is the state; each spoke is a repository |

## How to look at them

| Do | Result |
|---|---|
| `J` `K` or the arrow keys | Move through the things that need you |
| `Enter` | Run the selected thing's action |
| Click a button | Run its action. Copy buttons really copy; links say where they would go |
| `Ctrl` or `Cmd` + `K` | Open the palette: run any action or find a repository |
| `T` | Switch theme |
| Click a tile (Wall) | Show that repository's problems, work in flight and finished work |
| Click a mark (Orbit) | Select that problem |
| Add `?clear=1` to the address | See the page when nothing needs you |
| Add `?theme=dark` or `?theme=light` | Force a theme |

All data comes from [`shared/demo-data.js`](shared/demo-data.js). Every user, organisation, repository and comment in it is invented.

## What is shared and what varies

- **Shared**, in [`shared/`](shared/): the demo data, the state colours and scales, the state glyphs, one icon per kind of item, the action behind every problem, the palette, and the font files with their licences.
- **Varied**, in each concept's folder: the layout model, the progress picture, the neutrals and the typeface.

In all three, colour means the same thing: red needs you now, amber needs you soon, a grey outline can wait, blue is moving, teal is done. The disc on an item says how urgent it is by its fill and what kind it is by its icon.

## Critique

Each concept was screenshotted with Playwright at 1440 by 900 and at 390 by 844, in both themes and in the all-clear state, and checked against the review checklist in DIRECTION.md. The screenshots are review artefacts and are not kept in the repository. No concept produced a console error or scrolled sideways at phone width, and all three palettes pass the contrast checks.

### Against the five qualities

| Quality | 1. Lanes | 2. Wall | 3. Orbit |
|---|---|---|---|
| Wrong, moving and done, separate and at once | Strongest. Three zones, each with its own things listed | Wrong and moving are clear on the tiles. Done is a count and the river, not a list | Three rings. Clear once the centre is understood as "you" |
| Readable before reading | Three counts on three colours, and one bar | The lit tiles. The best answer to "which repositories?" | How much sits near the centre, and how red it is. Needs one explanation first |
| Every problem leads to an action | Strongest. Twelve problems, twelve labelled buttons | Seven labelled buttons in view; the rest are one click away through a tile or the palette | Weakest. One labelled button for the selected problem; the others get an icon button |
| Progress looks good and feels rewarding | Bricks for this week. Honest and readable, but small | The river: twelve weeks in one band, with the week away shown as calm water | Dust and ripples: every commit is a dot. The most personal picture, and the hardest to read exactly |
| Alive and nice to open | Pleasant and familiar. The least memorable | Looks like an instrument, best in the dark theme | The most memorable. Its all-clear state, an empty centre, is the best payoff of the three |

### Concept by concept

**1. Lanes**

- **Works:** it passes the blur test most easily, because position alone gives the state. The two things that cannot wait are the largest objects on the page and carry their evidence, their reason and their button. Every other problem keeps its button in view. On a phone the first action is on the first screen.
- **Does not work:** repositories are only labels, so "how is harbor-api?" is not answered here. Inside each lane it is still a list. Seven of the twelve problems fit at 900px tall; the rest are a scroll away. The brick picture covers one week and is the smallest of the three pictures.

**2. Wall**

- **Works:** the fleet is one picture, and a quiet tile really does need nothing. The console keeps one next action in a fixed place, which is the fastest path from seeing to doing. Clicking a tile shows the three states for that repository. The river is the best-looking progress picture and gives the page a horizon of twelve weeks.
- **Does not work:** a tile shows only its worst problem ("and 1 more"). In a bad week most of the wall is amber and the "quiet means fine" effect weakens: here eleven of sixteen tiles are lit. The three readouts are stat tiles, which the first version of the direction banned; they earn their place only because each shows what its count is made of. With forty repositories the tiles shrink and names truncate.

**3. Orbit**

- **Works:** one object holds everything, and its shape is the message: a crowded, red centre is a bad afternoon and an empty one is a good one. A spoke lines up a repository's problem, its work in flight and its finished work. The dust is the truest answer to "many small actions form one picture", and quiet weeks simply have fewer dots.
- **Does not work:** it must be learned, and the key beside it is doing real work. The picture uses two thirds of the screen for about thirty marks. The right side looks heavier only because spokes are sorted by urgency; position around the circle means nothing, and it looks as if it might. Outer rings are longer than inner ones, so the same number of dots looks sparser further out. On a phone the marks are 11 to 15px, under the 24px target, and the queue below has to carry the interaction. Past about twenty repositories the spokes collide, so quiet ones would have to fold into a single arc.

### Against the never-do list

All three pass the mechanical rules: no gradients, glows or shadows in the page flow; no hue that is not a state; no red on anything that is not urgent (two red problems in each); no emoji; sentence case; one filled primary button per area; nothing moves except work in flight. The judgement calls:

| Rule | 1. Lanes | 2. Wall | 3. Orbit |
|---|---|---|---|
| 9. No number without context | Passes: each count says what it is made of | Passes narrowly: the readouts are close to stat tiles | Passes: the counts double as the key |
| 35. No problem without a labelled action | Passes | Passes for what is in view | Bends it: icon buttons with a tooltip on eleven of twelve |
| 41. Every mark is data | Passes | Passes | Passes, but the angle of a spoke is an order, not a measure |
| 45. Readable without reading | Passes | Passes for wrong and moving | Passes after the first visit |

## Recommendation: Lanes as the frame, with the wall and the river grafted in

Lanes is the only concept that fully does the first thing asked for: wrong, moving and done, each in its own place, each with its own things, all at once. It is also the only one where every problem keeps its action in view. Its weaknesses are things the other two concepts solve, and both solutions fit into it without changing its model:

- **From Wall, the fleet as a strip.** A row of small repository tiles under the headline, coloured by worst state, in place of the three-colour bar. It answers "which repositories?" at a glance, and a click filters the three lanes to one repository.
- **From Wall, the river.** A full-width band of twelve weeks under the lanes, so progress has a horizon longer than this week. The bricks stay in the Done lane as the week's detail.
- **From Orbit, the empty centre.** Its all-clear state is the one moment that deserves a signature. In Lanes that becomes the first zone turning calm. The orbit itself is better suited to the weekly review page, where a picture to look at for a while is the point and nothing has to be clicked in a hurry.

Wall is the runner-up, and the better choice if the first question on opening the page is "which repository?" more often than "what do I do next?". Orbit is not recommended as the main page: it is the most memorable and the least efficient, and the page that is opened twenty times a day has to be efficient first.

The grafts are described, not yet drawn. If the recommendation is taken, the first step is to mock the combined page before anything is built.
