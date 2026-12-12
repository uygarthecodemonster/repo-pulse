# Mockups

A static mockup of the repo-pulse overview page, on synthetic data. Open [`overview/index.html`](overview/index.html) in a browser; nothing needs to be built or served.

It follows [DIRECTION.md](../DIRECTION.md) and is the reference for the real interface until that exists.

## How to look at it

| Do | Result |
|---|---|
| `J` `K` or the arrow keys | Move through the things that need you |
| `Enter` | Run the selected thing's action |
| Click a button | Run its action. Copy buttons really copy; links say where they would go |
| Click a repository tile | Filter the page to that repository. `Esc` shows everything again |
| `Ctrl` or `Cmd` + `K` | Open the palette: run any action or find a repository |
| `T` | Switch theme |
| Add `?clear=1` to the address | See the page when nothing needs you |
| Add `?theme=dark` or `?theme=light` | Force a theme |

All data comes from [`shared/demo-data.js`](shared/demo-data.js). Every user, organisation, repository and comment in it is invented.

## What the page is

- **The sentence:** the three counts in the three state colours.
- **The fleet:** one tile per repository, coloured by its worst state. A quiet tile needs nothing.
- **Three lanes:** needs you, moving, done this week. The lane a thing sits in is its state.
- **The river:** twelve weeks of your own commits, a band per repository, a dot per merge.

The demo data includes work from Conductor, the separate tool that runs agent teams: an approval that needs you, a team that is working, a team that finished, and one project set aside on purpose (dimmed in the fleet). They show that such things fit the three lanes without a page of their own. Nothing of Conductor is built; [DIRECTION.md](../DIRECTION.md#room-for-conductor) says where each thing goes.

Colour means one thing everywhere: red needs you now, amber needs you soon, a grey outline can wait, blue is moving, teal is done. The disc on an item says how urgent it is by its fill and what kind it is by its icon.

## How it got here

### Round one (rejected)

Three list-based mockups: an inbox, a ranked list with an inspector, and a status board. They were correct and read as plain lists. The files are in the history at `bd1784c`, and [RESEARCH.md, section 14](../RESEARCH.md#14-why-the-first-round-failed) says why they failed.

### Round two

Three concepts, in the history at `56bf27b`:

| Concept | Idea | Outcome |
|---|---|---|
| 1. Lanes | Three coloured zones side by side: needs you, moving, done | Chosen as the frame |
| 2. Wall | One tile per repository, lit when something is wrong or moving, beside a "next action" console, over a river of twelve weeks | Its tiles became the fleet strip; its river was taken whole |
| 3. Orbit | One radial picture: you at the centre, distance from the centre is the state | Not used for the overview. Kept as a candidate picture for the weekly review |

Why Lanes: it was the only concept that showed wrong, moving and done each in its own place with its own things, and the only one where every problem kept a labelled action in view. Its two gaps were that repositories were only labels and that its progress picture covered one week. The fleet strip and the river close both.

Why not Wall as the frame: a tile shows only its worst problem, done was a count and not a list, and in a bad week most of the wall is lit.

Why not Orbit as the frame: it has to be learned, it spends two thirds of the screen on about thirty marks, the angle of a spoke looks meaningful and is not, and its marks are too small to tap on a phone.

### The combined page, checked

Screenshotted with Playwright at 1440 by 900 and 390 by 844, in both themes, in the all-clear state and filtered to one repository. The screenshots are review artefacts and are not kept in the repository.

- **Blur test:** the three lanes and the lit tiles survive a blur; the two red cards are the most prominent things.
- **Actions:** all thirteen problems have a button with a verb and its object. `Enter` runs the selected one.
- **Red count:** six red things (three cards, three tiles), each with an action. That is the limit; a fourth urgent thing would have to be grouped.
- **Fit:** the sentence, the fleet, the three lane heads, the whole of Moving and Done, and the top of the river are visible at 1440 by 900. With three urgent cards, only the first of the ten rows below them is; the rest are a scroll away.
- **Phone:** no sideways scroll at 390px; quiet tiles are hidden, and the first action is on the first screen.
- **No console errors,** and the palette, the filter and the theme switch work from the keyboard.

Known limits of the mockup: the filter does not show a repository's own merges on the river, and the fleet is drawn for sixteen repositories. With many more, quiet tiles will need to fold into a count.
