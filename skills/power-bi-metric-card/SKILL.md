---
name: power-bi-metric-card
description: Builds metric cards (title, big value, green or red change line, small line chart, period buttons) in a Power BI report using only native visuals, in three sizes, with colors and fonts taken from the report's own theme. Use it whenever someone wants a KPI card, metric tile, investing card, stat tile or a row of cards on a PBIP/PBIR report page, wants "the same card" for another metric, or wants existing cards from this skill restyled after a theme change.
---

# Power BI metric card

`scripts/build_cards.js` writes the cards from a JSON spec. Use the script instead of writing visual files by hand: it carries fixes for formatting that Power BI ignores without any error.

## Sizes

| Size | Pixels | What it carries |
|---|---|---|
| `large` | 880 x 480 | Everything inside the card. One per page if it has period buttons. |
| `small` | 400 x 280 | Everything inside the card. One per page if it has period buttons. |
| `tile` | 256 x 144 | Title, value, change line, chart. Period buttons, dates, line key and footer appear once for the page. Use for several metrics. |

Each large or small card has its own period buttons, and buttons on a page filter every visual on it. That is why only one fits per page. Without `period`, several can share a page.

## Commands

`<skill>` below is this skill's own folder. Give the scripts their full path, because the working folder is usually the user's project. Quote paths that contain spaces.

## Setup for a new model

Do this the first time the skill meets a model. Skip it when a working spec for the same model exists.

1. **List what the model has:** `node "<skill>/scripts/list_model.js" "<Report or SemanticModel folder>"`. For a published model, list the measures with a semantic model tool.
2. **Match measures to the card** and show the user this table, filled in:

   | Card part | Needed? | Measure or column |
   |---|---|---|
   | Big value (`value`) | yes | |
   | Change line, finished text (`subtitle`) | recommended | |
   | Number behind the color (`sign`) | with a change line | |
   | Is lower better? (`lowerIsBetter`) | for costs, complaints and so on | |
   | Line and dotted line (`line`, `baseline`) | optional | |
   | Date column (`date`) | with a line | |
   | Period table and its values (`period`) | optional | |
   | First and last date (`dates`) | optional | |
   | Footer text (`footer`) | optional; ask about source or disclaimer | |

   Names can mislead. Read the DAX of each match, and ask when two measures could fit.
3. **Fill the gaps.** For each missing measure, propose DAX from `references/measure-templates.md`, or offer to leave that part out. Decide first whether the metric is a flow or a balance; the templates explain why. Never add a measure without approval, and never work a value out in the spec or the report.
4. **Read the real period values** from the model with a query or from its source. They must match `period.values` exactly.
5. **Check the numbers** for every period against the source before building a card.
6. **Keep the spec** next to the report, so the next card starts from it.

## Steps

1. **Check the measures.** The cards only display measures; they never calculate. Each metric needs its own value measure, and a change-line measure that returns finished text with a sign and arrow, such as "▲ +$12,000 (+8.0%) vs last year". If one is missing, go through the setup above.
2. **Make sure the report is closed in Power BI Desktop.** Desktop overwrites file edits when it saves. Ask the user to save and close it.
3. **Write the spec.** Start from `references/example-spec.json`. `report` is relative to the spec file. References look like `Table[Name]`. For `period.default`, pick the period the user named; otherwise the one the report's other pages use, or one long enough to show a trend. Say which one you picked.
4. **Preview the colors:** `node "<skill>/scripts/build_cards.js" "<spec.json>" --dry-run`. It checks every name against the model and prints the colors chosen and their contrast. Read the warnings: an unknown option is ignored, and parts left out are listed.
5. **Build:** the same command without `--dry-run`. It adds a new page and never changes existing pages unless told to. The report will now open on the new page, so tell the user.
6. **Validate:** `powerbi-report-author validate "<Report folder>"`. Validation passes on cards that look wrong, so the picture in step 8 is the real check.
7. **Open the report and find its window.** Run `powerbi-desktop open "<file.pbip>"`, then `powerbi-desktop status`. Pick the instance whose `currentFilePath` is exactly this report, and pass its `pid` as `--pid` to every `reload` and `screenshot`. Do not rely on the pid that `open` prints: with two reports open it can belong to the other one, even one with the same name. If no path matches yet, wait and run `status` again. Never reload or close a window you did not open.
8. **Load the data, then look.** A report that was just downloaded or never saved with data opens empty. Refresh it with a semantic model tool connected to that same window, or ask the user to press Refresh. Window titles can be identical, so match the connection by process: the parent of its `msmdsrv.exe` is the `pid` from step 7. If you cannot tell them apart, ask the user to refresh. Then run `powerbi-desktop screenshot <page id> --pid <pid> --output "<file.png>"`. The page id is in `status`. A screenshot can be taken before the visuals have finished loading, so if something is empty, wait a few seconds and take it again before treating it as a fault. Look for cut-off text, especially in the change line.
9. **Look at the other periods too**, at least the one with the longest text and the longest one, which may have nothing to compare with. Without clicking: change `period.default` in the spec, build with `--rebuild`, reload with `--pid`, wait, and take the screenshot. Then put the default back, rebuild and reload. Say that the buttons themselves were not clicked.

