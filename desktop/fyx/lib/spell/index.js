'use strict';

/**
 * Spelling (12 Dec 2026). The fixed list of ~130 misspellings let "First time experincning" through as correct (the
 * owner's screenshot). This finds any misspelt English word and puts the right one, on this computer, with no model:
 *
 * - An 82,000-word English list with how common each word is (SymSpell's frequency list, MIT, see LICENSE-words.txt).
 * - A word not in the list is compared with listed words of a similar length by a typing-aware distance: two letters
 *   swapped, a key next to the right one, a doubled or missed double letter cost little; a wrong unrelated letter costs
 *   the most. The closest common word wins.
 * - Measured before shipping (Wikipedia's list of common misspellings, Hinglish chat lines, names): changing a right
 *   word is worse than leaving a typo, so it only changes a word when the match is close for its length.
 * - Left alone always: Hinglish and chat words, names (a capital in mid-sentence), all-capital words, words with digits
 *   or inner capitals, and words of three letters or fewer (those only from tidy.js's fixed list).
 */

const fs = require('fs');
const path = require('path');

/** Hindi and other Indian words written in English letters, and chat words: never "corrected". */
const HINGLISH = new Set(`
aa aaj aao aap aapka aapki aapke aata aati abe abhi accha acha achha achhe ache achi aisa aise aisi ajeeb ab
agar apna apne apni are arre arey aur ayega ayi aaya aya baad baat baatein bada badhiya badi bade bahar bahut bas
batao bata bataya bechara bekar bhai bhaiya bhabhi bhi bhot bhool bohot bola bole boli bolo bolna chahiye chahte chai
chal chala chale chalo chalega chali chhod chhodo chhota chhoti chod chodo chup dekh dekha dekho dekhte dekhna der desi
didi dikha dikhao din dimag diya diye do dono dost dosti dua ek fir gaya gaye gayi ghar ghanta gussa hai hain haan haanji
hamara hamari hamare han hona hoga hogi honge hota hoti hua hui hum humara humko humne idhar inko inka inki is iska iski
ise jaa jaana jaao jab jaise jaldi jana jao jee ji jo kab kabhi kaha kahan kahin kaisa kaise kaisi kal kam kaam kar kara
karna karo karte karti karunga karungi kaun kesa kese kha khana khao khud ki kia kidhar kitna kitne kitni kiya kiye ko koi
kon kuch kuchh kya kyon kyu kyun kyunki laga lage lagta lagti lagega le lekar lekin lena lo log logo mai main maine mama
mast mat matlab mausi mein mera meri mere milenge milte milna mil mujhe mujhse muje na naa nahi nahin nai nhi naya nayi
paani pagal pakka par pata pe pehle phir pucho puch pyaar raha rahe rahi rakh rakho raat ruk ruko sab sabse sach sahi
saath sath samajh samjha samjhe sakta sakte sakti sala sale shaadi shaam sir subah suno sun tab tak tera teri tere thoda
thodi theek thi thik tha the tho toh tu tum tumhara tumhari tumhe tujhe udhar unka unki unko unhe usko uska uski vaha
vahan vo voh wahan wala wale wali waise wo woh yaar yaha yahan yahi ye yeh yr zara zyada jaan beta beti bachcha papa mummy
amma appa anna akka thambi machan macha da dei ra ga nanna amma ammi abbu bhaijaan namaste namaskar shukriya dhanyavaad
haina hena tha arey achaa okk okkk okies hmm hmmm hmmmm lol lmao rofl brb btw idk imo imho tbh omg ttyl gn gm sd tc ty np
pls plz plss plzz thx thnx tnx u ur urs r k kk ya yaa yea yep yup nope nah gonna wanna gotta lemme gimme dunno ain bro sis
dude bruh tmrw tmr tmrw tom nite tho thru coz cuz bcoz bcz becoz bday asap fyi wfh eod eta dm msg msgs pic pics vid vids
insta fb yt gpay phonepe paytm upi otp kyc pan aadhaar swiggy zomato zepto blinkit flipkart myntra meesho ola rapido jio
airtel bsnl vi irctc naukri ola vercel github gitlab gmail whatsapp youtube linkedin chatgpt claude gemini figma notion
leke leker lekar deke deker jaake jake aake karke krke baje bajey wapas waapas aana jaana khaana peena sona uthna
hoon hu hun hoga hogi ho hua hue karta karti karte kartha karenge karega karegi raha rahenge diya diye liya liye gaye gya
gyi aaya aayi aaja aajao jayega jayegi jaunga jaungi ruko bhej bhejo bhejna bhejdo bhejunga dedo dena lelo lena mujhko
tujhko hamko tumko unko inko usse isse unse inse yahin wahin kahin kabhi sabko sabhi apun apan ekdum bilkul thik theekh
fikar fikr chinta tension pareshan khush khushi dukh mazaa maza masti bakwas faltu jugaad timepass chill scene sorted
lakh lakhs crore crores rupees rs paise prepone prepones preponed needful revert updation intimation intimate kindly
cousin brother co tiffin dhaba chaat samosa biryani paneer roti dal chawal sabzi lassi chai dosa idli vada upma poha
frontend backend fullstack devops signup login logout onboarding webhook webhooks dropdown dropdowns popup popups plugin
plugins repo repos config configs npm api apis json yaml env localhost middleware async boolean dataset datasets codebase
refactor refactoring linter lint deploy deploys redeploy dockerfile kubernetes postgres mongo mongodb redis nodejs react
nextjs typescript javascript tailwind vite webpack figma jira slack zoom teams gmeet meet calendly canva excel sheets
pdf ppt pptx docx xlsx csv txt jpg jpeg png gif mp4 mp3 wifi bluetooth hotspot laptop desktop app apps website websites
`.split(/\s+/).filter(Boolean));

