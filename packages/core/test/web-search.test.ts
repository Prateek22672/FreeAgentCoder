import { describe, expect, it } from 'vitest';
import { parseSearchResults } from '../src/node/web-search';

/** Two results and an ad, as DuckDuckGo's plain HTML page writes them. */
const PAGE = `<div class="serp__results">
<div class="result results_links results_links_deep result--ad "><a class="result__a" href="https://duckduckgo.com/y.js?ad_provider=x&amp;u=https%3A%2F%2Fads.example">Buy now</a></div>
<div class="result results_links results_links_deep web-result "><h2 class="result__title"><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fhomefirstindia.com%2Fblog%2Fstamp%2Dduty%2Dap%2F&amp;rut=54dc">Stamp Duty and Registration Charges in <b>Andhra Pradesh</b> 2026</a></h2>
<a class="result__snippet" href="//duckduckgo.com/l/?uddg=x"><b>Stamp</b> duty 5%, registration 1% &amp; transfer duty 1.5%.</a></div>
<div class="result results_links results_links_deep web-result "><h2 class="result__title"><a rel="nofollow" class="result__a" href="https://registration.ap.gov.in/igrs/">IGRS Andhra Pradesh</a></h2></div>
</div>`;

describe('web_search', () => {
    it('reads the titles, real addresses and lines of a results page, without the ads', () => {
        expect(parseSearchResults(PAGE)).toEqual([
            { title: 'Stamp Duty and Registration Charges in Andhra Pradesh 2026', url: 'https://homefirstindia.com/blog/stamp-duty-ap/', snippet: 'Stamp duty 5%, registration 1% & transfer duty 1.5%.' },
            { title: 'IGRS Andhra Pradesh', url: 'https://registration.ap.gov.in/igrs/', snippet: '' },
        ]);
    });

    it('finds nothing on a page without results', () => {
        expect(parseSearchResults('<html><body>No results.</body></html>')).toEqual([]);
    });
});
