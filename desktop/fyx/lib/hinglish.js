'use strict';

/**
 * Hinglish in front of Fyx's own rules (12 Dec 2026 audit, finding 13: "youtube kholo", "awaaz kam karo", "5 minute ka timer lagao"
 * went to a model only, and with no model the answer was "Tell me a little more?"). A request said the Hindi way round is turned
 * into the English one the rules already know: "youtube kholo" → "open youtube". Only whole requests that fit a known shape are
 * turned; anything else is left exactly as said, for the model. Dates and times ("kal subah 9 baje") are read by the time reader,
 * not here. Hindi written in Devanagari (what speech-to-text often gives) is first written in Latin letters.
 */

// --- Devanagari to Latin, simply (enough for commands; brand names come from the table below) -------------------------------

const VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri', 'ऑ': 'o' };
const SIGNS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ॉ': 'o', 'ं': 'n', 'ँ': 'n', 'ः': 'h', '़': '' };
const CONSONANTS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
    'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
};
const DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
/** Names speech-to-text writes in Devanagari, and what they are. */
const NAMES = {
    'यूट्यूब': 'youtube', 'व्हाट्सएप': 'whatsapp', 'व्हाट्सऐप': 'whatsapp', 'स्पॉटिफाई': 'spotify', 'गूगल': 'google', 'क्रोम': 'chrome',
    'जीमेल': 'gmail', 'इंस्टाग्राम': 'instagram', 'फेसबुक': 'facebook', 'नेटफ्लिक्स': 'netflix', 'टाइमर': 'timer', 'मिनट': 'minute',
    'सेकंड': 'second', 'घंटे': 'ghante', 'वॉल्यूम': 'volume', 'गाना': 'gaana', 'गाने': 'gaane', 'म्यूजिक': 'music', 'म्यूज़िक': 'music',
    'स्क्रीनशॉट': 'screenshot', 'एक्सेल': 'excel', 'वर्ड': 'word', 'टीम्स': 'teams', 'ज़ूम': 'zoom', 'जूम': 'zoom', 'स्विगी': 'swiggy', 'ज़ोमैटो': 'zomato',
};

function latin(text) {
    let s = String(text || '');
    if (!/[ऀ-ॿ]/.test(s)) {
        return s;
    }
    for (const [dev, lat] of Object.entries(NAMES)) {
        s = s.split(dev).join(lat);
    }
    let out = '';
    const chars = [...s];
    for (let i = 0; i < chars.length; i++) {
        const c = chars[i];
        const next = chars[i + 1];
        if (CONSONANTS[c] !== undefined) {
            out += CONSONANTS[c];
            if (next === '्') {
                i++;
            } else if (SIGNS[next] === undefined || next === 'ं' || next === 'ँ') {
                // The inherent "a", dropped at the end of a word as Hindi speakers do ("khol" not "khola").
                const after = chars[i + 1];
                if (after && /[ऀ-ॿ]/.test(after)) {
                    out += 'a';
                }
            }
        } else if (VOWELS[c] !== undefined) {
            out += VOWELS[c];
        } else if (SIGNS[c] !== undefined) {
            out += SIGNS[c];
        } else if (DIGITS[c] !== undefined) {
            out += DIGITS[c];
        } else if (c === '।') {
            out += '.';
        } else if (c !== '्') {
            out += c;
        }
    }
    return out;
}

// --- Requests said the Hindi way round ----------------------------------------------------------------------------------------

