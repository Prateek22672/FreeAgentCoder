'use strict';

/**
 * Opening a website in one ask (12 Dec 2026, the owner: "opening something fast with one ask"): "open youtube", "go to my gmail",
 * "play lofi on youtube", "find running shoes on flipkart". Rules only, no model: the address comes from this list or is a plain
 * domain the person typed, always https, and a search is the site's own search page with the words encoded. Nothing here opens
 * a path, a command or anything but a web address.
 */

const india = (() => {
    try {
        return /^Asia\/(Calcutta|Kolkata)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {
        return false;
    }
})();

/** name → [label, home, search address (the words go on the end)]. Several names can mean one site. "mail" and "calendar" alone are Fyx's own, so they are not here. */
function table(inIndia = india) {
    const amazon = inIndia ? 'https://www.amazon.in/' : 'https://www.amazon.com/';
    const rows = [
        [['youtube', 'yt', 'you tube'], 'YouTube', 'https://www.youtube.com/', 'https://www.youtube.com/results?search_query='],
        [['youtube music', 'yt music'], 'YouTube Music', 'https://music.youtube.com/', 'https://music.youtube.com/search?q='],
        [['gmail', 'google mail'], 'Gmail', 'https://mail.google.com/', 'https://mail.google.com/mail/u/0/#search/'],
        [['google', 'google search'], 'Google', 'https://www.google.com/', 'https://www.google.com/search?q='],
        [['google drive', 'drive', 'gdrive'], 'Google Drive', 'https://drive.google.com/', 'https://drive.google.com/drive/search?q='],
        [['google docs', 'docs'], 'Google Docs', 'https://docs.google.com/document/', ''],
        [['google sheets', 'sheets'], 'Google Sheets', 'https://docs.google.com/spreadsheets/', ''],
        [['google slides', 'slides'], 'Google Slides', 'https://docs.google.com/presentation/', ''],
        [['google calendar'], 'Google Calendar', 'https://calendar.google.com/', ''],
        [['google meet', 'meet'], 'Google Meet', 'https://meet.google.com/', ''],
        [['google maps', 'maps', 'map'], 'Google Maps', 'https://www.google.com/maps', 'https://www.google.com/maps/search/'],
        [['google translate', 'translate'], 'Google Translate', 'https://translate.google.com/', 'https://translate.google.com/?sl=auto&tl=en&op=translate&text='],
        [['github', 'git hub'], 'GitHub', 'https://github.com/', 'https://github.com/search?q='],
        [['stack overflow', 'stackoverflow'], 'Stack Overflow', 'https://stackoverflow.com/', 'https://stackoverflow.com/search?q='],
        [['chatgpt', 'chat gpt', 'openai'], 'ChatGPT', 'https://chatgpt.com/', ''],
        [['claude', 'claude ai'], 'Claude', 'https://claude.ai/', ''],
        [['gemini'], 'Gemini', 'https://gemini.google.com/', ''],
        [['perplexity'], 'Perplexity', 'https://www.perplexity.ai/', 'https://www.perplexity.ai/search?q='],
        [['whatsapp web', 'web whatsapp', 'whatsapp'], 'WhatsApp Web', 'https://web.whatsapp.com/', ''],
        [['linkedin'], 'LinkedIn', 'https://www.linkedin.com/', 'https://www.linkedin.com/search/results/all/?keywords='],
        [['naukri'], 'Naukri', 'https://www.naukri.com/', ''],
        [['indeed'], 'Indeed', 'https://www.indeed.com/', 'https://www.indeed.com/jobs?q='],
        [['instagram', 'insta'], 'Instagram', 'https://www.instagram.com/', ''],
        [['facebook', 'fb'], 'Facebook', 'https://www.facebook.com/', 'https://www.facebook.com/search/top?q='],
        [['twitter', 'x', 'x.com'], 'X', 'https://x.com/', 'https://x.com/search?q='],
        [['reddit'], 'Reddit', 'https://www.reddit.com/', 'https://www.reddit.com/search/?q='],
        [['amazon'], 'Amazon', amazon, `${amazon}s?k=`],
        [['flipkart'], 'Flipkart', 'https://www.flipkart.com/', 'https://www.flipkart.com/search?q='],
        [['netflix'], 'Netflix', 'https://www.netflix.com/', 'https://www.netflix.com/search?q='],
        [['prime video', 'amazon prime'], 'Prime Video', 'https://www.primevideo.com/', 'https://www.primevideo.com/search/?phrase='],
        [['hotstar', 'jiohotstar', 'jio hotstar'], 'JioHotstar', 'https://www.hotstar.com/', ''],
        [['spotify web', 'web spotify'], 'Spotify', 'https://open.spotify.com/', 'https://open.spotify.com/search/'],
        [['wikipedia', 'wiki'], 'Wikipedia', 'https://en.wikipedia.org/', 'https://en.wikipedia.org/w/index.php?search='],
        [['canva'], 'Canva', 'https://www.canva.com/', 'https://www.canva.com/search?q='],
        [['figma'], 'Figma', 'https://www.figma.com/files/', ''],
        [['notion'], 'Notion', 'https://www.notion.so/', ''],
        [['vercel'], 'Vercel', 'https://vercel.com/dashboard', ''],
        [['supabase'], 'Supabase', 'https://supabase.com/dashboard', ''],
        [['outlook web', 'outlook mail', 'web outlook'], 'Outlook', 'https://outlook.office.com/mail/', ''],
        [['onedrive', 'one drive'], 'OneDrive', 'https://onedrive.live.com/', ''],
        // Sites people in India open every day (12 Dec audit, finding 19: "open swiggy" went to a model, or offline to an app
        // that is not installed). Only the official home pages; a search is the site's own.
        [['swiggy'], 'Swiggy', 'https://www.swiggy.com/', 'https://www.swiggy.com/search?query='],
        [['zomato'], 'Zomato', 'https://www.zomato.com/', ''],
        [['irctc', 'irctc train', 'train ticket', 'train tickets'], 'IRCTC', 'https://www.irctc.co.in/nget/train-search', ''],
        [['paytm'], 'Paytm', 'https://paytm.com/', ''],
        [['phonepe', 'phone pe'], 'PhonePe', 'https://www.phonepe.com/', ''],
        [['sbi', 'sbi online', 'onlinesbi', 'sbi net banking', 'sbi netbanking'], 'SBI Online', 'https://www.onlinesbi.sbi/', ''],
        [['hdfc', 'hdfc bank', 'hdfc netbanking', 'hdfc net banking'], 'HDFC Bank', 'https://www.hdfcbank.com/', ''],
        [['icici', 'icici bank'], 'ICICI Bank', 'https://www.icicibank.com/', ''],
        [['digilocker', 'digi locker'], 'DigiLocker', 'https://www.digilocker.gov.in/', ''],
        [['aadhaar', 'aadhar', 'uidai'], 'UIDAI (Aadhaar)', 'https://uidai.gov.in/', ''],
        [['income tax', 'income tax portal', 'itr', 'efiling'], 'Income Tax e-Filing', 'https://www.incometax.gov.in/iec/foportal/', ''],
        [['epfo', 'pf', 'epf', 'uan'], 'EPFO', 'https://www.epfindia.gov.in/', ''],
        [['umang'], 'UMANG', 'https://web.umang.gov.in/', ''],
        [['unstop'], 'Unstop', 'https://unstop.com/', ''],
        [['internshala'], 'Internshala', 'https://internshala.com/', ''],
        [['foundit', 'monster india'], 'foundit', 'https://www.foundit.in/', ''],
        [['jiocinema', 'jio cinema'], 'JioHotstar', 'https://www.hotstar.com/', ''],
        [['jiosaavn', 'saavn', 'jio saavn'], 'JioSaavn', 'https://www.jiosaavn.com/', 'https://www.jiosaavn.com/search/'],
        [['gaana', 'gaana com'], 'Gaana', 'https://gaana.com/', ''],
        [['myntra'], 'Myntra', 'https://www.myntra.com/', ''],
        [['meesho'], 'Meesho', 'https://www.meesho.com/', ''],
        [['ajio'], 'AJIO', 'https://www.ajio.com/', ''],
        [['nykaa'], 'Nykaa', 'https://www.nykaa.com/', ''],
        [['bigbasket', 'big basket'], 'BigBasket', 'https://www.bigbasket.com/', ''],
        [['blinkit'], 'Blinkit', 'https://blinkit.com/', ''],
        [['zepto'], 'Zepto', 'https://www.zeptonow.com/', ''],
        [['bookmyshow', 'book my show', 'bms'], 'BookMyShow', 'https://in.bookmyshow.com/', ''],
        [['makemytrip', 'make my trip', 'mmt'], 'MakeMyTrip', 'https://www.makemytrip.com/', ''],
        [['redbus', 'red bus'], 'redBus', 'https://www.redbus.in/', ''],
        [['cricbuzz'], 'Cricbuzz', 'https://www.cricbuzz.com/', ''],
        [['moneycontrol'], 'Moneycontrol', 'https://www.moneycontrol.com/', ''],
        [['zerodha', 'kite', 'zerodha kite'], 'Zerodha Kite', 'https://kite.zerodha.com/', ''],
        [['groww'], 'Groww', 'https://groww.in/', ''],
        [['swayam', 'nptel'], 'NPTEL / SWAYAM', 'https://swayam.gov.in/', ''],
        [['leetcode'], 'LeetCode', 'https://leetcode.com/', ''],
        [['geeksforgeeks', 'gfg', 'geeks for geeks'], 'GeeksforGeeks', 'https://www.geeksforgeeks.org/', 'https://www.geeksforgeeks.org/search/?gq='],
    ];
    const byName = new Map();
    for (const [names, label, home, search] of rows) {
        for (const n of names) {
            byName.set(n, { label, home, search });
        }
    }
    return byName;
}

/** Site names that are also everyday words: alone, they are a reply, not a request. */
const EVERYDAY = new Set(['indeed', 'drive', 'translate', 'sheets', 'slides', 'notion', 'gemini', 'claude', 'perplexity', 'unstop', 'kite', 'umang', 'aadhaar', 'aadhar']);

const norm = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9. ]+/g, ' ').replace(/\s+/g, ' ').trim();

