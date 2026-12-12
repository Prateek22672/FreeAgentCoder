'use strict';

/**
 * What a form field asks for. A field comes as a descriptor (lib/work/forms/page.js reads it from the page): its label,
 * placeholder, name and id, the browser's autocomplete hint, its type, the heading of the part of the form it is in, the
 * text just before it, and a select's or radio group's options. Each signal is matched against the patterns of every
 * kind of detail Fyx knows (KINDS); the browser's own hint and the input type count most, the label next, the name and
 * placeholder after, nearby text least. Patterns follow the shape of Chromium's autofill heuristics (label/name regexes
 * with negatives) with Indian forms added: 10th and 12th marks, CGPA, pincode, father's name, category, Aadhaar.
 *
 * Context decides whose detail it is: a "Name" under "Father's details" is the father's, "Company name" is not the
 * person's name, an address under "Permanent address" is not the current one. Unsure is said as unsure: the score
 * comes back with the answer and the filler leaves anything below its bar empty.
 */

/** Text made comparable: lower case, accents off, camelCase and snake_case split, punctuation to spaces. */
function norm(text) {
    return String(text || '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/([A-Za-z])(\d)/g, '$1 $2')
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[_\-./:#()[\]{}*?,;'"’“”|\\]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// The patterns: each kind has `any` (one of these must match) and optionally `not` (none may match the same text).
// Written against norm()'d text, so "first_name", "firstName" and "First Name *" all read "first name".
const K = (any, not, extra = {}) => ({ any, not, ...extra });
const KINDS = {
    // Never filled and never learned: Fyx does not touch these at all.
    password: K(/\bpass ?word\b|\bpasscode\b|\bpwd\b|पासवर्ड/, undefined, { sensitive: true }),
    otp: K(/\botp\b|one time (pass|code)|verification code|\bsecurity code\b|\b2fa\b|authenticat(ion|or) code|\bsms code\b/, undefined, { sensitive: true }),
    captcha: K(/captcha|are you (a )?human|i m not a robot|security (question|check)/, undefined, { sensitive: true }),
    card_number: K(/card ?(number|no)\b|\bcc ?num|credit card|debit card|\bpan of card\b/, /\bpan card\b|\baadha?a?r\b|id card|admit card/, { sensitive: true }),
    card_cvv: K(/\bcvv\b|\bcvc\b|\bcsc\b|card verification/, undefined, { sensitive: true }),
    card_expiry: K(/(card )?expir(y|ation) (date|month|year)|\bvalid (thru|through)\b|\bmm ?yy\b/, /passport/, { sensitive: true }),
    bank_pin: K(/\b(atm|upi|bank|card) pin\b|\bm ?pin\b/, undefined, { sensitive: true }),
    // The name printed on a card is part of the card, and a security question's answer is a password by another name.
    card_name: K(/name on (the )?card|card ?holder|holder s? name|name (as )?(printed |shown |it appears )?on (the |your )?card/, undefined, { sensitive: true }),
    security_answer: K(/maiden name|security (question|answer)|secret (question|answer)|memorable (word|answer|date|place)|first pet|pet s? name|favou?rite (teacher|food|colou?r|movie|book)/, undefined, { sensitive: true }),

    // Whose name: the parent's and others' come before the person's own, so "Father's name" never takes the person's.
    father_name: K(/father|\bfathers\b|\bpita\b|पिता/, /occupation|income|mobile|phone|email|contact/),
    mother_name: K(/mother|\bmata\b|माता/, /occupation|income|mobile|phone|email|contact|tongue/),
    guardian_name: K(/guardian|\bparent s? name\b/, /occupation|income|mobile|phone|email|relation/),
    spouse_name: K(/spouse|husband|\bwife\b/, /occupation|income|mobile|phone/),
    emergency_name: K(/emergency contact (person|name)|emergency name|\bnominee\b|\breferee\b|reference (name|person)/),
    // Someone else's name the form asks for (a referrer, a manager, an HR contact): Fyx keeps none, so it is left.
    other_name: K(/$^/),

    first_name: K(/\bfirst ?name\b|\bgiven ?name\b|\bfore ?name\b|\bf ?name\b|\bfirst\b$|^first$|प्रथम नाम/, /father|mother|company|organi[sz]ation|school|college|bank|card|account holder/),
    middle_name: K(/\bmiddle ?name\b|\bmiddle\b$|\bm ?name\b|\bmiddle initial\b/, /father|mother/),
    last_name: K(/\blast ?name\b|\bsur ?name\b|\bfamily ?name\b|\bl ?name\b|\blast\b$|उपनाम/, /father|mother|company/),
    full_name: K(/\b(full |your |candidate s? |applicant s? |student s? |legal |complete )?name\b|\bnaam\b|^नाम|आवेदक का नाम|पूरा नाम/, /father|mother|guardian|parent|spouse|husband|wife|nominee|referee|reference|emergency|company|organi[sz]ation|employer|school|college|university|institute|institution|board|bank|branch|account|project|file|user ?name|login|display name|team|event|product|business|brand|domain|host|course|degree|program|hospital|city|state|country|street|village|district|channel|recruiter|manager|contact person|card|cheque|nick/),

    email: K(/\be ?mail\b|\bemail id\b|\bmail id\b|\bmail\b|ई ?मेल/, /confirm|re ?enter|retype|repeat|again|verify|alternate|alternative|secondary|other|father|mother|parent|guardian|referee|reference|manager|recruiter|company|work/),
    email_confirm: K(/(confirm|re ?enter|retype|repeat|verify).*\be ?mail\b|\be ?mail\b.*(again|confirm)/),
    phone_type: K(/phone (type|device)|type of (phone|number)|device type|number type/),
    phone_confirm: K(/(confirm|re ?enter|retype|repeat|verify).*\b(mobile|phone|contact)\b|\b(mobile|phone)\b( (no|number))?.*\b(again|confirm)/),
    phone: K(/\b(mobile|phone|cell|contact|whats ?app|telephone)\b( (no|number|num))?|\bmob ?no\b|\bph ?no\b|\btel\b|मोबाइल|फ़ोन|फोन|संपर्क/, /father|mother|parent|guardian|alternate|alternative|secondary|other|emergency|referee|reference|office|landline|fax|country ?code|dial ?code|\bext\b|extension|company|hr\b|recruiter|manager|confirm|otp/),
    alt_phone: K(/(alternate|alternative|secondary|other|another) (mobile|phone|contact|number)|\balt (mobile|phone)\b/),
    phone_country_code: K(/country ?code|dial(l?ing)? ?code|\bisd\b|phone code|calling code/, /pin|postal|zip|(with|including|incl) (the )?(country|dial(l?ing)?|isd|calling) code/),
    whatsapp: K(/whats ?app/, /father|mother|parent|alternate/),

    dob: K(/\bdate of birth\b|\bbirth ?date\b|\bdob\b|\bd o b\b|\bbirthday\b|\bborn on\b|जन्म ?तिथि|जन्म दिनांक|janm/, /father|mother|place of birth|birth ?place|country of birth/),
    age: K(/^age$|\byour age\b|\bage in years\b|\bage years\b|\bage yrs\b|\bcurrent age\b|^age\b|आयु|उम्र/, /\bpage\b|stage|average|percentage|agency|manage|message|language|image|package|(at least|over|above|minimum|limit|group|bracket)/),
    // "Are you at least 18?": a yes or no from the date of birth.
    adult: K(/(at least|over|above|older than) 18|\b18 (years|yrs)( of age)?( or (older|above|more))?\b|legal age|are you an adult|age of majority/),
    gender: K(/\bgender\b|\bsex\b|लिंग/, /preferred pronoun/),
    marital_status: K(/marital|married|वैवाहिक/),
    nationality: K(/nationality|citizenship|\bcitizen of\b|राष्ट्रीयता/),
    category: K(/\b(caste|social|reservation) category\b|\bcategory( caste)?\b.*\b(gen|obc|sc|st|ews)\b|^category$|\bcaste\b|वर्ग|श्रेणी/, /job|product|ticket|event|course|post|position|department/),
    religion: K(/\breligion\b|धर्म/),
    blood_group: K(/blood ?group|blood type|रक्त ?समूह|ब्लड ग्रुप/),
    aadhaar: K(/aadha?a?r|\buid(ai)? (no|number)\b|आधार/, undefined, { private: true }),
    pan: K(/\bpan ?(card)? ?(no|number)?\b$|\bpan card\b|\bpermanent account number\b/, /company|panel|pantry/, { private: true }),
    passport: K(/passport (no|number)|\bpassport\b/, /photo|size|expiry|issue/, { private: true }),

    // Address. The current one is the person's address; a permanent one is asked for apart (often "same as current").
    address_line1: K(/address ?(line)? ?1\b|street ?address|\baddress line one\b|\bhouse ?(no|number)\b|\bflat\b|\bstreet\b|\bfirst line\b/, /email|e mail|ip address|web|url|line 2|permanent|company|office|billing/),
    address_line2: K(/address ?(line)? ?2\b|address line two|\bapartment\b|\bsuite\b|\blocality\b|\barea\b/, /email|ip address|permanent|company|office|area of (interest|expertise|study)|code|landmark/),
    // A landmark ("near Metro station") is not the locality; how long someone has lived there is a date, not the address.
    landmark: K(/\blandmark\b|\bnear ?by (place|location|spot)\b/),
    residing_since: K(/residing (since|from)|living (here |there )?since|staying since|since when|duration of stay|years? at (this|the|current|present) address|address since/),
    address_full: K(/^(current |present |residential |home |postal |correspondence |communication |your |full |complete )?address( for correspondence)?$|\bresidential address\b|\bcurrent address\b|\bpresent address\b|\bcorrespondence address\b|\baddress\b|address (with|including) (pin|pincode|pin code|zip|postal)|पता/, /email|e mail|ip address|web ?site|\burl\b|permanent|company|office|billing|employer|college|institute|school|line ?[12]|\bcity\b|\bstate\b|(?<!(with|including) )\b(pin|zip)\b|wallet|since|landmark/),
    permanent_address: K(/permanent address|native address|home town address|स्थायी पता/),
    city: K(/\bcity\b|\btown\b|\bcity town\b|\bcity village\b|\blocation city\b|\bcurrent location\b|^location$|\b(your|present) location\b|city you live in|where do you live|where are you (based|located)|शहर|नगर/, /birth|ethnicity|capacity|electricity|velocity|authenticity|publicity|preferred|desired|willing|relocate|job|work location|office|exam|centre|center/),
    district: K(/\bdistrict\b|ज़िला|जिला/),
    state: K(/\bstate\b|\bprovince\b|\bregion\b|\bstate ut\b|राज्य/, /statement|united states|status|state of (the|mind)|estate|\bstated\b|interstate|statewise|board/),
    pincode: K(/\bpin ?code\b|\bpin\b|\bpostal ?code\b|\bpost ?code\b|\bzip( ?code)?\b|पिन ?कोड/, /atm|upi|bank|card|m pin|\bmpin\b|address (with|including)/),
    country: K(/\bcountry\b|देश/, /country ?code|dial|phone|birth|citizenship|nationality/),

    // Education. Class 10 and 12 by every name schools and portals use.
    tenth_percent: K(/(\b10 th\b|\b10th\b|\btenth\b|\bx th\b|\bssc\b|\bsslc\b|\bmatric|\bclass 10\b|\bclass x\b|\bhigh school\b|\bsecondary\b).*(percent|marks|score|cgpa|gpa|grade|%|aggregate)|(percent|marks|score|cgpa).*(\b10 th\b|\b10th\b|\btenth\b|\bssc\b|\bclass x\b)/, /senior secondary|higher secondary|\b12/),
    tenth_year: K(/(\b10 th\b|\b10th\b|\btenth\b|\bssc\b|\bsslc\b|\bclass 10\b|\bclass x\b|\bmatric).*(year|passing|passed|completion)/, /\b12/),
    tenth_board: K(/(\b10 th\b|\b10th\b|\btenth\b|\bssc\b|\bclass 10\b|\bclass x\b).*\bboard\b|board.*(10 th|10th|tenth|ssc)/, /\b12/),
    // The school or junior college itself (its name), which Fyx is rarely told: not the board.
    tenth_school: K(/(\b10 th\b|\b10th\b|\btenth\b|\bssc\b|\bsslc\b|\bclass 10\b|\bclass x\b|\bmatric).*\bschool\b|\bschool\b.*(\b10 th\b|\b10th\b|\btenth\b|\bssc\b|\bclass x\b)/, /\b12|board/),
    twelfth_percent: K(/(\b12 th\b|\b12th\b|\btwelfth\b|\bxii\b|\bhsc\b|\bpuc\b|\bintermediate\b|\binter\b|\bclass 12\b|\bclass xii\b|\bsenior secondary\b|\bhigher secondary\b|\bplus two\b).*(percent|marks|score|cgpa|gpa|grade|%|aggregate)|(percent|marks|score).*(\b12 th\b|\b12th\b|\bhsc\b|\bclass xii\b|\bintermediate\b)/, /diploma/),
    twelfth_year: K(/(\b12 th\b|\b12th\b|\btwelfth\b|\bxii\b|\bhsc\b|\bpuc\b|\bintermediate\b|\binter\b|\bclass 12\b|\bclass xii\b|\bsenior secondary\b|\bhigher secondary\b).*(year|passing|passed|completion)/),
    twelfth_board: K(/(\b12 th\b|\b12th\b|\btwelfth\b|\bhsc\b|\bclass 12\b|\bclass xii\b|\bintermediate\b).*\bboard\b|board.*(12 th|12th|hsc|intermediate)/),
    twelfth_school: K(/(\b12 th\b|\b12th\b|\btwelfth\b|\bhsc\b|\bpuc\b|\bclass 12\b|\bclass xii\b|\bintermediate\b|\bjunior college\b).*\b(school|college)\b|\b(school|college)\b.*(\b12 th\b|\b12th\b|\bhsc\b|\bclass xii\b|\bintermediate\b)/, /board/),
    college: K(/\bcollege\b|\binstitute\b|\binstitution\b|\buniversity\b|\bschool name\b|\bschool\b|\balma mater\b|where did you study|विश्वविद्यालय|महाविद्यालय/, /10 th|10th|12 th|12th|tenth|twelfth|ssc|hsc|class x|board|year|percent|marks|cgpa|gpa|grade|degree|course|branch|stream|address|city|state|location|email|phone|roll|id\b|enrol|registration|code/),
    university: K(/\buniversity\b|\baffiliated to\b/, /college|10th|12th|year|percent|cgpa|roll|registration|address/),
    degree: K(/\bdegree\b|\bqualification\b|\bcourse\b|\bprogram(me)?\b|highest education|\beducation level\b|डिग्री|योग्यता/, /year|percent|marks|cgpa|gpa|college|university|institute|branch|stream|speciali[sz]ation|major|duration|fee|code|online course|certification|hear|find out|learn about|know about/),
    // "Grading system": CGPA out of 10, a percentage, GPA out of 4. Worked out from the CGPA Fyx keeps.
    grading_scale: K(/grading (system|scale)|grade (system|scale)|\b(cgpa|gpa|performance|marks|score) (scale|type|system)\b|marking (scheme|system)|^performance scale$|^scale$/),
    branch: K(/\bbranch\b|\bstream\b|\bspeciali[sz]ation\b|\bmajor\b|\bdiscipline\b|\bdepartment\b|field of study|\b(main|major|optional|core) subjects?\b|\bsubjects? (studied|taken)\b/, /bank|ifsc|preferred|office|location|minor/),
    cgpa: K(/\bcgpa\b|\bgpa\b|\bsgpa\b|\bcpi\b|^(academic )?performance$|(graduation|degree|ug|b ?tech|b ?e|current|aggregate|overall).*(percent|marks|score|grade)|^percentage$|^percent$|^marks$|aggregate/, /10 th|10th|12 th|12th|tenth|twelfth|ssc|hsc|class x|xii|pg\b|post ?grad|masters|diploma/),
    grad_year: K(/(graduation|passing|completion|grad|pass ?out|batch|degree|expected).*(year|date)|\byear of (graduation|passing|pass)\b|\bbatch\b|\bpassout\b|\bpass out year\b|^graduation year$|class of/, /10 th|10th|12 th|12th|tenth|twelfth|ssc|hsc|school|start|joining|admission|birth|experience/),
    roll_number: K(/\broll ?(no|number)\b|\benrol?ment ?(no|number)\b|\bregistration ?(no|number)\b|\bstudent id\b|\breg ?no\b|\busn\b|\bprn\b/, /aadhaar|pan|passport|vehicle|company|gst/),

    // Work.
    current_company: K(/(current|present|latest|last|recent) ?(company|employer|organi[sz]ation|firm)|\bcompany name\b|^company$|\bemployer\b|\borgani[sz]ation\b/, /college|university|school|institute|address|city|website|email|phone|size|type|industry|previous.*2|hiring/),
    // "Current role and company": both in one box ("Systems Engineer at Infosys").
    role_and_company: K(/\b(role|title|designation|position|job)\b (and|&|at|with) (the )?(company|organi[sz]ation|employer|firm)\b/),
    // "College / Organisation", "Company / College name": one box for wherever the person is now.
    company_or_college: K(/\b(college|institute|university|school)\b.*\b(organi[sz]ation|company|employer|workplace)\b|\b(organi[sz]ation|company|employer|workplace)\b.*\b(college|institute|university|school)\b/, /address|city|email|phone|website|id\b|roll/),
    current_title: K(/(current|present|latest|last|recent) ?(job )?(title|designation|role|position)|\bdesignation\b|\bjob title\b|\bposition\b|\bheadline\b/, /applying|applied|interested|desired|preferred|expected|apply for/),
    experience_years: K(/(total |work |relevant |professional )?experience( in years| years| \(years\)| yrs)?$|(total |work |professional )experience\b.*\byears?\b|\byears of (professional |work |total )?experience\b|\bexp( in)? (years|yrs)\b|\bhow many years\b/, /month|describe|summary|details|letter|certificate|company|level|internship|specifically|\b(with|using|working on|working with)\b [a-z]/),
    experience_months: K(/experience.*month|months of experience|\bexp( in)? months\b/),
    current_ctc: K(/(current|present|last) ?(ctc|salary|compensation|package|pay)|\bctc\b(?!.*expect)|\bcurrent annual\b/, /expected|desired|expectation/),
    expected_ctc: K(/(expected|desired|expectation|asking) ?(ctc|salary|compensation|package|pay)|salary expectation|expected annual/),
    notice_period: K(/notice ?period|\bnotice\b|how soon can you join|earliest (start|joining)|\bavailability\b|joining time|\bcan join\b/, /agree|acknowledge|privacy|terms/),
    start_date: K(/(available|earliest|possible|expected) ?(start|joining) ?date|\bstart date\b|\bjoining date\b|date of joining|when can you start/, /end date|from date|to date|birth/),

    // Links and the rest of a profile.
    linkedin: K(/linked ?in/),
    github: K(/git ?hub|\bgit\b(?! ?lab)/),
    portfolio: K(/portfolio|personal (web ?site|site|url|page)|\bweb ?site\b|\bwebsite url\b|\bblog\b|\bhome ?page\b/, /company|employer|college|linkedin|github/),
    leetcode: K(/leet ?code|hacker ?rank|code ?chef|codeforces|competitive programming profile/),
    skills: K(/\bskills?\b|\btech(nical)? stack\b|\btechnologies\b|\btools( you know| and technologies)?\b|\bkey skills\b|\bexpertise\b/, /\brat(e|ing)\b|\blevel\b|\byears\b|proficiency in english|soft skill test/),
    languages: K(/languages? (known|spoken)|\blanguages\b|which languages/, /programming|coding/),
    summary: K(/\babout (you|yourself|me)\b|\bsummary\b|\bprofile summary\b|\bobjective\b|\bbio\b|tell us about yourself|describe yourself|\bintroduction\b/, /company|project|job description|role summary/),
    cover_letter: K(/cover ?letter|\bmotivation\b|why do you want|why should we|why are you interested|why this (role|company|job)|statement of purpose|\bsop\b/),
    how_heard: K(/how did you (hear|find|come to know|learn)|\bsource\b|\breferral source\b|where did you (hear|see)/, /referred by|referrer|who referred/),
    preferred_location: K(/(preferred|desired|choice of|interested) ?(job |work )?(location|city|cities|place)|location preference|\bwork location\b|which (office|location|city) (would|do) you prefer|(office|location) (would|do) you prefer|preferred office/),
    relocate: K(/relocat|willing to (move|shift)|open to (work(ing)?|being based) (from|in|at|out of)/),
    // "Address type: Home / Work" when the address being filled is the person's own home.
    address_type: K(/address type|type of address|save (this )?address as|address (label|tag)/),
    // "You are a: Student / Working professional", "Work status: Fresher / Experienced", "Occupation".
    occupation: K(/\boccupation\b|employment (status|type)|work status|current status|^you are( a| an)?$|^i am( a| an)?$|profession(al)? (status|type)|are you (a )?(student|working)/, /father|mother|parent|guardian|spouse|husband|wife/),
    // "I currently work here" in the person's present job.
    currently_here: K(/(i )?(currently|still) work(ing)? here|i am currently working here|current(ly)? employed here|this is my current (job|employer|company)/),
    // One box for either: "Email or mobile number".
    email_or_phone: K(/e ?mail (id )?(or|and) (mobile|phone)|(mobile|phone)( number)? (or|and) e ?mail|login id/),
    work_mode: K(/work ?mode|\bremote\b|\bhybrid\b|\bon ?site\b|work from (home|office)/, /address/),
    work_authorization: K(/work authori[sz]ation|authori[sz]ed to work|legally (able|eligible) to work|right to work|eligible to work/),
    sponsorship: K(/sponsorship|\bvisa\b|require.*sponsor/),

    // Files to upload.
    resume_file: K(/\bresume\b|\bcv\b|\bcurriculum vitae\b|\bbio ?data\b|\brésumé\b/, /cover/, { file: true }),
    cover_letter_file: K(/cover ?letter/, undefined, { file: true }),
    photo_file: K(/\bphoto(graph)?\b|\bpicture\b|\bpassport size\b|\bheadshot\b|\bprofile (pic|image)\b|फोटो/, /id proof|signature/, { file: true }),
    signature_file: K(/\bsignature\b|हस्ताक्षर/, undefined, { file: true }),
    id_proof_file: K(/id proof|identity proof|aadha?a?r|address proof|\bpan card\b/, undefined, { file: true, private: true }),
    marksheet_file: K(/mark ?sheet|grade ?card|transcript|mark ?memo/, undefined, { file: true }),
    certificate_file: K(/certificate|certification/, /birth|caste|income|domicile/, { file: true }),
};

// The browser's own hints (the autocomplete attribute), which are right whenever a site bothers to set them.
const AUTOCOMPLETE = {
    name: 'full_name', 'given-name': 'first_name', 'additional-name': 'middle_name', 'family-name': 'last_name', nickname: null,
    email: 'email', tel: 'phone', 'tel-national': 'phone', 'tel-local': 'phone', 'tel-country-code': 'phone_country_code',
    'street-address': 'address_full', 'address-line1': 'address_line1', 'address-line2': 'address_line2', 'address-line3': 'address_line2',
    'address-level2': 'city', 'address-level1': 'state', 'address-level3': 'district', 'postal-code': 'pincode', country: 'country', 'country-name': 'country',
    bday: 'dob', 'bday-day': 'dob_day', 'bday-month': 'dob_month', 'bday-year': 'dob_year', sex: 'gender',
    organization: 'current_company', 'organization-title': 'current_title', url: 'portfolio',
    'current-password': 'password', 'new-password': 'password', 'one-time-code': 'otp',
    'cc-number': 'card_number', 'cc-csc': 'card_cvv', 'cc-exp': 'card_expiry', 'cc-exp-month': 'card_expiry', 'cc-exp-year': 'card_expiry', 'cc-name': null,
    username: null,
};

// A whole date split into parts: "Day", "Month", "Year" next to a date-of-birth heading.
const PART = { day: /^(dd|day|date)$/, month: /^(mm|mon|month)$/, year: /^(yy|yyyy|year)$/ };

/** Which kinds a piece of text points to, with the strength of the signal. */
function kindsIn(text) {
    const t = norm(text);
    if (!t) {
        return [];
    }
    const out = [];
    for (const [kind, rule] of Object.entries(KINDS)) {
        if (rule.any.test(t) && !(rule.not && rule.not.test(t))) {
            out.push(kind);
        }
    }
    return out;
}

// What a select's or radio group's options say about it: a list of states, of genders, of years.
const OPTION_SIGNS = [
    ['gender', /^(male|female|man|woman|other|transgender|prefer not to say|m|f|पुरुष|महिला)$/],
    ['state', /^(andhra pradesh|telangana|karnataka|tamil nadu|kerala|maharashtra|gujarat|rajasthan|uttar pradesh|bihar|west bengal|odisha|delhi|punjab|haryana|madhya pradesh|assam|goa)$/],
    ['category', /^(general|gen|obc|obc ncl|sc|st|ews|ur|unreserved)$/],
    ['marital_status', /^(single|married|unmarried|divorced|widowed)$/],
    ['country', /^(india|united states|united kingdom|canada|australia|germany|singapore)$/],
    ['blood_group', /^(a|b|ab|o)[+-]$|^(a|b|ab|o) (positive|negative)$/],
];

function optionKind(options) {
    if (!Array.isArray(options) || options.length < 2) {
        return undefined;
    }
    const texts = options.map((o) => norm(o.text || o.value)).filter((t) => t && !/^(select|choose|please|--|none)/.test(t));
    if (texts.length < 2) {
        return undefined;
    }
    for (const [kind, re] of OPTION_SIGNS) {
        const hits = texts.filter((t) => re.test(t.replace(/\s*\+\s*$/, '+'))).length;
        if (hits >= Math.min(2, texts.length) && hits / texts.length >= 0.5) {
            return kind;
        }
    }
    return undefined;
}

// Words in a box's own label that make it another person's: a referee, the person who referred them, an HR contact,
// their manager, a nominee, a parent. The person's own details never go there (Fyx keeps only parents' names).
const OTHER_PERSON = /\breferr(er|ed by|al (name|person|contact))\b|\bwho referred\b|\breferee\b|\breferences?\b (\d|name|person|contact|email|e mail|phone|mobile|details)|\brecruiter\b|\bhr\b (contact|manager|spoc|person|name|email|e mail|phone|mobile|executive|representative)|\bhiring manager\b|\breporting (manager|to|officer|authority)\b|\bline manager\b|\bmanager s?\b (name|email|e mail|phone|mobile|contact|number)|\b(your|the) (reporting )?manager\b|\bsupervisor\b|\bmentor\b|\bwitness\b|\bnominee\b|\bapprover\b|\bfather\b|\bmother\b|\bparent s?\b|\bguardian\b|\bspouse\b|\bhusband\b|\bwife\b|\bemergency\b|\bnext of kin\b|पिता|माता|अभिभावक|पति|पत्नी/;
const PERSON_KINDS = /^(full_name|first_name|last_name|middle_name|email|email_confirm|phone|phone_confirm|alt_phone|whatsapp|current_company|current_title|company_or_college|dob|age|gender|address_full|address_line1|address_line2|city|state|pincode|district|linkedin|github|portfolio)$/;
// Section headings that start another person's block.
const OTHER_SECTION = /\breferee|\breferences?\b(?! (number|no|id|code))|\breferr|\bnominee|\bemergency|\bhr contact|\breporting manager|\bmanager (details|information|info|contact)|\bsupervisor|\bwitness|\brecruiter (details|contact)|\bnext of kin\b/;

// Weights of the signals: how much each says about what the field is.
const WEIGHT = { autocomplete: 3, type: 2.2, label: 1.6, aria: 1.5, placeholder: 1.1, name: 1.0, title: 0.9, nearby: 0.6, options: 1.4, section: 0.4 };

/**
 * What a field asks for: { kind, score, sensitive, file, private, part, why }. `kind` is undefined when nothing points
 * anywhere, or when two kinds point equally hard (then `maybe` lists them). Scores: 1 is a strong single signal.
 * @param {object} f descriptor: { tag, type, name, idAttr, autocomplete, label, aria, placeholder, title, nearby, section, options, accept }
 * @param {{ learned?: Map<string,string> }} [memory] labels learned from the person's own forms (forms/learn.js)
 */
function classify(f, memory = {}) {
    const type = String(f.type || '').toLowerCase();
    if (type === 'password') {
        return { kind: 'password', score: 9, sensitive: true, why: 'a password box' };
    }
    if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset' || type === 'image') {
        return { kind: undefined, score: 0, why: 'not something a person fills' };
    }
    const scores = new Map();
    const why = new Map();
    const add = (kind, weight, from) => {
        if (!kind || !KINDS[kind] && !/^dob_(day|month|year)$/.test(kind)) {
            return;
        }
        scores.set(kind, (scores.get(kind) || 0) + weight);
        if (!why.has(kind)) {
            why.set(kind, from);
        }
    };

    // The person's own forms taught it what this exact question means (learn.js): that is the strongest of all.
    const ownLabel = norm(f.label || f.aria || f.placeholder || '');
    const taught = ownLabel && memory.learned && memory.learned.get(ownLabel);
    if (taught) {
        add(taught, 4, 'you filled this question before');
    }

    const tokens = String(f.autocomplete || '').toLowerCase().split(/\s+/).filter(Boolean);
    const hint = tokens.reverse().find((t) => Object.prototype.hasOwnProperty.call(AUTOCOMPLETE, t));
    if (hint && AUTOCOMPLETE[hint]) {
        add(AUTOCOMPLETE[hint], WEIGHT.autocomplete, `the page marks it "${hint}"`);
    }
    if (type === 'email') {
        add('email', WEIGHT.type, 'an email box');
    } else if (type === 'tel') {
        add('phone', WEIGHT.type * 0.6, 'a phone box');
    } else if (type === 'url') {
        add('portfolio', WEIGHT.type * 0.4, 'a web address box');
    } else if (type === 'date') {
        add('dob', 0.3, 'a date box');
    }

    const signals = [
        ['label', f.label],
        ['aria', f.aria && f.aria !== f.label ? f.aria : ''],
        ['placeholder', f.placeholder],
        ['name', `${f.name || ''} ${f.idAttr && f.idAttr !== f.name ? f.idAttr : ''}`],
        ['title', f.title],
        ['nearby', f.nearby && f.nearby !== f.label ? f.nearby : ''],
    ];
    for (const [signal, text] of signals) {
        if (!text) {
            continue;
        }
        // Random ids ("input_7f3a9", "q123") say nothing; a name made of real words does.
        if (signal === 'name' && !/[a-z]{3,}/i.test(String(text).replace(/\b(input|field|text|q|question|item|form|ctl\d*|txt|ddl|tb)\b/gi, ''))) {
            continue;
        }
        for (const kind of kindsIn(text)) {
            add(kind, WEIGHT[signal], `${signal === 'name' ? 'its name' : `its ${signal}`} says "${String(text).trim().slice(0, 40)}"`);
        }
    }
    const fromOptions = optionKind(f.options);
    if (fromOptions) {
        add(fromOptions, WEIGHT.options, 'its choices');
    }

    // A date split in three: "Day / Month / Year" boxes under a date-of-birth heading or label ("Date of Birth Month",
    // a box whose placeholder is "MM" next to "Birthday").
    const aboutBirth = /birth|dob|d o b|birthday|जन्म/.test(norm(`${f.section || ''} ${f.nearby || ''} ${f.label || ''} ${f.aria || ''} ${f.name || ''} ${f.idAttr || ''}`));
    if (aboutBirth && type !== 'date') {
        const BIRTH = /\b(date of birth|birth ?date|birth ?day|dob|d o b|born)\b/g;
        // A text naming more than one part ("DD/MM/YYYY") is the whole date, not one of its parts.
        const parts = (t) => [/\b(dd|day|date)\b/, /\b(mm|mon|month)\b/, /\b(yy|yyyy|year)\b/].filter((re) => re.test(t)).length;
        // "Date of Birth Month" names one part: the "date" of "date of birth" does not count.
        const whole = [f.placeholder, f.label, f.aria, f.title, f.pattern].some((t) => parts(norm(t).replace(BIRTH, '')) >= 2);
        const texts = whole ? [] : [f.placeholder, f.label, f.aria, f.name, f.idAttr].map((t) => norm(t).replace(BIRTH, '').replace(/\b(your|enter|the)\b/g, '').trim()).filter(Boolean);
        for (const [part, re] of Object.entries(PART)) {
            if (texts.some((t) => parts(t) === 1 && (re.test(t) || new RegExp(`(^| )(${re.source.slice(2, -2)})$`).test(t)))) {
                add(`dob_${part}`, 3, `the ${part} of a date of birth`);
                break;
            }
        }
    }

    // "Title" in a work part is a job title (elsewhere it may be Mr or Ms).
    if (/^title$/.test(norm(f.label || f.aria || '')) && /\b(work|employment|experience|job|professional|career|current role)\b/.test(norm(f.section || ''))) {
        add('current_title', WEIGHT.label, `"Title" in the "${f.section}" part`);
    }

    // Whose detail, from the box's own words: "HR contact email", "Reporting manager's name", "name of the referrer",
    // "Father's mobile". The person's own name, phone, email and work never go into another person's box.
    const ownWords = norm(`${f.label || ''} ${f.aria || ''} ${f.title || ''} ${f.name || ''} ${f.idAttr || ''}`);
    if (OTHER_PERSON.test(ownWords)) {
        for (const kind of [...scores.keys()]) {
            if (PERSON_KINDS.test(kind)) {
                scores.delete(kind);
            }
        }
        if (!scores.size && /\bname\b/.test(ownWords)) {
            add('other_name', 2, 'it asks for someone else');
        }
    }

    // Which schooling a box belongs to, when its section or name says it ("Class XII" over a plain "Percentage").
    const eduText = norm(`${f.section || ''} ${f.name || ''} ${f.idAttr || ''}`);
    const is12 = /\b(12 th|12th|twelfth|xii|hsc|puc|intermediate|class 12|senior secondary|higher secondary|plus two)\b/.test(eduText);
    const is10 = /\b(10 th|10th|tenth|ssc|sslc|matric|matriculation|class 10|class x)\b/.test(eduText);
    if (is12 !== is10) {
        const level = is12 ? 'twelfth' : 'tenth';
        const MOVE = { cgpa: `${level}_percent`, grad_year: `${level}_year`, college: `${level}_school`, university: `${level}_school` };
        for (const [from, to] of Object.entries(MOVE)) {
            if (scores.has(from) && !scores.has(to)) {
                scores.set(to, scores.get(from));
                why.set(to, `in the ${level === 'twelfth' ? '12th' : '10th'} class part`);
                scores.delete(from);
            }
        }
        if (!scores.size && /\bboard\b/.test(norm(f.label || f.placeholder || f.aria || ''))) {
            add(`${level}_board`, WEIGHT.label, `the board, in the ${level === 'twelfth' ? '12th' : '10th'} class part`);
        }
    }

    // Whose detail: the part of the form it sits in turns the person's kinds into someone else's.
    const section = norm(f.section || '');
    // A company line inside a delivery or billing address is the address's, not the person's employer.
    if (/\b(deliver(y|ies)?|shipping|billing|ship to|bill to)\b/.test(section)) {
        scores.delete('current_company');
        scores.delete('current_title');
    }
    if (section) {
        const someone = /father|पिता/.test(section) ? 'father' : /mother|माता/.test(section) ? 'mother' : /guardian|parent/.test(section) ? 'guardian' : OTHER_SECTION.test(section) ? 'emergency' : /spouse|husband|wife/.test(section) ? 'spouse' : '';
        if (someone) {
            for (const kind of [...scores.keys()]) {
                if (/^(full_name|first_name|last_name|middle_name)$/.test(kind)) {
                    scores.delete(kind);
                    add(someone === 'emergency' ? 'emergency_name' : `${someone}_name`, 2, `in the "${f.section}" part`);
                } else if (/^(phone|email|alt_phone|whatsapp|current_company|current_title)$/.test(kind)) {
                    // A parent's phone or work: not the person's, and not something Fyx keeps.
                    scores.delete(kind);
                }
            }
        }
        if (/permanent|native|स्थायी|स्थाई/.test(section)) {
            for (const kind of ['address_full', 'address_line1', 'address_line2', 'city', 'state', 'pincode', 'district']) {
                if (scores.has(kind)) {
                    scores.set(`permanent:${kind}`, scores.get(kind));
                    why.set(`permanent:${kind}`, `in the "${f.section}" part`);
                    scores.delete(kind);
                }
            }
        }
        for (const kind of kindsIn(f.section)) {
            if (scores.has(kind)) {
                scores.set(kind, scores.get(kind) + WEIGHT.section);
            }
        }
    }

    // A file box is only ever a document; a text box is never one.
    for (const kind of [...scores.keys()]) {
        const rule = KINDS[kind.replace(/^permanent:/, '')];
        const isFileKind = !!(rule && rule.file);
        if ((type === 'file') !== isFileKind) {
            scores.delete(kind);
        }
    }
    if (type === 'file' && !scores.size && /image/.test(String(f.accept || ''))) {
        add('photo_file', 1, 'it takes a picture');
    }

    // Specific beats general: "Father's name" matches full_name's word "name" too, but is the father's.
    const SPECIFIC = [
        ['email_confirm', 'email'], ['phone_confirm', 'phone'], ['alt_phone', 'phone'], ['whatsapp', 'phone'], ['phone_country_code', 'phone'],
        ['company_or_college', 'college'], ['company_or_college', 'current_company'], ['role_and_company', 'current_title'], ['role_and_company', 'current_company'], ['tenth_school', 'college'], ['twelfth_school', 'college'],
        ['card_name', 'full_name'], ['security_answer', 'mother_name'], ['landmark', 'address_line2'], ['residing_since', 'address_full'],
        ['father_name', 'guardian_name'], ['email_or_phone', 'email'], ['email_or_phone', 'phone'], ['adult', 'age'], ['country', 'address_full'],
        ['currently_here', 'current_company'], ['grading_scale', 'cgpa'], ['occupation', 'current_title'], ['phone_type', 'phone'],
        ['first_name', 'full_name'], ['last_name', 'full_name'], ['middle_name', 'full_name'],
        ['father_name', 'full_name'], ['mother_name', 'full_name'], ['guardian_name', 'full_name'], ['spouse_name', 'full_name'], ['emergency_name', 'full_name'],
        ['tenth_percent', 'cgpa'], ['twelfth_percent', 'cgpa'], ['tenth_year', 'grad_year'], ['twelfth_year', 'grad_year'],
        ['tenth_board', 'college'], ['twelfth_board', 'college'], ['university', 'college'],
        ['permanent_address', 'address_full'], ['address_line1', 'address_full'], ['address_line2', 'address_full'],
        ['expected_ctc', 'current_ctc'], ['experience_months', 'experience_years'], ['cover_letter_file', 'resume_file'],
        ['marksheet_file', 'certificate_file'], ['dob_day', 'dob'], ['dob_month', 'dob'], ['dob_year', 'dob'],
        ['github', 'portfolio'], ['linkedin', 'portfolio'], ['leetcode', 'portfolio'], ['start_date', 'notice_period'],
    ];
    for (const [narrow, broad] of SPECIFIC) {
        if (scores.has(narrow) && scores.has(broad) && scores.get(narrow) >= scores.get(broad) * 0.5) {
            scores.set(narrow, scores.get(narrow) + scores.get(broad) * 0.5);
            scores.delete(broad);
        }
    }

    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
    if (!ranked.length) {
        return { kind: undefined, score: 0, why: 'nothing says what it is' };
    }
    const [[kind, score], second] = ranked;
    const base = kind.replace(/^permanent:/, '');
    const rule = KINDS[base] || {};
    // Two kinds equally likely: say so rather than pick one.
    if (second && second[1] >= score * 0.85 && !(rule.sensitive || (KINDS[second[0]] || {}).sensitive)) {
        return { kind: undefined, score, maybe: [kind, second[0]], why: `it could be ${kind} or ${second[0]}` };
    }
    const sensitive = !!rule.sensitive || ranked.some(([k, s]) => (KINDS[k] || {}).sensitive && s >= score * 0.6);
    return { kind: sensitive && !rule.sensitive ? ranked.find(([k]) => (KINDS[k] || {}).sensitive)[0] : kind, score, sensitive, file: !!rule.file, private: !!rule.private, why: why.get(kind) };
}

module.exports = { classify, kindsIn, norm, KINDS, AUTOCOMPLETE };
