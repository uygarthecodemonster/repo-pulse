# Design research

This is the evidence base for the repo-pulse interface. It was gathered before any code was written, by six parallel research passes that read primary pages (product documentation, design-system sites, changelogs, engineering and design blogs) and reported what each source actually says.

How to read it:

- Findings are grouped by topic, not by source. Each claim links to the page it came from.
- The repository stores links only. No screenshots, icons, fonts or other assets of the products discussed are copied here.
- We borrow patterns and reasoning, never brand identity.
- [Section 13](#13-what-could-not-be-verified) lists what the research could not confirm. Nothing in that section is used as a basis for a decision.

The decisions that follow from this research are in [DIRECTION.md](DIRECTION.md).

## Contents

1. [Why interfaces end up looking generic](#1-why-interfaces-end-up-looking-generic)
2. [Attention lists: showing what needs you](#2-attention-lists-showing-what-needs-you)
3. [Status encoding](#3-status-encoding)
4. [Tables and density](#4-tables-and-density)
5. [Charts, sparklines and stat tiles](#5-charts-sparklines-and-stat-tiles)
6. [Navigation, keyboard and command palette](#6-navigation-keyboard-and-command-palette)
7. [Live updates, time and loading](#7-live-updates-time-and-loading)
8. [Showing agent activity](#8-showing-agent-activity)
9. [Colour and themes](#9-colour-and-themes)
10. [Typography and fonts](#10-typography-and-fonts)
11. [Spacing, shape, elevation and motion](#11-spacing-shape-elevation-and-motion)
12. [Anti-patterns and over-corrections](#12-anti-patterns-and-over-corrections)
13. [What could not be verified](#13-what-could-not-be-verified)

## 1. Why interfaces end up looking generic

- **Models reproduce the centre of their training data.** Anthropic's own guidance names the result: Inter, Roboto, Arial or system fonts, purple gradients on white, and predictable layouts ([Anthropic cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics), [Anthropic blog](https://claude.com/blog/improving-frontend-design-through-skills)).
- **The purple default has a plausible origin, not a proven one.** The usual account is that Tailwind UI's demo buttons used indigo-500 and were copied at scale ([prg.sh](https://prg.sh/ramblings/Why-Your-AI-Keeps-Building-the-Same-Purple-Gradient-Website), [West](https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p)). This is commentary; no study was found.
- **The look is measurable.** Krebs scored 1,590 Show HN sites with deterministic DOM and CSS checks; 22% triggered four or more of his patterns, and the untouched shadcn look is one of the patterns he detects ([Krebs](https://www.adriankrebs.ch/blog/design-slop/)).
- **The tell is the untouched default, not the tool.** Linear itself uses Inter. Practitioners agree the fix is to own the tokens (colour, type, spacing, radius) while keeping the component library ([West](https://dev.to/alanwest/how-to-fix-the-ai-generated-look-in-your-frontend-1ahh), [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui)).
- **Uniformity is itself a tell.** The same padding, radius and card height everywhere, missing empty, loading and error states, and identical fade-ins are listed as AI defaults ([Canatselis, 2026](https://world.hey.com/kostac/spot-the-slop-a-ui-designer-s-guide-to-fixing-ai-defaults-4c448c9c)).

## 2. Attention lists: showing what needs you

### How the best products structure them

- **Sectioned by the action required, in a fixed order.** Graphite's inbox has six default sections, starting with "Needs your review", then Approved, Returned to you, Merging and recently merged, Drafts, and Waiting for review ([Graphite](https://graphite.com/docs/pull-request-inbox)). GitHub's new pull request dashboard is also an inbox of action-based sections that can be collapsed, reordered or hidden ([GitHub changelog](https://blog.github.com/changelog/2026-07-09-new-pull-requests-dashboard-is-now-generally-available/)).
- **Grouped by reason, shown only when it applies.** Linear's My Issues uses a "focus order": urgent, SLA-bound, blockers, cycle work, other active work, triage, backlog, completed. Sections appear only when they have content, and the group header is the reason ([Linear](https://linear.app/docs/my-issues)).
- **Ranked by importance, not recency.** Sentry changed its default sort to "Recommended" because last-seen order does not show which issues matter most; its Trends sort halves the weight of age every 12 hours ([Sentry changelog](https://sentry.io/changelog/issue-stream-sorting-just-got-smarter/), [Sentry docs](https://docs.sentry.io/product/issues/)).
- **A closed vocabulary of reasons.** GitHub notifications carry one reason from a fixed list, such as `review-requested`, `mention`, `assign`, `author`, `ci-activity` and `security-alert` ([GitHub docs](https://docs.github.com/en/subscriptions-and-notifications/reference/inbox-filters)).
- **Only notify when action is needed.** Linear's pull request notifications tell authors about comments, failed builds and reviews, and tell reviewers about review requests, and nothing else ([Linear changelog](https://linear.app/changelog/2025-01-23-pull-request-reviews)). Its inbox now splits a Priority tab from Other ([Linear changelog](https://linear.app/changelog/2026-09-03-priority-inbox)).
- **Priority is automatic until overridden.** Sentry assigns High, Medium or Low automatically and stops adjusting once the user changes it ([Sentry](https://docs.sentry.io/product/issues/issue-priority/)).
- **Snooze until a time or new activity.** Linear's triage snooze ends at a set time or on new activity, whichever comes first ([Linear](https://linear.app/docs/triage)). Sentry's archive defaults to "until it escalates" ([Sentry](https://docs.sentry.io/product/issues/states-triage/)).

### Row anatomy

- **Icon, title, subtitle on the left; accessories on the right.** Raycast's list rows put accessory text in the secondary text colour and render dates as relative time ([Raycast API](https://developers.raycast.com/api-reference/user-interface/list)).
- **One badge per row, at most two controls on the right.** Vercel's Geist documents this for its Entity and Badge components, along with sentence-case descriptions and a dash for unknown values ([Entity](https://vercel.com/geist/entity), [Badge](https://vercel.com/geist/badge), [Table](https://vercel.com/geist/table)).
- **Whole row clickable, with an unread dot.** Sentry's issue stream makes the row the click target ([Sentry changelog](https://sentry.io/changelog/issue-stream-ui-enhancements)).

### Urgency without anxiety

- **Separate indicators from notifications.** Passive indicators cost attention and should be limited; intrusive treatment is for events that require action ([NN/g](https://www.nngroup.com/articles/indicators-validations-notifications/)).
- **Calm does not mean hiding urgency.** Remove uncertainty, explain in words, reserve urgent treatment for time-sensitive states, batch the rest, and avoid alerts that stay unresolved ([Shapochka, UXmatters, 2025](https://www.uxmatters.com/mt/archives/2025/05/designing-calm-ux-principles-for-reducing-users-anxiety.php)).
- **Fewer, better notifications.** Friedman recommends attention levels, summary modes and snooze, and advises postponing when in doubt ([Smashing, 2025](https://smashingmagazine.com/2025/07/design-guidelines-better-notifications-ux/)).
- **Nothing disappears silently.** Archive and snooze should say where the item went ([SaaSUI, 2026](https://www.saasui.design/blog/saas-email-inbox-ux-patterns)).
- **Earned attention.** Linear's 2026 refresh states the principle directly: "Don't compete for attention you haven't earned" ([Linear](https://linear.app/now/behind-the-latest-design-refresh)).

## 3. Status encoding

- **Never colour alone.** Vercel's status dot documentation says colour is not the only signal and adds a label whenever the dot stands by itself ([Geist Status Dot](https://vercel.com/geist/status-dot)). GitHub's state labels pair every variant with its own icon, a change made so status can be scanned more easily ([Primer StateLabel](https://primer.style/components/state-label), [GitHub changelog](https://blog.github.com/changelog/2021-06-08-new-issue-and-pull-request-state-icons/)).
- **Animate only what is in flight.** Vercel's dot moves while a deployment is queued or building and is static in terminal states. Colour changes only when the state changes, not on every poll ([Geist Status Dot](https://vercel.com/geist/status-dot)).
- **Status should say why.** Sentry's statuses are reasons: New, Escalating, Regressed ([Sentry](https://docs.sentry.io/product/issues/states-triage/)).
- **A named lifecycle.** Railway's deployments move through Initializing, Building, Deploying, Active, Completed, Crashed, Failed and Removed ([Railway](https://docs.railway.com/reference/deployments)).
- **A fixed colour-to-state map.** Unexplained colour makes readers hunt for meaning, and about 10% of men are colour-blind, so colour cannot carry meaning alone ([Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf), [Fountain Institute](https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui)).

Colour choices for status are in [section 9](#9-colour-and-themes).

## 4. Tables and density

### Tables

- **Alignment.** Right-align numbers, left-align text, match each header to its column, never centre. Use tabular lining figures and state the unit once per column ([Ström](https://mattstromawn.com/writing/tables/), [Pencil & Paper](https://www.pencilandpaper.io/articles/ux-pattern-analysis-enterprise-data-tables)).
- **Row height.** Carbon ships 24, 32, 40, 48 and 64px rows; 40 is its default, 24 is for highly dense layouts, 64 only for two-line rows. Body and header text are both 14px, at weights 400 and 600 ([Carbon style](https://carbondesignsystem.com/components/data-table/style/), [Carbon usage](https://carbondesignsystem.com/components/data-table/usage/)). Supabase's grid example uses 44px rows with a 36px header ([Supabase](https://supabase.com/design-system/docs/ui-patterns/tables)).
- **Separators.** Good alignment makes rules largely redundant; if used they should be light and horizontal. Zebra striping clashes with hover, selected and disabled states ([Ström](https://mattstromawn.com/writing/tables/), [Pencil & Paper](https://www.pencilandpaper.io/articles/ux-pattern-analysis-enterprise-data-tables)).
- **Column order.** The first column is a human-readable identifier. Order the rest by importance, keep related columns adjacent, and freeze the header and the identifier column ([NN/g](https://www.nngroup.com/articles/data-tables/)).
- **Sorting.** Default to most recent or most urgent first, with a small chevron beside the heading ([Pencil & Paper](https://www.pencilandpaper.io/articles/ux-pattern-analysis-enterprise-data-tables)). Carbon shows the sort icon only on the sorted column and on hover for the others ([Carbon usage](https://carbondesignsystem.com/components/data-table/usage/)).
- **Headers.** One or two words in sentence case ([Carbon usage](https://carbondesignsystem.com/components/data-table/usage/)).
- **Inline micro-charts.** Grafana's tables have sparkline and bar-gauge cell types ([Grafana](https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/table/)). Few's reference table puts a sparkline, a bullet graph and the exact number in each row ([Few](https://blogs.ischool.berkeley.edu/i247s13/files/2013/02/WhyMostDashboardsFail.pdf)).
- **One menu for view controls.** GitHub Projects puts fields, grouping, sorting with a secondary sort, and field sums in one View menu ([GitHub docs](https://docs.github.com/en/issues/planning-and-tracking-with-projects/customizing-views-in-your-project/customizing-the-table-layout)).
- **Tiered complexity.** Supabase uses a plain table for fixed read-only rows and reserves a data grid for virtualised data ([Supabase](https://supabase.com/design-system/docs/ui-patterns/tables)).
- **Tables beat cards for records.** Cards are less scannable than lists and poor for comparison; tables minimise eye travel and memory load ([NN/g cards](https://www.nngroup.com/articles/cards-component/), [NN/g tables](https://www.nngroup.com/articles/data-tables/)).

### Density

- **Density is value per unit of time and space.** It is not pixels packed in, so speed counts as density. Under about 100ms, animation only makes things feel slower ([Ström](https://mattstromawn.com/writing/ui-density)).
- **Tighten spacing, not type.** Cloudscape's compact mode reduces spacing inside and between components, keeps comfortable as the default, and lets the user choose ([Cloudscape](https://cloudscape.design/foundation/visual-foundation/content-density/)).
- **Condense, then delete.** Include only what is needed and drop excess precision ([Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf)).
- **Developer tools are denser on purpose.** PostHog contrasts the two explicitly: data density over white space, smaller text over large titles, fixed panes over page scroll, keyboard navigation over big buttons ([PostHog](https://posthog.com/blog/posthog-as-a-dev-tool.md)).
- **Weight follows role.** Linear's 2026 refresh kept density but dimmed the sidebar, reduced and shrank icons, removed coloured icon backgrounds, softened borders and moved its greys from cool blue to a warmer, less saturated tone ([Linear](https://linear.app/now/behind-the-latest-design-refresh)).

## 5. Charts, sparklines and stat tiles

- **Start from the question.** Stripe maps "going up or down?" to a line, "how much per category?" to bars from zero, "breakdown of a total?" to one segmented bar and "quick trend?" to a sparkline ([Stripe](https://docs.stripe.com/stripe-apps/patterns/chart-layout)). Grafana says each graph should be obvious without thinking ([Grafana](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/best-practices/)).
- **Label directly.** Drop the colour key and label lines in place; grey out non-focus series; prefer small multiples to many colours ([Datawrapper](https://www.datawrapper.de/blog/10-ways-to-use-fewer-colors-in-your-data-visualizations)).
- **Sparklines.** Tufte defines them as "data-intense, design-simple, word-sized graphics" with no frame, and recommends a grey band for the normal range and a coloured end-point dot tied to the printed latest value ([Tufte](https://www.edwardtufte.com/notebook/sparkline-theory-and-practice-edward-tufte/)). Stripe's example is 24 by 80px with no axes or labels ([Stripe](https://docs.stripe.com/stripe-apps/components/sparkline)).
- **Avoid.** Pies, donuts, radial gauges, 3D and treemaps ([NN/g](https://www.nngroup.com/articles/dashboards-preattentive/), [Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf)); gradients, shadows and 3D as chart clutter ([NN/g](https://www.nngroup.com/articles/clutter-charts/)); stacking in most cases ([Grafana](https://grafana.com/docs/grafana/latest/dashboards/build-dashboards/best-practices/)).
- **Heatmaps.** Use a single-hue sequential scale. The darkest step means the largest value in light themes and the lightest step means the largest in dark themes ([Carbon](https://carbondesignsystem.com/data-visualization/color-palettes/)).
- **Light and dark.** Keep each element's contrast against the background constant across modes ([Datawrapper](https://www.datawrapper.de/blog/dark-mode-for-embedded-visualizations)).
- **Chart text.** Above 12px, near-black, with two clearly different levels of hierarchy ([Datawrapper](https://www.datawrapper.de/blog/text-in-data-visualizations)).
- **When a number wins.** If a chart can only be read through its value labels, use a table ([Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf)).
- **Colour is rationed.** Datadog's default categorical palette has six colours ([Datadog](https://docs.datadoghq.com/dashboards/guide/widget_colors/)), and its guidelines say colour is for relationships and readability, not style ([Datadog](https://docs.datadoghq.com/extend/integrations/create-an-integration-dashboard/)).
- **Sizing.** Stripe uses 180px chart height in overview cards and 320px for a featured chart, at most three charts per row, with the same height for loading, empty and error states ([Stripe](https://docs.stripe.com/stripe-apps/patterns/chart-layout)).
- **Stat tiles need context.** A lone number invites "compared to what?" ([Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf)). Stripe orders a tile as caption, bold value, sparkline. Datadog shows the change against a chosen comparison period ([Datadog](https://docs.datadoghq.com/dashboards/widgets/query_value/)). Plausible shows percentage change against the previous period ([Plausible](https://plausible.io/docs/compare-stats)).
- **Contrast in charts.** Marks need 3:1 against their neighbours and background, and text needs 4.5:1. A contrasting border around a lighter fill is acceptable ([Smashing, 2024](https://www.smashingmagazine.com/2024/02/accessibility-standards-empower-better-chart-visual-design/)).
- **Several greys.** Gridlines lightest, axis labels darker, title darkest ([Datawrapper](https://www.datawrapper.de/blog/colors-for-data-vis-style-guides)).
- **Few categories.** Three to five categorical colours work best and never more than about eight ([Wilke](https://clauswilke.com/dataviz/color-pitfalls.html)). Past seven, regroup or change the chart type ([Datawrapper](https://www.datawrapper.de/blog/colors)).
- **Added and removed lines.** Red against green is nearly indistinguishable for the most common colour-vision deficiencies; use blue with orange or red ([Wilke](https://clauswilke.com/dataviz/color-pitfalls.html)). The centre of a diverging scale should be light grey, not white ([Datawrapper](https://www.datawrapper.de/blog/colors)).
- **Numbers.** No unnecessary precision, abbreviate large values, always show units ([Datawrapper](https://www.datawrapper.de/blog/text-in-data-visualizations)).
- **Accessible alternatives.** Provide a data table and a plain-text summary, and never require hover to get the message ([USWDS](https://designsystem.digital.gov/components/data-visualizations/)). Recharts has a keyboard accessibility layer, on by default from version 3 ([Recharts](https://github.com/recharts/recharts/wiki/Recharts-and-accessibility)).
- **Layout.** Put the most important data top-left, move from overview to what needs attention to detail, and let larger panels mean more important ([Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf), [Grafana blog](https://grafana.com/blog/2024/07/03/getting-started-with-grafana-best-practices-to-design-your-first-dashboard/), [Datadog guidelines](https://github.com/DataDog/effective-dashboards/blob/main/guidelines.md)).
- **What terminal-style density teaches.** The Bloomberg Terminal presents data mostly as tables driven by keystrokes ([IEEE Spectrum](https://spectrum.ieee.org/bloomberg-terminal)). A secondary critique argues its difficulty persists as a status symbol ([UX Magazine](https://uxmag.com/articles/the-impossible-bloomberg-makeover)). Our reading: keep tables, keyboard reach and consistency; reject a steep learning curve and saturated colour on everything.

## 6. Navigation, keyboard and command palette

- **Sidebars that recede.** Vercel moved from horizontal tabs to a resizable, hideable sidebar ([Vercel changelog](https://vercel.com/changelog/new-dashboard-navigation-available)). Linear dimmed its sidebar so content leads ([Linear](https://linear.app/now/behind-the-latest-design-refresh)). PostHog's is collapsible with `[` ([PostHog](https://posthog.com/blog/redesigned-nav-menu.md)).
- **One palette for search and actions.** Superhuman's rules: one toggle shortcut, available everywhere, focus restored on close, every action is a command, fuzzy matching with aliases ([Superhuman](https://blog.superhuman.com/how-to-build-a-remarkable-command-palette/)). Retool merges search and actions and pins a top result ([Retool](https://retool.com/blog/designing-the-command-palette)).
- **Shortcut conventions.** `J`/`K` to move through lists, `G`-prefixed sequences for navigation, single keys for triage ([Linear](https://linear.app/docs/inbox), [PostHog](https://posthog.com/docs/cmd-k), [GitHub](https://docs.github.com/en/get-started/accessibility/keyboard-shortcuts)). Show shortcuts in tooltips and in the palette, provide a global reference, use the correct glyphs per operating system, never override browser navigation, and disable single keys inside inputs ([Knock](https://knock.app/blog/how-to-design-great-keyboard-shortcuts)).
- **Teach shortcuts in place.** Raycast's bottom action bar shows context on the left and actions with their shortcuts on the right ([Raycast](https://www.raycast.com/blog/a-fresh-look-and-feel)).
- **State lives in the URL.** Filters, tabs and panels persist in the URL ([Vercel guidelines](https://vercel.com/design/guidelines)). Sentry and GitHub keep saved views at stable URLs ([Sentry](https://docs.sentry.io/product/issues/issue-views/), [GitHub changelog](https://blog.github.com/changelog/2026-04-23-global-pull-requests-dashboard-moves-to-opt-out-public-preview/)).
- **No animation on keyboard actions.** They repeat hundreds of times a day ([Kowalski](https://emilkowal.ski/ui/great-animations)). Freiberg removed his own command-menu animation after daily use made it feel sluggish ([Freiberg](https://rauno.me/craft/interaction-design)).

## 7. Live updates, time and loading

- **Freshness is always visible.** Live dashboards need a freshness widget with sync status, last-updated time and manual refresh. On failure, keep the last good snapshot labelled with its time and retry quietly before showing any banner ([Rawal, Smashing, 2025](https://smashingmagazine.com/2025/09/ux-strategies-real-time-dashboards/)).
- **Changes are shown, then fade.** Value transitions of 200 to 400ms, list reorders under 300ms to preserve spatial memory, and not everything refreshed at once ([Rawal](https://smashingmagazine.com/2025/09/ux-strategies-real-time-dashboards/)). AG Grid's change flash is a working reference: about 500ms hold, then about one second of fade ([AG Grid](https://www.ag-grid.com/react-data-grid/flashing-cells/)).
- **Relative time, absolute on hover.** Vercel shows `2m` or `5h` with UTC and local time in a hover card, and a static date after seven days ([Geist](https://vercel.com/geist/relative-time-card)). Primer uses "just now" under a minute and warns against cramped micro formats ([Primer](https://primer.style/product/components/relative-time/guidelines)).
- **Local data needs no loading state.** In a local-first app, reads come from the local database ([Pawar, Smashing, 2026](https://smashingmagazine.com/2026/05/architecture-local-first-web-development/)).
- **Skeleton rules.** Nothing under one second; skeletons for full-view loads; a progress bar past ten seconds ([NN/g](https://www.nngroup.com/articles/skeleton-screens/)). Delay indicators by 150 to 300ms, keep them visible 300 to 500ms to avoid flicker, and make skeletons mirror the final layout ([Vercel guidelines](https://vercel.com/design/guidelines)).
- **No layout shift.** A good Cumulative Layout Shift score is 0.1 or less ([web.dev](https://web.dev/articles/cls)). Tabular numerals stop updating numbers from shifting ([Krehel](https://jakub.kr/writing/details-that-make-interfaces-feel-better)).
- **Empty states.** State the system status, explain what would appear, and offer a direct action ([NN/g](https://www.nngroup.com/articles/empty-state-interface-design/)). An empty list should not flash before data arrives ([Raycast](https://developers.raycast.com/basics/prepare-an-extension-for-store)).

## 8. Showing agent activity

There is no settled pattern yet: kanban, dashboard, inbox, task list and calendar are all in use, and inboxes overwhelm at volume ([Wroblewski, 2025](https://www.lukew.com/ff/2106/agent-management-interface-patterns)). What the sources agree on:

- **A fixed state vocabulary, readable at a glance.** Linear's agent guidelines require that thinking, waiting, executing and finished are distinguishable, and its session states include `pending`, `active`, `awaitingInput`, `error`, `complete` and `stale` ([Linear guidelines](https://linear.app/developers/aig), [Linear docs](https://linear.app/developers/agent-interaction)).
- **One line, expandable.** A heavily disclosed timeline was too much; a one-line summary that doubles as the progress indicator worked better ([Wroblewski, 2026](https://www.lukew.com/ff/2142/showing-the-work-of-agents-in-ui)). With many agents, pin glanceable progress views ([Wroblewski, 2026](https://www.lukew.com/ff/2165/many-agents-many-views)).
- **Do not infer "finished" from silence.** A status monitor should show Working, Your turn, Finished and Uncertain, derived from session events and not from process activity. It should observe, not operate ([Agent Island](https://dev.to/agentis/an-ai-coding-status-companion-should-observe-not-operate-3407)).
- **Permission waits outrank softer waits.** tmux-agent-sidebar gives each row a status glyph, wait reason, branch and elapsed time, and ranks permission waits first ([tmux-agent-sidebar](https://hiroppy.github.io/tmux-agent-sidebar/features/agent-pane/)). Conductor's sidebar flags when an agent needs permission, next to per-workspace pull request, CI and conflict status ([Conductor](https://conductor.build/changelog/0.44.0-new-sidebar-rebuilt-composer-codex-checkpoints)).
- **Audit as a timeline.** A chronological timeline with per-entry status ([Yocco, Smashing, 2026](https://smashingmagazine.com/2026/02/designing-agentic-ai-practical-ux-patterns/)).

For repo-pulse this is the least-charted area and the one where the product is most distinctive. It is also constrained by privacy: we show session metadata only, never content.

## 9. Colour and themes

### How mature systems structure colour

- **Steps are named by job, not by hue.** Radix uses a 12-step scale: 1–2 app and subtle backgrounds; 3–5 component backgrounds (normal, hover, pressed or selected); 6 subtle borders; 7 interactive borders; 8 strong borders and focus rings; 9 solid fill; 10 solid hover; 11 low-contrast text; 12 high-contrast text. Steps 11 and 12 are guaranteed readable on a step 2 background ([Radix scale](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)).
- **Functional tokens sit above base colours.** Primer has base, functional and component tiers, and base tokens are never used directly. Its neutral scale is inverted between light and dark so both themes share the same functional tokens ([Primer](https://primer.style/foundations/color/overview)).
- **Fewer inputs, generated scales.** Linear cut its theme variables from 98 to three (base, accent, contrast) and generates the rest in a perceptually uniform colour space ([Linear](https://linear.app/now/how-we-redesigned-the-linear-ui)). Stripe built its scales the same way so that any two shades five steps apart pass small-text contrast ([Stripe](https://stripe.com/blog/accessible-color-systems)).
- **Neutral greys suit apps.** Saturated greys can clash with coloured badges, especially as dark backgrounds ([Radix](https://www.radix-ui.com/colors/docs/palette-composition/composing-a-palette)). Linear moved its greys from cool blue to a warmer, less saturated tone ([Linear](https://linear.app/now/behind-the-latest-design-refresh)).
- **Accent colour is used sparingly.** Supabase's guidance is to use accent text colours rarely, to avoid visual overload ([Supabase](https://supabase.com/design-system/docs/color-usage)).

### Dark themes

- **Authored, not inverted.** Apple's guidance is that dark colours are not necessarily inversions, and elevated backgrounds are brighter so foreground layers advance ([HIG](https://developer.apple.com/design/human-interface-guidelines/dark-mode)).
- **Depth by lighter layers.** In Carbon's dark themes each layer is one step lighter than the one below. Its darkest theme background is `#161616`, not pure black ([Carbon](https://carbondesignsystem.com/elements/color/overview/)).
- **Borders in dark.** Krehel replaces dark-mode borders with a 1px translucent white ring ([Krehel](https://jakub.kr/writing/details-that-make-interfaces-feel-better)).

### Contrast targets

- **4.5:1 for text and 3:1 for interface elements** are the shared targets across Primer, Carbon, Apple and Material ([Primer](https://primer.style/foundations/color/accessibility), [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)). Apple suggests 7:1 as the goal for small custom text ([HIG](https://developer.apple.com/design/human-interface-guidelines/dark-mode)).
- **Focus rings** are a 2px border at 3:1 or better in Carbon ([Carbon](https://carbondesignsystem.com/elements/color/overview/)).

### Status roles

- **At least two of colour, shape and symbol, plus a label.** Carbon also notes that more than five or six indicators at once is overwhelming, and that a group takes the colour of its highest-attention member ([Carbon](https://carbondesignsystem.com/patterns/status-indicator-pattern/)).
- **Domain roles.** Primer adds open, closed and done to the usual success, attention and danger ([Primer](https://primer.style/foundations/color/overview)).
- **Distinct shapes.** Apple's example is a check in a circle versus an X in an octagon ([HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility)). Carbon adds: avoid the same shape in different colours ([Carbon](https://carbondesignsystem.com/patterns/status-indicator-pattern/)).

### Colour-blind-safe colour

- **Okabe–Ito** is the reference eight-colour palette: orange `#E69F00`, sky blue `#56B4E9`, bluish green `#009E73`, yellow `#F0E442`, blue `#0072B2`, vermilion `#D55E00`, reddish purple `#CC79A7` and black ([Wilke](https://clauswilke.com/dataviz/color-pitfalls.html)). Its authors recommend vermilion over pure red and say not to convey information in colour only ([Okabe and Ito](https://jfly.uni-koeln.de/color/)).
- **Paul Tol's schemes** offer several sets, including a "dark" set where each colour reaches 4.5:1 on white, which suits text, and a "light" set for filled cells ([Tol](https://sronpersonalpages.nl/~pault/)).
- **Which hues can be combined.** Green cannot be combined with orange or red, nor with a blue of the same lightness. Blue with orange or red is safe. Blue is the safest single hue ([Datawrapper](https://www.datawrapper.de/blog/colorblindness-part2)).
- **How GitHub does it.** Its colour-blind themes swap red and green for orange and blue ([GitHub changelog](https://blog.github.com/changelog/2021-09-29-colorblind-themes-beta/)). In the protanopia and deuteranopia theme, success moves from green to blue and danger from red to orange ([Primer primitives](https://unpkg.com/@primer/primitives/dist/css/functional/themes/light-colorblind.css)).
- **Lightness is a second cue.** WCAG 1.4.1 says colour must not be the only visual means, and a lightness difference of at least 3:1 between two colours counts as a second cue ([WCAG 1.4.1](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)).
- **Icons need contrast too.** A status icon without text needs 3:1; text beside an icon needs 4.5:1 ([WCAG 1.4.11](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), [Primer](https://primer.style/accessibility/design-guidance/color-considerations/)).
- **Light themes are the hard case.** At 4.5:1 on white every status colour is dark, so hues separate poorly. The research proposal is to hold glyphs to 3:1, where hues stay distinct, and put the label in the body text colour. This is a derivation by the researcher, not a published rule, and it is checked by our own contrast script in DIRECTION.md.

### Sequential scales for the commit heatmap

- **Single hue, monotonic lightness.** Monotonic lightness is what makes a sequential scale readable ([matplotlib](https://matplotlib.org/stable/users/explain/colors/colormaps.html)), and sequential scales generally cause no problems for colour-vision deficiency ([Wilke](https://clauswilke.com/dataviz/color-pitfalls.html)).
- **Five levels, neutral empty cell, reversed in dark.** GitHub's contribution graph has five levels. The empty cell is a neutral close to the surface colour, not the lightest green, and in dark mode the brightest cell is the most commits. The ramp is the same in its colour-blind themes ([Primer primitives](https://unpkg.com/@primer/primitives/dist/css/functional/themes/light-colorblind.css)).

### Dark-theme colour

- **Desaturate.** Saturated colours vibrate against dark surfaces ([Material](https://m2.material.io/design/color/dark-theme.html)).
- **Define a separate dark palette for charts.** Brightened dark blues and greens lose vibrancy and yellow turns brown ([Datawrapper](https://www.datawrapper.de/blog/colors-for-data-vis-style-guides)). Use dark grey, not black, as the chart background ([Datawrapper](https://www.datawrapper.de/blog/background-color-of-data-visualizations)).

## 10. Typography and fonts

### Sizes used by dense product interfaces

- **Carbon's productive set is anchored at 14px**, not 16: body 14/20, compact body 14/18, labels and code 12/16. The reasoning is that product interfaces need a more condensed treatment. It uses three weights ([Carbon type sets](https://carbondesignsystem.com/elements/typography/type-sets/), [Carbon typography](https://carbondesignsystem.com/elements/typography/overview/)).
- **Geist:** 14px is the most common size for labels and copy, 13px is secondary and 12px is tertiary in busy views. 13px monospace pairs with 14px text, and numbers use the tabular variant ([Geist](https://vercel.com/geist/typography)).
- **Radix Themes:** 12/16, 14/20, 16/24, 18/26, 20/28, 24/30, with letter spacing tightening as size grows ([Radix](https://www.radix-ui.com/themes/docs/theme/typography)).
- **Apple on macOS:** the default is 13pt and the minimum is 10pt. Avoid light weights ([HIG](https://developer.apple.com/design/human-interface-guidelines/typography)).
- **Primer:** body 14px, small and caption 12px, and a warning against using colour as the primary means of emphasis ([Primer](https://primer.style/foundations/typography)).
- **Hierarchy with two levels.** Linear uses a display cut for headings only ([Linear](https://linear.app/now/how-we-redesigned-the-linear-ui)).

### Open-licence candidates

Licences were confirmed on each font's own repository or site. All are SIL Open Font License 1.1.

| Font | Licence | Notes from the research |
|---|---|---|
| Inter | [OFL](https://github.com/rsms/inter) | Best documented feature set (tabular figures, slashed zero, disambiguation sets). Its own site calls it one of the world's most used typefaces, which is why it reads as generic ([Inter](https://rsms.me/inter/)). |
| Atkinson Hyperlegible Next and Mono | [OFL](https://github.com/googlefonts/atkinson-hyperlegible-next) | Built to differentiate look-alike characters; seven weights ([Braille Institute](https://www.brailleinstitute.org/freefont/)). |
| Source Sans 3 and Source Code Pro | [OFL](https://github.com/adobe-fonts/source-sans), [OFL](https://github.com/adobe-fonts/source-code-pro) | Designed for interface use. |
| IBM Plex Sans and Mono | [OFL](https://github.com/IBM/plex) | Designed for interfaces, with a width axis. Strongly associated with one company's identity. |
| Public Sans | [OFL](https://github.com/uswds/public-sans) | Tabular figures are a stated design goal. Not actively developed. |
| Mona Sans, Hubot Sans, Monaspace | [OFL](https://github.com/github/mona-sans), [OFL](https://github.com/githubnext/monaspace) | Open, but they are GitHub's identity. |
| Geist and Geist Mono | [OFL](https://github.com/vercel/geist-font) | Open, but they are Vercel's identity, and named as a trend swap in [section 12](#12-anti-patterns-and-over-corrections). |
| Instrument Sans | [OFL](https://github.com/Instrument/instrument-sans) | Tabular figures. No weight below 400. Also on the trend-swap list. |
| JetBrains Mono | [OFL](https://github.com/JetBrains/JetBrainsMono) | Tall lowercase for small sizes. Ligatures are on by default and must be turned off for data. |
| Commit Mono | [OFL](https://commitmono.com/) | Describes itself as anonymous and neutral. |

Which of these have tabular figures was not stated on most source pages, so it was checked directly against the font files; the result is recorded in DIRECTION.md.

### Loading fonts in a local-only app

- **Self-host as WOFF2**, subset where the licence allows ([web.dev](https://web.dev/articles/font-best-practices)).
- **No layout shift.** `font-display: swap` can shift layout and `optional` never does. For a swap without a shift, declare a fallback face with `size-adjust` and metric overrides ([web.dev](https://web.dev/articles/css-size-adjust)).
- **Data figures.** `font-variant-numeric: tabular-nums slashed-zero` ([MDN](https://developer.mozilla.org/en-US/docs/Web/CSS/font-variant-numeric)).
- **Content Security Policy.** `font-src` falls back to `default-src`, so self-hosted fonts need no extra allowance ([MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/font-src)).

## 11. Spacing, shape, elevation and motion

### Spacing and control sizes

- **A 4px sub-grid.** Radix's scale is 4, 8, 12, 16, 24, 32, 40, 48, 64 ([Radix](https://www.radix-ui.com/themes/docs/theme/spacing)); Carbon's begins 2, 4, 8, 12, 16, 24, 32 and adds that sections may be dense but the whole page should not be crowded ([Carbon](https://carbondesignsystem.com/elements/spacing/overview/)).
- **Control heights of 24, 28, 32 and 40px.** Primer's controls are 24, 28, 32, 40 and 48px ([Primer](https://primer.style/product/primitives/size/)); Carbon's buttons are 24, 32, 40 and 48px ([Carbon](https://carbondesignsystem.com/components/button/style/)); macOS controls default to 28pt with a 20pt minimum ([HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility)).
- **Hit targets.** At least 24px on desktop and 44px on touch, even when the visual is smaller ([Vercel guidelines](https://vercel.com/design/guidelines)). Material holds 48px and treats density as opt-in ([Material](https://m3.material.io/foundations/layout/grids-spacing/density)).
- **Density changes height and padding, not type.** Material's density steps each remove 4dp of height and leave text size alone, and menus and dialogs are not densified ([Material](https://m3.material.io/foundations/layout/grids-spacing/density)).

### Shape and elevation

- **Radii of 3 to 12px.** Primer uses 3, 6 and 12px ([Primer](https://primer.style/product/primitives/size/)). Geist uses 6 or 12px on page surfaces, 6px for tooltips and 12px for menus and dialogs ([Geist](https://vercel.com/geist/materials)). Material warns against large radii on dense components ([Material](https://m3.material.io/styles/shape/corner-radius-scale)).
- **Concentric nesting.** An inner radius is the outer radius minus the padding, and a child's radius is never larger than its parent's ([Material](https://m3.material.io/styles/shape/corner-radius-scale), [Vercel guidelines](https://vercel.com/design/guidelines)).
- **Tone or hairline first, shadow last.** Material says to use shadows only when required ([Material](https://m3.material.io/styles/elevation/overview)). Carbon gets depth from its grey layers ([Carbon](https://carbondesignsystem.com/elements/color/overview/)). Primer notes that softer backgrounds need borders for contrast ([Primer](https://primer.style/foundations/color/overview)).
- **Shadows belong to floating layers.** Radix reserves its larger shadows for popovers and dialogs ([Radix](https://www.radix-ui.com/themes/docs/theme/shadows)). Shadows should be translucent and layered ([Geist](https://vercel.com/geist/colors), [Vercel guidelines](https://vercel.com/design/guidelines)).

### Motion

- **Short, productive durations.** Carbon's tokens are 70, 110, 150, 240, 400 and 700ms, with a productive standard easing of `cubic-bezier(0.2, 0, 0.38, 0.9)`, entrance `(0, 0, 0.38, 0.9)` and exit `(0.2, 0, 1, 0.9)`. Its test: if motion is frequently noticed, remove it ([Carbon](https://carbondesignsystem.com/elements/motion/overview/)).
- **Under 300ms, ease-out.** Kowalski's rule for interface animation ([Kowalski](https://emilkowal.ski/ui/great-animations)).
- **Not on frequent interactions.** Apple advises against motion on frequent interactions and asks that people can cancel it ([HIG](https://developer.apple.com/design/human-interface-guidelines/motion)).
- **Implementation rules.** Honour `prefers-reduced-motion`, animate only `transform` and `opacity`, never `transition: all`, and keep animations interruptible ([Vercel guidelines](https://vercel.com/design/guidelines)). Under reduced motion, replace movement with fades ([HIG](https://developer.apple.com/design/human-interface-guidelines/accessibility)).

### Loading thresholds

- **Under one second, show nothing** ([Primer](https://primer.style/product/ui-patterns/loading/)). Material's threshold is 200ms ([Material](https://m3.material.io/components/progress-indicators/guidelines)).
- **Skeletons for first load of containers and data components**, never for toasts, menus or dialogs; spinners for user-triggered processing ([Carbon](https://carbondesignsystem.com/patterns/loading-pattern/)).
- **Skeletons match final dimensions** and respect reduced motion ([Geist](https://vercel.com/geist/skeleton)).

### Where the systems disagree

- **Touch targets against density.** Material holds 48px; desktop systems go to 24px. A pointer-and-keyboard tool can follow the desktop numbers with a 24px floor, and must widen targets at phone width.
- **How density is applied.** Radix scales type along with spacing; Material and Primer change padding and height only. Padding-only keeps text legible.
- **How surfaces are separated.** Material and Carbon favour tone shifts; Geist, Primer and Radix favour hairline borders with shadows on overlays.
- **Which contrast model.** Radix and Vercel prefer APCA; Primer treats WCAG as the only normative test. The practical answer is to verify with WCAG.

## 12. Anti-patterns and over-corrections

### The tells

| Area | The tell | Why it fails | Source |
|---|---|---|---|
| Colour | Indigo or violet accent, 135-degree gradients, blurred blobs, glows | Most over-represented template scheme; glows signal nothing about state | [gist](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb), [Fountain Institute](https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui) |
| Colour | Glassmorphism | A default effect in design tools, so it cannot be distinctive | [LogRocket](https://blog.logrocket.com/ux-design/linear-design) |
| Colour | Pure black with pure white text and a neon accent | Harsh, and a template of its own | [RAXXO](https://dev.to/raxxostudios/dark-mode-design-that-doesnt-look-ai-2cn3) |
| Colour | A different accent per block, coloured card edges | When everything is emphasised, nothing is | [Fountain Institute](https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui) |
| Layout | Identical rounded cards with one soft shadow; cards in cards | Less scannable than lists, poor for comparison, low density | [Anthropic skill](https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md), [NN/g](https://www.nngroup.com/articles/cards-component/) |
| Layout | A row of stat cards: big number, small label, tinted icon | A measure without a target or history says little | [Krebs](https://www.adriankrebs.ch/blog/design-slop/), [Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf) |
| Layout | Centred hero composition inside an app | An app is a structured view, not a landing page | [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui) |
| Layout | Sparse padding and long scrolling | Seeing everything at once is the point of a dashboard | [Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf) |
| Type | Low-contrast grey text | Harder to read, less discoverable, can look disabled | [NN/g](https://www.nngroup.com/articles/low-contrast/), [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) |
| Type | Tracked-out all-caps eyebrow labels; title case everywhere | Decoration that repeats what the heading already says | [Anthropic skill](https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md) |
| Icons | Emoji as icons | Screen readers announce the character name, not the intent | [Pope Tech](https://blog.pope.tech/2026/04/01/making-emojis-and-icons-screen-reader-accessible/) |
| Icons | An icon on everything | Very few icons are universally understood; they need labels | [NN/g](https://www.nngroup.com/articles/icon-usability/) |
| Charts | Donuts, gradient or 3D fills, a different chart type per panel | Decoration and variety for its own sake slow reading | [Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf), [NN/g](https://www.nngroup.com/articles/clutter-charts/) |
| Motion | Fade-and-slide-up entrances, hover transitions on every card | The generic default; adds delay to repeated actions | [Anthropic skill](https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md), [Kowalski](https://emilkowal.ski/ui/you-dont-need-animations) |
| Motion | Spinners everywhere, content that jumps | Layout shift and flicker | [NN/g](https://www.nngroup.com/articles/skeleton-screens/), [web.dev](https://web.dev/articles/cls) |
| Motion | Pulsing "live" badges on normal states | Animation should mark work in flight, not a steady state | [gist](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb) |
| Copy | Hype verbs, slogans, hints that repeat the button | Says nothing the interface does not already say | [gist](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb) |
| Copy | Blank or vague empty states | No status, no explanation, no next step | [NN/g](https://www.nngroup.com/articles/empty-state-interface-design/) |
| Defaults | Untouched Tailwind and shadcn tokens | The default look is the detected pattern | [Krebs](https://www.adriankrebs.ch/blog/design-slop/), [West](https://dev.to/alanwest/how-to-fix-the-ai-generated-look-in-your-frontend-1ahh) |

### Over-corrections that are templates too

Escaping the first template by adopting a second one is the most likely failure for this project, so these matter as much as the list above.

- **Three named defaults in Anthropic's own skill file:** cream background with a serif display face and terracotta accent; near-black with a single acid-green or vermilion accent; broadsheet layout with hairlines and zero radius. Its remedy: "Spend your boldness in one place." ([Anthropic skill](https://raw.githubusercontent.com/anthropics/skills/main/skills/frontend-design/SKILL.md))
- **The Linear template:** dark by default with faint cyan or violet, one monospace accent word, a decorative Cmd-K pill, dot grids and grain ([Brainy](https://brainy.ink/paper/why-every-saas-looks-the-same-2026), [LogRocket](https://blog.logrocket.com/ux-design/linear-design)).
- **Fake-technical furniture:** monospace uppercase eyebrows, "01 / 02 / 03" markers, arrows on links, monospace for small data labels ([gist](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb)).
- **Monospace everything:** tiring for running text; tabular numerals on a proportional face usually suffice ([WhatFontIs](https://www.whatfontis.com/blog/why-monospaced-fonts-are-everywhere-in-2026/)).
- **Trend font swaps:** Space Grotesk, Instrument Serif, Geist, an italic serif accent word ([Krebs](https://www.adriankrebs.ch/blog/design-slop/), [Anthropic cookbook](https://platform.claude.com/cookbook/coding-prompting-for-frontend-aesthetics)).
- **Neobrutalism:** contrast failures, unclear affordances and weak hierarchy ([NN/g](https://www.nngroup.com/articles/neobrutalism/)).
- **Variety as a fix:** one popular ban list recommends bento grids and deliberately varied radii, which conflicts with Few's warning against meaningless variety ([ban list](https://github.com/Laith0003/ux-skill/wiki/Anti-AI-slop-ban-list), [Few](https://www.perceptualedge.com/articles/Whitepapers/Common_Pitfalls.pdf)).

The checkable "never do" list built from this section is in [DIRECTION.md](DIRECTION.md).

## 13. What could not be verified

Nothing in this section is used to justify a decision.

- **Pixel-level details of other products.** Row heights, hover and selected styling for Linear, GitHub, Graphite, Vercel and Sentry are not documented in text, and screenshots were not inspected. The only published row heights found are Carbon's and Supabase's.
- **Bloomberg's own UX writing** returned an error. Its points about concealing complexity and colour-vision schemes appear only in search snippets.
- **Datadog's design system site** rendered empty, so nothing is cited from it.
- **Tufte's data-ink wording** was read only through summaries; his sparkline chapter was read directly.
- **The cause of the purple default** is a widely repeated hypothesis. No study was found.
- **Highlight-then-fade durations** come from AG Grid's CSS timings, not from a design essay.
- **Calm-design sources** are opinion pieces; none offers measured evidence about badges or unread counts.
- **The `?` key for the shortcut overlay** is our convention. Knock recommends a global shortcut reference but does not name a key.
- **Sentence case** has a dissenting source: Vercel's guidelines use title case for headings and buttons as a house preference.
- **Linear's status and priority icon shapes**, and several Linear shortcuts, could not be read (the documentation pages returned errors).
- **Showcase sites** (Godly, Awwwards, Dribbble) were not read; the only showcase evidence is SaaSFrame's inbox page.
- **Undated pages:** Vercel's guidelines, Kowalski's and Krehel's essays show no publication date.
- **Geist's numeric values.** Its pages publish roles and reasoning but no hex, spacing, motion or shadow values.
- **Material's values** were read from its token source and through a reader proxy, because its site renders only with scripts.
- **How GitHub's colour-blind themes were designed.** Only the resulting token values were read.
- **The Okabe–Ito hex values** come from Wilke's table; the original page shows the palette as an image.
- **The proposed status colours** in the research were the researcher's own derivation, tested with an approximate colour-vision simulation. They are treated as a starting point and re-checked in DIRECTION.md.
- **Legibility of each candidate font at 12 to 13px** needs testing on screen, which the mockups do.
- **An explicit rule against pure black or pure white** was not found in Apple's guidance. It rests on Carbon's `#161616`, Material's `#121212` and practitioner writing.
