/**
 * A tool for the business's own work (its appointments or bookings to add, change or cancel, its records, who owes),
 * not its public site: an app, even for a kind of business that otherwise starts as a designed site. On 22 Nov a dental
 * clinic's "appointments app" started as the clinic's marketing page, the owner's complaint about the pet salon.
 */
export const OWN_WORK =
  /\b(?:manag(?:e|es|ing|er)|track(?:s|er|ing)?|add,? edit|edit,? (?:or )?(?:cancel|delete|remove)|cancel (?:a|an|the) \w+|today'?s (?:appointments|bookings|orders|visits|classes)|(?:appointments?|bookings?|reservations?|patients?|students?|records?|members?) (?:app|list|manager|tracker|system|book|register)|mark(?:ed)? (?:as )?(?:paid|done|due)|who (?:still )?owes|save in the browser)\b/i;

/** A request for an app that keeps records: its own work (OWN_WORK) or records to add, change, mark or list. */
export const KEEPS_RECORDS = new RegExp(
  `${OWN_WORK.source}|\\b(?:add|edit|delete|remove|mark|track|list of|record)\\w*\\b[^.\\n]{0,40}\\b(?:students?|patients?|members?|customers?|clients?|bookings?|appointments?|orders?|items?|products?|fees?|payments?|expenses?|tasks?|notes?|habits?|records?)\\b`,
  'i',
);

/** The person asked for a plain page in so many words. */
export const PLAIN_ASKED = /\b(?:plain|vanilla|pure)\s+(?:html|js|javascript)\b|\b(?:no|without)\s+(?:react|framework|build step)s?\b|\bsingle\s+html\s+file\b|\bstatic\s+(?:site|page|html)\b/i;

/**
 * Refusals so far per request. Twice, then the plain page is let through: a request worded in a way PLAIN_ASKED does
 * not know ("just one index.html") is never stuck, and a model is not stopped for repeating itself.
 */
const plainSent = new Map<string, number>();
const MOST_REFUSALS = 2;

/**
 * An app that keeps records about to be made as a plain page (create_project's 'static', or its first HTML or script
 * written by hand in a folder with no project): true for the first two tries of a request, so the caller refuses. The
 * tuition release check did this twice on 22 Nov: once through create_project, once (rc3) by writing index.html,
 * styles.css, storage.js and a 686-line app.js straight away, about 2M tokens either way. Refused only once, the pet
 * salon (28 Nov) simply sent its index.html again, as the refusal invited, and hand-wrote 2,373 lines in stock
 * slate and blue: the whole design system was skipped.
 */
export function plainForRecords(request: string | undefined): boolean {
  const asked = request ?? '';
  if (!KEEPS_RECORDS.test(asked) || PLAIN_ASKED.test(asked)) return false;
  const sent = plainSent.get(asked) ?? 0;
  if (sent >= MOST_REFUSALS) return false;
  plainSent.set(asked, sent + 1);
  return true;
}

/** The refusal for this try of the request (call after plainForRecords said true). */
export function plainRefusal(request: string | undefined): string {
  return (plainSent.get(request ?? '') ?? 1) > 1 ? PLAIN_REFUSED_AGAIN : PLAIN_REFUSED;
}

export const PLAIN_REFUSED =
  "this is an app that keeps records (things to add, change, mark or list), so set it up with create_project kind 'react' now: its starter brings the kit (with its icons), the app's frame and the checks, and keeps the data in the browser for a front end only. A plain HTML page is for a site with nothing to keep, and the person did not ask for one.";

export const PLAIN_REFUSED_AGAIN =
  "still an app that keeps records, and the request does not ask for plain HTML. Call create_project with kind 'react' as your next step, then fill the pages it makes: a hand-written page skips the design, the kit and the checks the person is relying on.";