const FILLER = /\b(?:please|plz|pls|zara|jara|jaldi|yaar|yar|bhai|bro|na|naa|ji|fyx|hey fyx|abhi|ek baar)\b/g;
const NUMBERS = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhe: 6, chhah: 6, che: 6, saat: 7, sat: 7, aath: 8, nau: 9, das: 10, pandrah: 15, pandra: 15, bees: 20, pachees: 25, tees: 30, chalees: 40, pachaas: 50, pachas: 50, sau: 100 };
/** One spelling for the ways Hindi words get written in Latin letters ("kyaa", "meraa", "lagaao", "aavaaj"). */
function oneSpelling(s) {
    return s
        .replace(/\b(\w+?)aa\b/g, '$1a')
        .replace(/aao\b/g, 'ao')
        .replace(/\b(?:aavaaj|aavaj|aavaz|aavaaz|awaj|aawaj|avaaz|avaz|awaz|aawaz|aawaaz)\b/g, 'awaaz')
        .replace(/\b(?:minat|mint|minit)\b/g, 'minute')
        .replace(/\b(ek|do|teen|chaa?r|paa?nch|chhe|chhah|che|saat|sat|aath|nau|das|pandrah?|bees|pachees|tees|chalees|pachaa?s|sau)\s+(minute|minutes|min|mins|second|seconds|sec|ghanta|ghante|hour|hours)\b/g, (_, w, unit) => `${NUMBERS[w]} ${unit}`)
        .replace(/\bsamay\b/g, 'time');
}
const n = (s) => oneSpelling(String(s || '').toLowerCase().replace(/[’']/g, '').replace(FILLER, ' ').replace(/[,.!?]+/g, ' ').replace(/\s+/g, ' ').trim());
/** What follows "chalao" that is an app or a site, not a song: "spotify chalao" opens Spotify. */
const APPS = /^(?:spotify|youtube|yt|netflix|hotstar|jiohotstar|prime video|vlc|chrome|edge|firefox|whatsapp|telegram|instagram|zoom|teams|excel|word|powerpoint|notepad|calculator|camera|settings|vs code|vscode|gaana app|jiosaavn|wynk)$/;
const QUESTION = /^(?:what|how|why|when|where|who|which|is|are|kya|kaise|kyu|kyun|kab|kahan|kaun)\b/;

const OPEN = /^(.+?)\s+(?:kholo|khol do|khol de|khol dijiye|kholiye|kholna|khol|chalu karo|chalu kar do|start karo|open karo|open kar do|launch karo)$/;
const CLOSE_APP = /^(.+?)\s+(?:band karo|band kar do|band kar de|bandh karo|bandh kar do|band karna|close karo|close kar do|hatao|hata do)$/;
const PLAY_SONG = /^(.+?)\s+(?:chalao|chala do|chala de|bajao|baja do|baja de|lagao|laga do|play karo|play kar do|sunao|suna do)$/;
const MUSIC = /^(?:gaana|gana|gaane|gane|song|songs|music|musik)$/;
const SEARCH = /^(.+?)\s+(?:search karo|search kar do|dhundo|dhoondo|dhundho|khojo|google karo)$/;

const RULES = [
    // Volume and sound.
    [/^(?:awaaz|aawaz|awaz|aawaaz|volume|sound)\s+(?:thoda\s+)?(?:badha do|badhao|badha de|tez karo|tez kar do|zyada karo|jyada karo|upar karo|badhaiye|full karo)$/, () => 'volume up'],
    [/^(?:awaaz|aawaz|awaz|aawaaz|volume|sound)\s+(?:thoda\s+)?(?:kam karo|kam kar do|kam kar de|dheemi karo|dheere karo|ghata do|ghatao|neeche karo|kam kijiye)$/, () => 'volume down'],
    [/^(?:awaaz|aawaz|awaz|aawaaz|volume|sound)\s+(?:band karo|band kar do|mute karo|mute kar do|bandh karo)$|^mute karo$|^mute kar do$/, () => 'mute'],
    // "volume 30 kar do", "awaaz 50 pe karo" (12 Dec showcase).
    [/^(?:awaaz|aawaz|awaz|aawaaz|volume|sound)\s+(\d{1,3})\s*%?\s*(?:(?:pe|par|tak)\s+)?(?:kar do|karo|kar de|kar dijiye|rakho|rakh do|set karo|set kar do)$/, (m) => `volume ${m[1]}`],
    // Music.
    [/^(?:agla|agla wala|next|dusra|doosra)\s+(?:gaana|gana|song)(?:\s+(?:chalao|lagao|bajao|play karo))?$/, () => 'next song'],
    [/^(?:pichla|pichhla|previous|pehle wala)\s+(?:gaana|gana|song)(?:\s+(?:chalao|lagao|bajao|play karo))?$/, () => 'previous song'],
    [/^(?:gaana|gana|gaane|gane|song|music)\s+(?:roko|rok do|ruko|pause karo|pause kar do|band karo|band kar do|bandh karo|band kar de)$/, () => 'pause'],
    // Timer: "5 minute ka timer lagao", "10 min ka alarm laga do".
    [/^(\d+)\s*(minute|minutes|min|mins|second|seconds|sec|secs|ghanta|ghante|hour|hours)\s+(?:ka|ke|ki)\s+(?:timer|alarm)\s+(?:lagao|laga do|laga de|set karo|set kar do|chalu karo|start karo)$/,
        (m) => `set a timer for ${m[1]} ${/^(ghant|hour)/.test(m[2]) ? 'hours' : /^s/.test(m[2]) ? 'seconds' : 'minutes'}`],
    [/^timer\s+(?:band karo|band kar do|roko|rok do|cancel karo|hatao)$/, () => 'cancel the timer'],
    // Time and date.
    [/^(?:time|samay|tym)\s+(?:kya|kitna)\s+(?:hua|hai|ho gaya|hua hai|ho raha hai)(?:\s+hai)?$|^kitne baje(?:\s+(?:hai|hain|hue|hue hai|ho gaye))?$|^abhi kitne baje hai$/, () => 'what time is it'],
    [/^(?:aaj|aj)\s+(?:kya|kaun sa|kaunsa)\s+(?:date|tareekh|tarikh|din)\s+(?:hai)?$|^aaj (?:ki )?(?:date|tareekh|tarikh) (?:kya )?hai$/, () => 'what is the date today'],
    // What's on: "kal mera exam hai kya", "aaj koi interview hai?".
    [/^(aaj|aj|kal|parso)\s+(?:mera|meri|mere|koi|koi bhi)?\s*(exam|test|interview|meeting|class|paper)\s+(?:hai|he)(?:\s+kya)?$|^(?:kya\s+)?(aaj|aj|kal|parso)\s+(?:mera|meri|mere|koi)\s+(exam|test|interview|meeting|class|paper)\s+(?:hai|he)$/,
        (m) => `do I have ${/^(interview|exam)$/.test(m[2] || m[4]) ? 'an' : 'a'} ${m[2] || m[4]} ${{ aaj: 'today', aj: 'today', kal: 'tomorrow', parso: 'the day after tomorrow' }[m[1] || m[3]]}?`],
    // Screenshot.
    [/^(?:screenshot|ss|screen shot)\s+(?:lo|le lo|le|khicho|kheencho|lena|le lijiye)$/, () => 'take a screenshot'],
];

/**
 * The English request for a Hinglish one, or the line as said when it is not a request Fyx's rules know.
 * @param {string} said
 * @returns {string}
 */
function toEnglish(said) {
    const original = String(said || '');
    const t = n(latin(original));
    if (!t || t.length > 80 || /^[a-z0-9 ]*$/.test(t) === false) {
        return original;
    }
    for (const [re, make] of RULES) {
        const m = re.exec(t);
        if (m) {
            return make(m);
        }
    }
    let m = /^(.+?)\s+(?:yaad dilana|yaad dila dena|yaad dila do|yaad dilao|yaad karwana|remind karna|remind kar dena|remind karo|remind kar do)$/.exec(t);
    if (m) {
        return `remind me to ${m[1]}`;
    }
    m = PLAY_SONG.exec(t);
    if (m && !QUESTION.test(m[1])) {
        const what = m[1].replace(/\b(?:koi|ek|wala|vala|mera|meri|mere)\b/g, ' ').replace(/\s+/g, ' ').trim();
        if (MUSIC.test(what) || !what) {
            return 'play music';
        }
        if (APPS.test(what)) {
            return `open ${what}`;
        }
        const on = /^(.+?)\s+(?:youtube|yt)\s+(?:pe|par|mein|me)$/.exec(what) || /^(?:youtube|yt)\s+(?:pe|par|mein|me)\s+(.+)$/.exec(what);
        return on ? `play ${on[1]} on youtube` : `play ${what.replace(/\s+(?:ke|ka|ki)?\s*(?:gaane|gane|gaana|gana|songs?)$/, ' songs')}`;
    }
    m = SEARCH.exec(t);
    if (m) {
        const on = /^(.+?)\s+(youtube|google|amazon|flipkart|swiggy)\s+(?:pe|par|mein|me)$/.exec(m[1]) || /^(youtube|google|amazon|flipkart|swiggy)\s+(?:pe|par|mein|me)\s+(.+)$/.exec(m[1]);
        if (on) {
            const [what, site] = on[2] && /^(youtube|google|amazon|flipkart|swiggy)$/.test(on[1]) ? [on[2], on[1]] : [on[1], on[2]];
            return `find ${what} on ${site}`;
        }
        return `search ${m[1]}`;
    }
    m = OPEN.exec(t);
    if (m && m[1].split(' ').length <= 4 && !QUESTION.test(m[1])) {
        return `open ${m[1].replace(/^(?:mera|meri|mere)\s+/, 'my ')}`;
    }
    m = CLOSE_APP.exec(t);
    if (m && m[1].split(' ').length <= 3 && !QUESTION.test(m[1])) {
        return MUSIC.test(m[1]) ? 'pause' : `close ${m[1]}`;
    }
    return original;
}

module.exports = { toEnglish, latin };
