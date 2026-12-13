# Design direction

This document turns [RESEARCH.md](RESEARCH.md) into decisions. It is binding for all interface work in this project: tokens are built exactly as written here, and every finished view is checked against the principles and the never-do list before it is accepted.

**This is the second version.** The first version produced three mockups that were correct and were rejected: they read as plain lists, the state of the work could not be understood at first sight, and nothing in them was pleasant to look at. The first version banned cards, filled colour and almost all visual grouping. That was too strict. The rule now is narrower: **anything that carries meaning is welcome, and only decoration that carries none is out.** What changed is marked "changed" or "new" below, and [RESEARCH.md, section 14](RESEARCH.md#14-why-the-first-round-failed) gives the reasons.

It has six parts:

1. [Principles](#1-principles), each traced to its sources
2. [Design tokens](#2-design-tokens)
3. [Layout patterns for each view](#3-layout-patterns-for-each-view)
4. [Never do](#4-never-do)
5. [The chosen direction](#5-the-chosen-direction)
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
- **A decision that belongs to another tool is answered there.** An approval asked by an agent team is a link to the page where it is answered. repo-pulse shows no approve or deny button for anything it does not own.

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

### P11. Agents get an honest, fixed vocabulary (changed)

A session is Working, Waiting for you, Done, Failed or Unknown. "Done" is never inferred from silence. Waiting for you outranks everything except a leaked secret. Only metadata is ever shown.

Agents that work in teams add three words, and no new colour:

- **Waiting on its team:** queued or blocked by another agent. It is moving, not the user's problem.
- **Paused:** held on purpose, by the user or by a budget.
- **Stalled:** marked as running, with no progress for a while. It is the honest name for silence, and it needs the user.

Whether something is waiting for the user is taken from the tool that manages the team, never guessed from an agent's own state: an agent's question usually goes to its lead first.

- Sources: R8.

### P12. Own every token, and have one thing people remember (changed)

No default palette, radius or shadow from any framework survives. The design avoids the generic template and the well-known escapes from it. The design has one signature element that is made of data, and everything around it stays quiet.

- Sources: R1, R12; colour and recognisable shapes make a picture memorable, and a memorable picture is not automatically a good one (R19).

## 2. Design tokens

Tokens are functional: components use `bg`, `fg`, `border` and state roles, never raw scale steps (Primer and Radix, R9). The values below are the source of truth. Every colour pair listed under "Checked" was computed with the WCAG 2 formula, and the build must keep a test that re-checks them.

### Colour

#### State colours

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

- Every glyph colour reaches 3:1, and every text colour 4.5:1, on all five surfaces of the neutrals in section 5, in both themes.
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

The neutrals are in [section 5](#5-the-chosen-direction).

#### Data colours

- **Progress pictures** (P5) use the `done` teal only, with kinds of mark told apart by shape and fill.
- **Commit heatmap (Statistics):** five levels in a single blue hue. The empty cell is `bg-inset`, not the lightest blue. Light: `#89B3F1`, `#568FE3`, `#236BCF`, `#01489F`, darkest is most. Dark: `#2D5289`, `#366DBE`, `#5492EC`, `#96C0FE`, lightest is most (Carbon and Primer, R5, R9). The steps are even in lightness and the lowest level reaches 2:1 on its surface, so a day with one commit is not mistaken for an empty one. Blue is used because it is the safest hue and because green here would read as "passing".
- **Chart series:** one named series, blue (`#2C6CD6` light, `#6095FA` dark), and a grey for everything else (`#85888E` light, `#7B7E84` dark). Both reach 3:1 on their surface. A chart that compares repositories repeats one small chart per repository in the same hue instead of giving each a colour. The state colours are never a series: an amber, teal or red bar would read as a warning, a pass or a failure. A categorical palette is added only when a chart needs one, and it must avoid the state hues and pass a colour-vision check.
- **Added and removed lines:** blue for added above a zero line, grey for removed below it, so position carries the sign, with `+` and `−` on the values (R5). Never red and green.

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

- **Excluded on identity grounds:** Geist, Mona Sans, Hubot Sans, Monaspace and IBM Plex are open but are another product's visual identity. Inter is excluded as the default face because its ubiquity is the tell (R1, R10). The pairing is chosen in [section 5](#5-the-chosen-direction).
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

The overview is described in full in section 5; the rules it follows are here.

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
- **Teams** (see [Room for Conductor](#room-for-conductor)): sessions that belong to one mission are one group, drawn as an outline of at most three levels under the mission's name, state and budgets. A team with approvals waiting also gets a card in the waiting lane.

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
| 22 | Red against green to mean removed and added | Blue above a zero line and grey below it, with `+` and `−` on the values |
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
| 34 | Message contents, prompts or tool output from an agent session, or text an agent wrote | Metadata only: ids, names, states, numbers, times and links |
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
| 46 | (new) A button that approves, answers, starts or stops something another tool owns | A link to the page where it is answered |
| 47 | (new) A project the user set aside shown as a problem, a gap or a warning | Draw it dimmed, with its pause mark, and count nothing against it |
| 48 | (new) A budget as a gauge, a ring or a colour alone | Used against the limit, as a number and a bar |

## 5. The chosen direction

Three concepts were mocked up in the second round: Lanes (three zones by state), Wall (a tile per repository) and Orbit (one radial picture). **Lanes was chosen as the frame, with two parts of Wall grafted in.** The other two are in the history at `56bf27b`, and the reasons are in [mockups/README.md](mockups/README.md). The combined page is mocked in [`mockups/overview/`](mockups/overview/index.html).

### The overview page

From top to bottom:

1. **The sentence.** The three counts as one line in the three state colours: "2 things can't wait. 8 are moving. 10 done this week."
2. **The fleet.** One small tile per repository, most urgent first, coloured by its worst state: red, amber, blue, or quiet. A quiet tile needs nothing. Clicking a tile filters the whole page to that repository; `Esc` clears the filter.
3. **Three lanes,** left to right: needs you, moving, done this week. Each is a tinted zone headed by its count and what the count is made of.
   - **Needs you** is the widest. What cannot wait is a card with its evidence, its reason and a filled button. If nothing is that urgent, the first thing in the queue gets the card. Everything else is a row with a labelled button.
   - **Moving** shows work in flight first (agents, CI runs), then work that is waiting on other people.
   - **Done this week** starts with the bricks: one brick per thing done, stacked by day, with merges, reviews and cleared problems drawn apart from commits.
4. **The river,** under the two shorter lanes: twelve weeks of the user's own commits per day, a band per repository, a dot per merge.

All of it fits 1440 by 900 except the tail of the needs lane. On a phone the order is the sentence, the lit tiles only, then the lanes stacked, then the river.

### Neutrals and typeface

Warm paper neutrals; Atkinson Hyperlegible Next for text and Atkinson Hyperlegible Mono for names, paths and commands (both SIL Open Font Licence, self-hosted).

| Role | Light | Dark |
|---|---|---|
| `bg` | `#FAFAF8` | `#161614` |
| `bg-surface` | `#FFFFFF` | `#1F1F1C` |
| `bg-inset` | `#F3F2EF` | `#111110` |
| `bg-hover` | `#EEEDE9` | `#272724` |
| `bg-selected` | `#E7E5E0` | `#302F2B` |
| `border-subtle` | `#E8E6E1` | `#2B2B27` |
| `border` | `#D8D6D0` | `#3A3935` |
| `border-strong` | `#8F8C84` | `#77756D` |
| `fg-muted` | `#5F5C55` | `#A8A59C` |
| `fg` | `#1B1A17` | `#EEEDE8` |
| `accent` (focus) | `#2C6CD6` | `#719CF5` |

The lowest secondary-text contrast is 5.1:1, on a selected surface.

### The signature

The sentence, the lit fleet and the three lanes read as one object: the same three colours, in the same order, at three sizes. Everything else stays quiet.

### Room for Conductor

Conductor is a separate project that launches and manages teams of agents across the user's projects. repo-pulse is the one place where its work is monitored. **This is built**, as this section fixed it, so that it landed in the existing page and not beside it; where the build had to differ, the text below says what was built. The words follow the integration contract proposed in the Conductor repository (version 1, still a proposal). How it works for the user is in [docs/conductor.md](../conductor.md).

**The rule that shapes everything: repo-pulse watches, Conductor acts.** repo-pulse reads Conductor's status and links into it. It never approves, answers, starts or stops anything, and it shows no prompt, question, report or output of an agent. That is the same promise repo-pulse already makes about GitHub.

**No new state, no new colour, no new page.** Every Conductor thing is already one of the three states of work:

| Conductor | Where it goes | How it is drawn |
|---|---|---|
| A pending approval or question | Needs you, **now** | A card, like an agent waiting. Evidence: the oldest item's title, and the agent and the lead it came through. Reason: when it will be denied if unanswered. Action: "Answer in Conductor" |
| A failed mission | Needs you, **soon** | A row. Evidence: the fixed code for why it failed, in words. Action: "Open result" |
| A stalled mission | Needs you, **soon** | A row. Evidence: time since the last progress. Action: "Open mission", and "Send a team" in its menu |
| A mission held at its budget | Needs you, **soon** | A row. Evidence: what was used against which limit. Action: "Open mission" |
| A result ready to review | Needs you, **soon** | A row, like a review requested. Evidence: files changed and whether checks passed. Action: "Review result" |
| A running mission | Moving, with the work in flight | One row per mission, not per agent: the turning ring, agents done of total in words, spend against its limit, time since the last progress, and "Show team" |
| A mission paused in Conductor, or everything on hold | Moving, last | A row with the word and no ring |
| A finished mission, accepted or merged | Done this week | A row, and one mark in the week's picture, drawn apart from commits like a merge is |
| A project gone quiet | Needs you, **can wait** | A row with the grey outline. Evidence: how long it has been quiet and what was left open. Actions: "Send a team" when Conductor is set, else "Open in editor" or "Open on GitHub"; "Set aside this project…" in the more menu, as on other needs |
| A project set aside on purpose | The fleet, and the put-away part of Needs you | A dimmed tile with a pause mark. It raises nothing that can wait and counts for nothing |

**Many approvals are one thing.** A team can ask several questions at once. They are grouped by mission into one card ("3 approvals and 1 question waiting in Payments retry"), so a busy team cannot turn the page red (P2). The card links to the oldest item: the contract gives no link to one mission's list, and repo-pulse builds no address of Conductor's.

**The fleet's unit is a project.** A tile is a project, which today is one repository. A project with a running mission is blue, like any work in flight, and shows how many agents are live. Clicking the tile filters the page to that project, missions included.

**Swarm trees live in the Agents view,** and one click from a mission row. A team is an outline, not a node-and-arrow diagram: the lead, its specialists, their workers, three levels at most, each line with the state glyph and word, the agent's short name, elapsed time and spend. An outline holds twelve agents in twelve lines, reads top to bottom, and works on a phone.

**Budgets are numbers with context (P8).** Each is shown as used against its limit, as text and as a thin bar: spend, tokens, time and agents. Spend is labelled as an estimate. A bar is neutral until the budget holds the mission; then the mission needs the user and is amber. There is no warning colour before that, because a budget that is being used is not a problem.

**Neglect, and setting a project aside.** These are two halves of one thing.

- **Neglect** is a project that has been quiet for longer than its threshold and was not set aside. It is the lowest urgency, it is raised once for a project and not once a day, and it always offers "Set aside" in its menu. It never becomes amber or red by getting older. Quiet is not a failure (P5); the item exists so that a project is quiet on purpose and not by accident.
- **Set aside** is the user saying "not now". It is stored in repo-pulse's own database and changes nothing in any other tool; repo-pulse's own API leaves the put-away needs out, as the page does. It takes effect at once and can be undone (P4). It lasts until a date, and, if the user chose so, only until they work in the project again. While it lasts the project raises nothing that can wait (a secret, an agent or a team that waits, and a team held at its budget still show), its tile is dimmed, and its quiet weeks are drawn as nothing in every progress picture.

**Freshness (P10).** Conductor's data has its own age: in the tooltip beside the sync time, on each team, and on a need read more than a minute ago. When Conductor is not running the page says "Conductor not connected" beside the sync time, keeps the last known teams with their age, and everything else works. What was read more than two minutes ago raises nothing and moves nothing.

**Links.** Every Conductor object carries its own link, and repo-pulse uses it when it leads to the configured Conductor, rebuilt on that address; otherwise it uses the object's fixed page from the contract. An agent the marks give no id, and a team's session shown with the user's own, use their mission's. Conductor's own budgets and hold link to its front page, the configured address, which the contract does not list. The one link repo-pulse builds itself is "Send a team", on a quiet project, a stalled mission and a repository's page, which opens Conductor's new-mission form prefilled and starts nothing. It is never offered for a secret.

What this asked of the code before any of it was built, and still holds: an item's action is a link, a copy or a local open and nothing else; items belong to a project by `owner/name`; and the local API is versioned from its first route.

### Settled

- **Conductor's read token** comes from an environment variable (`REPO_PULSE_CONDUCTOR_TOKEN`) or the system's credential store, like the Telegram token. repo-pulse takes no secret through its interface, and it sends the token only to the address the user set.
- **The neglect threshold** is three weeks by default, with a setting per project, and 0 for never. It does not follow each project's own rhythm.

### Still open

- **The Orbit picture** is kept as a candidate for the weekly review page, where a picture to look at for a while is the point. It is not part of the overview.
- **Words for agent states.** Conductor's draft calls them Working, Your turn, Finished and Uncertain. repo-pulse ships Working, Waiting for you, Done, Failed and Unknown, with Waiting on its team, Queued, Paused and Stopped for agents in a team. Both sides still have to agree on one set.
- **"Go to session"** depends on whether a running agent's terminal can be brought to the front. Until that is tested, the action falls back to copying the resume command (R20).

## 6. Review checklist

Every finished view is screenshotted in light, in dark and at phone width, and checked in this order:

1. **Blur test.** With a 10px blur, can wrong, moving and done still be told apart, and is what cannot wait the most prominent thing?
2. **Two-second test.** After a two-second look, can the three counts be reported?
3. **Action test.** Does every problem on screen show a button that names a verb and its object, and does `Enter` run the selected one?
4. **Never-do list.** Each of the 48 rules, against the screenshot.
5. **Tokens.** No colour, size, radius or duration outside section 2.
6. **Red count.** No more than six red things, and each has an action.
7. **States.** All clear, empty, loading (first sync), stale, rate-limited and error are designed, not defaulted.
8. **Keyboard.** Every action reachable; focus visible; selection instant.
9. **Motion.** Only work in flight moves; everything stops under reduced motion.
10. **Contrast.** The automated token test passes, and axe reports no violations.
11. **Both themes.** Dark is checked as its own design: zones distinct, borders visible, charts legible.
12. **Phone.** Nothing scrolls sideways at 390px, and the action of the first problem is on the first screen.
