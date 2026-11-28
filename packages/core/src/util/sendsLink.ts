import type { Workspace } from '../workspace/types';

/**
 * A mailto: link written for a request to email something to someone: it opens the person's own email app with the
 * message filled in, and sends nothing. The desk upgrade asked for "a button that emails the invoice to the customer's
 * email address"; three runs in a row (28 Nov) wrote mailto:, no .env.example and no word on keys, although the build
 * playbook says a mailto: link is not "sent". Said right after the write, once per project, while it is cheap to change.
 */

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|html?)$/i;
const MAILTO = /\bmailto:/i;
/** Emailing something to someone: the invoice, a receipt or a reminder, to the customer or their address. */
const ASKS_TO_EMAIL =
  /\be-?mail(?:s|ed|ing)?\b[^.\n]{0,60}\b(?:invoices?|receipts?|reminders?|bills?|reports?|confirmations?|to (?:the |each |every )?(?:customers?|clients?|patients?|students?|parents?|guests?|members?|users?|them|their)|(?:customer|client|patient|student|parent|guest|member|user)'?s? (?:e-?mail|address))/i;
/** The person asked for the link itself, or for their own email app. */
const WANTS_THE_LINK = /\bmailto\b|\b(?:their|my|the shop'?s?|own) (?:e-?mail|mail) app\b/i;
/** Already sent through a service, or its keys read. */
const SENDS = /emailjs|resend|sendgrid|mailgun|postmark|nodemailer|import\.meta\.env\.VITE_\w*(?:MAIL|EMAIL)/i;

const said = new Set<string>();

export function asksToEmail(request: string | undefined): boolean {
  return !!request && ASKS_TO_EMAIL.test(request) && !WANTS_THE_LINK.test(request);
}

export async function sendsLinkNote(ws: Workspace, paths: string[], request: string | undefined): Promise<string | undefined> {
  if (!asksToEmail(request)) return undefined;
  for (const file of paths.filter((p) => CODE.test(p))) {
    const text = (await ws.readFile(file).catch(() => '')) ?? '';
    if (!MAILTO.test(text) || SENDS.test(text)) continue;
    const id = ws.root;
    if (said.has(id)) return undefined;
    said.add(id);
    return `Problem: ${ws.relative(file)} emails with a mailto: link, which only opens the person's own email app with the message filled in; nothing is sent. The request asks for it to be emailed, so send it from the browser with EmailJS (npm install @emailjs/browser), its keys read from .env as VITE_EMAILJS_SERVICE_ID, VITE_EMAILJS_TEMPLATE_ID and VITE_EMAILJS_PUBLIC_KEY. Write .env.example naming each key with where to get it (dashboard.emailjs.com), keep the mailto: link only as the way out while the keys are missing, with a line saying email is not set up yet, and end your reply with what the person has to add.`;
  }
  return undefined;
}
