# Contributing

Thank you for looking. This screener is open so that people who know climate data, catastrophe modelling, building
damage or disclosure practice can check it and make it better. Every kind of help is welcome: a wrong number spotted, a
better open dataset, a validation against real losses, a new hazard, clearer wording, or code.

## Before you start

- **Questions, wrong results and method challenges:** open an [issue](https://github.com/air-and-flood-consultants/climate-risk-mcp/issues/new/choose).
  For a result that looks wrong, give the coordinates, the view (for example 2050, SSP5-8.5) and what you expected,
  with a source if you have one.
- **Larger changes** (a new dataset, a new hazard, a change to bands or curves): open an issue first so we can agree the
  approach before you spend time on it.
- **Security problems:** see [SECURITY.md](SECURITY.md), not a public issue.

## Rules for data and method changes

The screener is only as credible as its sources, so a change to data or method needs:

1. **A source.** A peer-reviewed paper, an official dataset or a recognised technical manual, cited in
   `docs/METHODOLOGY.md`.
2. **A licence that allows reuse** in a free public tool run by a company, and redistribution of derived tiles
   (CC BY, CC0, public domain or similar). No share-alike licences for the tiles (ODbL, CC BY-SA), no keys or
   accounts needed at screening time, no non-commercial terms. Add the attribution to `DATA-LICENCES.md`, `NOTICE`
   and `ATTRIBUTION` in `src/config.js`.
3. **Before-and-after results** for the sample portfolio (`samples/sample-portfolio.csv`): which scores and impacts
   move, and why that is closer to reality.
4. **Updated tests.** `test/unit.mjs` pins scores; change the pins only with the reasoning in the pull request. New
   tests go in a file of their own under `test/unit/` (see `test/unit/check.mjs`), which `test/unit.mjs` runs.
5. **Updated docs.** Run `npm run docs` so the generated tables in `docs/METHODOLOGY.md` match the code.

## Working on the code

```bash
git clone https://github.com/air-and-flood-consultants/climate-risk-mcp.git
cd climate-risk-mcp
npm install
npm run tiles:test
npm run test:unit
npm run test:stdio
```

`npm run dev:slim` starts a local Worker on port 8806 with the tiles the tests need; `npm run test:e2e` then drives it
with the official MCP client. `preview/chat-preview.html` (served at `/dev/chat-preview.html` by `dev:slim`) stands in
for ChatGPT so you can try the result card.

Where things live:

| File | What it does |
| --- | --- |
| `src/config.js` | Scenarios, horizons, bands, limits, links, attribution |
| `src/hazards.js` | The nine hazards: measures, bands, sources, scoring |
| `src/impacts.js` | Damage, downtime and heat curves; present value |
| `src/screen.js` | Screening a portfolio, value at risk, the portfolio summary, the method text |
| `src/sums.js` | Reading a value or revenue given as text; shared by the server and the card |
| `src/text.js` | The Markdown report for clients without the card |
| `src/exports.js`, `src/report.js`, `src/charts.js` | CSV and Excel; the PDF; charts shared by the card and the PDF |
| `src/grids.js` | Reading the hazard tiles |
| `src/tool.js`, `src/mcp-core.js` | The MCP tool and server (HTTP and stdio) |
| `src/app.html` | The result card (built into `src/app.generated.js` by `npm run build:widget`) |
| `bin/climate-risk-mcp.mjs`, `src/node-env.mjs` | The local stdio build |
| `scripts/grids/*.py` | Builders for the hazard tiles from the source datasets |

Style: plain JavaScript modules, no build step beyond the card, no new runtime dependencies without a good reason.
Write user-facing text in plain British English.

## Pull requests

- One topic a pull request, with a short description of what changes for users and why.
- `npm run test:unit`, `npm run test:stdio` and `node scripts/docs.mjs --check` pass.
- For data changes, the before-and-after table described above.
- **An entry in `CHANGELOG.md`** under "Changes since", its heading ending with its id in brackets (`c123`, or `#123`
  for a pull request from outside), and **one line in `src/changes.js`** with the same id.

By contributing you agree that your contribution is licensed under the Apache License 2.0, as section 5 of the
licence sets out.

## How this repository relates to the hosted service

This repository is the source of the hosted endpoint and of the Climate Risk Screener app for ChatGPT, run by Air &
Flood Consultants. Accepted changes are released to the hosted endpoint after review and testing. Changes to what
ChatGPT sees (the tool definition and the card) also go through OpenAI's app review, so they may take longer.