const OPEN = /^(?:please\s+)?(?:open|go to|goto|launch|take me to|show me|visit|pull up|bring up|start)\s+(?:up\s+)?(?:my\s+|the\s+)?(.+?)(?:\s+(?:website|site|page|web|in (?:the |my )?browser|please))*$/;
const PLAY = /^(?:please\s+)?(?:search|find|look up|look for|play|watch|show me|get)\s+(?:for\s+)?(.+?)\s+(?:on|in|at|from)\s+(?:the\s+)?(.+?)(?:\s+(?:website|site|please))*$/;
const AT_SITE = /^(.+?)\s+(?:on|in)\s+(youtube|amazon|flipkart|github|reddit|wikipedia|google maps|maps|spotify web|netflix|stack overflow|linkedin)$/;
// "search youtube for lo-fi beats": the site said first (12 Dec showcase: it was a web search for "youtube for lo-fi beats").
const SITE_FOR = /^(?:please\s+)?(?:search|look up|check|find (?:on|in))\s+(?:on\s+|in\s+)?(?:the\s+)?(.+?)\s+for\s+(.+)$/;
const DOMAIN = /^(?:www\.)?[a-z0-9][a-z0-9-]{0,61}(?:\.[a-z0-9][a-z0-9-]{0,61})*\.(?:com|in|org|net|io|dev|app|ai|co|edu|gov|me|ly|tv|so|xyz|us|uk|ca|au|de|fr)(?:\/[^\s]*)?$/;

