/**
 * Landing pages from a library of sections, instead of a page every model writes from scratch. Each kind of site
 * (a bakery, a SaaS product, an agency, a clinic, a shop, an event) has its own sequence of sections, and each
 * section has several designs; which designs a site gets follows from its name, so two bakeries come out as two
 * different pages, and every design reads the site's tokens (style.css), so a direction restyles all of it. The
 * words are a starting point to be replaced; facts only the owner knows (prices, hours, an address, quotes, figures,
 * clients) are marked data-fill and never presented as real.
 */
import { componentName, sectionComponent } from './jsx';
import { LOOKS, type Look } from './starters';
import { factsOf, finishedSections, headlineOf, offerLabel, ownWords, type Composition, type SiteWords } from './siteWords';

/* ------------------------------------------------------------------ content */

interface Feature {
  icon: IconName;
  title: string;
  text: string;
}
interface Offer {
  name: string;
  text: string;
  price: string;
  photo: string;
}
interface Plan {
  name: string;
  price: string;
  per: string;
  text: string;
  items: string[];
  featured?: boolean;
}

/** What one kind of site says, section by section, until the owner's own words replace it. */
export interface Copy {
  nav: string[];
  cta: string;
  cta2: string;
  strip: string;
  eyebrow: string;
  /** Two lines, split by "|"; a word in *stars* is set in italic. */
  title: string;
  trust: string;
  heroPhoto: string;
  logos: string[];
  stats: [string, string][];
  rating: string;
  featuresEyebrow: string;
  featuresTitle: string;
  features: Feature[];
  rows: { title: string; text: string; photo: string }[];
  stepsTitle: string;
  steps: [string, string][];
  offerEyebrow: string;
  offerTitle: string;
  offers: Offer[];
  menu: { title: string; items: [string, string, string][] }[];
  services: [string, string, string][];
  showcaseTitle: string;
  showcaseText: string;
  gallery: string[];
  quotes: [string, string, string][];
  pricingTitle: string;
  plans: Plan[];
  faqs: [string, string][];
  ctaTitle: string;
  ctaText: string;
  ctaButton: string;
  visitTitle: string;
  facts: [string, string][];
  visitPhoto: string;
  columns: [string, string[]][];
  /** The people someone visiting meets: name, role, the portrait wanted. */
  team?: [string, string, string][];
  teamTitle?: string;
}

const FOOD: Copy = {
  nav: ['Menu', 'About', 'Visit'],
  cta: 'Order ahead',
  cta2: 'See the menu',
  strip: 'Fresh from the oven every morning. Order ahead for pickup.',
  eyebrow: 'Neighbourhood kitchen',
  title: 'Made by hand,|*every* morning.',
  trust: 'Open daily · Order ahead for pickup',
  heroPhoto: 'a close, warm photo of the signature dish or bake',
  logos: [],
  stats: [['—', 'Years baking'], ['—', 'Things on the menu'], ['—', 'Regulars a week']],
  rating: 'The kind of place you plan your morning around.',
  featuresEyebrow: 'Why people come back',
  featuresTitle: 'Simple things, done properly.',
  features: [
    { icon: 'leaf', title: 'Real ingredients', text: 'Flour, butter and fruit from people we know, and nothing we would not eat ourselves.' },
    { icon: 'clock', title: 'Baked today', text: 'Everything on the counter was made this morning. What is left at close goes to good homes.' },
    { icon: 'cup', title: 'Stay a while', text: 'Good coffee, a seat by the window and no rush to leave.' },
    { icon: 'heart', title: 'For every table', text: 'Something for every diet, marked clearly, and happy to tell you what is in it.' },
    { icon: 'bag', title: 'Order ahead', text: 'Pick your order up on your way, or order for a party a few days before.' },
    { icon: 'star', title: 'Seasonal specials', text: 'A short menu that changes with what is good right now.' },
  ],
  rows: [
    { title: 'Started small, still is.', text: 'A short story of how the place began, who runs it, and what they care about. Two or three sentences in the owner’s words.', photo: 'the owners or the team at work' },
    { title: 'The way we make it.', text: 'What makes the food here different: the slow dough, the morning bake, the recipe someone’s grandmother gave.', photo: 'hands at work: shaping dough, plating' },
    { title: 'A table for the occasion.', text: 'Birthdays, office mornings and celebrations: what can be ordered for them and how far ahead.', photo: 'a spread for an event or a celebration cake' },
  ],
  stepsTitle: 'Ordering for later',
  steps: [['Choose', 'Pick from the menu or ask for something special.'], ['Order', 'Call, message or order online, a day ahead for big orders.'], ['Collect', 'Pick it up fresh, boxed and ready to go.']],
  offerEyebrow: 'From the counter',
  offerTitle: 'Favourites',
  offers: [
    { name: 'Signature item', text: 'What it is and why people order it.', price: '—', photo: 'the signature item, close up' },
    { name: 'Seasonal special', text: 'What is on right now, while it lasts.', price: '—', photo: 'the seasonal special' },
    { name: 'For sharing', text: 'A box or a platter for a table of friends.', price: '—', photo: 'a box or platter for sharing' },
  ],
  menu: [
    { title: 'Mornings', items: [['Item name', 'A short line on what is in it.', '—'], ['Item name', 'A short line on what is in it.', '—'], ['Item name', 'A short line on what is in it.', '—'], ['Item name', 'A short line on what is in it.', '—']] },
    { title: 'All day', items: [['Item name', 'A short line on what is in it.', '—'], ['Item name', 'A short line on what is in it.', '—'], ['Item name', 'A short line on what is in it.', '—'], ['Item name', 'A short line on what is in it.', '—']] },
  ],
  services: [['Catering', 'Trays and boxes for offices and parties.', 'from —'], ['Celebration orders', 'Made to order, a few days ahead.', 'from —'], ['Wholesale', 'For cafés and shops nearby.', 'Ask us']],
  showcaseTitle: 'Inside',
  showcaseText: 'A few words on the room, the light and the smell of the place first thing in the morning.',
  gallery: ['the counter in the morning', 'a signature item', 'the room, with people', 'a detail: flour, steam, a cup', 'the front of the shop'],
  quotes: [['A short quote from a real customer, in their words.', 'Customer name', 'Regular'], ['Another short quote from a real review.', 'Customer name', 'Review'], ['A third quote, about a celebration order.', 'Customer name', 'Customer']],
  pricingTitle: 'Order sizes',
  plans: [
    { name: 'Small box', price: '—', per: 'serves —', text: 'For a small table.', items: ['A selection of favourites', 'Boxed to carry'] },
    { name: 'Party tray', price: '—', per: 'serves —', text: 'For an office or a party.', items: ['A larger selection', 'Ready at the time you pick', 'Labels for allergens'], featured: true },
  ],
  faqs: [['Do you take orders?', 'How far ahead, how to order, and how to pay.'], ['Is there something for my diet?', 'What is gluten-free, vegan or nut-free, and how it is marked.'], ['Can I sit in?', 'How many seats there are and whether to book.'], ['Do you deliver?', 'Where, when and for how much, or only pickup.']],
  ctaTitle: 'Come by, or order ahead.',
  ctaText: 'The best of the day goes early. Order ahead and it will be waiting for you.',
  ctaButton: 'Order ahead',
  visitTitle: 'Find us',
  facts: [['Address', 'Street and number, area'], ['Hours', 'Days and opening times'], ['Phone', 'The phone number'], ['Orders', 'How to order ahead']],
  visitPhoto: 'the shop front or a map of the street',
  teamTitle: 'The people behind the counter',
  team: [['Name', 'Head baker', 'a portrait of the head baker at work'], ['Name', 'Pastry', 'a portrait of the pastry chef'], ['Name', 'Front of house', 'a portrait of the person who serves at the counter']],
  columns: [['Visit', ['Address', 'Hours', 'Directions']], ['Order', ['Menu', 'Order ahead', 'Catering']], ['Follow', ['Instagram', 'Facebook', 'Newsletter']]],
};

const SAAS: Copy = {
  nav: ['Product', 'How it works', 'Pricing', 'FAQ'],
  cta: 'Start free',
  cta2: 'See how it works',
  strip: 'New: say what is new in a few words. Read more →',
  eyebrow: 'For teams that ship',
  title: 'Do the work,|*not* the busywork.',
  trust: 'Free to start · No card needed',
  heroPhoto: 'the product screen',
  logos: ['Northwind', 'Lumen', 'Atlas', 'Fernway', 'Quill', 'Harbor'],
  stats: [['—', 'Teams using it'], ['—', 'Hours saved a week'], ['—', 'Uptime']],
  rating: 'Rated by the teams who use it every day.',
  featuresEyebrow: 'What it does',
  featuresTitle: 'Everything in one place, nothing in the way.',
  features: [
    { icon: 'bolt', title: 'Set up in minutes', text: 'Connect what you already use and see your work in one view the same afternoon.' },
    { icon: 'chart', title: 'See what matters', text: 'The few numbers that tell you how things are going, updated as they change.' },
    { icon: 'chat', title: 'Work together', text: 'Comments, mentions and handoffs where the work is, not in another tab.' },
    { icon: 'shield', title: 'Safe by default', text: 'Permissions, audit history and encryption without a setup project.' },
    { icon: 'spark', title: 'Automate the repeats', text: 'Turn the steps you do every week into rules that run by themselves.' },
    { icon: 'plug', title: 'Fits your stack', text: 'Works with the tools your team already lives in.' },
  ],
  rows: [
    { title: 'One view of the whole job.', text: 'What the product shows first, and why it saves a meeting.', photo: 'the main screen of the product' },
    { title: 'Rules that run themselves.', text: 'How automation takes the repeated steps off the team.', photo: 'the automation screen' },
    { title: 'Reports without spreadsheets.', text: 'The numbers people ask for, ready when they ask.', photo: 'the reports screen' },
  ],
  stepsTitle: 'Up and running in three steps',
  steps: [['Connect', 'Link the tools you use; nothing to install.'], ['Set up', 'Pick a template or start from your own process.'], ['Work', 'Invite the team and let the busywork run itself.']],
  offerEyebrow: 'Use cases',
  offerTitle: 'Built for how your team works',
  offers: [
    { name: 'Operations', text: 'Keep every request moving.', price: '', photo: 'the product used by an operations team' },
    { name: 'Product teams', text: 'Plan, ship and learn faster.', price: '', photo: 'the product used by a product team' },
    { name: 'Agencies', text: 'Every client in one place.', price: '', photo: 'the product used by an agency' },
  ],
  menu: [],
  services: [['Starter', 'For small teams getting going.', '—'], ['Team', 'For growing teams.', '—'], ['Enterprise', 'For larger organisations.', 'Talk to us']],
  showcaseTitle: 'See it work',
  showcaseText: 'One sentence on the moment the product earns its keep.',
  gallery: ['product screen: overview', 'product screen: detail', 'product screen: reports', 'product on a phone', 'the team using it'],
  quotes: [['A short quote from a real customer about what changed.', 'Name', 'Role, Company'], ['Another short quote about time saved.', 'Name', 'Role, Company'], ['A third quote about setup or support.', 'Name', 'Role, Company']],
  pricingTitle: 'Simple pricing',
  plans: [
    { name: 'Starter', price: '—', per: '/month', text: 'For individuals and small teams.', items: ['The core features', 'Up to — people', 'Email support'] },
    { name: 'Team', price: '—', per: '/month', text: 'For teams that need more.', items: ['Everything in Starter', 'Automation', 'Priority support'], featured: true },
    { name: 'Business', price: '—', per: '/month', text: 'For larger organisations.', items: ['Everything in Team', 'Single sign-on', 'A named contact'] },
  ],
  faqs: [['Is there a free plan?', 'What is free, for how long, and what needs a paid plan.'], ['How long does setup take?', 'What happens in the first hour and the first week.'], ['Can I cancel any time?', 'How cancelling works and what happens to your data.'], ['Is my data safe?', 'Where it is stored and how it is protected.'], ['Do you integrate with my tools?', 'Which tools connect and how.']],
  ctaTitle: 'Give your team its time back.',
  ctaText: 'Start free and see your work in one place today.',
  ctaButton: 'Start free',
  visitTitle: 'Talk to us',
  facts: [['Email', 'The contact email'], ['Sales', 'How to reach sales'], ['Support', 'Where to get help']],
  visitPhoto: 'the team or the office',
  columns: [['Product', ['Features', 'Pricing', 'Changelog']], ['Company', ['About', 'Careers', 'Contact']], ['Resources', ['Docs', 'Guides', 'Status']]],
};

const AGENCY: Copy = {
  nav: ['Work', 'Services', 'Studio', 'Contact'],
  cta: 'Start a project',
  cta2: 'See the work',
  strip: 'Now booking projects for the next season.',
  eyebrow: 'Independent studio',
  title: 'Brands people|*remember*.',
  trust: 'Strategy · Identity · Digital',
  heroPhoto: 'a striking piece of recent work',
  logos: ['Client one', 'Client two', 'Client three', 'Client four', 'Client five'],
  stats: [['—', 'Years'], ['—', 'Projects'], ['—', 'Countries']],
  rating: 'Work that moves the numbers, and the people.',
  featuresEyebrow: 'Services',
  featuresTitle: 'From the first idea to the launch.',
  features: [
    { icon: 'spark', title: 'Strategy', text: 'Where the brand stands, who it speaks to and what it promises.' },
    { icon: 'pen', title: 'Identity', text: 'Names, marks, type and colour that hold together everywhere.' },
    { icon: 'screen', title: 'Digital', text: 'Sites and products people enjoy using.' },
    { icon: 'film', title: 'Content', text: 'Photography, film and words that tell the story.' },
    { icon: 'chart', title: 'Growth', text: 'Campaigns measured by what they change.' },
    { icon: 'chat', title: 'Workshops', text: 'Getting the whole team behind one direction.' },
  ],
  rows: [
    { title: 'Selected project one.', text: 'The brief, what was made and one outcome, in a sentence each.', photo: 'project one hero image' },
    { title: 'Selected project two.', text: 'The brief, what was made and one outcome, in a sentence each.', photo: 'project two hero image' },
    { title: 'Selected project three.', text: 'The brief, what was made and one outcome, in a sentence each.', photo: 'project three hero image' },
  ],
  stepsTitle: 'How we work',
  steps: [['Listen', 'Workshops and research to find the real problem.'], ['Shape', 'A direction, then the system that carries it.'], ['Make', 'Design and build, reviewed every week.'], ['Launch', 'Out in the world, then measured.']],
  offerEyebrow: 'Selected work',
  offerTitle: 'Recent projects',
  offers: [
    { name: 'Project name', text: 'Sector · Year', price: '', photo: 'project cover' },
    { name: 'Project name', text: 'Sector · Year', price: '', photo: 'project cover' },
    { name: 'Project name', text: 'Sector · Year', price: '', photo: 'project cover' },
  ],
  menu: [],
  services: [['Brand strategy', 'Positioning, naming and voice.', '—'], ['Visual identity', 'Logo, type, colour and guidelines.', '—'], ['Websites', 'Design and build, ready to grow.', '—'], ['Campaigns', 'Ideas and content for launch.', '—']],
  showcaseTitle: 'In the studio',
  showcaseText: 'What a week here looks like, and who you will work with.',
  gallery: ['project one', 'project two', 'the studio', 'project three detail', 'the team'],
  quotes: [['A short quote from a client about the result.', 'Name', 'Role, Company'], ['A quote about working together.', 'Name', 'Role, Company'], ['A quote about the impact.', 'Name', 'Role, Company']],
  pricingTitle: 'Ways to work together',
  plans: [
    { name: 'Sprint', price: '—', per: 'from', text: 'A focused two-week project.', items: ['One clear deliverable', 'Two review rounds'] },
    { name: 'Project', price: '—', per: 'from', text: 'Identity or a website, start to launch.', items: ['Strategy to launch', 'Weekly reviews', 'Launch support'], featured: true },
    { name: 'Partner', price: '—', per: 'a month', text: 'An ongoing creative team.', items: ['A set number of days a month', 'One team that knows you'] },
  ],
  faqs: [['How long does a project take?', 'Typical timelines for each kind of project.'], ['What does it cost?', 'How projects are priced and what is included.'], ['Do you work remotely?', 'Where the team is and how meetings work.'], ['What do you need from us?', 'Who should be involved and when.']],
  ctaTitle: 'Have a project in mind?',
  ctaText: 'Tell us about it. We reply within two working days.',
  ctaButton: 'Start a project',
  visitTitle: 'Get in touch',
  facts: [['Email', 'The studio email'], ['Studio', 'City, country'], ['New business', 'Who to contact']],
  visitPhoto: 'the studio',
  columns: [['Studio', ['About', 'Team', 'Careers']], ['Work', ['Projects', 'Services', 'Process']], ['Elsewhere', ['Instagram', 'LinkedIn', 'Behance']]],
};

