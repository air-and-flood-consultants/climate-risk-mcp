// Page shell and the privacy / terms / support templates (from the AQFA checker, adapted for asset lists).
// OpenAI needs HTTPS URLs for privacy, terms and support before review.
// Review the wording before publishing. It's a template, not legal advice.
import { CONTACT_EMAIL, LINKS, SITE, ATTRIBUTION, APP } from "./config.js";

const UPDATED = "4 December 2026";
const LOGO =
  '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="20" fill="#ABC9DE"/><g fill="none" stroke="#CC885A" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><path d="M30 55V38L50 24L70 38V55"/><path d="M28 70q5.5-8 11 0t11 0t11 0t11 0"/></g><circle cx="50" cy="40" r="3" fill="#CC885A"/></svg>';

export function page(title, product, metaDescription, body) {
  return `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | ${product} by Air & Flood Consultants</title>
<meta name="description" content="${metaDescription}">
<style>
:root{--blue:#357CA2;--blue-dark:#2B6585;--stripe:#E6EDF4;--text:#111;--muted:#5F5F5F;--bg:#fff}
@media (prefers-color-scheme:dark){:root{--blue:#6FAED3;--blue-dark:#8cc0df;--stripe:#272a2e;--text:#ececec;--muted:#a9b1b8;--bg:#1a1c1f}}
body{margin:0;font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;color:var(--text);background:var(--bg);line-height:1.6}
main{max-width:760px;margin:0 auto;padding:32px 16px 64px}
h1{font-weight:300;font-size:2rem;line-height:1.2;margin:.2em 0 .6em}
h2{color:var(--blue);font-size:1.15rem;margin:1.8em 0 .4em}
a{color:var(--blue)} a:hover{color:var(--blue-dark)}
.brand{display:flex;gap:10px;align-items:center;font-size:.8rem;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.brand svg{width:32px;height:32px}
.box{background:var(--stripe);border-radius:10px;padding:14px 16px}
footer{margin-top:48px;font-size:.8rem;color:var(--muted)}
</style></head><body><main>
<div class="brand">${LOGO}Air &amp; Flood Consultants</div>
${body}
<footer><p><a href="/">${product}</a> · <a href="/support">Support</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="${LINKS.home}">airandfloodconsultants.co.uk</a></p>
<p>${ATTRIBUTION}</p></footer>
</main></body></html>`;
}

// lookups: sentence describing which public services receive what.
export function privacyPage(product, metaDescription, lookups) {
  return page("Privacy policy", product, metaDescription, `<h1>Privacy policy</h1>
<p><em>Last updated ${UPDATED}</em></p>
<p>This policy covers the ${product} plugin for ChatGPT and connector for Claude, provided by Air &amp; Flood Consultants
("we", "us"). Contact: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
<h2>What we receive</h2>
<p>When you ask ChatGPT or Claude to screen assets, or upload a CSV or Excel file in the result card, we receive the list of assets:
their names, addresses or coordinates, and any type, reference or value columns you include. The assistant may also send standard
technical details such as your language setting, which we don't use or keep. We don't receive your name, email address,
account details or the rest of your conversation. A file you upload in the card is read in your browser; only the rows
of the asset list are sent to us. Requests reach us from OpenAI's or Anthropic's servers or your browser, and we don't log IP addresses.
Outside ChatGPT (in Claude and other MCP clients), the result also links to an interactive report and to CSV, Excel and
PDF files; those links work for 24 hours and are then deleted automatically.</p>
<h2>What we do with it</h2>
<p>We use the asset list only to produce the screening you asked for. ${lookups}</p>
<p>We don't sell or share your information, build profiles, train models on it, or use it to contact you. The result card sets
no cookies and uses no tracking. Links to our website carry tags showing the visit came from this tool.</p>
<h2>How long we keep it</h2>
<p>Your asset list is processed for the screening and not stored in a database. If you download a CSV, Excel or PDF file,
that file is kept at a private, unguessable link for <strong>24 hours</strong> so you can open it, and is then deleted
automatically. Address searches are cached on Cloudflare's network for up to 24 hours, to stay within the search service's
usage limits; that cache isn't searchable and we don't access it. Cloudflare keeps basic technical logs (time, status and
errors, not your assets) for up to 7 days.</p>
<h2>Who processes it</h2>
<p>Cloudflare, Inc. hosts the service. The OpenStreetMap Foundation (Nominatim) receives the address searches described
above. Your AI assistant's own handling of your conversation is covered by its provider's privacy policy (OpenAI for ChatGPT, Anthropic for Claude).</p>
<h2>Legal basis and your rights</h2>
<p>An asset list can contain personal data, for example a home address. We process it under UK GDPR on the basis of our
legitimate interest in providing the service you asked for. You can ask us about, or object to, any processing by
emailing us. You can also complain to the Information Commissioner's Office (<a href="https://ico.org.uk">ico.org.uk</a>).</p>
<h2>Children</h2>
<p>The service is not directed at children under 13.</p>
<h2>Changes</h2>
<p>We'll update this page if anything changes, and show the date at the top.</p>`);
}

export function termsPage(product, metaDescription, whatItIs, dataSentence) {
  return page("Terms of service", product, metaDescription, `<h1>Terms of service</h1>
<p><em>Last updated ${UPDATED}</em></p>
<p>These terms cover your use of the ${product} plugin for ChatGPT and connector for Claude, provided free of charge by
Air &amp; Flood Consultants (<a href="${SITE}">${SITE.replace("https://", "")}</a>).</p>
<h2>What the service is</h2>
<p>${whatItIs} It is <strong>not</strong> a site-specific risk assessment, a flood risk assessment, a valuation,
investment advice or professional advice. It may be
incomplete, out of date, or wrong for your particular site, for example where the point found isn't exactly where your
property or site boundary is.</p>
<h2>Don't rely on it for decisions</h2>
<p>Don't rely on the results alone for disclosure, lending, insurance, buying or investment decisions. Check the council's own information
and get site-specific advice from a qualified professional where it matters.</p>
<h2>Data</h2>
<p>${dataSentence}</p>
<h2>Liability</h2>
<p>The service is provided "as is", without warranties of any kind. To the extent the law allows, we are not liable for
any loss arising from your use of, or reliance on, the results. Nothing in these terms limits liability that can't be
limited by law, including for death or personal injury caused by negligence, or for fraud.</p>
<h2>Fair use</h2>
<p>Don't use the service for automated or repeated bulk screening, or in a way that overloads the public services it relies on.
Up to 250 assets can be screened at a time, and up to 25 of them located from addresses alone.</p>
<h2>Law</h2>
<p>These terms are governed by the law of England and Wales.</p>`);
}

export function supportPage(product, metaDescription, faqHtml) {
  return page("Support", product, metaDescription, `<h1>Support</h1>
<p>Questions, problems or feedback about the ${product}: email
<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We aim to reply within two working days.</p>
<h2>Common questions</h2>
${faqHtml}`);
}

export function router(pages) {
  const html = (body) =>
    new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
  return (path) => {
    switch (path) {
      case "/": return html(pages.landing);
      case "/privacy": return html(pages.privacy);
      case "/terms": return html(pages.terms);
      case "/support": return html(pages.support);
      case "/method": return pages.method ? html(pages.method) : null;
      case "/health": return Response.json({ ok: true, app: APP.name, version: APP.version });
      default: return null;
    }
  };
}