/**
 * What a line asks to open on the web, or undefined when it is not that. { label, url, search? }
 * @param {string} text
 * @param {{ inIndia?: boolean }} [opts]
 */
function siteFor(text, { inIndia } = {}) {
    const raw = String(text || '').trim().replace(/[.!?]+$/, '').trim();
    if (!raw || raw.length > 120) {
        return undefined;
    }
    const line = norm(raw);
    const sites = table(inIndia);

    const searchOn = (words, siteName) => {
        const site = sites.get(norm(siteName));
        const query = norm(words);
        if (!site || !site.search || !query) {
            return undefined;
        }
        return { label: site.label, url: `${site.search}${encodeURIComponent(query)}`, search: query };
    };

    let m = SITE_FOR.exec(line);
    if (m && sites.get(norm(m[1]))?.search) {
        return searchOn(m[2], m[1]);
    }
    m = PLAY.exec(line);
    if (m) {
        return searchOn(m[1], m[2]);
    }
    m = AT_SITE.exec(line);
    if (m) {
        return searchOn(m[1], m[2]);
    }
    m = OPEN.exec(line);
    const name = m ? m[1] : line;
    const hit = sites.get(name);
    // A bare name ("youtube") opens only when it is the whole line, long enough to mean the site, and not an everyday word: "indeed"
    // as a reply, "drive" or "translate" need "open" (12 Dec audit, finding 21).
    if (hit && (m || (name.length >= 5 && !/ /.test(name) && !EVERYDAY.has(name)))) {
        return { label: hit.label, url: hit.home };
    }
    // A web address typed out: only a plain domain (and path), made https; never anything with a scheme, a space or a quote.
    const typed = new RegExp(OPEN.source, 'i').exec(raw);
    const domain = (typed ? typed[1] : raw).replace(/^https?:\/\//i, '');
    if ((typed || /^https?:\/\//i.test(raw)) && DOMAIN.test(domain.toLowerCase()) && !/["'<>\\\s]/.test(domain)) {
        const url = `https://${domain}`;
        try {
            const host = new URL(url).hostname;
            return { label: host.replace(/^www\./, ''), url };
        } catch {
            return undefined;
        }
    }
    return undefined;
}

module.exports = { siteFor };