const LOCAL: Copy = {
  nav: ['Services', 'About', 'Reviews', 'Contact'],
  cta: 'Book a visit',
  cta2: 'Our services',
  strip: 'Now taking new bookings. Call or book online.',
  eyebrow: 'Trusted locally',
  title: 'Care you can|*count* on.',
  trust: 'Book online · Same-week appointments',
  heroPhoto: 'the team or the space, welcoming',
  logos: [],
  stats: [['—', 'Years serving the area'], ['—', 'Happy clients'], ['—', 'Average rating']],
  rating: 'What our clients say after their first visit.',
  featuresEyebrow: 'Why choose us',
  featuresTitle: 'Experienced, friendly, on time.',
  features: [
    { icon: 'shield', title: 'Qualified team', text: 'Who does the work, and the training and licences they hold.' },
    { icon: 'clock', title: 'On time', text: 'Appointments that start when they should, and clear times for every job.' },
    { icon: 'heart', title: 'Personal care', text: 'Time to listen and explain, never a rush.' },
    { icon: 'star', title: 'Clear prices', text: 'What things cost before we start, with no surprises after.' },
    { icon: 'map', title: 'Close by', text: 'Where we are, parking, and the areas we cover.' },
    { icon: 'phone', title: 'Easy to reach', text: 'Call, message or book online, whichever suits you.' },
  ],
  rows: [
    { title: 'Your first visit.', text: 'What happens when you arrive, how long it takes and what to bring.', photo: 'a calm first visit: a welcome at the front desk' },
    { title: 'A space that feels right.', text: 'What the place is like when you arrive.', photo: 'the reception or the treatment room' },
    { title: 'After your visit.', text: 'The follow-up and care that come with every appointment.', photo: 'a client being helped' },
  ],
  stepsTitle: 'How booking works',
  steps: [['Book', 'Pick a time online or call us.'], ['Visit', 'Come in, we take it from there.'], ['Follow up', 'Advice and a next date if you need one.']],
  offerEyebrow: 'Services',
  offerTitle: 'What we can do for you',
  offers: [
    { name: 'Service one', text: 'What it is and who it is for.', price: 'from —', photo: 'service one' },
    { name: 'Service two', text: 'What it is and who it is for.', price: 'from —', photo: 'service two' },
    { name: 'Service three', text: 'What it is and who it is for.', price: 'from —', photo: 'service three' },
  ],
  menu: [],
  services: [['Service one', 'What it includes and how long it takes.', 'from —'], ['Service two', 'What it includes and how long it takes.', 'from —'], ['Service three', 'What it includes and how long it takes.', 'from —'], ['Service four', 'What it includes and how long it takes.', 'from —']],
  showcaseTitle: 'Inside',
  showcaseText: 'What a visit feels like, from the door to the chair.',
  gallery: ['the space', 'the team at work', 'a detail of the work', 'the waiting area', 'the front door'],
  quotes: [['A short quote from a real client.', 'Client name', 'Client'], ['Another short quote from a real review.', 'Client name', 'Review'], ['A third quote.', 'Client name', 'Client']],
  pricingTitle: 'Prices',
  plans: [
    { name: 'First visit', price: '—', per: '', text: 'A first appointment and a plan.', items: ['Consultation', 'A clear plan and price'] },
    { name: 'Standard', price: '—', per: '', text: 'Our most booked service.', items: ['The full service', 'Aftercare advice'], featured: true },
    { name: 'Package', price: '—', per: '', text: 'A course of visits.', items: ['Several visits', 'Priority booking'] },
  ],
  faqs: [['How do I book?', 'Online, by phone or in person, and how far ahead.'], ['What does it cost?', 'Prices for each service and how to pay.'], ['Do I need to prepare?', 'What to bring and what to expect.'], ['Can I cancel?', 'The cancellation policy.']],
  ctaTitle: 'Ready when you are.',
  ctaText: 'Book online in a minute, or call and we will find a time.',
  ctaButton: 'Book a visit',
  visitTitle: 'Visit us',
  facts: [['Address', 'Street and number, area'], ['Hours', 'Days and opening times'], ['Phone', 'The phone number'], ['Email', 'The email address']],
  visitPhoto: 'the front of the place or a map',
  teamTitle: 'The people you will meet',
  team: [['Name', 'Founder', 'a friendly portrait of the founder'], ['Name', 'Specialist', 'a portrait of a specialist at work'], ['Name', 'Specialist', 'a portrait of another specialist'], ['Name', 'Front desk', 'a portrait of the person who welcomes visitors']],
  columns: [['Visit', ['Address', 'Hours', 'Parking']], ['Services', ['All services', 'Prices', 'Book']], ['Follow', ['Instagram', 'Facebook', 'Google reviews']]],
};

const SHOP: Copy = {
  nav: ['Shop', 'Collections', 'About', 'Help'],
  cta: 'Shop now',
  cta2: 'New arrivals',
  strip: 'Free shipping over a set amount · Easy returns',
  eyebrow: 'New collection',
  title: 'Made to be|*kept*.',
  trust: 'Free returns · Secure checkout',
  heroPhoto: 'the hero product in a lifestyle setting',
  logos: [],
  stats: [['—', 'Orders shipped'], ['—', 'Average rating'], ['—', 'Countries']],
  rating: 'Loved by customers, and they say so.',
  featuresEyebrow: 'Why shop with us',
  featuresTitle: 'Good things, sent well.',
  features: [
    { icon: 'bag', title: 'Free shipping', text: 'On orders over a set amount, wherever we ship.' },
    { icon: 'refresh', title: 'Easy returns', text: 'Changed your mind? Send it back within a set number of days.' },
    { icon: 'leaf', title: 'Made to last', text: 'Materials and makers we are proud of.' },
    { icon: 'shield', title: 'Secure checkout', text: 'Pay the way you like, safely.' },
    { icon: 'chat', title: 'Real help', text: 'Questions answered by people, quickly.' },
    { icon: 'star', title: 'Loved by customers', text: 'What people say after their order arrives.' },
  ],
  rows: [
    { title: 'Designed with care.', text: 'The idea behind the collection and the people who make it.', photo: 'the maker or the workshop' },
    { title: 'Materials that matter.', text: 'What things are made of and why it lasts.', photo: 'a close-up of the material' },
    { title: 'Packed by hand.', text: 'How orders are packed and sent.', photo: 'an order being packed' },
  ],
  stepsTitle: 'How ordering works',
  steps: [['Choose', 'Find what you love.'], ['Order', 'Check out securely.'], ['Enjoy', 'Delivered to your door.']],
  offerEyebrow: 'Bestsellers',
  offerTitle: 'Most loved',
  offers: [
    { name: 'Product name', text: 'A short line on the product.', price: '—', photo: 'product one on a plain background' },
    { name: 'Product name', text: 'A short line on the product.', price: '—', photo: 'product two on a plain background' },
    { name: 'Product name', text: 'A short line on the product.', price: '—', photo: 'product three on a plain background' },
    { name: 'Product name', text: 'A short line on the product.', price: '—', photo: 'product four on a plain background' },
  ],
  menu: [],
  services: [],
  showcaseTitle: 'The collection',
  showcaseText: 'A sentence about the season’s collection.',
  gallery: ['collection lifestyle photo', 'product detail', 'product in use', 'collection flat lay', 'the shop or studio'],
  quotes: [['A short review from a real customer.', 'Customer name', 'Verified buyer'], ['Another short review.', 'Customer name', 'Verified buyer'], ['A third review.', 'Customer name', 'Verified buyer']],
  pricingTitle: 'Bundles',
  plans: [],
  faqs: [['How long does shipping take?', 'Delivery times and costs for each place you ship to.'], ['What is your returns policy?', 'How many days, and how to send something back.'], ['How do I find my size?', 'Where the size guide is.'], ['Can I change my order?', 'How long after ordering, and how.']],
  ctaTitle: 'First to know.',
  ctaText: 'New pieces and the occasional offer, a few times a month.',
  ctaButton: 'Subscribe',
  visitTitle: 'Help',
  facts: [['Email', 'The help email'], ['Shipping', 'Where and how fast'], ['Returns', 'How many days']],
  visitPhoto: 'the shop or the studio',
  columns: [['Shop', ['New', 'Bestsellers', 'Gift cards']], ['Help', ['Shipping', 'Returns', 'Contact']], ['About', ['Our story', 'Makers', 'Journal']]],
};

const EVENT: Copy = {
  nav: ['About', 'Schedule', 'Tickets', 'FAQ'],
  cta: 'Get tickets',
  cta2: 'See the schedule',
  strip: 'Early tickets on sale now.',
  eyebrow: 'Date · City',
  title: 'One day.|*Everyone* who matters.',
  trust: 'Date · Venue · City',
  heroPhoto: 'a crowd or the stage at a past edition',
  logos: ['Partner', 'Partner', 'Partner', 'Partner', 'Partner'],
  stats: [['—', 'Speakers'], ['—', 'Sessions'], ['—', 'Attendees']],
  rating: 'Last year, in the words of the people who came.',
  featuresEyebrow: 'Why come',
  featuresTitle: 'Talks, people and a day to remember.',
  features: [
    { icon: 'chat', title: 'Talks that matter', text: 'Speakers who have done the thing, saying what they learned.' },
    { icon: 'heart', title: 'People to meet', text: 'Time and space built in for real conversations.' },
    { icon: 'spark', title: 'Hands-on sessions', text: 'Workshops where you leave with something made.' },
    { icon: 'map', title: 'A great venue', text: 'Where it is and why it is worth the trip.' },
    { icon: 'cup', title: 'Food and drink', text: 'Breaks you will look forward to.' },
    { icon: 'film', title: 'Recorded', text: 'Every talk recorded for ticket holders.' },
  ],
  rows: [
    { title: 'The main stage.', text: 'The headline talks and who gives them.', photo: 'the main stage' },
    { title: 'Workshops.', text: 'Smaller rooms, hands-on, limited places.', photo: 'a workshop session' },
    { title: 'The evening.', text: 'Where the day ends and conversations continue.', photo: 'the evening reception' },
  ],
  stepsTitle: 'Schedule',
  steps: [['Morning', 'Doors open, welcome and the opening talk.'], ['Midday', 'Talks and workshops in parallel.'], ['Afternoon', 'The headline sessions.'], ['Evening', 'Drinks and conversation.']],
  offerEyebrow: 'Speakers',
  offerTitle: 'Who is speaking',
  offers: [
    { name: 'Speaker name', text: 'Role, organisation', price: '', photo: 'speaker portrait' },
    { name: 'Speaker name', text: 'Role, organisation', price: '', photo: 'speaker portrait' },
    { name: 'Speaker name', text: 'Role, organisation', price: '', photo: 'speaker portrait' },
    { name: 'Speaker name', text: 'Role, organisation', price: '', photo: 'speaker portrait' },
  ],
  menu: [],
  services: [],
  showcaseTitle: 'Last year',
  showcaseText: 'A sentence about the last edition.',
  gallery: ['the crowd', 'a speaker on stage', 'people talking at a break', 'a workshop', 'the venue outside'],
  quotes: [['A short quote from someone who came last year.', 'Name', 'Role'], ['Another short quote.', 'Name', 'Role'], ['A third quote.', 'Name', 'Role']],
  pricingTitle: 'Tickets',
  plans: [
    { name: 'Early', price: '—', per: '', text: 'While they last.', items: ['All talks', 'Lunch and breaks'] },
    { name: 'Standard', price: '—', per: '', text: 'The full day.', items: ['All talks and workshops', 'Lunch and breaks', 'Recordings'], featured: true },
    { name: 'Team', price: '—', per: '', text: 'For a group.', items: ['Several tickets', 'One invoice'] },
  ],
  faqs: [['When and where is it?', 'The date, the venue and how to get there.'], ['What is included?', 'What each ticket covers.'], ['Can I get a refund?', 'The refund and transfer policy.'], ['Is it accessible?', 'Access at the venue and how to ask for help.']],
  ctaTitle: 'See you there.',
  ctaText: 'Tickets are limited. Get yours while they last.',
  ctaButton: 'Get tickets',
  visitTitle: 'The venue',
  facts: [['Date', 'The date'], ['Venue', 'The venue and address'], ['Getting there', 'Transport and parking']],
  visitPhoto: 'the venue',
  columns: [['Event', ['About', 'Schedule', 'Speakers']], ['Tickets', ['Buy', 'Groups', 'Refunds']], ['Contact', ['Email', 'Press', 'Sponsors']]],
};

/** The words for each kind of site; kinds without their own borrow the nearest. */
const COPY: Record<string, Copy> = { food: FOOD, saas: SAAS, app: SAAS, agency: AGENCY, local: LOCAL, property: LOCAL, shop: SHOP, event: EVENT, course: SAAS, nonprofit: LOCAL };

/**
 * The words of a kind's own business inside a wider kind: a gym is a local business but not a clinic ("Care you can
 * count on", "Personal care"), a restaurant serves food but is not a bakery ("Fresh from the oven", "Order ahead"), as
 * the 22 Nov brief shots showed. Only what is true of any such place: the person's own facts (a free first class, the
 * prices) are the agent's to fill from the brief.
 */
const FITNESS: Copy = {
  ...LOCAL,
  nav: ['Classes', 'Plans', 'Coaches', 'Visit'],
  cta: 'Book a class',
  cta2: 'See the plans',
  strip: 'Book a class online in a minute.',
  eyebrow: 'Train with us',
  title: 'Stronger,|*every* week.',
  trust: 'Book online · Coached classes',
  heroPhoto: 'members training on the gym floor',
  stats: [['—', 'Classes a week'], ['—', 'Members'], ['—', 'Average rating']],
  rating: 'What members say after their first month.',
  featuresEyebrow: 'Why train here',
  featuresTitle: 'Coaching that meets you where you are.',
  features: [
    { icon: 'star', title: 'Qualified coaches', text: 'Who coaches each class, and the training they hold.' },
    { icon: 'clock', title: 'Class times', text: 'When classes run through the day and the week.' },
    { icon: 'heart', title: 'Every level', text: 'How each class scales, from a first session to a hard one.' },
    { icon: 'shield', title: 'Clean and safe', text: 'How the floor and the kit are kept, and who is on hand.' },
    { icon: 'map', title: 'Close by', text: 'Where the gym is, parking, and how to find it.' },
    { icon: 'phone', title: 'Book from your phone', text: 'Pick a class and a time in a minute.' },
  ],
  rows: [
    { title: 'Your first session.', text: 'What happens when you arrive, who meets you and what to bring.', photo: 'a coach welcoming a new member' },
    { title: 'The floor.', text: 'The space and the kit you will train with.', photo: 'the gym floor and its equipment' },
    { title: 'Progress you can see.', text: 'How coaches track what you lift, run or hold.', photo: 'a coach and a member reviewing progress' },
  ],
  stepsTitle: 'How to start',
  steps: [['Book', 'Pick a class and a time that suit you.'], ['Train', 'Meet your coach and get going.'], ['Choose a plan', 'The plan that fits how often you come.']],
  offerEyebrow: 'Classes',
  offerTitle: 'Find your class',
  offers: [
    { name: 'Strength', text: 'What the class is and who it is for.', price: 'from —', photo: 'a strength class' },
    { name: 'Conditioning', text: 'What the class is and who it is for.', price: 'from —', photo: 'a conditioning class' },
    { name: 'Mobility', text: 'What the class is and who it is for.', price: 'from —', photo: 'a mobility class' },
  ],
  services: [['Strength', 'What it includes and how long it takes.', 'from —'], ['Conditioning', 'What it includes and how long it takes.', 'from —'], ['Mobility', 'What it includes and how long it takes.', 'from —'], ['Personal training', 'What it includes and how long it takes.', 'from —']],
  showcaseTitle: 'Inside the gym',
  showcaseText: 'The floor, the kit and the people you will train with.',
  gallery: ['the gym floor', 'a class in progress', 'the free weights', 'the changing rooms', 'the front door'],
  quotes: [['A short quote from a real member.', 'Member name', 'Member'], ['Another short quote from a real review.', 'Member name', 'Review'], ['A third quote.', 'Member name', 'Member']],
  pricingTitle: 'Plans',
  plans: [
    { name: 'Drop in', price: '—', per: 'a class', text: 'One class, when it suits you.', items: ['One class'] },
    { name: 'Monthly', price: '—', per: 'a month', text: 'The plan most members choose.', items: ['What it includes'], featured: true },
    { name: 'Class pack', price: '—', per: '', text: 'A set of classes to use as you like.', items: ['How many classes', 'How long it lasts'] },
  ],
  faqs: [['Do I need to be fit to start?', 'How classes scale for a first session.'], ['What should I bring?', 'What to wear and bring.'], ['Can I pause my plan?', 'How pausing or cancelling works.'], ['How do I book?', 'Online, by phone or at the desk.']],
  ctaTitle: 'Ready to start?',
  ctaText: 'Book a class online in a minute, or drop in and say hello.',
  ctaButton: 'Book a class',
  teamTitle: 'Your coaches',
  team: [['Name', 'Head coach', 'a portrait of the head coach'], ['Name', 'Coach', 'a portrait of a coach at work'], ['Name', 'Coach', 'a portrait of another coach'], ['Name', 'Front desk', 'a portrait of the person who welcomes members']],
};

