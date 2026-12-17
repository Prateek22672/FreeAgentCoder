/**
 * The product manager's last look before a build is handed over: what the person asked for in so many words, and
 * whether the code written for it does that. A model finishing a long build forgets one ask out of eight (the
 * prepayment of a loan page, the WhatsApp send of a café menu) and its reply says "done". Fixed in code: a feature
 * is named in the request, and the files have nothing that could do it.
 *
 * Only asks whose code is unmistakable are checked, so a miss here is a real miss: a send-back costs a step.
 */

export interface Feature {
  /** How the reply to the model names it. */
  name: string;
  /** The person's words that ask for it. */
  asked: RegExp;
  /** What its code cannot be without. */
  built: RegExp;
}

export const FEATURES: Feature[] = [
  { name: 'sending it on WhatsApp', asked: /\bwhats\s?app\b/i, built: /wa\.me|api\.whatsapp\.com|whatsapp:\/\//i },
  { name: 'the table number from the QR link', asked: /\?table=|\btable\s*(?:numbers?|no\.?)\b/i, built: /searchParams|URLSearchParams|location\.search|useSearchParams|query\.table/ },
  { name: 'the prepayment', asked: /\b(?:pre-?pay(?:s|ing|ment|ments)?|part[\s-]?pay(?:ment)?|lump[\s-]?sum)\b/i, built: /prepay|lump|part.?pay/i },
  { name: 'keeping it in the browser', asked: /\b(?:remember|keep|save|store)s?\b[^.]{0,50}\b(?:in|on) (?:the|my|this|their) browser\b|\blocal\s?storage\b/i, built: /localStorage|indexedDB|sessionStorage|remember\(/ },
  { name: 'dark mode', asked: /\bdark (?:mode|theme)\b/i, built: /\bdark\b|prefers-color-scheme|data-theme/i },
  { name: 'the CSV or Excel export', asked: /\b(?:export|download)\w*\b[^.]{0,40}\b(?:csv|excel|spreadsheet)\b|\b(?:csv|excel)\s+(?:exports?|downloads?|files?)\b/i, built: /csv|text\/csv|\.xlsx|sheetjs|xlsx/i },
  // On paper only: a script that "prints the right total" prints to the screen.
  { name: 'printing', asked: /\bprint(?:s|ed|ing|able)?\b[^.]{0,40}\b(?:paper|a4|a5|printer|receipts?|bills?|invoices?|cleanly)\b|\bprint(?:able)?\s+(?:buttons?|views?|versions?|layouts?|receipts?|bills?|invoices?)\b/i, built: /window\.print|\bprint\(\)|@media print/i },
  { name: 'the chart', asked: /\b(?:charts?|graphs?|sparklines?)\b/i, built: /chart|<svg|canvas|recharts|polyline|<path\b/i },
  { name: 'the wind', asked: /\bwind\b/i, built: /wind/i },
  { name: 'the chance of rain', asked: /\b(?:chance of rain|rain chance|precipitation)\b/i, built: /precipitation|rain/i },
  { name: 'the veg marks', asked: /\bveg(?:etarian)?\s+(?:marks?|icons?|dots?|symbols?|tags?|labels?)\b/i, built: /\bveg|vegetarian/i },
  { name: 'the photo upload', asked: /\bupload\w*\b[^.]{0,40}\b(?:photos?|images?|pictures?|files?|documents?)\b/i, built: /type=["'{]?file|upload|FileReader|FormData/i },
  { name: 'the reminders', asked: /\breminders?\b|\bremind (?:me|them|people|members|customers)\b/i, built: /remind|Notification/i },
  // A shop's own words, shown on its screens as said (17 Dec: a medical shop desk had a price and no "MRP").
  { name: 'the MRP', asked: /\bmrp\b/i, built: /\bmrp\b/i },
  { name: 'GST', asked: /\bgst\b/i, built: /\bgst\b/i },
  { name: 'batch numbers', asked: /\bbatch(?:es| numbers?| no\.?)\b/i, built: /batch/i },
  { name: 'expiry dates', asked: /\bexpir(?:y|ies|es|ing|ed)\b/i, built: /expir/i },
  { name: 'loose tablets', asked: /\bloose (?:tablets?|units?|pieces?)\b/i, built: /loose/i },
  { name: 'the countdown', asked: /\bcount\s?down\b/i, built: /setInterval|countdown|count-down/i },
  { name: 'sharing', asked: /\bshare (?:button|link|it|the)\b/i, built: /navigator\.share|share/i },
  { name: 'the email', asked: /\b(?:send|sends|sent|emails?)\b[^.]{0,30}\be-?mail(?:s)?\b|\bemail (?:them|it|the|a)\b/i, built: /mailto:|email|smtp|resend|nodemailer|sendgrid/i },
];

/** Words that turn an ask round: "no admin or login", "without WhatsApp", "don't need a chart". */
const NOT = /\b(?:no|not|without|don'?t|do not|never|skip|except|nor|instead of)\b[^.,;:!?]{0,28}$/i;

/** The features the person asked for, in the order of their words; those they said no to are left out. */
export function asksOf(said: string): Feature[] {
  const found: { feature: Feature; at: number }[] = [];
  for (const feature of FEATURES) {
    const pattern = new RegExp(feature.asked.source, feature.asked.flags.includes('g') ? feature.asked.flags : `${feature.asked.flags}g`);
    for (const match of said.matchAll(pattern)) {
      const before = said.slice(Math.max(0, match.index - 40), match.index);
      if (NOT.test(before)) continue;
      found.push({ feature, at: match.index });
      break;
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.feature);
}

/** The asks nothing in the code does. */
export function unmetAsks(said: string, code: string): Feature[] {
  if (!code.trim()) return [];
  return asksOf(said).filter((feature) => !feature.built.test(code));
}

/** What the model is told, once, before it may finish. */
export function unmetAsksFeedback(missing: Feature[]): { feedback: string; notice: string } {
  const names = missing.map((f) => f.name);
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return {
    feedback: `Not finished: the person asked for ${list}, and nothing in the code written for this task does ${missing.length === 1 ? 'it' : 'them'} yet. Add ${missing.length === 1 ? 'it' : 'them'} now with edit_file, in the files that already hold the page, without rewriting what works; check the page once; then finish. If one truly cannot be done, say so plainly in the reply instead of calling it done.`,
    notice: `${list.charAt(0).toUpperCase()}${list.slice(1)} ${missing.length === 1 ? 'was' : 'were'} asked for and not built yet, so FreeAgentCoder sent the task back to add ${missing.length === 1 ? 'it' : 'them'}.`,
  };
}
