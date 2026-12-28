# Power BI metric cards, built by Claude

A skill for Claude Code that builds metric cards in a Power BI report: a title, a big value, a green or red change line, a small line chart and period buttons.

It uses **only native Power BI visuals**, so there is no custom visual to install and anyone who knows Power BI can maintain the result.

![Four tiles: sales, costs, sales vs target, and costs as a percentage of sales](images/tiles.png)

![A large costs card with period buttons](images/large-card.png)

## What it does

- Builds cards in three sizes: large, small, and tiles that sit side by side
- Takes colors and fonts from your report's theme
- Shows values from your model's measures and never calculates anything in the report
- Helps with a new model: lists what is there, matches it to the card, and proposes DAX for what is missing
- Can show rising costs in red and falling costs in green

## What you need

- [Claude Code](https://claude.com/claude-code)
- [Node.js](https://nodejs.org) 20 or later
- Power BI Desktop
- A report saved as a **Power BI project (.pbip)** with the report in **PBIR** format

Two free Microsoft command-line tools are optional but recommended. The first checks the report files. The second lets Claude open the report and take a screenshot to check its own work.

```
npm install -g @microsoft/powerbi-report-authoring-cli
npm install -g @microsoft/powerbi-desktop-bridge-cli
```

## Install

Copy the folder `skills/power-bi-metric-card` into one of these places:

- `.claude/skills/` in your project, to use it there
- `.claude/skills/` in your user folder, to use it everywhere

Then start a new Claude Code session.

## Try it on the demo

The `demo` folder has a small sales report with made-up data. The data is stored inside the model, so there are no file paths to change.

1. Open `demo/Sales demo.pbip` in Power BI Desktop and click **Refresh** to load the data. **Save**, so the data is still there next time.
2. Look at the three pages, then close Desktop. Claude edits the report's files, and Desktop would overwrite the changes.
3. Start Claude Code in this folder, with the skill installed, and ask:

> Use the metric card skill on the report in the demo folder. Add a large Sales card on its own page, with the change vs last year and a line chart of sales against target.

4. Open the report again. It opens on the new page. If the cards are empty, click **Refresh**.

`demo/expected-answers.csv` has the right numbers for every period, worked out separately from the DAX. The three `.json` files are the settings that built the demo pages.

## Use it on your own report

Work on a copy the first time. Close the report in Power BI Desktop, then ask something like:

> Use the metric card skill on my report. I want tiles for revenue, costs and margin. Check what my model already has first.

Claude shows you which measures it would use and asks before it adds any. The skill adds new pages and leaves existing ones alone unless you ask it to change them. The report then opens on the newest page; to change that, select another page in Desktop and save.

**Always check the numbers and look at the page yourself.** A report can pass every automatic check and still look wrong.

## Good to know

- If you have several reports open in Power BI Desktop, save your work in all of them first. Claude is told to check which window it is using.
- A large or small card with period buttons needs its own page, because the buttons filter everything on the page. Use tiles to show several metrics together.
- After you change the theme, ask Claude to rebuild the cards.
- Two running-total lines almost overlap over long periods. If the gap matters most, show the gap as the big value.
- A comparison bar disappears when there is no earlier period to compare with.

## What has been tested

- **Tested:** two different models, both with made-up data, on Windows. Every value in the demo was compared with the answer key, and the prompt above was run in a new Claude Code session.
- **Not tested yet:** the DAX templates for balances such as stock levels, and reports connected to a published model.

Found a problem? Please open an issue and say which card size and theme you used. Don't include confidential data.

## License

MIT, see [LICENSE](LICENSE). The demo data is synthetic. This project is not affiliated with Microsoft or Anthropic.
