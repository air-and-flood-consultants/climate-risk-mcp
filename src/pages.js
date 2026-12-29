// Public pages for the Climate Risk Screener. Review the wording before publishing.
import { LINKS } from "./config.js";
import { HAZARDS, noMoneyText } from "./hazards.js";
import { METHOD } from "./screen.js";
import { page, privacyPage, termsPage, supportPage } from "./pages-core.js";

const P = "Climate Risk Screener";
const META = "Screen a portfolio of assets anywhere in the world for physical climate risk in ChatGPT or Claude: flooding, cyclones, wildfire, heat, drought and sea level rise, today and to 2100, with expected damage, downtime and value at risk. Free screening by Air & Flood Consultants.";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const hazardRows = HAZARDS.map((h) => `<tr><td><strong>${esc(h.label)}</strong><br><small>${h.type}</small></td><td>${esc(h.measure)}</td><td><ol>${h.bands.map((b) => `<li>${esc(b)}</li>`).join("")}</ol></td><td><small>${esc(noMoneyText(h))}</small></td><td><small>${esc(h.source)}</small></td></tr>`).join("");

export const PAGES = {
  landing: page("Physical climate risk screening for asset portfolios", P, META, `<h1>Climate Risk Screener for ChatGPT and Claude</h1>
<p>Give ChatGPT or Claude a list of assets, or upload a CSV or Excel file into the result card, and this plugin screens each one for
physical climate risk, the screening that sits behind TCFD and ISSB (IFRS S2) climate disclosures:</p>
<ul>
<li><strong>Acute hazards:</strong> river flooding, coastal flooding, tropical cyclones, wildfire and extreme heat</li>
<li><strong>Chronic hazards:</strong> temperature rise, changing rainfall, drying and drought, and sea level rise</li>
<li><strong>Today, 2030, 2050 and 2100</strong> under SSP1-2.6, SSP2-4.5 and SSP5-8.5 (CMIP6), or RCP2.6, RCP4.5 and RCP8.5 (CMIP5)</li>
<li><strong>Impacts:</strong> expected annual damage as a share of value, downtime days, days affected, working days lost to heat, and value at risk to 2050 and 2100</li>
</ul>
<p>Every hazard is scored from 1 (Very low) to 5 (Very high) from named, open scientific datasets, and damage and disruption come
from published curves for the asset type (for wildfire damage, one loss rate that AFC assumes). You get a world map, a
sortable table, each asset's detail, and CSV, Excel and PDF downloads. <a href="/method">Read the method</a>.</p>
<h2>Use it in Claude</h2>
<p>In Claude, look for <strong>Climate Risk Screener</strong> in the connector directory (Settings, Connectors, Browse connectors), or add it yourself as a custom connector (Settings, Connectors, Add custom connector) with this address and no authentication: <code>https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp</code>. Then ask your question in a chat and the result card opens in the conversation.</p>
<p class="box">It's an indicative screening, not a site-specific assessment. For a flood risk assessment or climate risk advice on
a particular site, <a href="${LINKS.quote}">ask Air &amp; Flood Consultants for a quote</a>.</p>`),
  method: page("Method and data sources", P, META, `<h1>Method and data sources</h1>
<p>${esc(METHOD.scale)}</p>
<p>${esc(METHOD.scenarios)}</p>
<h2>Impacts and value at risk</h2>
<p>${esc(METHOD.impacts)}</p>
<p>${esc(METHOD.var)}</p>
<style>table{border-collapse:collapse;width:100%;font-size:.9rem}td,th{border-top:1px solid #ccd;padding:6px;vertical-align:top;text-align:left}ol{margin:0;padding-left:18px}</style>
<table><tr><th>Hazard</th><th>What is measured</th><th>Bands 1 (Very low) to 5 (Very high)</th><th>Impact</th><th>Source</th></tr>${hazardRows}</table>
<h2>Data and licences</h2>
<ul>
<li>WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020), 1 km river and coastal inundation at return periods of 2 to 1000 years, CC BY 4.0.</li>
<li>FLOPROS flood protection standards (Scussolini et al. 2016), CC BY 3.0.</li>
<li>World Bank Climate Change Knowledge Portal, CMIP6 downscaled 0.25 degree ensemble medians, CC BY 4.0.</li>
<li>IPCC AR6 Interactive Atlas dataset, CMIP5 part (Iturbide et al. 2022), RCP2.6, RCP4.5 and RCP8.5, CC BY 4.0.</li>
<li>NOAA NCEI International Best Track Archive for Climate Stewardship (IBTrACS) v04r01, public domain.</li>
<li>STORM tropical cyclone wind speed return periods, present and future (Bloemendaal et al. 2020, 2022), CC0.</li>
<li>Global Fire Emissions Database GFED5 burned area (Chen et al. 2023), CC BY 4.0.</li>
<li>IPCC AR6 sea level projections, via the NASA Sea Level Projection Tool and World Bank CCKP, CC BY 4.0: Fox-Kemper et al. (2021), IPCC AR6 WG1 Chapter 9, doi:10.1017/9781009157896.011; Garner et al. (2021), IPCC AR6 Sea Level Projections, version 20210809, doi:10.5281/zenodo.5914709; Kopp et al. (2023), the FACTS model, doi:10.5194/gmd-16-7461-2023. We thank the projection authors for developing and making the sea-level rise projections available, multiple funding agencies for supporting the development of the projections, and the NASA Sea Level Change Team for developing and hosting the IPCC AR6 Sea Level Projection Tool.</li>
<li>JRC global flood depth-damage functions (Huizinga, de Moel and Szewczyk 2017), European Commission, reused under CC BY 4.0 and rescaled by AFC.</li>
<li>FEMA Hazus Flood (2.1) and Hurricane (4.2.3) technical manuals: restoration times, recovery times and recapture factors (none for data centres: an AFC judgement).</li>
<li>Emanuel (2011) and Eberenz, Lüthi and Bresch (2021) tropical cyclone impact functions, CC BY 4.0.</li>
<li>Foster et al. (2021) physical work capacity function, CC BY 4.0.</li>
<li>OpenStreetMap Nominatim for address search (ODbL); Natural Earth country boundaries (public domain).</li>
</ul>
<h2>Why it is built this way</h2>
<p>The five-band scale, the use of the highest hazard as the overall score, the split into acute and chronic hazards and the
scenario set (today, 2030, 2050 and 2100 under low, intermediate and very high emissions) follow the TCFD recommendations (2017, 2021 guidance),
IFRS S2 (2023) and published physical risk methodologies from listed property companies, banks, central banks and data
providers, which mostly report Low to High bands, a low, a middle and a high emissions pathway, and the share of assets or value
at High or above. Expected annual damage as a share of value, and the present value of losses to a horizon, follow how
commercial physical risk providers report damage and value at risk.</p>
<p>Temperature rise is shown as an indicator and left out of the overall score. This is AFC's choice (December 2026), not
taken from a published method: mean warming is a regional signal, and by 2100 under SSP5-8.5 it put all 12 sites of the
sample portfolio in its top band.</p>
<p>Sea level rise is also shown and left out. Its score reads the same coastal flood map as coastal flooding, often one band
higher, so counting both scored the same water twice. This too is AFC's choice (December 2026), not taken from a published
method.</p>
<h2>Limits</h2>
<ul>${METHOD.limits.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`),
  privacy: privacyPage(P, META,
    "Assets given only as an address are looked up on OpenStreetMap's <a href=\"https://nominatim.org\">Nominatim</a> service to find their location (at most 25 per screening). Assets with coordinates aren't sent anywhere: all hazard scores are worked out on our own server from data files we hold."),
  terms: termsPage(P, META,
    "An indicative screening of physical climate hazards at single points, from global datasets with resolutions of about 1 km (flooding) to 25 km (climate indicators).",
    "Results use WRI Aqueduct Floods (CC BY 4.0), FLOPROS (CC BY 3.0), World Bank Climate Change Knowledge Portal CMIP6 data (CC BY 4.0), the IPCC AR6 Atlas CMIP5 dataset (CC BY 4.0), NOAA IBTrACS (public domain), STORM (CC0), GFED5 burned area (CC BY 4.0), NASA / IPCC AR6 regional sea level projections (CC BY 4.0), JRC depth-damage functions (CC BY 4.0), FEMA Hazus manuals, OpenStreetMap data under the Open Database Licence and Natural Earth boundaries (public domain). Damage, disruption and value at risk figures are indicative and are not a loss estimate, valuation or investment advice."),
  support: supportPage(P, META, `<p><strong>What file can I upload?</strong><br>
A CSV or Excel (.xlsx) file with one asset per row and a header row. Columns named like <em>name</em>, <em>address</em>,
<em>city</em>, <em>state</em>, <em>country</em>, <em>latitude</em> and <em>longitude</em> are recognised; <em>type</em> (for the damage curves),
<em>value</em> and <em>revenue</em> (to put damage and disruption in money) and an ID are optional. <a href="/template.csv">Download a template</a>. Up to 250 assets at a time.</p>
<p><strong>What should the value include?</strong><br>
Money damage is a share of the whole value you give. The closest match to the flood and wind curves is buildings with their equipment and contents, without land. If you hold another kind of value, such as a market value, you can use it: just read the result with that in mind, and use the same kind for every asset.</p>
<p><strong>Why wasn't an asset located?</strong><br>
Only the first 25 addresses without coordinates are searched in one screening, and a result coarser than a town is refused.
A place name that fits two places about equally well (Cambridge, Springfield) is not guessed: add the country or state.
Add latitude and longitude for the rest.</p>
<p><strong>Is this a TCFD or ISSB report?</strong><br>
No. It's a screening that helps you see which assets to look at first. Disclosures need your own scenario analysis,
governance and judgement. <a href="/method">Read the method</a>.</p>
<p><strong>Can you assess a particular site properly?</strong><br>
Yes. <a href="${LINKS.quote}">Ask Air &amp; Flood Consultants for a quote</a>.</p>`),
};