`powerbi-report-author` and `powerbi-desktop` are optional npm packages (`@microsoft/powerbi-report-authoring-cli` and `@microsoft/powerbi-desktop-bridge-cli`). If one is missing, say which check was skipped, and ask the user to open the report and look.

## Spec options

- `accent`: line and button color. Leave out for the theme's first data color, use `0` to `7` for another one, or `"positive"` for the theme's green.
- `period`, `dates`, `footer`: optional. A part that is missing is left out, and large and small cards get shorter to match.
- `subtitle`, `sign`, `line`, `baseline`: optional. `sign` is the measure whose sign picks green or red.
- `lowerIsBetter: true`: a rise is red and a fall is green, for costs and similar. It applies to `sign` and `valueSign`.
- `lineStep`, `baselineStep`: draw as steps. The baseline is stepped unless set to `false`.
- `valueFormat`, `valueSign`: a format code for the big value, such as `▲ +$#,0;▼ -$#,0`, and the measure whose sign colors it.
- `note`: fixed gray text in place of `subtitle`.
- `lineColor: "muted"`, `lineStyle: "dotted"`: draw the main line like a baseline.
- `band: true`: shade the gap between `line` and `baseline`.
- `bars`: for tiles, in place of a line. A list of `{ value, label, color }` that share one scale; `color` is `"muted"` or left out. `barFormat` sets the label format and `barLabelWidth` the room for the names (84). Needs `period.column` in the spec. A bar whose measure is blank disappears while its name stays, for example last year when ALL is selected.
- `lineKey`: one sentence explaining the lines, needed when tiles' lines mean different things.
- `tileWidth`: 256 by default, 296 when the theme font is not Segoe UI. Four fit across either way.
- `x`, `y` on a card: exact position. Otherwise tiles flow left to right.
- `addToExistingPage: true`: add tiles to a page that already exists. Set `x` and `y`, because the script checks for overlap only between its own cards. Period buttons, dates and footer are left out unless `controls: true`.

## Theme

Every color and font comes from the report's theme, including a custom theme over the base theme. Do not hard-code brand colors in the spec; change the theme instead.

- Data colors are linked to the theme. Background, text and font are copied from it, because Power BI has no working link for them.
- So **after a theme change, run the script again with `--rebuild`** and the same spec. It replaces a page only if this skill made every visual on it.
- Colors are darkened or lightened only as far as needed to stay readable. If the theme has no readable green or red, the text color is used and the arrow and sign carry the meaning.

## Formatting traps the script handles

Keep these in mind if you adjust a card by hand:

- Theme color slots 0 and 1 are always white and black. Slots 2 to 9 are the first eight data colors. Higher slots silently turn into the text color.
- Turning a shape's fill off gives a bright blue shape. Set a fill color, or 100% transparency.
- The selected button's style is `selection:selected`, not `selected`.
- Buttons need `maxTiles` as well as `columnCount`, and the theme adds padding that cuts off small labels.
- Lines are smoothed by default, which invents values between days.
- A custom format on a number is ignored unless display units are set to custom (`-1`).
- An error band needs its range on a per-data-point selector. Set on the series only, nothing is drawn and no error appears.
- A bar chart gives a single category about a quarter of its height unless `preferredCategoryWidth` is set.
- The month code is `MMM`; `mmm` prints zeros.
- Shape text ignores the theme font unless it is set.
