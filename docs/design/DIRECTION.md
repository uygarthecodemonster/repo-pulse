# Design direction

This document turns [RESEARCH.md](RESEARCH.md) into decisions. It is binding for all interface work in this project: tokens are built exactly as written here, and every finished view is checked against the principles and the never-do list before it is accepted.

**This is the second version.** The first version produced three mockups that were correct and were rejected: they read as plain lists, the state of the work could not be understood at first sight, and nothing in them was pleasant to look at. The first version banned cards, filled colour and almost all visual grouping. That was too strict. The rule now is narrower: **anything that carries meaning is welcome, and only decoration that carries none is out.** What changed is marked "changed" or "new" below, and [RESEARCH.md, section 14](RESEARCH.md#14-why-the-first-round-failed) gives the reasons.

It has six parts:

1. [Principles](#1-principles), each traced to its sources
2. [Design tokens](#2-design-tokens)
3. [Layout patterns for each view](#3-layout-patterns-for-each-view)
4. [Never do](#4-never-do)
5. [The three concepts](#5-the-three-concepts)
6. [Review checklist](#6-review-checklist)

Section references such as "R15" point at the numbered sections of RESEARCH.md.

## 1. Principles

The first five are new. They describe what the main page must do. The other seven are kept from the first version, two of them changed.

### P1. One look answers "how is everything?" (new)

The main page is an overview first. Before a word is read, it shows what is wrong, what is moving and what is done, as three things that cannot be confused. The test is a blurred screenshot and a two-second look: the three states and their rough proportions must survive both.

- Sources: one look of about a quarter of a second before the eye moves; overview first, details on demand; the four display levels of control rooms; the two-second glance (R15).

### P2. Position, size and colour carry the state (new)

The three strongest channels are spent on the three states, in that order of strength.

- **Position is the state.** Each state has its own fixed zone. Where a thing sits says what it is.
- **Size is importance.** What cannot wait is the largest thing in its zone. What is done is small.
- **Colour is the state, filled where it matters.** A surface may be filled with a state colour when the fill is the state. The baseline stays quiet, so colour means something when it appears.
- **One feature per state.** Each state must be findable by one cue alone. Shape, icon and word repeat the colour; they are never needed in combination to tell states apart.
- **Red is rare.** Red means "act now", and it is used for nothing else. A thing with no action is never red. More than five or six red things on a page means the ranking is wrong.

- Sources: the order in which features are picked up, the failure of conjunctions, position and length as the only quantitative channels, grey for normal and colour for abnormal, alarm budgets (R15).

### P3. Group with enclosures that mean something (changed)

A container is the right tool when it holds several kinds of element that belong together: a state zone, a repository tile, a problem with its evidence and its action. One level of enclosure, then whitespace. Homogeneous records with many attributes (the Repositories table, a list of runs) are still rows, because cards break comparison down a column.

- Sources: common region beats proximity and similarity; cards against tables (R4, R15).

### P4. Every problem carries its next step (new)

Nothing is shown as a problem unless something can be done about it. Each problem has four parts: what it is, the evidence, why it matters, and one action.

- **One primary button per area**, always visible, next to the problem. Extras are plain or on hover.
- **A verb and its object:** "Open failing job", "Copy push command", "Review changes". Never "View" or "Details".
- **The exact place.** A link goes to the failing job, the conflict page, the comment, or the file and line in the editor, never to a repository's front page.
- **Read-only, honestly.** repo-pulse never writes to GitHub. An action is a deep link, a command on the clipboard, or a local open. Copying confirms with "Copied".
- **Handled things leave, with undo.** Snooze, dismiss and mark-as-seen act at once and can be undone. A snoozed thing returns on new activity. There are no confirmation dialogs for reversible actions.
- **A secret is named, never shown:** its type, file and line.

- Sources: actionable alerts, the four parts of an alert, one primary button, label scent, deep links, undo over confirmation (R16).

### P5. Progress is a picture that grows, and it never nags (new)

Finished work stays visible and adds up to one picture in which each small mark is something the user did.

- **The week is the unit.** Today is a detail inside it.
- **No streak counter.** Consecutive days are never counted or shown. Quiet days are rest: they are drawn as nothing, never as a gap, a zero or a warning.
- **Resolved things count most.** Merged pull requests, reviews given and problems cleared are marked apart from raw commits. At least three kinds of mark, never one score.
- **Only your own past.** Comparisons are with last week or with your own average, never with a target or with other people.
- **Every mark is data.** If a drawn element encodes nothing, it goes.
- **Private and incomplete, and it says so.** The picture covers what repo-pulse can see.

- Sources: the progress principle, the measured effect of removing streak counters, slack in goals, metrics as targets, data humanism, pictographs that encode the data (R17, R19).

### P6. Alive means real work in flight, and delight is rationed (new)

- **Only work in flight moves.** An agent working, a CI run and a sync are the only things that animate continuously. Everything else is still.
- **Changes animate once, on the thing that changed,** for under two seconds: a number rolls, a row is tinted and fades.
- **The rarer the moment, the more it may carry.** Keyboard navigation, filtering, sorting and the palette are instant and plain. The page going all clear is the signature moment. A release shipped or a long-open problem closed may get one flourish, about weekly at most, and it can be turned off.
- **A calm switch** stops all continuous motion, and reduced-motion settings do the same.
- **Voice:** plain and dry in calm moments, no wit at all when something is wrong, and routine steps are never called successes.

- Sources: the delight-impact curve, motion on frequent actions, Live Activities, calm technology, pause-stop-hide, voice guides (R18).

### P7. Colour means state, and state is never colour alone (changed)

Hue is reserved for state. There are three states of work, and each has one colour everywhere:

| State of work | Colour | Meaning |
|---|---|---|
| Needs you | Red for now, amber for soon, grey outline for can wait | Something only the user can unblock |
| Moving | Blue | Work in flight, or waiting on someone else |
| Done | Teal | Finished this week |

Every state also has its position, an icon or glyph, and a word. Nothing else gets a hue: not sources, not categories, not decoration. An agent is identified by its icon and label; its colour is the colour of its state.

- Sources: fixed colours that are never repurposed; three of colour, shape, symbol and text; WCAG 1.4.1 (R3, R9, R15, R18).

### P8. Every number has context, every chart answers a question

A count shows what it is made of and links to it. A statistic carries its comparison. Each chart is titled with the question it answers and labelled directly. A big number is allowed at the head of a state zone, because there it is the state.

- Sources: Few, Stripe's chart patterns, Tufte, a big value on a state-coloured ground (R5, R15).

### P9. Keyboard first, with the keys visible

Everything is reachable from the keyboard: `J` and `K` through items, `Enter` for the selected item's action, one palette for search and actions, `?` for the full list. Shortcuts are shown where the action is. Keyboard-triggered changes never animate.

- Sources: Linear, GitHub, Raycast's action panel, Kowalski and Rauno on animation (R6, R16, R18).

### P10. Always show freshness, and never jump

The interface always says how old its data is. Reads come from the local cache, so there is no spinner for local data. Skeletons match the final layout and appear only on first sync. Nothing moves after first paint except what P6 allows.

- Sources: R7.

### P11. Agents get an honest, fixed vocabulary

A session is Working, Waiting for you, Done, Failed or Unknown. "Done" is never inferred from silence. Waiting for you outranks everything except a leaked secret. Only metadata is ever shown.

- Sources: R8.

### P12. Own every token, and have one thing people remember (changed)

No default palette, radius or shadow from any framework survives. The design avoids the generic template and the well-known escapes from it. Each concept has one signature element that is made of data, and everything around it stays quiet.

- Sources: R1, R12; colour and recognisable shapes make a picture memorable, and a memorable picture is not automatically a good one (R19).

## 2. Design tokens

Tokens are functional: components use `bg`, `fg`, `border` and state roles, never raw scale steps (Primer and Radix, R9). The values below are the source of truth. Every colour pair listed under "Checked" was computed with the WCAG 2 formula, and the build must keep a test that re-checks them.

### Colour

#### State colours (the same in every concept)

Each state has three tokens: a glyph or solid colour (at least 3:1 on every surface), a text colour (at least 4.5:1 on every surface) and a tint for backgrounds. They are defined in OKLCH and listed as sRGB hex.

| State | Glyph shape | Light glyph | Light text | Light tint | Dark glyph | Dark text | Dark tint |
|---|---|---|---|---|---|---|---|
| ok | circle with check | `#006966` | `#045957` | `#DCF7F5` | `#6FE1D7` | `#6FE1D7` | `#092D2A` |
| warning | triangle with bar | `#AE7102` | `#7C4B02` | `#FEEFCF` | `#F5B845` | `#F8C05A` | `#34260C` |
| failing | octagon with cross | `#BC0002` | `#A30102` | `#FFEBE8` | `#ED5E37` | `#FD8868` | `#3F1A10` |
| in progress | open ring (the only glyph that moves) | `#2C6CD6` | `#1952AF` | `#E8F1FE` | `#719CF5` | `#94B7FE` | `#1A263F` |
| nothing to report | dashed ring | `#7A7D82` | body muted | none | `#95989D` | body muted | none |

A sixth glyph, a filled disc with two bars, means "paused, waiting for you". It uses the accent colour, not a new hue.

The three states of work (P7) are built from these tokens and add no new hue:

| Token | Value | Use |
|---|---|---|
| `needs`, `urgency-now` | the failing colour | Things that cannot wait. A filled disc, a filled tile, a 1.5px outline on a card |
| `urgency-soon` | the warning colour | Things that need the user, but not this hour |
| `urgency-later` | the "nothing to report" grey, as an outline | Things that can wait |
| `moving` | the in-progress colour | Work in flight, and work waiting on someone else |
| `done` | the ok colour | Finished work, and every mark in a progress picture |

- **Zone grounds:** a state tint thinned towards the page (45 to 80% tint, the rest background). Text on a zone ground is checked against the full tint, which is the harder case.
- **Urgent marks:** an item's disc is filled with its urgency colour and carries an icon for its kind in the surface colour. The disc says how urgent, the icon says what kind.
- **Progress marks:** one hue, teal. Kinds of mark differ by shape and fill (solid, outline, pale, round), not by hue.

Why these hues:

- **Success is teal, not green.** Green cannot be told from red or orange by the most common colour-vision deficiencies, while a bluish green can (Okabe and Ito; Datawrapper, R9). Teal keeps the "go" association and moves towards blue.
- **Failing is a deep red in light and an orange-red in dark.** Lightness does the separating: failing is the darkest state on light surfaces, and warning the lightest. In dark the roles of lightness reverse.
- **In progress is blue**, the safest single hue (R9), and it is the only state that animates (R3).

Checked:

- Every glyph colour reaches 3:1, and every text colour 4.5:1, on all five surfaces of all three neutral sets in section 5, in both themes.
- Primary and secondary text reach 4.5:1 on every full state tint (the lowest is 5.7:1). An icon in the surface colour on a filled disc reaches 4.0:1 in light and 4.9:1 in dark.
- Under simulated protanopia, deuteranopia and tritanopia (Machado et al. 2009, full severity), the closest pair of state colours stays at least 9 units apart in OKLab in light and 10 in dark. Our first attempt, with a conventional green, scored 3: success was indistinguishable from neutral grey. The simulation is an approximation, which is why shape and label remain mandatory.

#### Neutrals and accent

Each theme has ten neutral roles:

| Role | Used for |
|---|---|
| `bg` | The application background |
| `bg-surface` | Raised surfaces: tables, panels, popovers |
| `bg-inset` | Recessed areas: sidebar, table header, code |
| `bg-hover` | Row and control hover |
| `bg-selected` | Selected row, pressed control |
| `border-subtle` | Row separators |
| `border` | Panel and control borders |
| `border-strong` | Input borders and anything that needs 3:1 |
| `fg-muted` | Secondary text. At least 4.5:1 on every surface, including `bg-selected` |
| `fg` | Primary text. At least 7:1 on every surface |

Rules that hold whichever neutral set is chosen:

- **Two text levels only.** There is no third, fainter grey. Hierarchy beyond two levels comes from size, weight and position (R10, R12).
- **No pure black or white as a dark-theme pair.** The darkest background is near `#111`, the lightest text near `#F0F0F0` (R9).
- **Dark is authored, not inverted.** Raised surfaces are lighter than the background, and borders carry more of the separation (R9).
- **One accent.** It marks focus and selection. It is the in-progress blue or the text colour itself, never a new hue. Primary buttons are filled with the text colour, so that no button competes with a state.

The three neutral sets are in [section 5](#5-the-three-concepts).

#### Data colours

- **Progress pictures** (P5) use the `done` teal only, with kinds of mark told apart by shape and fill.
- **Commit heatmap (Statistics):** five levels in a single blue hue. The empty cell is `bg-inset`, not the lightest blue. Light: `#BDD7F9`, `#80ADED`, `#3D7BDB`, `#1545A2`, darkest is most. Dark: `#233C69`, `#3860AC`, `#5D91E7`, `#A2CAFE`, lightest is most (Carbon and Primer, R5, R9). Blue is used because it is the safest hue and because green here would read as "passing".
- **Chart series:** at most five named series plus a grey "Other". In order: blue, amber, teal, orange-red, steel. Light: `#2C6CD6`, `#AE7102`, `#006966`, `#BC0002`, `#3B4D6E`, other `#A2A5AA`. Dark: `#719CF5`, `#F5B845`, `#6FE1D7`, `#ED5E37`, `#C0D3EB`, other `#616368`. Each named series reaches 3:1 on its surface. Where a chart has one series, it uses the text colour or blue, not a rainbow.
- **Added and removed lines:** blue for added and orange-red for removed, mirrored around a zero line so position carries the sign, with `+` and `−` on the values (R5).

### Typography

- **Families:** one proportional sans for everything, and one monospace for code-like strings only: branch names, commit hashes, file paths, shortcuts in `kbd`. Monospace is never used for labels or headings (R12).
- **Open licences only.** Candidates were checked against the actual font files for tabular figures:

| Family | Licence | Tabular figures |
|---|---|---|
| Atkinson Hyperlegible Next | OFL 1.1 | Yes, via `tnum` |
| Source Sans 3 | OFL 1.1 | Yes, by default |
| Public Sans | OFL 1.1 | Yes, via `tnum` |
| Hanken Grotesk | OFL 1.1 | Yes, by default |
| Figtree, Schibsted Grotesk, Red Hat Text, Inter | OFL 1.1 | Yes, via `tnum` |
| Libre Franklin | OFL 1.1 | No. Excluded |

- **Excluded on identity grounds:** Geist, Mona Sans, Hubot Sans, Monaspace and IBM Plex are open but are another product's visual identity. Inter is excluded as the default face because its ubiquity is the tell (R1, R10). The pairing is chosen in [section 5](#5-the-three-concepts).
- **Loading:** self-hosted WOFF2, Latin subset, with a metric-matched fallback face so text never shifts when the font arrives (R10).
- **Numbers:** `font-variant-numeric: tabular-nums` on every count, age, score and duration.

| Token | Size / line height | Use |
|---|---|---|
| `text-xs` | 12 / 16 | Table headers, meta, `kbd`. The minimum size anywhere |
| `text-sm` | 13 / 18 | Dense rows, secondary lines |
| `text-base` | 14 / 20 | Default body and controls |
| `text-md` | 16 / 24 | Section and panel titles |
| `text-lg` | 20 / 28 | Page title |
| `text-xl` | 24 / 32 | Rare: a headline figure on Statistics |
| `text-2xl` | 28 / 36 | The one-sentence summary at the top of the overview |
| `count` | 36 to 56, line height equal to size, weight 700 | The count at the head of a state zone. Used nowhere else |

- **Weights:** 400, 500, 600, and 700 for zone counts and the summary. No light weight (Carbon, Apple, R10).
- **Case:** sentence case everywhere. No tracked-out capitals (R12).

### Spacing and size

- **Scale:** 2, 4, 8, 12, 16, 24, 32, 40, 48, 64px. Nothing off the scale (Radix, Carbon, R11).
- **Control heights:** 24 (inside rows), 28 (toolbars), 32 (default), 40 (rare).
- **Row heights:** 28 compact, 32 default, 40 comfortable. An item with its action is 44 to 52. A button inside an item is 26 to 28, a primary button 32.
- **Hit targets:** at least 24px with a pointer and 44px on touch, even when the visible control is smaller (Vercel, R11).
- **Density setting:** changes row height and padding in 4px steps. It never changes font size, and menus and dialogs ignore it (Material, R11).

### Shape, border and elevation

- **Radii:** 4px (badges, checkboxes, `kbd`), 6px (controls, inputs), 8px (popovers), 12px (menus, dialogs). An inner radius is the outer radius minus the padding (R11).
- **Borders:** 1px. `border-subtle` between rows, `border` around panels and controls, `border-strong` where 3:1 is required.
- **Zones, tiles and cards:** 12px radius for a zone, 8px for a tile or card inside it. A zone is a filled ground with no border. A card on a zone is a surface with no shadow; an urgent card has a 1.5px outline in its urgency colour.
- **Shadows:** only on floating layers. Two translucent layers each:

| Level | Light | Dark |
|---|---|---|
| Popover | `0 1px 2px rgb(0 0 0 / .06), 0 4px 12px rgb(0 0 0 / .08)` | `0 1px 2px rgb(0 0 0 / .4), 0 4px 12px rgb(0 0 0 / .5)` plus a 1px `border` ring |
| Menu | `0 2px 4px rgb(0 0 0 / .06), 0 8px 24px rgb(0 0 0 / .12)` | `0 2px 4px rgb(0 0 0 / .4), 0 8px 24px rgb(0 0 0 / .6)` plus ring |
| Dialog | `0 4px 8px rgb(0 0 0 / .08), 0 16px 48px rgb(0 0 0 / .16)` | `0 4px 8px rgb(0 0 0 / .5), 0 16px 48px rgb(0 0 0 / .7)` plus ring |

- **Focus:** a 2px ring in the accent colour with a 2px offset, on `:focus-visible` only. At least 3:1 against the surface (Carbon, R9).

### Motion

| Token | Value | Use |
|---|---|---|
| `duration-instant` | 0ms | Anything triggered from the keyboard: selection, navigation, palette |
| `duration-fast` | 100ms | Hover and press |
| `duration-base` | 150ms | Small reveals: tooltip, popover |
| `duration-slow` | 240ms | Panels, toasts |
| `ease-standard` | `cubic-bezier(0.2, 0, 0.38, 0.9)` | Movement on screen |
| `ease-enter` | `cubic-bezier(0, 0, 0.38, 0.9)` | Things arriving |
| `ease-exit` | `cubic-bezier(0.2, 0, 1, 0.9)` | Things leaving |
| `duration-change` | up to 700ms | A state change on one element: a number rolling, a tint draining |
| `duration-moment` | up to 2s | The rare expressive moment (P6) |

- **Live change:** a changed item gets the `bg-selected` tint for 500ms and fades over 1s; a changed number rolls in the direction of the change (R7, R18).
- **Only work in flight moves.** The in-progress ring turns, a live pip breathes, and the bar of a running job advances. No other state animates, and nothing pulses in a steady state (R3, R18).
- **The delight budget** (P6):

| Moment | Form | How often |
|---|---|---|
| A live update arrives | The changed number rolls, the changed item is tinted and fades | Every time, on that element only |
| Work is in flight | The ring turns; nothing else | While the work runs |
| A problem is resolved | Its colour drains to neutral and it moves to done | Every time, under 700ms |
| The page goes all clear | The needs zone turns calm, with one plain line | Only on the change into all clear, under 2s |
| A real milestone | One flourish in the progress picture, dismissible | About weekly at most |
| Everything else | Nothing | |

- **Reduced motion and the calm switch:** all movement becomes a fade or nothing, and the ring stops turning.
- **Implementation:** transitions list their properties; `transition: all` is not used; only `transform` and `opacity` animate (R11).

### Icons

- **Utility icons:** Lucide (ISC licence), 16px, 1.75 stroke. One set, one weight.
- **State glyphs:** our own six shapes, described in the state table above. They are filled and drawn on a 16px grid so they stay legible at 12px.
- **Kind icons:** each kind of item has one Lucide icon (a key for a secret, a terminal for an agent, an eye for a review), so kind is readable without colour.
- **Labels:** an icon without visible text has an accessible name. A disc behind an icon is allowed only when its fill is the urgency (P2); decorative tinted circles are not.

## 3. Layout patterns for each view

These patterns hold in every concept. What the concepts vary is described in section 5.

### Shell

- Navigation, then content. Navigation holds the views, and nothing else.
- Freshness is always visible: time since the last sync, with the GitHub budget one hover away. When limited or offline it says so in words and keeps showing the last good data with its age (P10).
- The command palette opens over any view with Ctrl or Cmd+K. It runs any item's action and finds any repository. `?` opens the shortcut list.
- At phone width the navigation collapses, zones stack in the order needs you, moving, done, and nothing scrolls sideways.

### Overview (the main page)

- **Three states, three places.** What needs you, what is moving and what is done each have a fixed zone with their own colour, and the page shows all three without scrolling at 1440 by 900 (P1, P2).
- **Each zone is headed by its count** and by what the count is made of ("2 now, 8 soon, 2 can wait").
- **What needs you is ranked,** most urgent first. The things that cannot wait are the largest objects on the page and show their evidence and their reason.
- **Every item that needs you shows its action** as a labelled button, and `Enter` runs the selected item's action (P4).
- **Order of urgency:** a secret in uncommitted work; an agent waiting for you; reviews requested from you; your pull requests with failing checks or conflicts; unanswered comments; local work at risk; things to keep an eye on.
- **What is moving shows that it is moving:** the turning ring, how long, and for a job how far along.
- **What is done stays,** for the week, and feeds a progress picture (P5).
- **All clear is a designed state:** the needs zone turns calm, says that nothing needs you and when that was last checked, and the rest of the page stays as it is.

### Repos

- **A table.** The first column is the repository name and stays in view. Then health, activity, pull requests, issues, CI, local state and last activity, in that order of importance (R4).
- **Default sort:** repositories that need you first, then by health, lowest first.
- **The first reason for a score is in the row,** in words, and a repository with something to do shows its action.
- **Health is a glyph, a number and a reason.** The reasons behind a score are always one interaction away at most, and visible for the selected row.
- **Activity is a word-sized graphic** with no axes, covering twelve weeks, with the latest week marked (R5).
- **Local state is words and counts**, for example "3 changed · 2 behind", with the branch in monospace.
- **Filtering:** a text filter and a few fixed filters (needs you, dirty, CI failing, private). Sort and filter live in the URL.

### Repo detail

- **Header:** name, visibility, health with its full breakdown, and links out to GitHub. The page never offers an action that would write to GitHub.
- **Body, in this order:** what needs you in this repository; the local clone (branch, changes, ahead and behind, stashes, unpushed branches, preflight findings by file); pull requests; issues; CI history with a duration trend; branches; contributors; the commit graph; agent sessions.
- **The same three states, for one repository,** at the top: what needs you here, what is moving here, what was done here this week.
- Each block below is a titled list or table. Blocks may be enclosed when they hold mixed content (P3).

### Activity

- **One merged feed**, newest first, grouped by day. Each row: type icon, a sentence, repository, actor, relative time with the absolute time on hover.
- **Filters** for repository, type and "involves me" sit above the feed and live in the URL.
- New rows arrive at the top with the change tint. If the user has scrolled, a quiet "3 new" control appears instead of moving the list.

### Statistics

- **Each chart sits under the question it answers**, for example "When do I commit?" over the hours chart.
- **Order:** the year's progress picture across the full width, then commits per repository per week, lines added and removed, active weeks, active hours, languages, pull request cycle time, review turnaround, stars and forks.
- **Streaks are shown as history, never as a live counter:** the longest run of active weeks and when it was, with no "current streak" to lose (P5).
- **At most three charts per row**, fixed heights, the same height while loading and when empty. Each chart has a "show as table" control (R5).

### Agents

- **Waiting for you on top**, then working, then recent.
- **Session row:** state glyph and word, repository, branch, elapsed time, tool-call count. Expanding a row shows its timeline of metadata.
- Below: agent hours per week, and commits split into likely agent-made and other, labelled as an estimate.

### Weekly review and Settings

- **Weekly review** is the week's progress picture with short titled lists under it: what was worked on, what merged, what was cleared, what is stale, what is at risk. It compares the week with the user's own recent weeks only.
- **Settings** is a read-only table of each effective value and where it came from (default, config file, environment).

## 4. Never do

Each rule is checkable against a screenshot or the source. Rules marked "changed" were stricter in the first version; rules marked "new" come from round two. The sources are in R12 unless noted.

| # | Never | Do instead |
|---|---|---|
| 1 | A gradient on any surface, border or text | Flat token colours |
| 2 | Blurred blobs, glows or backdrop blur | Opaque surfaces at the defined levels |
| 3 | Indigo, violet or purple anywhere, or any raw framework palette class | Project tokens only |
| 4 | A hue that does not mean a state | Neutrals, one accent, the state colours |
| 5 | Colour as the only carrier of a state | Position, icon and a word repeat it |
| 6 | Pure black background or pure white text in the dark theme | The near-black and near-white tokens |
| 7 | A bordered or shadowed box inside another | One level of enclosure, then whitespace |
| 8 | (changed) A card that groups nothing, or a card grid where columns must be compared | A card for mixed content that belongs together; a table for records compared by column |
| 9 | (changed) A number with no context: a lone count, a total with nothing to compare it with | A count at the head of its zone, with what it is made of |
| 10 | A shadow on anything in the page flow | Shadows on floating layers only |
| 11 | A child radius larger than its parent's, or a radius off the scale | The four radii, nested concentrically |
| 12 | (changed) A hero that says nothing: a greeting, a slogan, an illustration | A summary of the state, in one sentence or one picture |
| 13 | Text below 4.5:1, or below 12px | Two text levels, both verified |
| 14 | A third, fainter grey for "tertiary" text | Size, weight or position |
| 15 | Tracked-out capitals or title case | Sentence case |
| 16 | Monospace outside repository and branch names, hashes, paths, commands and shortcuts | The sans with tabular figures |
| 17 | Emoji in the interface | Lucide icons and our state glyphs |
| 18 | (changed) A decorative tinted circle behind an icon | A disc only when its fill is the urgency |
| 19 | (changed) A pie, donut, gauge or closing ring | Length and position for amounts; pips for small counts |
| 20 | Gradient area fills, 3D, or a detached legend | Flat marks with direct labels |
| 21 | A chart without the question it answers above it | A question as the title, or a table |
| 22 | Red against green to mean removed and added | Orange-red against blue, mirrored around zero |
| 23 | Animation on a keyboard action | Instant for the keyboard |
| 24 | Hover lift, scale or entrance animation; `transition: all` | A background change on hover |
| 25 | A spinner for a view, or any indicator for a local read | A layout-matching skeleton on first sync only |
| 26 | Content that moves after first paint | Reserved space and fixed heights |
| 27 | Anything pulsing or moving in a steady state | Movement only for work in flight |
| 28 | An agent shown as finished because it went quiet | The Unknown state |
| 29 | A sparkle icon or a special colour for anything "AI" | The terminal icon and the state colours |
| 30 | Hype words, slogans, or text that explains the implementation | Literal nouns and verbs |
| 31 | An empty state with no status, reason or next step | Say why it is empty and what will appear |
| 32 | The escape templates: cream with a serif and terracotta; black with one neon accent; zero-radius broadsheet; monospace as costume | One signature element made of data |
| 33 | A decorative keyboard hint | Hints only where the key works |
| 34 | Message contents, prompts or tool output from an agent session | Metadata only |
| 35 | (new) A problem with no action, or a button that says "View" or "Details" | A verb and its object, to the exact place (R16) |
| 36 | (new) Red on anything that is not "act now" | Amber for soon, a grey outline for later (R15) |
| 37 | (new) More than one filled primary button in one area | One primary, the rest outlined or plain (R16) |
| 38 | (new) A confirmation dialog for something reversible | Do it, and offer undo (R16) |
| 39 | (new) A streak counter, a goal to hit, or a comparison with other people | The week, and your own past (R17) |
| 40 | (new) A quiet day drawn as a gap, a zero or a warning | Draw nothing (R17) |
| 41 | (new) A drawn element that encodes nothing | Every mark is data (R19) |
| 42 | (new) A celebration for a routine step, or one that cannot be turned off | Real milestones, rarely (R18) |
| 43 | (new) A joke where something is wrong | Plain words (R18) |
| 44 | (new) A secret's value, anywhere | Its type, file and line (R16) |
| 45 | (new) An overview that needs reading to tell wrong from moving from done | Three zones that survive a blur (R15) |

## 5. The three concepts

The principles, the state colours, the scales and the never-do list are fixed. What has to be seen to be chosen is the model of the main page: how the three states are laid out, what the one memorable picture is, and the look around it. The mockups in [`mockups/`](mockups/) are three answers. Each can be opened in a browser, and each has a light theme, a dark theme, a phone layout and an all-clear state.

| | 1. Lanes | 2. Wall | 3. Orbit |
|---|---|---|---|
| **Organised by** | State | Repository | One picture |
| **Idea** | Three coloured zones side by side: needs you, moving, done. The zone is the state | One tile per repository, quiet when all is well and lit when not, beside a console that always holds the next action | You are at the centre. Distance from the centre is the state; each spoke is a repository |
| **Read first** | Three big counts on three colours, and the bar above them | Which tiles are lit, and in what colour | What is close to the centre |
| **Where the action is** | A labelled button on every item | A labelled button on the next item and on the queue; a tile opens its repository's items | A labelled button on the selected item; an icon button on each queue row |
| **Progress picture** | Bricks: this week, one brick per thing done, stacked by day | River: twelve weeks, a band per repository, a dot per merge | Dust: one dot per commit at its repository's angle; earlier weeks ripple outwards |
| **All clear** | The first zone turns teal and says so | No tile is red or amber; the console is calm | The centre is empty |
| **Neutrals** | Warm paper | Cool slate | Ink blue |
| **Typeface** | Atkinson Hyperlegible Next and Mono | Public Sans, JetBrains Mono | Source Sans 3, Source Code Pro |
| **Signature** | The three-colour bar and its lanes | The lit wall | The orbit |
| **Boldness** | Familiar | In between | Bold |

Neutral values (light, then dark), all checked as described under [Colour](#colour):

| Role | 1 light | 1 dark | 2 light | 2 dark | 3 light | 3 dark |
|---|---|---|---|---|---|---|
| `bg` | `#FAFAF8` | `#161614` | `#F5F6F8` | `#0F1216` | `#F4F5FA` | `#0D111D` |
| `bg-surface` | `#FFFFFF` | `#1F1F1C` | `#FFFFFF` | `#181C22` | `#FFFFFF` | `#151A2B` |
| `bg-inset` | `#F3F2EF` | `#111110` | `#ECEEF2` | `#0B0D10` | `#EAECF4` | `#090C16` |
| `bg-hover` | `#EEEDE9` | `#272724` | `#E8EBEF` | `#21262D` | `#E6E9F2` | `#1C2236` |
| `bg-selected` | `#E7E5E0` | `#302F2B` | `#DFE3E9` | `#2A3039` | `#DCE0EC` | `#252C45` |
| `border-subtle` | `#E8E6E1` | `#2B2B27` | `#E2E5EA` | `#232830` | `#E1E4EE` | `#20263A` |
| `border` | `#D8D6D0` | `#3A3935` | `#D0D5DC` | `#343B45` | `#CDD2E0` | `#2E3550` |
| `border-strong` | `#8F8C84` | `#77756D` | `#838C98` | `#6C7684` | `#7F879C` | `#6B7391` |
| `fg-muted` | `#5F5C55` | `#A8A59C` | `#555E6A` | `#9DA7B4` | `#545B70` | `#A0A8C0` |
| `fg` | `#1B1A17` | `#EEEDE8` | `#161A20` | `#E9EDF2` | `#151826` | `#ECEFF8` |
| `accent` (focus) | `#2C6CD6` | `#719CF5` | `#223B6C` | `#BCD3F2` | `#2C6CD6` | `#719CF5` |

The lowest secondary-text contrast in any set is 5.1:1, on a selected surface.

The layout model, the progress picture and the look are separable: a chosen layout can take another concept's picture or neutrals. The critique of the three concepts and the recommendation are in [mockups/README.md](mockups/README.md).

Once a concept is chosen, this section is replaced by the chosen values, and the other two columns are removed.

## 6. Review checklist

Every finished view is screenshotted in light, in dark and at phone width, and checked in this order:

1. **Blur test.** With a 10px blur, can wrong, moving and done still be told apart, and is what cannot wait the most prominent thing?
2. **Two-second test.** After a two-second look, can the three counts be reported?
3. **Action test.** Does every problem on screen show a button that names a verb and its object, and does `Enter` run the selected one?
4. **Never-do list.** Each of the 45 rules, against the screenshot.
5. **Tokens.** No colour, size, radius or duration outside section 2.
6. **Red count.** No more than six red things, and each has an action.
7. **States.** All clear, empty, loading (first sync), stale, rate-limited and error are designed, not defaulted.
8. **Keyboard.** Every action reachable; focus visible; selection instant.
9. **Motion.** Only work in flight moves; everything stops under reduced motion.
10. **Contrast.** The automated token test passes, and axe reports no violations.
11. **Both themes.** Dark is checked as its own design: zones distinct, borders visible, charts legible.
12. **Phone.** Nothing scrolls sideways at 390px, and the action of the first problem is on the first screen.