/** A few of the words above that only Hindi has: two in a message means it is Hinglish, so only very close slips change. */
const HINDI_ONLY = new Set('hai hain kya nahi nhi nahin acha accha achha thik theek bhai yaar kal aaj mera meri mere tera teri tum aap hum mujhe kaise kab kahan kuch bahut bohot chalo karo kiya raha rahi gaya hoga tha thi mein aur bhi toh kyun kyu matlab pata chahiye wala wali lagta laga milte dekho bolo jaldi thoda sahi bas ji arre abhi phir lekin haan'.split(' '));

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const NEAR = new Map();
for (let r = 0; r < ROWS.length; r++) {
    for (let c = 0; c < ROWS[r].length; c++) {
        const near = new Set();
        for (const [dr, dc] of [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, -1]]) {
            const ch = (ROWS[r + dr] || '')[c + dc];
            if (ch) {
                near.add(ch);
            }
        }
        NEAR.set(ROWS[r][c], near);
    }
}
const VOWEL = /[aeiou]/;

/**
 * What each slip costs, and how much a common word is preferred. Chosen by measuring 32 combinations on three sets (12 Dec
 * 2026): Wikipedia's list of common misspellings (89.4% put right, 7.2% wrong word), finger slips on a QWERTY keyboard
 * (95.8% / 4.2%), and correct Indian chat and mail lines that must not change (0 changed). See test/spell.test.js.
 */
const W = { near: 0.65, vowel: 0.6, other: 1, indel: 0.7, double: 0.4, swap: 0.5, common: 0.12 };

let WORDS;
let BUCKETS;

/** The word list, read once on first use (about 80 ms). */
function words() {
    if (!WORDS) {
        WORDS = new Map();
        BUCKETS = new Map();
        const text = fs.readFileSync(path.join(__dirname, 'words.txt'), 'utf8');
        for (const line of text.split('\n')) {
            const sp = line.indexOf(' ');
            if (sp > 0) {
                const w = line.slice(0, sp);
                const n = Number(line.slice(sp + 1));
                WORDS.set(w, n);
                // By first letter and length, so a word is only compared with words it could have been.
                const key = w[0] + w.length;
                (BUCKETS.get(key) || BUCKETS.set(key, []).get(key)).push(w);
            }
        }
    }
    return WORDS;
}

function subCost(a, b) {
    if (a === b) {
        return 0;
    }
    if (NEAR.get(a)?.has(b)) {
        return W.near;
    }
    if (VOWEL.test(a) && VOWEL.test(b)) {
        return W.vowel;
    }
    return W.other;
}

/**
 * How far a typed word is from a real one, in typing slips. Missing or extra copies of a letter next to itself
 * ("tomorow", "realy", "adresss") cost 0.4, a missed or extra letter 0.8, two letters swapped 0.5, a neighbouring key 0.6,
 * one vowel for another 0.7, any other letter 1. Stops early past `limit`.
 */
