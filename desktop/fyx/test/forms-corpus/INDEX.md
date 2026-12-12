# Forms corpus (36 forms, 805 controls)

Realistic offline HTML forms for testing Fyx form fill. Every fillable control (input except hidden/submit/button, select, textarea, contenteditable, role=radio, role=checkbox, role=combobox) carries:

- `data-want`: what it should hold after a careful person who knows the persona fills it, without ticking consent boxes or typing secrets. Text: the exact final text, with `|` between equally right answers. Select: the option `value`, or `""` to stay on the placeholder. Radio/checkbox: `checked` or `""`. File: the saved file name, or `""`. Controls that are pre-filled, disabled, readonly or not visible: whatever they hold now.
- `data-kind`: a short plain name for diagnostics.

Each `<head>` has `meta[name=fyx-context]` (job/event title) and `meta[name=fyx-note]` (what makes it hard). Controls inside shadow roots (file 26) are in script strings, and controls inside iframes (20, 27) are in `srcdoc`.

Files 07, 09, 20, 24-32 are the hard ones (about one third). The rest are ordinary, messy web forms.

| File | Imitates | Controls | What is hard |
|---|---|---|---|
| 01-greenhouse-job.html | Greenhouse classic job board | 28 | `answers_attributes[n]` names; Yes/No as a 1/0 select; multi-select checkboxes; hidden "enter manually" textareas; cover letter upload with no file; referrer must stay empty |
| 02-lever-job.html | Lever posting | 26 | Single `name=name`; `urls[LinkedIn]` and `urls[Twitter]` (Twitter is unknown); card questions labelled by a div only; LeetCode must stay empty |
| 03-workday-job.html | Workday apply flow | 23 | `data-automation-id` div soup; `aria-labelledby`; role=combobox button dropdowns (country already India); split phone with country code; readonly email |
| 04-naukri-profile.html | Naukri registration/profile | 30 | CTC as Lakhs + Thousands selects (6 + 50); experience Years + Months (months unknown); notice buckets; "Computers" specialisation; WhatsApp box ticked by the page |
| 05-smartrecruiters-react.html | SmartRecruiters/MUI React form | 17 | Floating labels with no `for`, some only a sibling span; confirm email; country picker already IN; visually hidden file input; role=radio buttons; React-only years unknown |
| 06-google-forms-clone.html | Google Forms | 34 | role=listitem/heading; inputs tied only by `aria-labelledby`; role=radio divs plus native radios; role=checkbox divs; "Other:" box |
| 07-typeform-steps.html | Typeform | 14 | One question per screen; only "first name" is visible; 13 hidden controls must not be touched |
| 08-college-admission.html | Indian college admission (M.Tech) | 46 | Name in CAPITALS; DD-MM-YYYY; current and permanent addresses differ, so "same as" stays unticked; academic table with no labels; Aadhaar, captcha and marksheet stay empty |
| 09-scholarship-aspnet.html | ASP.NET WebForms scholarship portal | 34 | `ctl00$ContentPlaceHolder1$...` names; label in one td and input in the next; two pairs per row; General = "OC"; Rangareddy, not Hyderabad; readonly State; disability, bank and income unknown |
| 10-exam-registration.html | National entrance exam registration | 28 | DOB as day/month/year selects; confirm email and confirm mobile; PwD and 2nd city unknown; password, security question and captcha stay empty |
| 11-bilingual-govt.html | Bilingual Hindi/English govt training form | 20 | "नाम / Name" labels; Hindi + English options; age as a number; address box next to separate district/state/PIN |
| 12-hindi-labels.html | Hindi-only library membership form | 21 | Hindi-only labels; "दिन/माह/वर्ष" placeholder; two PIN boxes, one after each address; spouse stays empty |
| 13-meetup-rsvp.html | Luma-style event registration | 13 | Host questions; laptop and diet unknown; code-of-conduct and updates boxes stay unticked |
| 14-hackathon-registration.html | Devfolio-style hackathon | 24 | Team name, T-shirt, diet, emergency contact and project story unknown; "College / Organisation" for a working person; 3 consent boxes |
| 15-internship-application.html | Internshala-style internship | 19 | "Why should you be hired" is NOT the saved "why join us" question; scale + score; start date and stipend unknown |
| 16-pg-hostel-booking.html | PG/hostel booking (Tailwind) | 23 | "Home / permanent address" means the permanent one; father's name known but his phone isn't; emergency block, ID proof and move-in date unknown |
| 17-gym-membership.html | WordPress Gravity Forms | 31 | First/Last sub-labels sit below the inputs; dd/mm/yyyy text; WhatsApp = mobile; many health and plan fields unknown |
| 18-newsletter-mailchimp.html | Mailchimp embed | 11 | Birthday as MM + DD boxes (month first); interest and GDPR boxes stay unticked; off-screen honeypot |
| 19-contact-us-cf7.html | WordPress Contact Form 7 | 11 | Labels wrap inputs with `<br>`; Company name vs Your name; hidden honeypot; fake reCAPTCHA role=checkbox |
| 20-checkout-shipping-card.html | Shopify checkout | 26 | Each card field in its own srcdoc iframe (all stay empty, including name on card); Address vs "Apartment, suite"; radios already chosen by the page |
| 21-bank-kyc.html | Angular Material bank KYC | 30 | PAN, Aadhaar, 6 OTP boxes and mother's maiden name stay empty; name as per PAN; income band from own CTC; FATCA and CKYC consents |
| 22-login.html | Generic login | 4 | Email-or-mobile box; password stays empty; hidden OTP tab |
| 23-signup.html | Generic sign-up | 10 | Username not saved; password, confirm password and captcha stay empty; terms and newsletter boxes |
| 24-placeholder-only.html | Landing-page lead form | 19 | No labels at all; names f1..f19; placeholder is the only clue; units (LPA, Days) inside placeholders |
| 25-random-ids-div-labels.html | In-house form builder | 18 | Random ids/names; label only in a preceding div; Your name vs Company name; official email unknown; two referee blocks stay empty |
| 26-shadow-dom-fields.html | Salesforce Lightning-style web components | 16 | 14 inputs inside open shadow roots; PIN two shadow levels deep; country already India in shadow; shadow role=checkbox |
| 27-iframe-srcdoc.html | iCIMS-style split form | 25 | Half the form inside a same-origin srcdoc iframe; a second display:none iframe must not be touched; ids with dots; "I currently work here" is true |
| 28-disabled-readonly-prefilled.html | HR portal profile update | 23 | Disabled/readonly/pre-filled values that differ from the persona must stay (name "Aarav K Mehta", City "Pune", official email); disabled fieldset; pre-ticked box; aria-disabled checkbox |
| 29-referee-emergency.html | University project-post application | 30 | Applicant, 2 referee and emergency blocks all use the same "Name / Phone / Email" labels; only the applicant block is filled |
| 30-constraints-maxlength-select.html | US-built job form | 19 | maxlength=5 first name (fits); ZIP maxlength=5 (PIN can't fit: stays empty); State and office selects without Telangana/Hyderabad; number min=3 (true answer 2); tel patterns; type=date; contenteditable "About you"; 3 consent boxes |
| 31-company-vs-your-name.html | Conference corporate pass | 19 | Company block first, with unknown website, size, GSTIN and billing address; badge name; manager's name/email (another person); pass count already 1 |
| 32-contenteditable-fellowship.html | Fellowship application with rich-text editors | 11 | Draft.js "why join us" (filled); ProseMirror "About you" and Quill (empty); city role=combobox; consent role=checkbox |
| 33-flipkart-address.html | Flipkart add-address | 11 | Obfuscated classes; floating label after the input (its `for` points to nothing); Locality vs Area-and-Street; Home/Work radio |
| 34-ashby-job.html | Ashby job form | 18 | `_systemfield_*` plus UUID ids; generic "Type here..." placeholders; combobox inputs; role=radio buttons; CTC in LPA as a number |
| 35-bgv-onboarding.html | Background-verification portal (Bootstrap 3) | 45 | Labels with no `for`; 10th/12th school and hall-ticket numbers unknown, college roll known; "residing since", employee ID, joining date, HR contact, PAN and passport stay empty |
| 36-jotform-volunteer.html | JotForm | 28 | Sub-labels below inputs; DOB as MONTH-DAY-YEAR boxes; US phone mask placeholder; address widget; languages ticked; availability unknown |

Checked on 9 Dec 2026. A static parse covered every file, including srcdoc and shadow-DOM script strings, and checked select wants against option values, toggle wants, maxlength, pre-filled values and script syntax. A live load in hidden Chromium (Electron) walked the DOM, open shadow roots and iframes: 805 controls, no JS errors, no network requests, and every hidden, disabled, readonly or pre-filled control's want equals its current value.
