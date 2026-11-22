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

/** Requests already told to use React instead of a plain page: said once each, by create_project or write_file. */
const plainSent = new Set<string>();

/**
 * An app that keeps records about to be made as a plain page (create_project's 'static', or its first HTML or script
 * written by hand in a folder with no project): true the first time for a request, so the caller refuses once. The
 * tuition release check did this twice on 22 Nov: once through create_project, once (rc3) by writing index.html,
 * styles.css, storage.js and a 686-line app.js straight away, about 2M tokens either way.
 */
export function plainForRecords(request: string | undefined): boolean {
  const asked = request ?? '';
  if (!KEEPS_RECORDS.test(asked) || PLAIN_ASKED.test(asked) || plainSent.has(asked)) return false;
  plainSent.add(asked);
  return true;
}

export const PLAIN_REFUSED =
  "this is an app that keeps records (things to add, change, mark or list), so set it up with create_project kind 'react': its starter brings the kit, the app's frame and the checks, and keeps the data in the browser for a front end only. A plain HTML page is for a site with nothing to keep. If the person asked for plain HTML, send the same call again.";