function slips(typed, real, limit = 3) {
    const a = typed;
    const b = real;
    const n = a.length;
    const m = b.length;
    let prev2 = null;
    let prev = new Array(m + 1);
    prev[0] = 0;
    for (let j = 1; j <= m; j++) {
        prev[j] = prev[j - 1] + (b[j - 1] === b[j - 2] || b[j - 1] === b[j] ? W.double : W.indel);
    }
    for (let i = 1; i <= n; i++) {
        const cur = new Array(m + 1);
        const del = a[i - 1] === a[i - 2] || a[i - 1] === a[i] ? W.double : W.indel;
        cur[0] = prev[0] + del;
        let best = cur[0];
        for (let j = 1; j <= m; j++) {
            const ins = b[j - 1] === b[j - 2] || b[j - 1] === b[j] ? W.double : W.indel;
            let v = Math.min(prev[j] + del, cur[j - 1] + ins, prev[j - 1] + subCost(a[i - 1], b[j - 1]));
            if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] && a[i - 1] !== a[i - 2]) {
                v = Math.min(v, prev2[j - 2] + W.swap);
            }
            cur[j] = v;
            if (v < best) {
                best = v;
            }
        }
        if (best > limit) {
            return Infinity;
        }
        prev2 = prev;
        prev = cur;
    }
    return prev[m];
}

/**
 * The most a word of this length may be changed by. In a Hinglish message short words are never changed (most Hindi
 * words are short, and no list holds them all); a capitalised word that may be a name changes only by a small slip.
 */
function allowed(len, { careful = false, hinglish = false } = {}) {
    if (len <= 3 || (hinglish && len <= 5)) {
        return 0;
    }
    if (careful || hinglish) {
        return len <= 5 ? 0.5 : len <= 8 ? 1.0 : 1.4;
    }
    return len <= 5 ? 0.8 : len <= 8 ? 1.4 : 1.8;
}

/**
 * The right word for a misspelt one (lowercase in, lowercase out), or undefined when it is a word, is not English, or no
 * word is close enough to be sure.
 * @param {string} word lowercase letters
 * @param {{ careful?: boolean, hinglish?: boolean }} [opts] careful: a capitalised word that may be a name; hinglish: Hindi words around
 */
function suggest(word, { careful = false, hinglish = false } = {}) {
    const dict = words();
    if (dict.has(word) || HINGLISH.has(word) || !/^[a-z]+$/.test(word)) {
        return undefined;
    }
    const limit = allowed(word.length, { careful, hinglish });
    if (!limit) {
        return undefined;
    }
    let best;
    let bestScore = Infinity;
    // The first letter is almost always typed right; a swap of the first two is looked for too ("hte").
    const starts = new Set([word[0], word[1]]);
    const lengths = [word.length - 2, word.length - 1, word.length, word.length + 1, word.length + 2];
    for (const key of [...starts].flatMap((s) => lengths.map((n) => s + n))) {
        for (const w of BUCKETS.get(key) || []) {
            const cost = slips(word, w, limit);
            if (cost > limit) {
                continue;
            }
            // Closer first; between near-equals, the far more common word ("chek" is "check", not "cheek").
            const score = cost - W.common * Math.log10(dict.get(w));
            if (score < bestScore) {
                bestScore = score;
                best = w;
            }
        }
    }
    return best;
}

const sameCase = (from, to) => (from === from.toUpperCase() && from.length > 1 ? to.toUpperCase() : from[0] === from[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to);

/**
 * Every misspelt word in a text put right, with what changed. Words in `\u0001…\u0002` placeholders (links, numbers,
 * addresses kept by tidy.js) are never seen.
 * @param {string} text
 * @returns {{ text: string, changes: { from: string, to: string }[] }}
 */
function fixSpelling(text) {
    const s = String(text || '');
    const tokens = s.match(/[A-Za-z]+/g) || [];
    const hindi = tokens.filter((t) => HINDI_ONLY.has(t.toLowerCase())).length;
    const hinglish = hindi >= 2 || (tokens.length && hindi / tokens.length >= 0.25);
    const changes = [];
    const out = s.replace(/(^|[^A-Za-z'\u0002])([A-Za-z]+)(?=$|[^A-Za-z'\u0001])/g, (m, before, w, at) => {
        if (w.length <= 3 || /[A-Z]/.test(w.slice(1)) || /\u0001\d*$/.test(s.slice(Math.max(0, at - 6), at + before.length))) {
            return m;
        }
        const lower = w.toLowerCase();
        const capital = w[0] !== lower[0];
        if (capital) {
            // A capital in mid-sentence is a name, a place or a brand.
            const lead = s.slice(0, at + before.length).replace(/[\s"'(“‘]+$/, '');
            if (lead && !/[.!?\n:]$/.test(lead)) {
                return m;
            }
        }
        const right = suggest(lower, { careful: capital, hinglish });
        if (!right) {
            return m;
        }
        const to = sameCase(w, right);
        changes.push({ from: w, to });
        return before + to;
    });
    return { text: out, changes };
}

module.exports = { fixSpelling, suggest, slips, HINGLISH, W };
