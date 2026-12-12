# Mockups

Three static mockups of genuinely different directions for the repo-pulse interface. Each one mocks the Home ("Needs you") and Repositories views, in a light and a dark theme, on the same synthetic data.

They follow everything [DIRECTION.md](../DIRECTION.md) fixes (principles, state colours and glyphs, scales, the never-do list) and differ only in the three choices it leaves open: the layout model, the neutrals and accent, and the typeface.

## How to look at them

Open an `index.html` in a browser. Nothing needs to be built or served.

| Direction | File | Idea |
|---|---|---|
| A. Ledger | [`a-ledger/index.html`](a-ledger/index.html) | An inbox. Sections by the action required, a quiet sidebar, a context rail |
| B. Workbench | [`b-workbench/index.html`](b-workbench/index.html) | A triage tool. One ranked list, an inspector that explains the selected row, a key bar |
| C. Board | [`c-board/index.html`](c-board/index.html) | A status board. Items grouped by repository, headers tinted by the worst state |

Every mockup responds to the same keys:

| Key | Does |
|---|---|
| `J` `K` or the arrow keys | Move through rows |
| `G` then `H` | Go to Needs you |
| `G` then `R` | Go to Repositories |
| `Ctrl` or `Cmd` + `K` | Open the palette and jump to a view or repository |
| `T` | Switch theme |
| `Enter` (B only) | Shows where the selected row would open |

The filters work: the chips in A, the state counts in C, and the text filter in C's Repositories view. Append `?theme=dark` or `?theme=light` to the address to force a theme.

All data comes from [`shared/demo-data.js`](shared/demo-data.js). Every user, organisation, repository and comment in it is invented.

## What is shared and what varies

Shared, in [`shared/`](shared/): the demo data, the state colours and scales ([`base.css`](shared/base.css)), the six state glyphs, sparklines and the palette ([`mock.js`](shared/mock.js)), the Lucide utility icons, and the font files with their licences.

Varied, in each direction's own folder: markup, layout, neutrals, accent and typeface.

## Critique

Each mockup was screenshotted with Playwright at 1440 by 900 and at 390 by 844, in both themes, and checked against the principles (P1 to P10) and the never-do list in DIRECTION.md. The screenshots are review artefacts and are not kept in the repository. No mockup produced a console error or scrolled sideways at phone width.

### Against the never-do list

All three pass the mechanical rules: no gradients, glows or shadows in the page flow; no cards; no stat tiles; no emoji; two text levels only; sentence case; monospace only on branch names, references and keys; every keyboard hint works. The judgement calls are these:

| Rule | A. Ledger | B. Workbench | C. Board |
|---|---|---|---|
| 4. No hue that is not a state | Passes. The blue accent is the in-progress blue | Passes most cleanly: there is no accent hue at all | Passes by the letter. The tints are states, but ten tinted bands is a lot of colour |
| 5. State never by colour alone | Weakest point: "waiting for you" and "working" are both blue and differ only in shape | Passes: waiting is a black disc, working a blue ring | Same weakness as A, in navy and blue |
| 9. No stat tiles | Passes: a sentence | Passes: counts live in the tabs and the key bar | Passes, but the three counts beside the heading are the closest thing to tiles in any mockup |
| 32. Not an escape template | Passes. Warm, but with no serif and no terracotta | At risk. Pure greys with no accent sits close to the monochrome developer-tool look | Passes |

### Against the principles

**A. Ledger**

- **Works:** the action headings answer "what do I do" before a row is read (P1). Each reason is visible in full on its own line. The sidebar holds all eight views and becomes a bottom bar on a phone without losing anything (P5). Atkinson Hyperlegible stays clear at 13px and does not look like a default.
- **Does not work:** its rows are the tallest, at 48px; ten of the twelve items fit at 900px tall, where B fits all twelve in half that height. Sections override strict rank, so a medium-priority review sits above a failing pull request. The reasons behind a health score appear only for the selected row. The context rail and the sidebar together take 520px, so long repository names truncate. The typeface's slashed zero is visible in running text.

**B. Workbench**

- **Works:** the inspector is the best answer to "always say why" (P1): it shows the evidence behind the reason and the full health breakdown with points, with no navigation. It is the densest: all twelve items and all sixteen repositories fit with room to spare (P4). The key bar teaches the shortcuts where they apply (P7). The frame never scrolls, only the list.
- **Does not work:** the one-line reason is clipped in most rows at 1440px, so the list alone does not say why; the user has to select. Six tabs already fill the top bar, and the product has eight views. Its two signature elements, the inspector and the key bar, do not exist on a phone, where it becomes an ordinary list. The rank column repeats what the order already says. Source Sans runs small and needed 14px to read comfortably.

**C. Board**

- **Works:** it is the best answer to "what is going on across all my work": each repository carries its health, CI and local state next to its items. The tints show where the trouble is at a glance. Reasons fit in full on single-line rows. Its Repositories view is the strongest of the three: the first reason for each score sits in the row, the twelve-week strips use an absolute scale so repositories can be compared, and agents have their own column.
- **Does not work:** it answers the wrong first question. Grouping by repository dilutes rank: the agent waiting for input, second in priority, is the third row, and a low-priority item can sit above an urgent one in another group (P1). A header per repository costs 36px each, so even with single-line rows only ten of twelve items fit at 900px. Ten coloured bands compete with each other, and in the dark theme the brown and maroon bands are heavy (P5). The top bar is already full.

## Recommendation: A. Ledger, with three grafts

**Choose A as the base.** The reasons, in order of weight:

1. **It answers the product's question most directly.** Sections by required action are what Graphite, GitHub and Linear converged on (RESEARCH.md, section 2), and A is the only mockup where the full reason is always readable without selecting anything.
2. **Its shell fits the whole product.** repo-pulse has eight views. Only the sidebar holds them, and only A keeps its character at phone width.
3. **It has an identity that is neither template.** Warm neutrals and a legibility-first typeface are a deliberate choice that does not rely on an effect.
4. **Its weaknesses are fixable; the others' are structural.** B's clipped reasons and missing phone story, and C's diluted ranking, come from their layout models. A's problems are density and one glyph colour.

**Take these from the other two:**

- **From B, the inspector.** When a row is selected, the context rail becomes the inspector with the evidence and the health breakdown. With nothing selected it shows agents and activity as now. This fixes A's weakest point, the hidden score reasons.
- **From B, the black "waiting for you" disc** in place of the blue one, so waiting and working no longer share a hue. The accent stays blue for focus, selection and links.
- **From C, the Repositories row:** the first reason for the score shown in the row, and an agent column.

**And fix in A itself:** offer the 40px compact row as a density setting, and rank within sections strictly.

**B is the runner-up.** It would be the better choice if maximum density on a wide monitor matters more than the phone view and the readable reason line. **C is not recommended as a base**, because its first screen is organised around repositories, not around what needs doing.