const RESTAURANT: Copy = {
  ...FOOD,
  nav: ['Menu', 'About', 'Reservations', 'Visit'],
  cta: 'Book a table',
  cta2: 'See the menu',
  strip: 'Book a table online, or call us.',
  eyebrow: 'Our kitchen',
  title: 'A table,|*waiting* for you.',
  trust: 'Book online · Walk-ins welcome when there is room',
  heroPhoto: 'a plated signature dish on the table',
  stats: [['—', 'Years cooking'], ['—', 'Dishes on the menu'], ['—', 'Covers a night']],
  rating: 'The kind of place you book again before you leave.',
  features: [
    { icon: 'leaf', title: 'Real ingredients', text: 'Where the produce comes from, and what is in season.' },
    { icon: 'clock', title: 'Cooked to order', text: 'Every dish made when you order it.' },
    { icon: 'cup', title: 'Stay a while', text: 'A table that is yours for the evening, with no rush.' },
    { icon: 'heart', title: 'For every table', text: 'Something for every diet, marked clearly on the menu.' },
    { icon: 'bag', title: 'Book ahead', text: 'Reserve a table, or book for a party a few days before.' },
    { icon: 'star', title: 'Seasonal specials', text: 'A short menu that changes with what is good right now.' },
  ],
  ctaText: 'Book a table online in a minute, or call and we will find one.',
  ctaButton: 'Book a table',
  team: [['Name', 'Head chef', 'a portrait of the head chef at work'], ['Name', 'Sous chef', 'a portrait of the sous chef'], ['Name', 'Front of house', 'a portrait of the person who greets guests']],
  columns: [['Visit', ['Address', 'Hours', 'Directions']], ['Book', ['Reservations', 'Private dining', 'Gift cards']], ['Follow', ['Instagram', 'Facebook', 'Newsletter']]],
};

/**
 * The kind's words with the person's own in their place. Nothing the kind wrote that would claim something about the
 * business stays (a rating, quotes, figures, "order ahead"): a finished page says only what was given.
 */
function withWords(base: Copy, kind: string, name: string, description: string, words: SiteWords): Copy {
  const label = offerLabel(kind, name, description);
  const offers = words.offers ?? [];
  const facts = factsOf(words);
  const place = kind === 'food' || kind === 'local' || kind === 'property' || kind === 'shop';
  const cta = words.cta ?? (place ? 'Get in touch' : base.cta);
  return {
    ...base,
    nav: [label, 'About', 'Visit'],
    cta,
    cta2: offers.length ? `See the ${label.toLowerCase()}` : 'Find us',
    // The announcement bar some designs carry says what is sold, in the person's own words.
    strip: offers.slice(0, 3).map((o) => o.name).join(' · '),
    // The small line above the headline: never the name over again (the navigation says it), the town if given.
    eyebrow: words.eyebrow && words.eyebrow.toLowerCase() !== name.toLowerCase() ? words.eyebrow : (words.address?.split(',').pop()?.trim() || name),
    title: headlineOf(words, name),
    trust: '',
    stats: [],
    logos: [],
    rating: '',
    features: (words.highlights ?? []).map((h, i) => ({ icon: (['star', 'heart', 'clock', 'leaf', 'spark', 'shield'] as const)[i % 6]!, title: h.title, text: h.text })),
    featuresEyebrow: 'Why us',
    featuresTitle: 'What to expect',
    // Never "the owners at work" or "the shop front": a stock photo there shows strangers as the owner, or another
    // business's sign (14 Dec, the bakery run).
    rows: [{ title: `About ${name}`, text: words.about ?? '', photo: 'hands at work, close up' }],
    visitPhoto: offers[0] ? `a close photo of ${offers[0].name}` : base.heroPhoto,
    offerEyebrow: '',
    offerTitle: label,
    offers: offers.map((o) => ({ name: o.name, text: o.text ?? '', price: o.price ?? '', photo: `a close photo of ${o.name}` })),
    services: offers.map((o) => [o.name, o.text ?? '', o.price ?? '']),
    menu: offers.length ? [{ title: label, items: offers.map((o) => [o.name, o.text ?? '', o.price ?? '']) }] : [],
    showcaseTitle: 'A closer look',
    showcaseText: '',
    // Six: the masonry's three columns come out even (the grid design takes its first five).
    gallery: [...offers.map((o) => o.name), ...base.gallery.filter((note) => !/front|sign|owner|team|people/i.test(note))].slice(0, 6),
    plans: [],
    faqs: (words.faqs ?? []).map((f) => [f.question, f.answer]),
    ctaTitle: place ? `Visit ${name}` : `Talk to ${name}`,
    ctaText: '',
    ctaButton: cta,
    // A town alone is not somewhere to find.
    visitTitle: facts.length >= 2 ? 'Find us' : 'Get in touch',
    facts,
    columns: [],
    team: undefined,
  };
}

/** The words for a site: its kind's, or those of the kind of business it is within that kind. */
function copyFor(kind: string, name: string, description: string, words?: SiteWords): Copy {
  if (words) return withWords(copyFor(kind, name, description), kind, name, description, words);
  const text = `${name} ${description}`;
  if (kind === 'local' && /\b(?:gym|fitness|crossfit|yoga|pilates|boxing|martial arts|personal train\w*|workouts?)\b/i.test(text)) return FITNESS;
  if (kind === 'food' && /\b(?:restaurant|bistro|dinner|dining|reservations?|book a table|tables?)\b/i.test(text) && !/\b(?:bakery|bakes?|baking|patisserie|p[aâ]tisserie|donuts?|bagels?)\b/i.test(text)) return RESTAURANT;
  return COPY[kind] ?? LOCAL;
}

/* ------------------------------------------------------------------ icons */

const ICON_PATHS = {
  leaf: '<path d="M5 19c8 0 14-6 14-14-8 0-14 5-14 13"/><path d="M5 19c2-5 5-8 9-10"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  cup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M9 3v2M12 3v2"/>',
  heart: '<path d="M12 19s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 9c0 5.6-7 10-7 10z"/>',
  bag: '<path d="M6 8h12l-1 11H7z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  star: '<path d="m12 4 2.4 5 5.4.6-4 3.8 1 5.4L12 16.3 7.2 18.8l1-5.4-4-3.8 5.4-.6z"/>',
  bolt: '<path d="M13 3 6 13h5l-1 8 7-10h-5z"/>',
  chart: '<path d="M5 19V9M10 19V5M15 19v-7M20 19v-4"/>',
  chat: '<path d="M5 6h14v9H9l-4 3z"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 7.7 7 9 4-1.3 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  plug: '<path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0z"/><path d="M12 16v5"/>',
  pen: '<path d="m15 5 4 4L8 20H4v-4z"/>',
  screen: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M9 21h6M12 17v4"/>',
  film: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16M4 15h16M8 5v14M16 5v14"/>',
  map: '<path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  phone: '<path d="M6 4h3l1.5 4-2 1.5a11 11 0 0 0 6 6L16 13.5l4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4 6a2 2 0 0 1 2-2z"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2-5"/><path d="M19 4v4h-4"/>',
} as const;
type IconName = keyof typeof ICON_PATHS;

/** The icon for a practical fact, by its label. */
const factIcon = (label: string): IconName => (/hour|open|time|date/i.test(label) ? 'clock' : /address|where|venue|find|studio|shipping/i.test(label) ? 'map' : /phone|call|email|contact|sales|support|help/i.test(label) ? 'phone' : 'spark');

const icon = (name: IconName) =>
  `<span class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name]}</svg></span>`;

