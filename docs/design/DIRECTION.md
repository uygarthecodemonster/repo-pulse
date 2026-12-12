# Design direction

This document turns [RESEARCH.md](RESEARCH.md) into decisions. It is binding for all interface work in this project: tokens are built exactly as written here, and every finished view is checked against the principles and the never-do list before it is accepted.

It has six parts:

1. [Principles](#1-principles), each traced to its sources
2. [Design tokens](#2-design-tokens)
3. [Layout patterns for each view](#3-layout-patterns-for-each-view)
4. [Never do](#4-never-do)
5. [Open choices settled by the mockups](#5-open-choices-settled-by-the-mockups)
6. [Review checklist](#6-review-checklist)

Section references such as "R2" point at the numbered sections of RESEARCH.md.

## 1. Principles

### P1. Rank by what you must do, and always say why

The Home view is a short, ranked list of things only the user can unblock. Every row carries exactly one reason from a closed vocabulary, written as a plain sentence. Rank is by importance, never by recency. Things that need no action do not appear.

- Sources: action-based sections in Graphite, GitHub and Linear; Sentry's move away from last-seen order; GitHub's fixed reason vocabulary; Linear notifying only when action is needed (R2).

### P2. Colour means state, and state is never colour alone

Hue is reserved for five states: ok, warning, failing, in progress, and nothing to report. Every state has its own glyph shape and a word. Nothing else gets a hue: not sources, not categories, not decoration. An agent is identified by its icon and label, and its colour is the colour of its state.

- Sources: Vercel's status dot, Primer's state labels, Carbon's rule of two cues plus a label, Apple's distinct shapes, Okabe and Ito, WCAG 1.4.1 (R3, R9).
- Our own finding: a sixth hue cannot be kept apart from the five state hues under simulated colour-vision deficiency, which is the second reason the accent is not a new hue ([tokens](#colour)).

### P3. Records live in tables and lists

Repositories, pull requests, issues, runs and sessions are homogeneous records, so they are rows. Rows are separated by one hairline or by spacing. A container is used only for something that floats above the page (menu, dialog, popover).

- Sources: NN/g on cards against tables, Ström and Pencil & Paper on separators, Supabase's tiered tables, Few on seeing everything at once (R4, R12).

### P4. Density comes from spacing and alignment

The default is dense: 32px rows and 13 to 14px text. Density is gained by tightening padding and aligning columns, never by shrinking text below 12px or by lowering its contrast. Numbers are right-aligned in tabular figures.

- Sources: Carbon's row heights and productive type set, Cloudscape and Material on density, Ström's definition of density, PostHog's "dev tool" contrast with generic SaaS (R4, R10, R11).

### P5. Quiet chrome

Navigation is dim and small, and content leads. Borders are few and light. Icons appear only where they speed recognition. The interface does not compete for attention it has not earned.

- Sources: Linear's 2026 refresh, Vercel's hideable sidebar, NN/g on icons, Supabase on sparing accent colour (R4, R6, R9).

### P6. Every number has context, every chart answers a question

No lone numbers: a count links to its rows, and a statistic carries its comparison. Each chart is titled with the question it answers and labelled directly. Chart type follows the question. If a chart can only be read through its value labels, it becomes a table.

- Sources: Few, Stripe's chart patterns, Tufte on sparklines, Datawrapper on direct labels, Grafana and Datadog's dashboard guidance (R5).

### P7. Keyboard first, with the keys visible

Everything is reachable from the keyboard: `J` and `K` through lists, `G` sequences between views, one palette for search and actions, `?` for the full list. Shortcuts are shown where the action is. Keyboard-triggered changes never animate.

- Sources: Linear, GitHub, PostHog, Superhuman, Knock, Raycast's action bar, Kowalski and Freiberg on animation (R6).

### P8. Always show freshness, and never jump

The interface always says how old its data is, per source. A changed row is tinted briefly and then fades. Reads come from the local cache, so there is no spinner for local data. Skeletons match the final layout exactly and appear only on first sync. Nothing moves after first paint.

- Sources: Rawal on real-time dashboards, AG Grid's change flash, Geist and Primer on relative time, Pawar on local-first reads, NN/g and Vercel on skeletons, web.dev on layout shift (R7).

### P9. Agents get an honest, fixed vocabulary

A session is Working, Waiting for you, Done, Failed or Unknown. "Done" is never inferred from silence; a session that has simply gone quiet is Unknown. Waiting for you outranks everything except a leaked secret. Each session is one line: state, repository, branch, elapsed time. Only metadata is ever shown.

- Sources: Linear's agent guidelines, Wroblewski's one-line summary, the argument for an explicit uncertain state, tmux-agent-sidebar's ranking of permission waits (R8).

### P10. Own every token, and take one risk

No default palette, radius or shadow from any framework survives. The design avoids the generic template and also the well-known escapes from it: no cream-and-serif editorial look, no black-with-neon, no monospace costume. Each direction is allowed one deliberate, justified risk; everything else stays quiet.

- Sources: Anthropic's guidance and skill file, Krebs's measurements, West and Linear on owning tokens (R1, R12).

## 2. Design tokens

Tokens are functional: components use `bg`, `fg`, `border` and state roles, never raw scale steps (Primer and Radix, R9). The values below are the source of truth. Every colour pair listed under "Checked" was computed with the WCAG 2 formula, and the build must keep a test that re-checks them.

### Colour

#### State colours (the same in every direction)

Each state has three tokens: a glyph or solid colour (at least 3:1 on every surface), a text colour (at least 4.5:1 on every surface) and a tint for backgrounds. They are defined in OKLCH and listed as sRGB hex.

| State | Glyph shape | Light glyph | Light text | Light tint | Dark glyph | Dark text | Dark tint |
|---|---|---|---|---|---|---|---|
| ok | circle with check | `#006966` | `#045957` | `#DCF7F5` | `#6FE1D7` | `#6FE1D7` | `#092D2A` |
| warning | triangle with bar | `#AE7102` | `#7C4B02` | `#FEEFCF` | `#F5B845` | `#F8C05A` | `#34260C` |
| failing | octagon with cross | `#BC0002` | `#A30102` | `#FFEBE8` | `#ED5E37` | `#FD8868` | `#3F1A10` |
| in progress | open ring (the only glyph that moves) | `#2C6CD6` | `#1952AF` | `#E8F1FE` | `#719CF5` | `#94B7FE` | `#1A263F` |
| nothing to report | dashed ring | `#7A7D82` | body muted | none | `#95989D` | body muted | none |

A sixth glyph, a filled disc with two bars, means "paused, waiting for you". It uses the accent colour, not a new hue.

Why these hues:

- **Success is teal, not green.** Green cannot be told from red or orange by the most common colour-vision deficiencies, while a bluish green can (Okabe and Ito; Datawrapper, R9). Teal keeps the "go" association and moves towards blue.
- **Failing is a deep red in light and an orange-red in dark.** Lightness does the separating: failing is the darkest state on light surfaces, and warning the lightest. In dark the roles of lightness reverse.
- **In progress is blue**, the safest single hue (R9), and it is the only state that animates (R3).

Checked:

- Every glyph colour reaches 3:1, and every text colour 4.5:1, on all five surfaces of all three candidate neutral sets, in both themes.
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
- **One accent.** It marks what is interactive or selected and the "waiting for you" state. It is either the in-progress blue or the text colour itself. It is never a new hue.

The three candidate neutral sets, with their accents, are in [section 5](#5-open-choices-settled-by-the-mockups).

#### Data colours

- **Commit heatmap:** five levels in a single blue hue. The empty cell is `bg-inset`, not the lightest blue. Light: `#BDD7F9`, `#80ADED`, `#3D7BDB`, `#1545A2`, darkest is most. Dark: `#233C69`, `#3860AC`, `#5D91E7`, `#A2CAFE`, lightest is most (Carbon and Primer, R5, R9). Blue is used because it is the safest hue and because green here would read as "passing".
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

- **Excluded on identity grounds:** Geist, Mona Sans, Hubot Sans, Monaspace and IBM Plex are open but are another product's visual identity. Inter is excluded as the default face because its ubiquity is the tell (R1, R10). The pairing is chosen in [section 5](#5-open-choices-settled-by-the-mockups).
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

- **Weights:** 400, 500 and 600. No light weight (Carbon, Apple, R10).
- **Case:** sentence case everywhere. No tracked-out capitals (R12).

### Spacing and size

- **Scale:** 2, 4, 8, 12, 16, 24, 32, 40, 48, 64px. Nothing off the scale (Radix, Carbon, R11).
- **Control heights:** 24 (inside rows), 28 (toolbars), 32 (default), 40 (rare).
- **Row heights:** 28 compact, 32 default, 40 comfortable. Two-line attention rows are 48.
- **Hit targets:** at least 24px with a pointer and 44px on touch, even when the visible control is smaller (Vercel, R11).
- **Density setting:** changes row height and padding in 4px steps. It never changes font size, and menus and dialogs ignore it (Material, R11).

### Shape, border and elevation

- **Radii:** 4px (badges, checkboxes, `kbd`), 6px (controls, inputs), 8px (popovers), 12px (menus, dialogs). An inner radius is the outer radius minus the padding (R11).
- **Borders:** 1px. `border-subtle` between rows, `border` around panels and controls, `border-strong` where 3:1 is required.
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

- **Live change:** a changed row gets the `bg-selected` tint for 500ms and fades over 1s (R7).
- **Only work in flight moves.** The in-progress ring rotates; no other state animates, and nothing pulses in a steady state (R3, R12).
- **Reduced motion:** all movement becomes a fade or nothing, and the ring stops rotating.
- **Implementation:** transitions list their properties; `transition: all` is not used; only `transform` and `opacity` animate (R11).

### Icons

- **Utility icons:** Lucide (ISC licence), 16px, 1.75 stroke. One set, one weight.
- **State glyphs:** our own six shapes, described in the state table above. They are filled and drawn on a 16px grid so they stay legible at 12px.
- **Labels:** an icon without visible text has an accessible name. Icons never sit in tinted circles (R12).

## 3. Layout patterns for each view

These patterns hold in every direction. What the mockups vary is described in section 5.

### Shell

- Navigation, then content. Navigation holds the views with live counts, and nothing else.
- A status line is always visible: time since the last sync per source, the GitHub rate-limit budget, and a manual sync control. When limited or offline it says so in words and keeps showing the last good data with its age (P8).
- The command palette opens over any view with Ctrl or Cmd+K. `?` opens the shortcut list.
- At phone width the navigation becomes a single row or a bottom bar, secondary columns move below the main one, and tables drop to their two or three most important columns. Nothing scrolls sideways.

### Home: "Needs you"

- **The list is the page.** It starts at the top-left. There is no greeting, no hero and no row of stat tiles (P1, P6).
- **Summary as a sentence.** One line above the list states the totals in words, and each number filters the list.
- **Row anatomy:** state glyph, title, one-line reason, repository, reference, age. The reason is a full sentence in secondary text. Age is right-aligned in tabular figures.
- **Order:** a secret in uncommitted work; an agent waiting for you; reviews requested from you; your pull requests with failing checks or conflicts; unanswered comments; local work at risk; things to keep an eye on.
- **Secondary column:** agents active now, then a short recent-activity feed. It never outranks the list.
- **Empty state:** says that nothing needs you, when that was last checked, and what would appear here.

### Repos

- **A table.** The first column is the repository name and stays in view. Then health, activity, pull requests, issues, CI, local state and last activity, in that order of importance (R4).
- **Default sort:** repositories that need you first, then by health, lowest first.
- **Health is a glyph, a number and a reason.** The reasons behind a score are always one interaction away at most, and visible for the selected row.
- **Activity is a word-sized graphic** with no axes, covering twelve weeks, with the latest week marked (R5).
- **Local state is words and counts**, for example "3 changed · 2 behind", with the branch in monospace.
- **Filtering:** a text filter and a few fixed filters (needs you, dirty, CI failing, private). Sort and filter live in the URL.

### Repo detail

- **Header:** name, visibility, health with its full breakdown, and links out to GitHub. The page never offers an action that would write to GitHub.
- **Body, in this order:** what needs you in this repository; the local clone (branch, changes, ahead and behind, stashes, unpushed branches, preflight findings by file); pull requests; issues; CI history with a duration trend; branches; contributors; the commit graph; agent sessions.
- Each block is a titled list or table separated by spacing and a hairline, not a card.

### Activity

- **One merged feed**, newest first, grouped by day. Each row: type icon, a sentence, repository, actor, relative time with the absolute time on hover.
- **Filters** for repository, type and "involves me" sit above the feed and live in the URL.
- New rows arrive at the top with the change tint. If the user has scrolled, a quiet "3 new" control appears instead of moving the list.

### Statistics

- **Each chart sits under the question it answers**, for example "When do I commit?" over the hours chart.
- **Order:** the year heatmap across the full width, then commits per repository per week, lines added and removed, streaks, active hours, languages, pull request cycle time, review turnaround, stars and forks.
- **At most three charts per row**, fixed heights, the same height while loading and when empty. Each chart has a "show as table" control (R5).

### Agents

- **Waiting for you on top**, then working, then recent.
- **Session row:** state glyph and word, repository, branch, elapsed time, tool-call count. Expanding a row shows its timeline of metadata.
- Below: agent hours per week, and commits split into likely agent-made and other, labelled as an estimate.

### Weekly review and Settings

- **Weekly review** is a readable page of short titled lists: what was worked on, what merged, what is stale, what is at risk, streaks.
- **Settings** is a read-only table of each effective value and where it came from (default, config file, environment).

## 4. Never do

Each rule is checkable against a screenshot or the source. The sources are in R12 unless noted.

| # | Never | Do instead |
|---|---|---|
| 1 | A gradient on any surface, border or text | Flat token colours |
| 2 | Blurred blobs, glows or backdrop blur | Opaque surfaces at the defined levels |
| 3 | Indigo, violet or purple anywhere, or any raw framework palette class | Project tokens only |
| 4 | A hue that does not mean a state | Neutrals, one accent, five state colours |
| 5 | Colour as the only carrier of a state | Glyph shape, colour and a word |
| 6 | Pure black background or pure white text in the dark theme | The near-black and near-white tokens |
| 7 | A bordered or shadowed box inside another | One level of containment, then spacing and hairlines |
| 8 | A grid of cards for repositories, pull requests, issues or runs | A table or list |
| 9 | A row of stat tiles at the top of a view | A sentence with linked counts |
| 10 | A shadow on anything in the page flow | Shadows on floating layers only |
| 11 | A child radius larger than its parent's, or a radius off the scale | The four radii, nested concentrically |
| 12 | Centred page content, a hero, or a greeting | Content starts top-left |
| 13 | Text below 4.5:1, or below 12px | Two text levels, both verified |
| 14 | A third, fainter grey for "tertiary" text | Size, weight or position |
| 15 | Tracked-out capitals or title case | Sentence case |
| 16 | Monospace outside branch names, hashes, paths and shortcuts | The sans with tabular figures |
| 17 | Emoji in the interface | Lucide icons and our state glyphs |
| 18 | An icon in a tinted circle, or an icon with no name | A plain icon beside its label |
| 19 | A pie, donut or gauge | A bar, a sparkline or a table |
| 20 | Gradient area fills, 3D, or a detached legend | Flat marks with direct labels |
| 21 | A chart without the question it answers above it | A question as the title, or a table |
| 22 | Red against green to mean removed and added | Orange-red against blue, mirrored around zero |
| 23 | Animation on a keyboard action, or anything over 240ms | Instant for the keyboard |
| 24 | Hover lift, scale or entrance animation; `transition: all` | A background change on hover |
| 25 | A spinner for a view, or any indicator for a local read | A layout-matching skeleton on first sync only |
| 26 | Content that moves after first paint | Reserved space and fixed row heights |
| 27 | A pulsing dot or badge for a steady state | Movement only for work in flight |
| 28 | An agent shown as finished because it went quiet | The Unknown state |
| 29 | A sparkle icon or a special colour for anything "AI" | The terminal icon and the state colours |
| 30 | Hype words, slogans, or text that explains the implementation | Literal nouns and verbs |
| 31 | An empty state with no status, reason or next step | Say why it is empty and what will appear |
| 32 | The escape templates: cream with a serif and terracotta; black with one neon accent; zero-radius broadsheet; monospace as costume | One justified risk per direction |
| 33 | A decorative keyboard hint | Hints only where the key works |
| 34 | Message contents, prompts or tool output from an agent session | Metadata only |

## 5. Open choices settled by the mockups

The research fixes the principles, the state colours, the scales and the never-do list. It does not fix three things, because they are matters of fit that have to be seen. The mockups in [`mockups/`](mockups/) vary exactly these and nothing else.

| | A. Ledger | B. Workbench | C. Board |
|---|---|---|---|
| **Idea** | An inbox. Sections by the action required | A triage tool. One ranked list with an inspector | A status board. Grouped by repository |
| **Navigation** | Quiet sidebar | Top tabs | Top bar |
| **Home** | Two-line rows under action headings, with a context rail | Single-line rows, a detail pane that explains the selected item, and a key bar | Repositories as groups with their items beneath, headers tinted by worst state |
| **Repos** | Table with sparklines; the selected row opens its reasons | Compact table with an inspector showing the score breakdown | Table grouped by "needs you" and "quiet", with twelve-week strips and the first reason in the row |
| **Default density** | 14px text, 36 and 48px rows | 14px text (the face runs small), 28 and 32px rows | 14px text, 40px rows |
| **Neutrals** | Warm grey | Pure grey | Cool blue-grey |
| **Accent** | Blue (the in-progress blue) | The text colour itself | Deep navy in light, pale steel in dark |
| **Typeface** | Atkinson Hyperlegible Next, Atkinson Hyperlegible Mono | Source Sans 3, Source Code Pro | Public Sans, JetBrains Mono |
| **Its one risk** | A legibility-first typeface with visible character | No accent hue at all, and the highest density | State-tinted group headers |

Neutral values (light, then dark), all checked as described under [Colour](#colour):

| Role | A light | A dark | B light | B dark | C light | C dark |
|---|---|---|---|---|---|---|
| `bg` | `#FAFAF8` | `#161614` | `#FFFFFF` | `#161616` | `#F5F6F8` | `#13161B` |
| `bg-surface` | `#FFFFFF` | `#1C1C1A` | `#FFFFFF` | `#1C1C1C` | `#FFFFFF` | `#1A1E24` |
| `bg-inset` | `#F3F2EF` | `#111110` | `#F5F5F5` | `#101010` | `#ECEEF2` | `#0E1115` |
| `bg-hover` | `#EEEDE9` | `#232320` | `#EFEFEF` | `#242424` | `#E8EBEF` | `#21262D` |
| `bg-selected` | `#E7E5E0` | `#2C2B28` | `#E6E6E6` | `#2E2E2E` | `#DFE3E9` | `#2A3039` |
| `border-subtle` | `#E8E6E1` | `#292926` | `#EBEBEB` | `#292929` | `#E2E5EA` | `#262B33` |
| `border` | `#D8D6D0` | `#383733` | `#DBDBDB` | `#393939` | `#D0D5DC` | `#343B45` |
| `border-strong` | `#8F8C84` | `#77756D` | `#8C8C8C` | `#787878` | `#838C98` | `#6C7684` |
| `fg-muted` | `#5F5C55` | `#A8A59C` | `#595959` | `#A6A6A6` | `#555E6A` | `#9DA7B4` |
| `fg` | `#1B1A17` | `#EEEDE8` | `#161616` | `#F2F2F2` | `#161A20` | `#E9EDF2` |
| `accent` | `#2C6CD6` | `#719CF5` | `#161616` | `#F2F2F2` | `#223B6C` | `#BCD3F2` |
| `accent-fg` (text) | `#1952AF` | `#94B7FE` | `#161616` | `#F2F2F2` | `#223B6C` | `#BCD3F2` |
| `accent-bg` (tint) | `#E5EFFF` | `#1E2D4C` | `#E6E6E6` | `#2E2E2E` | `#DFE8F9` | `#223144` |

The lowest secondary-text contrast in any set is 5.1:1, on a selected row.

The critique of the three mockups and the recommendation are in [mockups/README.md](mockups/README.md).

Once a direction is chosen, this section is replaced by the chosen values, and the other two columns are removed.

## 6. Review checklist

Every finished view is screenshotted in light, in dark and at phone width, and checked in this order:

1. **Squint test.** Blurred, is the most important thing on the view the most prominent? Is anything coloured that is not a state?
2. **Never-do list.** Each of the 34 rules, against the screenshot.
3. **Tokens.** No colour, size, radius or duration outside section 2.
4. **Density.** Row heights and text sizes match the tokens; nothing below 12px; no horizontal scroll at 390px.
5. **States.** Empty, loading (first sync), stale, rate-limited and error are designed, not defaulted.
6. **Keyboard.** Every action reachable; focus visible; selection instant.
7. **Contrast.** The automated token test passes, and axe reports no violations.
8. **Both themes.** Dark is checked as its own design, not as an afterthought: borders visible, charts legible, state colours distinct.