/* ------------------------------------------------------------------ pieces */

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Text with *one word* set in italic. */
const rich = (text: string) => esc(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');
/** A headline as rising lines (the kit's data-k-lines), one per "|". */
/**
 * How the sections are drawn: as a plain page, or as React components. In React the kit's lines and moving bands are
 * written out as the kit would build them, since React keeps its own elements where it put them.
 */
let drawing: 'html' | 'react' = 'html';
const lines = (title: string, tag: string, cls: string) =>
  drawing === 'react'
    ? `<${tag} class="${cls}" data-k-lines>${title.split('|').map((line, i) => `<span class="k-line"><span style="--k-delay:${i * 90}ms">${rich(line)}</span></span>`).join(' ')}</${tag}>`
    : `<${tag} class="${cls}" data-k-lines>${title.split('|').map((line) => `<span>${rich(line)}</span>`).join(' ')}</${tag}>`;
/** A moving band (the kit's data-k-marquee): its items, then a hidden copy of them, so the loop has no seam. */
const marquee = (seconds: number, items: string[]) => {
  if (drawing === 'html') return `<div data-k-marquee="${seconds}">${items.join('')}</div>`;
  const track = items.map((item) => item.replace('class="', 'class="k-marquee-item ')).join('');
  return `<div data-k-marquee="${seconds}" class="k-marquee" style="--k-duration:${seconds}s"><div class="k-marquee-track">${track}<span aria-hidden="true" style="display:contents">${track}</span></div></div>`;
};
const oneLine = (title: string) => rich(title.replace(/\|/g, ' '));
/** Something only the owner can say: shown as written, marked so it is replaced before the site goes live. */
let collecting: Set<string> | undefined;
/** The person's own strings, when the page is drawn from their words: a fact they gave is shown, another left out. */
let own: Set<string> | undefined;
const fill = (text: string, what: string) => {
  collecting?.add(text);
  if (own) return own.has(text) ? esc(text) : '';
  return `<span data-fill="${esc(what)}">${esc(text)}</span>`;
};
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

let tone = 0;
const TONES = ['ink', 'accent', 'stone', 'dusk'] as const;
/** The photos the page starts with, by the order its frames are drawn in, and the notes of the frames drawn. */
export interface Picture {
  src: string;
  alt: string;
}
let pictures: (Picture | undefined)[] = [];
let shot = 0;
let noted: string[] | undefined;
/**
 * A frame for a photo: the page's own photo when it has one; until then, a panel in the site's colours that says
 * which photo belongs there (data-photo, the note).
 */
const photo = (note: string, extra = '') => {
  noted?.push(note);
  const picture = pictures[shot++];
  const cls = `ph${extra ? ` ${extra}` : ''}`;
  if (picture) return `<div class="${cls}"><img src="${esc(picture.src)}" alt="${esc(picture.alt)}" loading="lazy"></div>`;
  return `<div class="${cls}" data-photo="${esc(note)}"><div class="k-frame-fallback" data-tone="${TONES[tone++ % TONES.length]}" role="img" aria-label="Photo: ${esc(note)}"><div class="k-grain"></div></div><span class="ph-note">Photo: ${esc(note)}</span></div>`;
};

/** What each photo frame of a page wants, in the order the page draws them: the queries for its starting photos. */
export function landingPhotoNotes(kind: string, look: Look, name: string, description: string, sections: string[], words?: SiteWords): string[] {
  noted = [];
  try {
    landingHtml(kind, look, name, description, sections, undefined, [], words);
    return noted;
  } finally {
    noted = undefined;
  }
}

const head = (eyebrow: string, title: string, lead = '', align: '' | 'center' | 'split' = '') =>
  align === 'split'
    ? `<div class="s-head split"><div>${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}<h2 class="h2" data-k-reveal>${oneLine(title)}</h2></div>${lead ? `<p class="lead" data-k-reveal="120">${esc(lead)}</p>` : ''}</div>`
    : `<div class="s-head${align ? ` ${align}` : ''}">${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}<h2 class="h2" data-k-reveal>${oneLine(title)}</h2>${lead ? `<p class="lead" data-k-reveal="120">${esc(lead)}</p>` : ''}</div>`;

const buttons = (c: Copy, ghostOnDark = false) =>
  `<div class="actions"><a class="btn btn-primary" href="#contact">${esc(c.cta)} <i>→</i></a><a class="btn btn-ghost${ghostOnDark ? ' on-dark' : ''}" href="#${slug(c.nav[0] ?? 'more')}">${esc(c.cta2)}</a></div>`;

export interface SectionContext {
  name: string;
  description: string;
  copy: Copy;
  look: Look;
}

type Render = (x: SectionContext) => string;

/* ------------------------------------------------------------------ the sections */

/** A boxed form field of the kit (input, then its label). */
const field = (id: string, name: string, label: string, type = 'text', required = true) =>
  `<div class="k-field k-field-box"><input id="${id}" name="${name}" type="${type}"${required ? ' required' : ''} placeholder=" "><label for="${id}">${esc(label)}</label></div>`;

/** Every section, by its design's id. The kind is the part before the dash. */
export const SECTIONS: Record<string, Render> = {
  'nav-bar': ({ name, copy }) =>
    `<header class="k-site-nav k-site-nav-bar"><a class="k-site-brand" href="#top">${esc(name)}</a><nav class="k-site-links" aria-label="Main">${copy.nav.map((n) => `<a href="#${slug(n)}">${esc(n)}</a>`).join('')}</nav><a class="k-site-cta" href="#contact">${esc(copy.cta)}</a></header>`,
  'nav-tab': ({ name, copy }) =>
    `<header class="k-site-nav k-site-nav-tab"><a class="k-site-brand" href="#top">${esc(name)}</a><nav class="k-site-links" aria-label="Main">${copy.nav.map((n) => `<a href="#${slug(n)}">${esc(n)}</a>`).join('')}</nav><a class="k-site-cta" href="#contact">${esc(copy.cta)}</a></header>`,
  'nav-strip': (x) => `${x.copy.strip ? `<div class="strip">${esc(x.copy.strip)}</div>` : ''}${SECTIONS['nav-bar']!(x)}`,
  'nav-pill': (x) => SECTIONS['nav-bar']!(x).replace('k-site-nav-bar', 'k-site-nav-pill'),

  'hero-split': ({ description, copy }) =>
    `<section class="hero-split" id="top"><div class="wrap"><div class="copy"><p class="eyebrow">${esc(copy.eyebrow)}</p>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}<p class="trust">${esc(copy.trust)}</p></div>${photo(copy.heroPhoto)}</div></section>`,
  'hero-center': ({ description, copy }) =>
    `<section class="hero-center" id="top"><div class="wrap"><div class="copy"><span class="chip"><span class="dot"></span>${esc(copy.eyebrow)}</span>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}<p class="trust">${esc(copy.trust)}</p></div>${photo(copy.heroPhoto)}</div></section>`,
  'hero-bleed': ({ description, copy }) =>
    `<section class="hero-bleed" id="top" data-nav="dark">${photo(copy.heroPhoto)}<div class="copy on-dark"><p class="eyebrow">${esc(copy.eyebrow)}</p>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy, true)}</div></section>`,
  'hero-editorial': ({ name, description, copy }) =>
    `<section class="hero-editorial" id="top"><div class="wrap">${lines(copy.title, 'h1', 'display')}<div class="below"><div class="copy"><p class="eyebrow">${esc(copy.eyebrow.toLowerCase().includes(name.toLowerCase()) ? copy.eyebrow : `${name} · ${copy.eyebrow}`)}</p><p class="lead">${esc(description)}</p>${buttons(copy)}</div>${photo(copy.heroPhoto)}</div></div></section>`,
  'hero-mock': ({ description, copy }) =>
    `<section class="hero-mock" id="top"><div class="wrap"><div class="copy"><span class="chip"><span class="dot"></span>${esc(copy.eyebrow)}</span>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}<p class="trust">${esc(copy.trust)}</p></div><div class="mock" data-k-reveal="250" role="img" aria-label="The product, until a real screenshot replaces this"><div class="mock-bar"><span></span><span></span><span></span></div><div class="mock-body"><div class="mock-side"><i></i><i></i><i></i><i></i><i></i></div><div class="mock-main"><div class="mock-tiles">${copy.stats.map(([value, label]) => `<div class="mock-tile"><b>${esc(value === '—' ? '0' : value)}</b><small>${esc(label)}</small></div>`).join('')}</div><div class="mock-chart">${[42, 58, 50, 72, 64, 86, 78, 94, 70, 88].map((h) => `<i style="height:${h}%"></i>`).join('')}</div></div></div></div></div></section>`,
  'hero-card': ({ description, copy }) =>
    `<section class="hero-card" id="top"><div class="wrap"><div class="copy"><p class="eyebrow">${esc(copy.eyebrow)}</p>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}</div><div class="visual">${photo(copy.heroPhoto)}<aside class="info-card" data-k-reveal="300"><p class="h3">${esc(copy.visitTitle)}</p>${copy.facts.slice(0, 3).map(([label, value]) => `<div class="row"><span>${esc(label)}</span><span>${fill(value, label)}</span></div>`).join('')}</aside></div></div></section>`,

  'proof-logos': ({ copy }) =>
    copy.logos.length
      ? `<section class="proof-logos s-tight"><div class="wrap"><p class="label">${fill('Trusted by teams at', 'names of real clients or partners, with permission')}</p>${marquee(36, copy.logos.map((l) => `<span class="wordmark" data-fill="a real client or partner name">${esc(l)}</span>`))}</div></section>`
      : '',
  'proof-stats': ({ copy }) =>
    `<section class="proof-stats s-tight"><div class="wrap"><div class="grid" style="--n:${copy.stats.length}">${copy.stats.map(([value, label]) => `<div class="stat" data-k-reveal><b>${fill(value, `a real figure: ${label.toLowerCase()}`)}</b><span>${esc(label)}</span></div>`).join('')}</div></div></section>`,
  'proof-rating': ({ copy }) =>
    `<section class="proof-rating s-tight s-alt"><div class="wrap"><span class="stars" aria-hidden="true">★★★★★</span><q>${esc(copy.rating)}</q><span class="muted small">${fill('Rating · number of reviews', 'the real rating and where it is from')}</span></div></section>`,

  'features-grid': ({ copy }) =>
    `<section class="features-grid s" id="${slug(copy.nav[1] ?? 'features')}"><div class="wrap">${head(copy.featuresEyebrow, copy.featuresTitle, '', 'center')}<div class="grid" data-k-stagger="90">${copy.features.map((f) => `<article class="card">${icon(f.icon)}<h3 class="h3">${esc(f.title)}</h3><p>${esc(f.text)}</p></article>`).join('')}</div></div></section>`,
  'features-bento': ({ name, copy }) =>
    `<section class="features-bento s" id="${slug(copy.nav[1] ?? 'features')}"><div class="wrap">${head(copy.featuresEyebrow, copy.featuresTitle, '', 'split')}<div class="grid" data-k-stagger="90">${copy.features
      .slice(0, 5)
      .map((f, i) => (i === 0 ? `<article class="cell"><span class="big" aria-hidden="true">${esc(name.slice(0, 1).toUpperCase())}</span><h3 class="h3">${esc(f.title)}</h3><p>${esc(f.text)}</p></article>` : `<article class="cell">${icon(f.icon)}<h3 class="h3">${esc(f.title)}</h3><p>${esc(f.text)}</p></article>`))
      .join('')}</div></div></section>`,
  'features-rows': ({ copy }) =>
    `<section class="features-rows s" id="${slug(copy.nav[1] ?? 'about')}"><div class="wrap">${copy.rows.map((r, i) => `<div class="row">${photo(r.photo)}<div class="text" data-k-reveal><p class="eyebrow">${String(i + 1).padStart(2, '0')}</p><h2 class="h2">${esc(r.title)}</h2><p>${esc(r.text)}</p></div></div>`).join('')}</div></section>`,
  'features-index': ({ copy }) =>
    `<section class="features-index s" id="${slug(copy.nav[1] ?? 'services')}"><div class="wrap">${head(copy.featuresEyebrow, copy.featuresTitle)}<div class="rows" data-k-stagger="80">${copy.features.map((f, i) => `<div class="row"><span class="num">${String(i + 1).padStart(2, '0')}</span><h3 class="h3">${esc(f.title)}</h3><p>${esc(f.text)}</p></div>`).join('')}</div></div></section>`,

  'steps-line': ({ copy }) =>
    `<section class="steps-line s s-alt"><div class="wrap">${head('', copy.stepsTitle)}<ol style="--n:${copy.steps.length}" data-k-stagger="110">${copy.steps.map(([t, d]) => `<li><h3 class="h3">${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ol></div></section>`,
  'steps-timeline': ({ copy }) =>
    `<section class="s" id="${slug(copy.nav[1] ?? 'schedule')}"><div class="wrap">${head('', copy.stepsTitle, '', 'center')}<ol class="k-timeline k-timeline-alternate">${copy.steps.map(([t, d], i) => `<li class="k-step${i === 0 ? ' highlight' : ''}"><span class="k-step-node">${String(i + 1).padStart(2, '0')}</span><div class="k-step-card"><h3 class="k-step-title">${esc(t)}</h3><div class="k-step-text">${esc(d)}</div></div></li>`).join('')}</ol></div></section>`,

  'menu-list': ({ copy }) =>
    copy.menu.length
      ? `<section class="menu-list s" id="${slug(copy.nav[0] ?? 'menu')}"><div class="wrap">${head(copy.offerEyebrow, 'The menu', 'Made fresh, every day.', 'split')}<div class="cols">${copy.menu.map((group) => `<div><h3 class="h3">${esc(group.title)}</h3>${group.items.map(([n, d, p]) => `<div class="menu-item" data-fill="a real menu item, its description and price"><div class="top"><span class="name">${esc(n)}</span><span class="leader"></span><span class="price">${esc(p)}</span></div><p>${esc(d)}</p></div>`).join('')}</div>`).join('')}</div></div></section>`
      : '',
  'offer-cards': ({ copy }) =>
    `<section class="offer-cards s" id="${slug(copy.nav[0] ?? 'offer')}"><div class="wrap">${head(copy.offerEyebrow, copy.offerTitle, '', 'split')}<div class="grid" style="--n:${Math.min(copy.offers.length, 4)}" data-k-stagger="90">${copy.offers.map((o) => `<a class="offer" href="#contact">${photo(o.photo)}<div class="top"><h3 class="h3">${esc(o.name)}</h3>${o.price ? `<span class="mono">${fill(o.price, 'the real price')}</span>` : ''}</div><p>${esc(o.text)}</p></a>`).join('')}</div></div></section>`,
  'services-list': ({ copy }) =>
    copy.services.length
      ? `<section class="services-list s" id="${slug(copy.nav[0] ?? 'services')}"><div class="wrap">${head(copy.offerEyebrow, copy.offerTitle)}<div data-k-stagger="80">${copy.services.map(([n, d, p]) => `<div class="item"><h3 class="h3">${esc(n)}</h3><p>${esc(d)}</p><span class="mono">${fill(p, 'the real price')}</span></div>`).join('')}</div></div></section>`
      : '',

  'showcase-band': ({ copy }) =>
    `<section class="showcase-band s"><div class="wrap">${photo(copy.gallery[0] ?? copy.heroPhoto)}<div class="caption"><h2 class="h2" data-k-reveal>${esc(copy.showcaseTitle)}</h2><p class="lead">${esc(copy.showcaseText)}</p></div></div></section>`,
  'gallery-grid': ({ copy }) =>
    `<section class="gallery-grid s"><div class="wrap">${head('', copy.showcaseTitle, copy.showcaseText, 'split')}<div class="grid" data-k-stagger="80">${copy.gallery.slice(0, 5).map((g) => photo(g)).join('')}</div></div></section>`,

  'quote-big': ({ copy }) =>
    `<section class="quote-big s s-ink" id="reviews" data-nav="dark"><div class="wrap"><blockquote data-k-reveal><p data-fill="a real quote, with permission">“${esc(copy.quotes[0]![0])}”</p><footer>— ${fill(copy.quotes[0]![1], 'the real name')}, ${esc(copy.quotes[0]![2])}</footer></blockquote></div></section>`,
  'quote-cards': ({ copy }) =>
    `<section class="quote-cards s s-alt" id="reviews"><div class="wrap">${head('', copy.rating, '', 'center')}<div class="grid" data-k-stagger="100">${copy.quotes.map(([q, n, r]) => `<figure class="card"><span class="stars" aria-hidden="true">★★★★★</span><blockquote data-fill="a real quote, with permission">“${esc(q)}”</blockquote><figcaption><span class="avatar" aria-hidden="true">${esc(n.slice(0, 1))}</span><span><b>${esc(n)}</b><br><span class="muted">${esc(r)}</span></span></figcaption></figure>`).join('')}</div></div></section>`,
  'quote-marquee': ({ copy }) =>
    `<section class="quote-marquee s" id="reviews"><div class="wrap">${head('', copy.rating, '', 'center')}</div>${marquee(60, [...copy.quotes, ...copy.quotes].map(([q, n, r]) => `<figure class="q" data-fill="a real quote, with permission"><p>“${esc(q)}”</p><span class="small muted">${esc(n)} · ${esc(r)}</span></figure>`))}</section>`,

  'pricing-tiers': ({ copy }) =>
    copy.plans.length >= 3
      ? `<section class="pricing-tiers s" id="pricing"><div class="wrap">${head('', copy.pricingTitle, '', 'center')}<div class="grid" data-k-stagger="100">${copy.plans.slice(0, 3).map(plan).join('')}</div></div></section>`
      : SECTIONS['pricing-simple']!({ copy } as SectionContext),
  'pricing-simple': ({ copy }) =>
    copy.plans.length
      ? `<section class="pricing-simple s" id="pricing"><div class="wrap">${head('', copy.pricingTitle, '', 'center')}<div class="grid" data-k-stagger="100">${copy.plans.filter((p, i) => p.featured || i === 0).slice(0, 2).map(plan).join('')}</div></div></section>`
      : '',

  'faq-accordion': ({ copy }) =>
    `<section class="faq faq-accordion s" id="faq"><div class="wrap">${head('', 'Questions, answered', '', 'center')}<div class="list">${copy.faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p data-fill="the real answer">${esc(a)}</p></details>`).join('')}</div></div></section>`,
  'faq-split': ({ copy }) =>
    `<section class="faq faq-split s s-alt" id="faq"><div class="wrap"><div class="s-head"><h2 class="h2">Questions, answered</h2><p class="lead">Anything else? <a class="link-arrow" href="#contact">Ask us →</a></p></div><div class="list">${copy.faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p data-fill="the real answer">${esc(a)}</p></details>`).join('')}</div></div></section>`,

  'cta-band': ({ copy }) =>
    `<section class="cta-band s"><div class="wrap"><div class="box" data-k-reveal><div><h2 class="h2">${esc(copy.ctaTitle)}</h2><p class="lead" style="margin-top:14px">${esc(copy.ctaText)}</p></div><a class="btn btn-ink" href="#contact">${esc(copy.ctaButton)} <i>→</i></a></div></div></section>`,
  'cta-split': ({ copy }) =>
    `<section class="cta-split s s-alt"><div class="wrap"><div class="s-head" style="margin:0"><h2 class="h2">${esc(copy.ctaTitle)}</h2><p class="lead">${esc(copy.ctaText)}</p></div><form class="signup-form" data-k-signup="Thank you. We will be in touch."><div class="signup"><label class="sr-only" for="cta-email">Email</label><input id="cta-email" type="email" required placeholder="Your email" autocomplete="email"><button class="btn btn-primary" type="submit">${esc(copy.ctaButton)}</button></div><p class="signup-note" aria-live="polite">No spam. Unsubscribe any time.</p></form></div></section>`,
  'cta-big': ({ copy }) =>
    `<section class="cta-big s"><div class="wrap">${lines(copy.ctaTitle.replace(/\.\s*$/, '.'), 'h2', 'display')}<div class="actions"><a class="btn btn-primary" href="#contact">${esc(copy.ctaButton)} <i>→</i></a></div></div></section>`,

  'info-strip': ({ copy }) =>
    `<section class="info-strip" aria-label="${esc(copy.visitTitle)}"><div class="wrap"><div class="cells" style="--n:${Math.min(copy.facts.length, 3)}">${copy.facts
      .slice(0, 3)
      .map(([label, value]) => `<div class="cell">${icon(factIcon(label))}<div><p class="k">${esc(label)}</p><p class="v">${fill(value, label.toLowerCase())}</p></div></div>`)
      .join('')}<a class="btn btn-primary" href="#contact">${esc(copy.cta)} <i>→</i></a></div></div></section>`,
  'team-grid': ({ copy }) =>
    copy.team?.length
      ? `<section class="team-grid s" id="team"><div class="wrap">${head('Our team', copy.teamTitle ?? 'The people you will meet', '', 'split')}<div class="grid" style="--n:${copy.team.length}" data-k-stagger="90">${copy.team.map(([n, r, p]) => `<figure class="member">${photo(p)}<figcaption><span class="name">${fill(n, 'the real name')}</span><span class="muted">${esc(r)}</span></figcaption></figure>`).join('')}</div></div></section>`
      : '',
  'visit-card': ({ copy }) =>
    `<section class="visit s" id="contact"><div class="wrap"><div><h2 class="h2" style="margin-bottom:32px">${esc(copy.visitTitle)}</h2><dl class="facts">${copy.facts.map(([label, value]) => `<div class="fact"><dt>${esc(label)}</dt><dd>${fill(value, label.toLowerCase())}</dd></div>`).join('')}</dl><div class="actions" style="margin-top:32px"><a class="btn btn-primary" href="#contact">${esc(copy.cta)} <i>→</i></a></div></div>${photo(copy.visitPhoto)}</div></section>`,
  'contact-form': ({ copy }) =>
    `<section class="contact-form s" id="contact"><div class="wrap"><div class="s-head"><h2 class="h2">${esc(copy.visitTitle)}</h2><p class="lead">${esc(copy.ctaText)}</p><dl class="facts">${copy.facts.slice(0, 3).map(([label, value]) => `<div class="fact"><dt>${esc(label)}</dt><dd>${fill(value, label.toLowerCase())}</dd></div>`).join('')}</dl></div><form class="k-form k-form-box" data-k-enquiry data-success="Thank you.|We will get back to you soon."><div class="k-field k-field-box"><input id="f-name" name="name" required placeholder=" " autocomplete="name"><label for="f-name">Name</label></div><div class="k-field k-field-box"><input id="f-email" name="email" type="email" required placeholder=" " autocomplete="email"><label for="f-email">Email</label></div><div class="k-field k-field-box"><textarea id="f-message" name="message" rows="4" placeholder=" "></textarea><label for="f-message">Message</label></div><button class="k-form-submit" type="submit">Send</button></form></div></section>`,

  'footer-simple': ({ name, copy }) =>
    `<footer class="footer footer-simple"><div class="wrap"><div class="row"><b>${esc(name)}</b><nav aria-label="Footer">${copy.nav.map((n) => `<a href="#${slug(n)}">${esc(n)}</a>`).join('')}</nav></div><div class="base"><span>© ${new Date().getFullYear()} ${esc(name)}</span><span>${fill(copy.facts[0]?.[1] ?? '', 'the real address or email')}</span></div></div></footer>`,
  'footer-columns': ({ name, description, copy }) =>
    `<footer class="footer footer-columns"><div class="wrap"><div class="grid"><div><b>${esc(name)}</b><p class="muted small" style="max-width:32ch">${esc(description)}</p></div>${copy.columns.map(([title, links]) => `<div><h4>${esc(title)}</h4><ul>${links.map((l) => `<li><a href="#">${esc(l)}</a></li>`).join('')}</ul></div>`).join('')}</div><div class="base"><span>© ${new Date().getFullYear()} ${esc(name)}</span><span>Privacy · Terms</span></div></div></footer>`,
  'footer-wordmark': ({ name, copy }) =>
    `<footer class="footer footer-wordmark"><div class="wrap"><div class="row"><nav aria-label="Footer">${copy.nav.map((n) => `<a href="#${slug(n)}">${esc(n)}</a>`).join('')}</nav><a class="link-arrow" href="#top">Back to top ↑</a></div><p class="giant" aria-hidden="true" data-k-fit="1">${esc(name)}</p><div class="base"><span>© ${new Date().getFullYear()} ${esc(name)}</span><span>${fill(copy.facts[0]?.[1] ?? '', 'the real address or email')}</span></div></div></footer>`,
  'footer-newsletter': ({ name, copy }) =>
    `<footer class="footer footer-newsletter"><div class="wrap"><div class="grid"><div><h2 class="h2">${esc(copy.ctaTitle)}</h2><p class="muted" style="margin-top:12px">${esc(copy.ctaText)}</p></div><form data-k-signup="Thank you for subscribing."><div class="signup"><label class="sr-only" for="news-email">Email</label><input id="news-email" type="email" required placeholder="Your email" autocomplete="email"><button class="btn btn-primary" type="submit">Subscribe</button></div><p class="signup-note" aria-live="polite">A few emails a month, no more.</p></form></div><div class="base"><span>© ${new Date().getFullYear()} ${esc(name)}</span><nav aria-label="Footer" style="display:flex;gap:20px">${copy.nav.map((n) => `<a href="#${slug(n)}">${esc(n)}</a>`).join('')}</nav></div></div></footer>`,

  /* ---------------------------------------------------------------- more designs (second library pass) */

  'hero-collage': ({ description, copy }) =>
    `<section class="hero-collage" id="top"><div class="wrap"><div class="copy"><p class="eyebrow">${esc(copy.eyebrow)}</p>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}<p class="trust">${esc(copy.trust)}</p></div><div class="collage" data-k-stagger="120">${photo(copy.heroPhoto, 'a')}${photo(copy.gallery[0] ?? copy.heroPhoto, 'b')}${photo(copy.gallery[1] ?? copy.visitPhoto, 'c')}</div></div></section>`,
  'hero-stack': ({ description, copy }) =>
    `<section class="hero-stack" id="top"><div class="wrap"><p class="eyebrow">${esc(copy.eyebrow)}</p>${lines(copy.title, 'h1', 'h1')}<div class="row"><p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}</div><div class="strip-photos" data-k-stagger="110">${[copy.heroPhoto, copy.gallery[0] ?? copy.heroPhoto, copy.gallery[1] ?? copy.visitPhoto].map((note) => photo(note)).join('')}</div></div></section>`,
  'hero-booking': ({ description, copy }) =>
    `<section class="hero-booking" id="top"><div class="wrap"><div class="copy"><p class="eyebrow">${esc(copy.eyebrow)}</p>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p><p class="trust">${esc(copy.trust)}</p></div><form class="booking k-form k-form-box" data-k-enquiry data-success="Thank you.|We will confirm your time soon." data-k-reveal="250"><p class="h3">${esc(copy.cta)}</p>${field('bk-name', 'name', 'Your name')}${field('bk-phone', 'phone', 'Phone or email')}${field('bk-when', 'when', 'Preferred day and time', 'text', false)}<button class="k-form-submit" type="submit">${esc(copy.cta)}</button><p class="small muted">${fill('We reply within one working day.', 'how fast the owner replies')}</p></form></div></section>`,
  'hero-ticket': ({ name, description, copy }) =>
    `<section class="hero-ticket s-ink" id="top" data-nav="dark"><div class="wrap"><p class="eyebrow">${esc(name)}</p>${lines(copy.title, 'h1', 'display')}<p class="lead" data-k-reveal="150">${esc(description)}</p><div class="ticket" data-k-reveal="250">${copy.facts.slice(0, 3).map(([label, value]) => `<div><span class="mono">${esc(label)}</span><b>${fill(value, label.toLowerCase())}</b></div>`).join('')}<a class="btn btn-primary" href="#contact">${esc(copy.cta)} <i>→</i></a></div></div></section>`,
  'hero-showcase': ({ description, copy }) =>
    `<section class="hero-showcase" id="top"><div class="wrap"><div class="copy"><span class="chip"><span class="dot"></span>${esc(copy.eyebrow)}</span>${lines(copy.title, 'h1', 'h1')}<p class="lead" data-k-reveal="150">${esc(description)}</p>${buttons(copy)}</div><div class="stage" data-k-tilt="1.4">${photo(copy.heroPhoto)}<span class="price-tag">${fill(copy.offers[0]?.price || 'From —', 'the real price')}</span></div></div></section>`,

  'proof-points': ({ copy }) =>
    `<section class="proof-points s-tight"><div class="wrap"><div class="points" data-k-stagger="80">${copy.features.slice(0, 4).map((f) => `<div class="point">${icon(f.icon)}<span>${esc(f.title)}</span></div>`).join('')}</div></div></section>`,
  'stats-band': ({ copy }) =>
    `<section class="stats-band s s-ink" data-nav="dark"><div class="wrap"><div class="grid" style="--n:${copy.stats.length}" data-k-stagger="100">${copy.stats.map(([value, label]) => `<div class="big-stat"><b>${fill(value, `a real figure: ${label.toLowerCase()}`)}</b><span>${esc(label)}</span></div>`).join('')}</div></div></section>`,
  'logo-grid': ({ copy }) =>
    copy.logos.length
      ? `<section class="logo-grid s-tight"><div class="wrap"><p class="label">${fill('Trusted by teams at', 'names of real clients or partners, with permission')}</p><div class="grid" data-k-stagger="60">${copy.logos.map((l) => `<span class="wordmark" data-fill="a real client or partner name">${esc(l)}</span>`).join('')}</div></div></section>`
      : '',

  'features-split': ({ copy }) =>
    `<section class="features-split s" id="${slug(copy.nav[1] ?? 'about')}"><div class="wrap">${photo(copy.rows[0]?.photo ?? copy.heroPhoto)}<div class="text">${head(copy.featuresEyebrow, copy.featuresTitle)}<div class="list" data-k-stagger="90">${copy.features.slice(0, 4).map((f) => `<div class="item">${icon(f.icon)}<div><h3 class="h3">${esc(f.title)}</h3><p>${esc(f.text)}</p></div></div>`).join('')}</div></div></div></section>`,
  'features-checklist': ({ copy }) =>
    `<section class="features-checklist s s-alt" id="${slug(copy.nav[1] ?? 'about')}"><div class="wrap">${head(copy.featuresEyebrow, copy.featuresTitle, '', 'split')}<ul class="checks" data-k-stagger="70">${copy.features.map((f) => `<li><span class="tick" aria-hidden="true">✓</span><div><b>${esc(f.title)}</b><p>${esc(f.text)}</p></div></li>`).join('')}</ul></div></section>`,
  'features-cards-photo': ({ copy }) =>
    `<section class="features-cards-photo s" id="${slug(copy.nav[1] ?? 'about')}"><div class="wrap">${head(copy.featuresEyebrow, copy.featuresTitle, '', 'center')}<div class="grid" data-k-stagger="100">${copy.rows.map((r) => `<article class="card">${photo(r.photo)}<h3 class="h3">${esc(r.title)}</h3><p>${esc(r.text)}</p></article>`).join('')}</div></div></section>`,
  'features-highlight': ({ copy }) =>
    `<section class="features-highlight s" id="${slug(copy.nav[1] ?? 'features')}"><div class="wrap">${head(copy.featuresEyebrow, copy.featuresTitle)}<div class="grid" data-k-stagger="90">${copy.features.slice(0, 4).map((f, i) => (i === 0 ? `<article class="lead-card">${icon(f.icon)}<h3 class="h2">${esc(f.title)}</h3><p class="lead">${esc(f.text)}</p></article>` : `<article class="card">${icon(f.icon)}<h3 class="h3">${esc(f.title)}</h3><p>${esc(f.text)}</p></article>`)).join('')}</div></div></section>`,
  'features-compare': ({ name, copy }) =>
    `<section class="features-compare s s-alt"><div class="wrap">${head('Why switch', `${name} and the usual way`, '', 'center')}<div class="compare" role="table" aria-label="Comparison"><div class="crow head" role="row"><span role="columnheader"></span><span role="columnheader">${esc(name)}</span><span role="columnheader">The usual way</span></div>${copy.features.slice(0, 5).map((f) => `<div class="crow" role="row"><span role="cell">${esc(f.title)}</span><span role="cell" class="yes">✓</span><span role="cell" class="no">–</span></div>`).join('')}</div></div></section>`,

  'steps-cards': ({ copy }) =>
    `<section class="steps-cards s"><div class="wrap">${head('', copy.stepsTitle, '', 'center')}<ol class="grid" style="--n:${copy.steps.length}" data-k-stagger="110">${copy.steps.map(([t, d], i) => `<li class="card"><span class="num">${String(i + 1).padStart(2, '0')}</span><h3 class="h3">${esc(t)}</h3><p>${esc(d)}</p></li>`).join('')}</ol></div></section>`,
  'steps-photo': ({ copy }) =>
    `<section class="steps-photo s s-alt"><div class="wrap"><div class="text">${head('', copy.stepsTitle)}<ol class="list" data-k-stagger="110">${copy.steps.map(([t, d], i) => `<li><span class="num">${i + 1}</span><div><h3 class="h3">${esc(t)}</h3><p>${esc(d)}</p></div></li>`).join('')}</ol></div>${photo(copy.rows[1]?.photo ?? copy.heroPhoto)}</div></section>`,

  'offer-featured': ({ copy }) =>
    `<section class="offer-featured s" id="${slug(copy.nav[0] ?? 'offer')}"><div class="wrap">${head(copy.offerEyebrow, copy.offerTitle)}<div class="layout"><a class="main" href="#contact">${photo(copy.offers[0]?.photo ?? copy.heroPhoto)}<div class="top"><h3 class="h2">${esc(copy.offers[0]?.name ?? '')}</h3>${copy.offers[0]?.price ? `<span class="mono">${fill(copy.offers[0].price, 'the real price')}</span>` : ''}</div><p class="lead">${esc(copy.offers[0]?.text ?? '')}</p></a><div class="side" data-k-stagger="90">${copy.offers.slice(1, 4).map((o) => `<a class="mini" href="#contact">${photo(o.photo)}<div><h3 class="h3">${esc(o.name)}</h3><p>${esc(o.text)}</p>${o.price ? `<span class="mono">${fill(o.price, 'the real price')}</span>` : ''}</div></a>`).join('')}</div></div></div></section>`,
  'offer-track': ({ copy }) =>
    `<section class="offer-track s" id="${slug(copy.nav[0] ?? 'offer')}"><div class="wrap">${head(copy.offerEyebrow, copy.offerTitle, '', 'split')}</div><div class="track" data-k-stagger="80">${copy.offers.map((o) => `<a class="offer" href="#contact">${photo(o.photo)}<div class="top"><h3 class="h3">${esc(o.name)}</h3>${o.price ? `<span class="mono">${fill(o.price, 'the real price')}</span>` : ''}</div><p>${esc(o.text)}</p></a>`).join('')}</div></section>`,
  'services-cards': ({ copy }) =>
    copy.services.length
      ? `<section class="services-cards s" id="${slug(copy.nav[0] ?? 'services')}"><div class="wrap">${head(copy.offerEyebrow, copy.offerTitle, '', 'center')}<div class="grid" data-k-stagger="90">${copy.services.map(([n, d, p], i) => `<article class="card">${icon(copy.features[i % copy.features.length]?.icon ?? 'spark')}<h3 class="h3">${esc(n)}</h3><p>${esc(d)}</p><span class="mono">${fill(p, 'the real price')}</span></article>`).join('')}</div></div></section>`
      : '',
  'menu-photos': ({ copy }) =>
    copy.menu.length
      ? `<section class="menu-photos s" id="${slug(copy.nav[0] ?? 'menu')}"><div class="wrap">${head(copy.offerEyebrow, 'The menu', '', 'center')}<div class="groups">${copy.menu.map((group, g) => `<div class="group">${photo(copy.offers[g]?.photo ?? copy.heroPhoto)}<h3 class="h3">${esc(group.title)}</h3>${group.items.map(([n, d, p]) => `<div class="menu-item" data-fill="a real menu item, its description and price"><div class="top"><span class="name">${esc(n)}</span><span class="leader"></span><span class="price">${esc(p)}</span></div><p>${esc(d)}</p></div>`).join('')}</div>`).join('')}</div></div></section>`
      : '',

  'gallery-masonry': ({ copy }) =>
    `<section class="gallery-masonry s"><div class="wrap">${head('', copy.showcaseTitle, copy.showcaseText, 'split')}<div class="cols" data-k-stagger="80">${copy.gallery.slice(0, 6).map((g) => photo(g)).join('')}</div></div></section>`,
  'gallery-band': ({ copy }) =>
    `<section class="gallery-band s"><div class="wrap">${head('', copy.showcaseTitle, '', 'center')}</div>${marquee(50, copy.gallery.slice(0, 5).map((g) => photo(g, 'shot')))}</section>`,
  'showcase-split': ({ copy }) =>
    `<section class="showcase-split s s-alt"><div class="wrap">${photo(copy.gallery[0] ?? copy.heroPhoto)}<div class="text">${head('', copy.showcaseTitle, copy.showcaseText)}<dl class="mini-stats">${copy.stats.slice(0, 3).map(([value, label]) => `<div><dt>${esc(label)}</dt><dd>${fill(value, `a real figure: ${label.toLowerCase()}`)}</dd></div>`).join('')}</dl></div></div></section>`,
  'before-after': ({ copy }) =>
    `<section class="before-after s"><div class="wrap">${head('', copy.showcaseTitle, '', 'center')}<div class="pair">${[['Before', copy.gallery[0] ?? 'before'], ['After', copy.gallery[1] ?? 'after']].map(([label, note]) => `<figure>${photo(`${label.toLowerCase()}: ${note}`)}<figcaption class="mono">${label}</figcaption></figure>`).join('')}</div></div></section>`,

  'team-circles': ({ copy }) =>
    copy.team?.length
      ? `<section class="team-circles s s-alt" id="team"><div class="wrap">${head('Our team', copy.teamTitle ?? 'The people you will meet', '', 'center')}<div class="grid" data-k-stagger="90">${copy.team.map(([n, r, p]) => `<figure class="person">${photo(p)}<figcaption><b>${fill(n, 'the real name')}</b><span class="muted">${esc(r)}</span></figcaption></figure>`).join('')}</div></div></section>`
      : '',
  'team-feature': ({ copy }) =>
    copy.team?.length
      ? `<section class="team-feature s" id="team"><div class="wrap">${photo(copy.team[0]![2])}<div class="text"><p class="eyebrow">Meet ${esc(copy.team[0]![1].toLowerCase())}</p><h2 class="h2">${fill(copy.team[0]![0], 'the real name')}</h2><p class="lead" data-fill="a few lines from the person, in their own words">A few lines in their own words: why they do this work and what someone can expect when they visit.</p>${copy.team.length > 1 ? `<p class="small muted">With ${copy.team.slice(1).map(([n, r]) => `${esc(n)} (${esc(r.toLowerCase())})`).join(', ')}.</p>` : ''}</div></div></section>`
      : '',

  'quote-photo': ({ copy }) =>
    `<section class="quote-photo s" id="reviews"><div class="wrap">${photo(copy.gallery[2] ?? copy.heroPhoto)}<blockquote data-k-reveal><span class="stars" aria-hidden="true">★★★★★</span><p data-fill="a real quote, with permission">“${esc(copy.quotes[0]![0])}”</p><footer>— ${fill(copy.quotes[0]![1], 'the real name')}, ${esc(copy.quotes[0]![2])}</footer></blockquote></div></section>`,
  'quote-wall': ({ copy }) =>
    `<section class="quote-wall s s-alt" id="reviews"><div class="wrap"><div class="summary"><span class="score">${fill('4.9', 'the real average rating')}</span><div><span class="stars" aria-hidden="true">★★★★★</span><p class="muted small">${fill('Rating · number of reviews', 'the real rating and where it is from')}</p></div></div><div class="grid" data-k-stagger="90">${copy.quotes.map(([q, n, r]) => `<figure class="card"><blockquote data-fill="a real quote, with permission">“${esc(q)}”</blockquote><figcaption><span class="avatar" aria-hidden="true">${esc(n.slice(0, 1))}</span><span><b>${esc(n)}</b><br><span class="muted">${esc(r)}</span></span></figcaption></figure>`).join('')}</div></div></section>`,

  'pricing-table': ({ copy }) =>
    copy.plans.length >= 2
      ? `<section class="pricing-table s" id="pricing"><div class="wrap">${head('', copy.pricingTitle, '', 'center')}<div class="ptable" role="table" aria-label="Plans"><div class="prow head" role="row"><span role="columnheader"></span>${copy.plans.map((p) => `<span role="columnheader"><b>${esc(p.name)}</b><span class="price">${fill(p.price, 'the real price')}</span></span>`).join('')}</div>${[...new Set(copy.plans.flatMap((p) => p.items))].slice(0, 6).map((item) => `<div class="prow" role="row"><span role="cell">${esc(item)}</span>${copy.plans.map((p) => `<span role="cell" class="${p.items.includes(item) ? 'yes' : 'no'}">${p.items.includes(item) ? '✓' : '–'}</span>`).join('')}</div>`).join('')}<div class="prow foot" role="row"><span role="cell"></span>${copy.plans.map((p) => `<span role="cell"><a class="btn ${p.featured ? 'btn-primary' : 'btn-ghost'}" href="#contact">${esc(copy.cta)}</a></span>`).join('')}</div></div></div></section>`
      : '',
  'pricing-single': ({ copy }) => {
    const plan = copy.plans.find((p) => p.featured) ?? copy.plans[0];
    return plan
      ? `<section class="pricing-single s s-alt" id="pricing"><div class="wrap">${head('', copy.pricingTitle, '', 'center')}<div class="plan-card" data-k-reveal><p class="eyebrow">${esc(plan.name)}</p><p class="price">${fill(plan.price, 'the real price')}<small>${esc(plan.per)}</small></p><p class="muted">${esc(plan.text)}</p><ul>${plan.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul><a class="btn btn-primary" href="#contact">${esc(copy.cta)} <i>→</i></a></div></div></section>`
      : '';
  },
  'faq-columns': ({ copy }) =>
    `<section class="faq-columns s" id="faq"><div class="wrap">${head('', 'Questions, answered', '', 'split')}<div class="grid">${copy.faqs.map(([q, a]) => `<div class="qa"><h3 class="h3">${esc(q)}</h3><p data-fill="the real answer">${esc(a)}</p></div>`).join('')}</div></div></section>`,

  'cta-photo': ({ copy }) =>
    `<section class="cta-photo" data-nav="dark">${photo(copy.visitPhoto)}<div class="wrap on-dark"><h2 class="display" data-k-reveal>${esc(copy.ctaTitle)}</h2><p class="lead">${esc(copy.ctaText)}</p>${buttons(copy, true)}</div></section>`,
  'cta-booking': ({ copy }) =>
    `<section class="cta-booking s s-ink" data-nav="dark"><div class="wrap"><div><h2 class="h2">${esc(copy.ctaTitle)}</h2><p class="lead">${esc(copy.ctaText)}</p></div><form class="k-form k-form-box" data-k-enquiry data-success="Thank you.|We will be in touch to confirm."><div class="fields">${field('cb-name', 'name', 'Name')}${field('cb-contact', 'contact', 'Phone or email')}</div><button class="k-form-submit" type="submit">${esc(copy.ctaButton)}</button></form></div></section>`,
  'cta-card': ({ copy }) =>
    `<section class="cta-card s"><div class="wrap"><div class="box" data-k-reveal>${icon(copy.features[0]?.icon ?? 'spark')}<h2 class="h2">${esc(copy.ctaTitle)}</h2><p class="lead">${esc(copy.ctaText)}</p>${buttons(copy)}</div></div></section>`,

  'visit-hours': ({ copy }) =>
    `<section class="visit-hours s s-alt" id="contact"><div class="wrap"><div><h2 class="h2">${esc(copy.visitTitle)}</h2><table class="hours"><caption class="sr-only">Opening hours</caption><tbody>${['Monday to Friday', 'Saturday', 'Sunday'].map((day) => `<tr><th scope="row">${day}</th><td>${fill('Opening times', `the real hours on ${day}`)}</td></tr>`).join('')}</tbody></table><dl class="facts">${copy.facts.filter(([label]) => !/hour/i.test(label)).slice(0, 3).map(([label, value]) => `<div class="fact"><dt>${esc(label)}</dt><dd>${fill(value, label.toLowerCase())}</dd></div>`).join('')}</dl></div>${photo(copy.visitPhoto)}</div></section>`,
  'visit-map': ({ copy }) =>
    `<section class="visit-map s" id="contact"><div class="wrap">${head('', copy.visitTitle, '', 'center')}${photo(`a map of where to find the place: ${copy.visitPhoto}`, 'map')}<div class="cards" data-k-stagger="90">${copy.facts.slice(0, 4).map(([label, value]) => `<div class="card">${icon(factIcon(label))}<p class="k">${esc(label)}</p><p class="v">${fill(value, label.toLowerCase())}</p></div>`).join('')}</div></div></section>`,
  'contact-cards': ({ copy }) =>
    `<section class="contact-cards s" id="contact"><div class="wrap">${head('', copy.visitTitle, copy.ctaText, 'center')}<div class="grid" data-k-stagger="90">${copy.facts.slice(0, 3).map(([label, value]) => `<div class="card">${icon(factIcon(label))}<h3 class="h3">${esc(label)}</h3><p>${fill(value, label.toLowerCase())}</p></div>`).join('')}</div><div class="actions" style="justify-content:center;margin-top:32px"><a class="btn btn-primary" href="#contact">${esc(copy.cta)} <i>→</i></a></div></div></section>`,

  'story-split': ({ name, copy }) =>
    `<section class="story-split s" id="${slug(copy.nav[1] ?? 'about')}"><div class="wrap"><div class="text"><p class="eyebrow">Our story</p><h2 class="h2">${esc(copy.rows[0]?.title ?? `About ${name}`)}</h2><p class="lead" data-fill="the owner's own story">${esc(copy.rows[0]?.text ?? '')}</p><p class="sign">${fill('The owner’s name', 'the real name of the owner')}</p></div>${photo(copy.rows[0]?.photo ?? copy.heroPhoto)}</div></section>`,
  'story-timeline': ({ copy }) =>
    `<section class="story-timeline s s-alt"><div class="wrap">${head('Our story', 'How we got here', '', 'center')}<ol class="years" data-k-stagger="100">${copy.rows.map((r, i) => `<li><span class="year">${fill(['First year', 'Then', 'Today'][i] ?? 'A year', 'the real year')}</span><div><h3 class="h3">${esc(r.title)}</h3><p>${esc(r.text)}</p></div></li>`).join('')}</ol></div></section>`,
  'news-cards': ({ copy }) =>
    `<section class="news-cards s"><div class="wrap">${head('News', 'The latest', '', 'split')}<div class="grid" data-k-stagger="100">${copy.rows.map((r) => `<article class="post">${photo(r.photo)}<span class="mono">${fill('The date', 'the real date')}</span><h3 class="h3">${esc(r.title)}</h3><p>${esc(r.text)}</p></article>`).join('')}</div></div></section>`,
  'events-list': ({ copy }) =>
    `<section class="events-list s s-alt"><div class="wrap">${head('', copy.stepsTitle, '', 'split')}<ul class="list">${copy.steps.map(([t, d]) => `<li><span class="when">${fill(t, 'the real date or time')}</span><div><h3 class="h3">${esc(d.split(/[.,]/)[0] ?? d)}</h3><p>${esc(d)}</p></div><a class="link-arrow" href="#contact">Details →</a></li>`).join('')}</ul></div></section>`,

  'footer-cta': ({ name, copy }) =>
    `<footer class="footer footer-cta"><div class="wrap"><div class="call"><h2 class="h2">${esc(copy.ctaTitle)}</h2><a class="btn btn-primary" href="#contact">${esc(copy.ctaButton)} <i>→</i></a></div><div class="grid">${copy.columns.map(([title, links]) => `<div><h4>${esc(title)}</h4>${links.map((l) => `<a href="#">${esc(l)}</a>`).join('')}</div>`).join('')}</div><div class="base"><span>© ${new Date().getFullYear()} ${esc(name)}</span><span>${fill(copy.facts[0]?.[1] ?? '', 'the real address or email')}</span></div></div></footer>`,
  'footer-minimal': ({ name, copy }) =>
    `<footer class="footer footer-minimal"><div class="wrap"><a class="k-site-brand" href="#top">${esc(name)}</a><nav aria-label="Footer">${copy.nav.map((n) => `<a href="#${slug(n)}">${esc(n)}</a>`).join('')}</nav><span class="muted">© ${new Date().getFullYear()}</span></div></footer>`,
};

function plan(p: Plan): string {
  return `<article class="plan${p.featured ? ' featured' : ''}">${p.featured ? '<span class="badge">Most chosen</span>' : ''}<div><h3 class="h3">${esc(p.name)}</h3><p class="muted small" style="margin:6px 0 0">${esc(p.text)}</p></div><div class="price">${fill(p.price, 'the real price')} <small>${esc(p.per)}</small></div><ul>${p.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul><a class="btn ${p.featured ? 'btn-primary' : 'btn-ghost'}" href="#contact">Choose ${esc(p.name)}</a></article>`;
}

/* ------------------------------------------------------------------ pages */

/** The sections a kind of site is made of, in order: each slot lists the designs it may take. */
const PAGES: Record<string, string[][]> = {
  food: [['nav-bar', 'nav-tab', 'nav-strip'], ['hero-card', 'hero-bleed', 'hero-split', 'hero-editorial', 'hero-collage', 'hero-stack'], ['info-strip'], ['proof-rating', 'proof-points'], ['menu-list', 'offer-cards', 'menu-photos', 'offer-featured'], ['features-rows', 'gallery-grid', 'gallery-masonry', 'story-split', 'story-timeline'], ['team-grid', 'showcase-band', 'gallery-band', 'team-feature'], ['quote-big', 'quote-cards', 'quote-marquee', 'quote-photo', 'quote-wall'], ['visit-card', 'visit-hours', 'visit-map'], ['cta-band', 'cta-big', 'cta-photo'], ['footer-simple', 'footer-wordmark', 'footer-columns', 'footer-cta']],
  saas: [['nav-bar', 'nav-strip'], ['hero-mock', 'hero-center', 'hero-split', 'hero-stack'], ['proof-logos', 'proof-stats', 'logo-grid'], ['features-bento', 'features-grid', 'features-index', 'features-highlight'], ['features-rows', 'showcase-band', 'features-split', 'features-compare'], ['steps-line', 'steps-timeline', 'steps-cards'], ['quote-cards', 'quote-big', 'quote-marquee', 'quote-wall'], ['pricing-tiers', 'pricing-simple', 'pricing-table'], ['faq-accordion', 'faq-split', 'faq-columns'], ['cta-band', 'cta-split', 'cta-big', 'cta-card'], ['footer-columns', 'footer-newsletter', 'footer-cta']],
  app: [['nav-bar'], ['hero-mock', 'hero-split', 'hero-center'], ['proof-rating', 'proof-stats', 'stats-band'], ['features-bento', 'features-rows', 'features-highlight', 'features-split'], ['steps-line', 'steps-cards'], ['quote-cards', 'quote-marquee', 'quote-wall'], ['faq-accordion', 'faq-split'], ['cta-band', 'cta-big', 'cta-card'], ['footer-simple', 'footer-columns', 'footer-minimal']],
  agency: [['nav-tab', 'nav-bar'], ['hero-editorial', 'hero-center', 'hero-bleed', 'hero-stack', 'hero-collage'], ['proof-logos', 'logo-grid'], ['offer-cards', 'gallery-grid', 'features-rows', 'gallery-masonry', 'offer-featured'], ['features-index', 'services-list', 'features-split'], ['steps-line', 'steps-timeline', 'steps-cards'], ['quote-big', 'quote-marquee', 'quote-photo'], ['stats-band', 'showcase-split'], ['cta-big', 'cta-split', 'cta-photo'], ['footer-wordmark', 'footer-columns', 'footer-minimal']],
  local: [['nav-strip', 'nav-bar'], ['hero-card', 'hero-split', 'hero-bleed', 'hero-booking', 'hero-collage'], ['info-strip'], ['proof-rating', 'proof-points'], ['offer-cards', 'services-list', 'services-cards'], ['features-rows', 'features-split', 'features-checklist', 'steps-photo', 'before-after'], ['team-grid', 'team-circles', 'team-feature'], ['quote-cards', 'quote-big', 'quote-photo', 'quote-wall'], ['faq-accordion', 'faq-split', 'faq-columns'], ['visit-card', 'contact-form', 'visit-hours', 'visit-map', 'contact-cards'], ['cta-band', 'cta-booking', 'cta-card'], ['footer-columns', 'footer-simple', 'footer-cta']],
  property: [['nav-tab', 'nav-bar'], ['hero-bleed', 'hero-editorial', 'hero-collage'], ['proof-stats', 'stats-band'], ['features-rows', 'features-split', 'features-cards-photo'], ['gallery-grid', 'showcase-band', 'gallery-masonry', 'showcase-split'], ['quote-big', 'quote-photo'], ['contact-form', 'visit-card', 'visit-map'], ['footer-wordmark', 'footer-columns', 'footer-cta']],
  shop: [['nav-strip', 'nav-bar'], ['hero-bleed', 'hero-split', 'hero-editorial', 'hero-showcase', 'hero-stack'], ['proof-points'], ['offer-cards', 'offer-featured', 'offer-track'], ['features-rows', 'showcase-band', 'story-split'], ['gallery-grid', 'gallery-masonry', 'gallery-band'], ['quote-marquee', 'quote-cards', 'quote-wall'], ['faq-accordion', 'faq-columns'], ['footer-newsletter', 'footer-columns', 'footer-cta']],
  event: [['nav-bar', 'nav-tab'], ['hero-center', 'hero-bleed', 'hero-editorial', 'hero-ticket'], ['proof-stats', 'stats-band'], ['features-index', 'features-grid', 'features-cards-photo'], ['steps-timeline', 'steps-line', 'events-list'], ['offer-cards'], ['pricing-tiers', 'pricing-simple', 'pricing-table'], ['faq-accordion', 'faq-split', 'faq-columns'], ['cta-big', 'cta-band', 'cta-photo'], ['footer-simple', 'footer-columns']],
  course: [['nav-bar'], ['hero-split', 'hero-center', 'hero-editorial', 'hero-stack'], ['proof-stats', 'proof-rating'], ['features-index', 'features-grid', 'features-checklist', 'features-highlight'], ['steps-timeline', 'steps-line', 'steps-cards'], ['quote-cards', 'quote-big', 'quote-wall'], ['pricing-simple', 'pricing-tiers', 'pricing-single'], ['faq-accordion', 'faq-split', 'faq-columns'], ['cta-band', 'cta-split', 'cta-card'], ['footer-columns', 'footer-simple']],
  nonprofit: [['nav-strip', 'nav-bar'], ['hero-bleed', 'hero-split', 'hero-stack'], ['proof-stats', 'stats-band'], ['features-rows', 'story-split', 'features-cards-photo', 'story-timeline'], ['gallery-grid', 'gallery-masonry', 'news-cards'], ['quote-big', 'quote-photo'], ['cta-band', 'cta-photo', 'cta-card'], ['contact-form', 'contact-cards'], ['footer-columns', 'footer-cta']],
};

/** Which page a site gets, from its kind (the recipe ids, plus food, local, course and nonprofit). */
export function landingKinds(): string[] {
  return Object.keys(PAGES);
}

/** A number from a text: the same site always gets the same page, and two sites get different ones. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Sections drawn from the same copy. Two of a group on one page say the same things twice: a SaaS page showed its four
 * features under one headline in two sections in a row (features-index, then features-split).
 */
const SAME_COPY: Record<string, string[]> = {
  features: ['features-bento', 'features-grid', 'features-index', 'features-split', 'features-checklist', 'features-highlight', 'features-compare', 'features-cards-photo', 'services-cards', 'proof-points'],
  rows: ['features-rows', 'features-cards-photo', 'news-cards', 'story-timeline'],
  offers: ['offer-cards', 'offer-featured', 'offer-track', 'services-cards', 'services-list', 'menu-photos'],
  steps: ['steps-cards', 'steps-line', 'steps-photo', 'steps-timeline', 'events-list'],
  quotes: ['quote-big', 'quote-cards', 'quote-marquee', 'quote-photo', 'quote-wall'],
  showcase: ['before-after', 'gallery-band', 'gallery-grid', 'gallery-masonry', 'showcase-band', 'showcase-split'],
  close: ['cta-band', 'cta-big', 'cta-booking', 'cta-card', 'cta-photo', 'cta-split', 'footer-cta', 'footer-newsletter'],
  visit: ['contact-cards', 'contact-form', 'visit-card', 'visit-hours', 'visit-map'],
};

const copyOf = (id: string) => Object.keys(SAME_COPY).filter((group) => SAME_COPY[group]!.includes(id));

/** The section designs a site gets, in order: one per slot, chosen by the site's name, each piece of copy once. */
export function planLanding(kind: string, seed: string, heroes: string[] = [], words?: SiteWords, design?: Composition): string[] {
  if (words) return finishedSections(kind, hash(`${kind}:${seed}`), words, heroes, design);
  // A reference design's openings and pieces, where this kind has them, and its navigation; the rest is the name's pick.
  const pieces: string[] = design ? Object.values(design) : [];
  const slots = (PAGES[kind] ?? PAGES.local!).map((choices) => {
    if (design && choices.every((id) => id.startsWith('nav-'))) return [design.nav];
    const wanted = choices.filter((id) => heroes.includes(id) || pieces.includes(id));
    return wanted.length ? wanted : choices;
  });
  let h = hash(`${kind}:${seed}`);
  const shown = new Set<string>();
  const picks = slots.map((choices) => {
    const start = h % choices.length;
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
    // The name's pick, or the next design in the slot whose copy is not on the page yet; none if every one repeats.
    for (let i = 0; i < choices.length; i++) {
      const id = choices[(start + i) % choices.length]!;
      const groups = copyOf(id);
      if (groups.every((group) => !shown.has(group))) {
        groups.forEach((group) => shown.add(group));
        return id;
      }
    }
    return undefined;
  });
  // Each design once, and the facts once: a hero with its card of hours and address needs no strip of them below.
  return picks.filter((id, i): id is string => !!id && picks.indexOf(id) === i && !(id === 'info-strip' && picks.includes('hero-card')));
}

/**
 * Small touches of a site's own, on top of its direction: how its photos are framed, how a headline's marked word is
 * set, how its labels look, a texture, the arrow on its main button, and its accent turned a little round the colour
 * wheel. Two bakeries in the same direction came out as one page in two colours; with these each has its own feel,
 * without a second design language. Chosen by the site's name, set as attributes on <body>, styled in sections.css.
 */
export interface Signature {
  frame: 'soft' | 'arch' | 'offset' | 'inset';
  words: 'italic' | 'mark' | 'underline';
  label: 'mono' | 'rule' | 'pill' | 'dot' | 'number';
  texture: 'none' | 'grain' | 'dots' | 'lines';
  button: 'arrow' | 'circle';
  /** How a reference design sets its opening: on a dark or accent panel of its own, or centred. */
  opening?: 'panel' | 'accent' | 'centred';
  /** Degrees the accent turns (OKLCH hue), lightness and chroma kept. */
  hue: number;
}

const TOUCHES = {
  frame: ['soft', 'arch', 'offset', 'inset'],
  words: ['italic', 'mark', 'underline'],
  label: ['mono', 'rule', 'pill', 'dot', 'number'],
  texture: ['none', 'grain', 'dots', 'lines'],
  button: ['arrow', 'circle'],
  hue: [0, 10, -10, 18, -18],
} as const;

/** Kinds that sell software or a course: a dot grid suits them; a place people visit gets photos, not a tech texture. */
const PRODUCT_KINDS = new Set(['saas', 'app', 'course', 'agency', 'event']);

export function signatureFor(seed: string, look: Look, kind?: string): Signature {
  let h = hash(`signature:${seed}`);
  const pick = <T>(choices: readonly T[]): T => {
    const choice = choices[h % choices.length]!;
    h = Math.imul(h ^ (h >>> 13), 2654435761) >>> 0;
    return choice;
  };
  // A square-cornered direction keeps its corners: no arches, no pills.
  const square = look.radius < 6;
  return {
    frame: pick(square ? TOUCHES.frame.filter((f) => f !== 'arch') : TOUCHES.frame),
    words: pick(TOUCHES.words),
    label: pick(square ? TOUCHES.label.filter((l) => l !== 'pill') : TOUCHES.label),
    texture: pick(!kind || PRODUCT_KINDS.has(kind) ? TOUCHES.texture : TOUCHES.texture.filter((t) => t !== 'dots')),
    button: pick(TOUCHES.button),
    hue: pick(TOUCHES.hue),
  };
}

const TOUCH_WORDS = {
  frame: { soft: 'softly rounded photos', arch: 'arched photo frames', offset: 'photos with an accent block behind them', inset: 'photos with a fine inner border' },
  words: { italic: 'the marked headline word in accent italics', mark: 'the marked headline word highlighted', underline: 'the marked headline word underlined in the accent' },
  label: { mono: 'small mono labels', rule: 'labels led by a short rule', pill: 'labels in soft pills', dot: 'labels led by an accent dot', number: 'numbered section labels (01 / Menu)' },
  texture: { none: 'clean backgrounds', grain: 'a fine grain over the page', dots: 'a dot grid behind the hero', lines: 'fine rules between sections' },
  button: { arrow: 'an arrow on the main button', circle: 'the main button’s arrow in a circle' },
} as const;

/** The signature in words, for the page's comment and the next steps. */
export function describeSignature(s: Signature): string {
  return [TOUCH_WORDS.frame[s.frame], TOUCH_WORDS.words[s.words], TOUCH_WORDS.label[s.label], TOUCH_WORDS.texture[s.texture], TOUCH_WORDS.button[s.button]].join(', ');
}

/** The attributes on <body> (or the page's outer element) that switch the signature on. */
export function signatureAttributes(s: Signature): string {
  return `data-frame="${s.frame}" data-words="${s.words}" data-label="${s.label}" data-texture="${s.texture}" data-button="${s.button}"${s.opening ? ` data-opening="${s.opening}"` : ''}`;
}

/* A colour turned round the OKLCH wheel, lightness and chroma kept (chroma lowered only to stay displayable). */
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function turnHue(hex: string, degrees: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m || !degrees) return hex;
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLinear(v / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s;
  let chroma = Math.hypot(A, B);
  // A grey (white, black) has no hue to turn.
  if (chroma < 0.02) return hex;
  const hue = Math.atan2(B, A) + (degrees * Math.PI) / 180;
  for (let tries = 0; tries < 40; tries++, chroma *= 0.96) {
    const a = chroma * Math.cos(hue);
    const bb = chroma * Math.sin(hue);
    const l3 = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3;
    const m3 = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3;
    const s3 = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3;
    const rgb = [4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3, -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3, -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3];
    if (rgb.every((c) => c >= -0.0005 && c <= 1.0005)) {
      return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, toSrgb(Math.min(1, Math.max(0, c))))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    }
  }
  return hex;
}

/** The tokens style.css starts with, from a direction's look, with the signature's accent turn. */
export function tokensCss(look: Look, signature?: Signature): string {
  const r = look.radius;
  const hue = signature?.hue ?? 0;
  return `/* This site's tokens: every section reads them (sections.css), so changing them restyles the whole site. */
:root {
  --bg: ${look.bg};
  --ink: ${look.ink};
  --accent: ${turnHue(look.accent, hue)};
  --on-accent: ${look.onAccent};
  --accent-text: ${turnHue(look.accentText, hue)};
  --line: ${look.line ?? 'color-mix(in srgb, var(--ink) 11%, transparent)'};
  --line-strong: color-mix(in srgb, var(--ink) 26%, transparent);
  --muted: ${look.muted ?? 'color-mix(in srgb, var(--ink) 64%, var(--bg))'};
  --surface: ${look.surface ?? 'color-mix(in srgb, var(--ink) 3.5%, var(--bg))'};
  --surface-2: ${look.surface2 ?? 'color-mix(in srgb, var(--ink) 8%, var(--bg))'};
  --radius: ${r}px;
  --radius-sm: ${Math.round(r / 2)}px;
  --btn-radius: ${look.buttonRadius !== undefined ? `${look.buttonRadius}px` : r >= 14 ? '999px' : `${r}px`};
  --font-display: ${look.display};
  --font-body: ${look.body};
  --font-mono: ${look.mono};
  --display-weight: ${look.displayWeight};
  --display-tracking: ${look.displayTracking}em;
  --display-case: ${look.displayCase};
  --display-scale: ${look.displayScale ?? 1};
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* This site's own styles go below. */
`;
}

/** The page: every section in order, the fonts, the kit and the stylesheets. */
/** Which part of a page a section is, for the navigation to point at. */
const PART_OF: Record<string, string> = { offer: 'offer', menu: 'offer', services: 'offer', features: 'about', story: 'about', steps: 'about', quote: 'reviews', pricing: 'pricing', faq: 'faq', visit: 'contact', contact: 'contact', gallery: 'gallery', showcase: 'gallery', team: 'team' };
const PART_NAMED: [RegExp, string][] = [
  [/review|testimonial/i, 'reviews'],
  [/pric|plan/i, 'pricing'],
  [/faq|question/i, 'faq'],
  [/visit|contact|reserv|find|book/i, 'contact'],
  [/gallery/i, 'gallery'],
  [/team|coach/i, 'team'],
  [/about|story|how|why|product|feature/i, 'about'],
];

/**
 * The page's sections drawn, with every link of the navigation pointing at a section that is there. "Visit" went to
 * the reviews and "Reservations" nowhere (14 Dec, the bakery run), as each section named itself by its place in the
 * menu; a link with no section to go to is left out.
 */
function drawSections(x: SectionContext, sections: string[], words: SiteWords | undefined): { id: string; html: string }[] {
  own = words ? ownWords(words) : undefined;
  try {
    const drawn = sections.map((id) => ({ id, html: SECTIONS[id]?.(x) ?? '' })).filter((s) => s.html);
    const anchors = new Map<string, string>();
    for (const { id, html } of drawn) {
      const part = PART_OF[id.split('-')[0]!];
      const anchor = /<(?:section|footer)\b[^>]*?\sid="([^"]+)"/.exec(html)?.[1];
      if (part && anchor && !anchors.has(part)) anchors.set(part, anchor);
    }
    const there = new Set(drawn.flatMap(({ html }) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]!)));
    const moved = x.copy.nav.map((label) => {
      const part = PART_NAMED.find(([named]) => named.test(label))?.[1] ?? 'offer';
      return { from: slug(label), to: anchors.get(part) ?? (there.has(slug(label)) ? slug(label) : undefined) };
    });
    return drawn.map(({ id, html }) => {
      let out = html;
      for (const { from, to } of moved) {
        // A button keeps going somewhere (the contact section); a plain link with nowhere to go is dropped.
        out = out.replace(new RegExp(`<a href="#${from}">([^<]*)</a>`, 'g'), (_, text: string) => (to ? `<a href="#${to}">${text}</a>` : ''));
        out = out.split(`href="#${from}"`).join(`href="#${to ?? 'contact'}"`);
      }
      if (words) out = out.replace(/ data-fill="[^"]*"/g, '').replace(/<(p|span|small|dl)(?: class="(?:trust|sign|eyebrow|lead|small muted|mono|price|facts)")?><\/\1>/g, '');
      return { id, html: out };
    });
  } finally {
    own = undefined;
  }
}

export function landingHtml(kind: string, look: Look, name: string, description: string, sections: string[], signature = signatureFor(name, look, kind), photos: (Picture | undefined)[] = [], words?: SiteWords): string {
  tone = 0;
  shot = 0;
  pictures = photos;
  drawing = 'html';
  const copy = copyFor(kind, name, description, words);
  const x: SectionContext = { name, description: words?.intro ?? description, copy, look };
  const body = drawSections(x, sections, words).map((s) => s.html);
  const [nav, ...rest] = body;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(name)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="${esc(look.fonts)}" />${look.fontsMore ? `\n    <link rel="stylesheet" href="${esc(look.fontsMore)}" />` : ''}
    <link rel="stylesheet" href="css/kit.css" />
    <link rel="stylesheet" href="css/sections.css" />
    <link rel="stylesheet" href="css/style.css" />
  </head>
  <body ${signatureAttributes(signature)}>
    <!-- The sections of this page, in order: ${sections.join(', ')}. Each is one block: ${words ? 'its words are the owner\'s own; change them in place' : 'replace its words, and every element marked data-fill, with the owner\'s own (or remove it)'}, and keep its tags and classes, which css/sections.css styles (leave that file whole: this site's own look goes in css/style.css). This site's signature, from the attributes on <body>: ${describeSignature(signature)}. -->
    ${nav}
    <main>
      ${rest.filter((s) => !s.startsWith('<footer')).join('\n      ')}
    </main>
    ${rest.filter((s) => s.startsWith('<footer')).join('\n    ')}
    <script src="js/kit.js" defer></script>
  </body>
</html>
`;
}

/** What each kind of section is, for the comment at the top of its component. */
const SECTION_WORDS: Record<string, string> = {
  nav: "The site's navigation",
  hero: 'The hero',
  proof: 'Proof',
  features: 'What it offers',
  steps: 'How it works',
  menu: 'The menu',
  offer: 'What is on offer',
  services: 'The services',
  showcase: 'A showcase',
  gallery: 'A gallery',
  quote: 'What people say',
  pricing: 'Pricing',
  faq: 'Questions',
  cta: 'The call to action',
  visit: 'Where to find it',
  contact: 'The contact form',
  footer: 'The footer',
};

/**
 * The same designed page for a React project (Vite, React Router, Tailwind): each section its own component in
 * src/sections/, the page's order in src/pages/Home.tsx, the nav and footer in the Layout, which switches the kit's
 * attributes on (src/kit/attrs.js) on every route. The paths are the client's own (src/…, index.html).
 */
export function landingReact(kind: string, look: Look, name: string, description: string, sections: string[], signature = signatureFor(name, look, kind), photos: (Picture | undefined)[] = [], options: { accounts?: boolean; words?: SiteWords } = {}): Record<string, string> {
  tone = 0;
  shot = 0;
  pictures = photos;
  drawing = 'react';
  try {
    const copy = copyFor(kind, name, description, options.words);
    const x: SectionContext = { name, description: options.words?.intro ?? description, copy, look };
    const drawn = drawSections(x, sections, options.words);
    // An app people sign in to: its nav gets Sign in, and its main button opens an account.
    if (options.accounts && drawn[0]) {
      drawn[0].html = drawn[0].html.replace('</nav><a class="k-site-cta" href="#contact">', '<a href="/login">Sign in</a></nav><a class="k-site-cta" href="/signup">');
    }
    const files: Record<string, string> = {};
    for (const { id, html } of drawn) {
      files[`src/sections/${componentName(id)}.tsx`] = sectionComponent(id, html, SECTION_WORDS[id.split('-')[0]!] ?? 'A section');
    }
    const [nav, ...rest] = drawn;
    const footers = rest.filter((s) => s.html.startsWith('<footer'));
    const middle = rest.filter((s) => !s.html.startsWith('<footer'));
    const imports = (list: { id: string }[], from: string) => list.map(({ id }) => `import { ${componentName(id)} } from '${from}/${componentName(id)}';`).join('\n');
    files['src/pages/Home.tsx'] = `${imports(middle, '../sections')}

/** The home page: its sections in order, each its own file in src/sections/. Reorder, drop or add them here. */
export function Home() {
  return (
    <>
${middle.map(({ id }) => `      <${componentName(id)} />`).join('\n')}
    </>
  );
}
`;
    const frame = [nav, ...footers].filter((s): s is { id: string; html: string } => !!s);
    // With accounts, the site's own pages (the home page) have this frame and the signed-in pages the app's Layout.
    const frameName = options.accounts ? 'SiteLayout' : 'Layout';
    files[`src/components/${frameName}.tsx`] = `import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { startKit } from '../kit/attrs';
${imports(frame, '../sections')}

/** ${options.accounts ? "The frame of the site's own pages (the home page): its nav, the page, its footer; the signed-in pages have the app's Layout." : "The frame every page shares: the site's nav, the page, the footer."} The kit switches on what each page draws. */
export function ${frameName}() {
  const { pathname } = useLocation();
  useEffect(() => {
    startKit();
  }, [pathname]);
  return (
    <>
${nav ? `      <${componentName(nav.id)} />\n` : ''}      <main id="main">
        <Outlet />
      </main>
${footers.map(({ id }) => `      <${componentName(id)} />`).join('\n')}
    </>
  );
}
`;
    files['index.html'] = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(name)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="${esc(look.fonts)}" />${look.fontsMore ? `\n    <link rel="stylesheet" href="${esc(look.fontsMore)}" />` : ''}
  </head>
  <body ${signatureAttributes(signature)}>
    <!-- This site's signature, from the attributes on <body>: ${describeSignature(signature)}. Its sections, in order: ${sections.join(', ')} (src/sections/, the order in src/pages/Home.tsx). -->
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`;
    files['src/index.css'] = `@import "tailwindcss";
@import "./styles/sections.css";

/* Tailwind's colours and fonts are the site's tokens below, so bg-accent, text-muted or font-heading match the sections. */
@theme inline {
  --color-bg: var(--bg);
  --color-paper: var(--bg);
  --color-ink: var(--ink);
  --color-accent: var(--accent);
  --color-accent-text: var(--accent-text);
  --color-on-accent: var(--on-accent);
  --color-muted: var(--muted);
  --color-line: var(--line);
  --color-surface: var(--surface);
  --font-sans: var(--font-body), system-ui, sans-serif;
  --font-heading: var(--font-display), system-ui, sans-serif;
}

${tokensCss(look, signature).replace("/* This site's own styles go below. */", "/* This site's own styles go below, in @layer components { } when Tailwind classes should still win over them. */")}`;
    return files;
  } finally {
    drawing = 'html';
    pictures = [];
  }
}

/** Starter words that stand for something only the owner can write: a name, a short story, the phone number. */
const STANDS_FOR = /\b(?:name\b|short (?:line|story|quote|sentence)|what it|what is on|what makes|who will|a few words|the real|street and number|days and opening|the (?:phone|email|contact|help|studio|date|venue)\b|sector · year|role, organisation|client (?:one|two|three|four|five)|service (?:one|two|three|four)|how (?:to|many|fast)|another (?:short )?quote|a third quote)/i;

let placeholderList: string[] | undefined;
/**
 * The words the library writes where only the owner can say what goes (a price, hours, a quote, a name, "Item name",
 * "Street and number, area", "—"): what the page check looks for, so a site never goes out showing them.
 */
export function placeholderTexts(): string[] {
  if (placeholderList) return placeholderList;
  const found = new Set<string>(['—', 'from —']);
  collecting = found;
  try {
    for (const kind of Object.keys(COPY)) landingHtml(kind, LOOKS['warm-catalog']!, 'Name', 'A description.', Object.keys(SECTIONS));
  } finally {
    collecting = undefined;
  }
  const walk = (value: unknown): void => {
    if (typeof value === 'string') {
      if (STANDS_FOR.test(value)) found.add(value);
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(Object.values(COPY));
  placeholderList = [...found].map((text) => text.trim()).filter(Boolean);
  return placeholderList;
}

/** Words of a photo note that say nothing a stock search can use. */
const NOTE_FILLER = new Set(['a', 'an', 'the', 'of', 'or', 'and', 'at', 'in', 'on', 'for', 'with', 'its', 'their', 'your', 'our', 'up', 'photo', 'close', 'warm', 'friendly', 'real', 'striking', 'piece', 'one', 'two', 'three', 'four', 'five', 'another', 'item', 'who', 'that', 'is', 'it', 'when', 'what', 'where', 'how', 'plain', 'background']);

/**
 * The stock-photo search for one frame: what the business is (the word its request used: "bakery", "dental",
 * "salon") and what the frame's note asks for, without the filler ("a close, warm photo of the signature dish or
 * bake" at a bakery: "bakery signature dish bake").
 */
export function photoQuery(kind: string, request: string, note: string): string {
  const subject = KINDS.find(([id]) => id === kind)?.[1].exec(request)?.[0]?.toLowerCase() ?? '';
  const words = note.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 1 && !NOTE_FILLER.has(w) && w !== subject);
  return [subject, ...words].filter(Boolean).slice(0, 6).join(' ');
}

/** What a request's words say the site is, most specific first. A personal site is none of these. */
const KINDS: [string, RegExp][] = [
  ['food', /\b(?:bakery|bakes?|baking|caf[eé]s?|coffee|restaurants?|bistro|kitchen|food|pizza|sushi|ramen|burger|brewery|bar and|wine bar|deli|patisserie|p[aâ]tisserie|catering|desserts?|ice cream|tea ?room|juice|chocolat\w*|donuts?|bagels?)\b/i],
  ['local', /\b(?:clinic|dental|dentists?|doctors?|physio\w*|chiropract\w*|salon|barbers?|spa|gym|fitness|yoga|pilates|plumb\w*|electrician|repairs?|cleaning|cleaners|lawyers?|law firm|accountants?|vets?|veterinar\w*|therap\w+|massage|tutors?|tutoring|garage|mechanics?|landscap\w*|movers?|moving company|beauty|nails?|daycare|pharmacy|optician|photograph\w* studio|tattoo\w*|piercings?|lash(?:es)? (?:studio|bar)|brow bar|dance studio|martial arts|dojo|boxing gym|crossfit|groom(?:er|ers|ing)|florists?|tailors?|locksmiths?|roofers?|roofing|hvac|pest control|car wash|laundr(?:y|omat)|dry clean\w*)\b/i],
  ['nonprofit', /\b(?:charity|charities|non-?profit|ngo|foundation|donat\w*|volunteers?|fundrais\w*|community group|cause)\b/i],
  ['course', /\b(?:course|courses|coach|coaching|bootcamp|classes|academy|lessons?|mentor\w*|online school|training program\w*|workshops? series|masterclass)\b/i],
  ['event', /\b(?:event|conference|summit|festival|meetup|concert|expo|hackathon|gala|retreat|wedding)\b/i],
  ['property', /\b(?:real estate|property|properties|villas?|apartments?|realtor|homes for sale|architects?|architecture|interior design|hotel|resort|guest ?house|holiday home|rentals?)\b/i],
  ['app', /\b(?:mobile app|ios app|android app|iphone app|app for (?:your|ios|android)|download the app|app store)\b/i],
  ['saas', /\b(?:saas|software|platform|startup|dashboard|api|ai|automation|crm|analytics|b2b|tool for|for teams|workflow|productivity|developer tool)\b/i],
  ['shop', /\b(?:shop|store|e-?commerce|boutique|products?|clothing|apparel|jewel\w*|candles?|ceramics?|handmade|skincare|cosmetics|furniture|merch\w*|sell\w*|brand of)\b/i],
  ['agency', /\b(?:agency|studio|creative|consultancy|consulting|consultants?|marketing|branding|design firm|production company|collective|firm)\b/i],
];
const PERSONAL = /\b(?:portfolio|resume|résumé|cv|personal (?:site|website|page)|about me|my work)\b/i;

/** Words that say the request is the tool itself: something to track, plan or manage one's own things with. */
const USE_IT = /\b(?:track(?:s|er|ers|ing)?|planner|keep track|manage (?:my|our|your|their)|log (?:my|our|your)|personal (?:dashboard|tracker|planner|app)|my (?:own )?(?:courses|lessons|posts|money|budget|expenses|tasks|habits|workouts|notes|clients|orders)|(?:web )?(?:app|application) (?:to|that|where|for)\b|an? [\w-]+ (?:web )?app\b(?! (?:store|launch))|\b(?:booking|bookings|appointments?|reservations?|scheduling|ordering|inventory|stock|billing|invoicing|attendance|queue) (?:web )?(?:app|application|system|tool|manager|desk)\b)/i;
/** Two or more things to do to its records ("add, edit or cancel a booking"): an app, even when it asks for a landing page too. */
const RECORD_ACTIONS = /\b(?:add|edit|update|delete|remove|cancel|reschedule|mark)\b/gi;
/** A landing page as one part of the app ("a booking app with a landing page"), not the thing asked for. */
const LANDING_AS_PART = /\b(?:with|and|plus|including|also)\s+(?:an?\s+)?(?:simple\s+|small\s+|short\s+|nice\s+)?(?:landing|home)\s*page\b/i;
/** Words that say it is a page about a product or a business, whatever it tracks. */
const ABOUT_IT = /\b(?:landing page|marketing (?:site|page)|home ?page|website (?:for|about|of)|waitlist|launch page|sign-?up page|promote|showcase)\b/i;

/**
 * A page customers use at the table rather than read about: a QR menu they order from. On 17 Dec "a QR menu for my
 * cafe... add items to an order, and send it to us on WhatsApp with their table number. Just the menu page" was built
 * as the café's landing page, its opening hours, address and reviews left as the starter's placeholders.
 */
const AT_THE_TABLE = /\b(?:qr[\s-]*(?:code\s+)?menus?|menus?\s+(?:by|with|from|on)\s+(?:a\s+)?qr|scan(?:s|ning)?\s+(?:the\s+|a\s+)?qr|table\s*(?:numbers?|no\.?))\b/i;

/** The page is what customers use (a QR menu to order from), unless the words also ask for a page about the business. */
export function usedAtTheTable(text: string): boolean {
  return AT_THE_TABLE.test(text) && !ABOUT_IT.test(text);
}

/**
 * A page to work something out or look something up on. On 17 Dec "an EMI calculator page... just this one page" came
 * with a headline and an intro, and those words alone made it a local business's page: team photos, a waiting area, a
 * 629-line sections.css its own 1,045 lines of styles then fought. A weather page "using Open-Meteo" reads as a SaaS one.
 */
const TOOL_PAGE = /\b(?:calculators?|converters?|estimators?|weather)\b/i;

/** A page people use rather than read about: a QR menu at the table, a calculator, a weather page. */
export function usedNotRead(text: string): boolean {
  return usedAtTheTable(text) || (TOOL_PAGE.test(text) && !ABOUT_IT.test(text));
}

/** Words that say "a business" without saying which: its page is the local business one. */
const BUSINESS = /\b(?:business|company|services?|landing page|small business|shop front|website for)\b/i;

/**
 * The kind of landing page a request describes; undefined for a personal site (the portfolio starter is for that) or
 * when nothing says what the site is for, where a guess would be wrong more often than right.
 */
export function landingKind(text: string): string | undefined {
  // The tool itself (a tracker, a planner, something to manage one's own things) is an app, not a page about one: on
  // 21 Nov "a study planner to track my courses" got a course seller's landing page and "a personal dashboard to track
  // social media reach" a SaaS one, which the agent would then have torn down, as it did the jewellery desk's hero.
  // An app that also wants a landing page keeps the app (21 Nov: a pet salon's booking app with "a simple landing page"
  // got a business page and was hand-written without the kit).
  const actions = new Set((text.match(RECORD_ACTIONS) ?? []).map((w) => w.toLowerCase())).size;
  if (PERSONAL.test(text) || usedNotRead(text) || (USE_IT.test(text) && (!ABOUT_IT.test(text) || actions >= 2 || LANDING_AS_PART.test(text)))) {
    return undefined;
  }
  return KINDS.find(([, words]) => words.test(text))?.[0] ?? (BUSINESS.test(text) ? 'local' : undefined);
}

/** The directions that suit each kind, any of which may be picked: the name decides, so two bakeries differ. */
const SUITS: Record<string, string[]> = {
  food: ['quiet-luxury', 'warm-catalog', 'editorial-light', 'cinema'],
  saas: ['glass-dark', 'cinema', 'editorial-light', 'mono-app'],
  app: ['mono-app', 'glass-dark', 'cinema', 'bright-portfolio'],
  agency: ['studio-dark', 'quiet-luxury', 'editorial-light', 'kinetic-poster'],
  local: ['soft-care', 'warm-catalog', 'soft-care', 'quiet-luxury'],
  property: ['quiet-luxury', 'editorial-light', 'cinema'],
  shop: ['editorial-light', 'warm-catalog', 'quiet-luxury', 'bright-portfolio'],
  event: ['cinema', 'kinetic-poster', 'glass-dark', 'studio-dark'],
  course: ['bright-portfolio', 'editorial-light', 'warm-catalog', 'index-light'],
  nonprofit: ['warm-catalog', 'soft-care', 'editorial-light', 'quiet-luxury'],
};

/** The direction a landing page gets: the one asked for when there is a look for it, else one that suits its kind. */
export function landingDirection(kind: string, seed: string, asked: string | undefined, looks: Record<string, Look>): string {
  if (asked && looks[asked]) {
    return asked;
  }
  const suits = (SUITS[kind] ?? SUITS.local!).filter((id) => looks[id]);
  return suits[hash(`direction:${seed}`) % suits.length] ?? 'editorial-light';
}

/** Words a person reads for each kind. */
export const KIND_NAMES: Record<string, string> = {
  food: 'restaurant, café or bakery',
  saas: 'product or SaaS',
  app: 'app',
  agency: 'agency or studio',
  local: 'local business',
  property: 'property',
  shop: 'shop',
  event: 'event',
  course: 'course or coaching',
  nonprofit: 'nonprofit',
};

/** Sections whose kind already holds a design here, for telling the model what else it could use. */
export function sectionCatalog(): string {
  const kinds = new Map<string, string[]>();
  for (const id of Object.keys(SECTIONS)) {
    const kind = id.split('-')[0]!;
    kinds.set(kind, [...(kinds.get(kind) ?? []), id]);
  }
  return [...kinds].map(([kind, ids]) => `${kind}: ${ids.join(', ')}`).join('; ');
}
