'use strict';

// The made-up person the form corpus (test/forms-corpus) was written for. Same details the corpus author was given.
const PERSONA = {
    full_name: 'Aarav Kumar Mehta',
    email: 'aarav.mehta@example.com',
    phone: '9876543210',
    phone_country_code: '+91',
    dob: '2002-05-12',
    gender: 'Male',
    marital_status: 'Single',
    nationality: 'Indian',
    category: 'General',
    religion: 'Hindu',
    blood_group: 'B+',
    aadhaar: '1234 5678 9012',
    pan: 'ABCDE1234F',
    address_line1: 'Flat 4B, Sunrise Apartments',
    address_line2: 'Madhapur',
    city: 'Hyderabad',
    district: 'Rangareddy',
    state: 'Telangana',
    pincode: '500081',
    country: 'India',
    address_full: 'Flat 4B, Sunrise Apartments, Madhapur, Hyderabad, Telangana 500081',
    'permanent:address_line1': 'H.No 12-3-45, Gandhi Nagar',
    'permanent:city': 'Warangal',
    'permanent:state': 'Telangana',
    'permanent:pincode': '506002',
    'permanent:address_full': 'H.No 12-3-45, Gandhi Nagar, Warangal, Telangana 506002',
    father_name: 'Rajesh Mehta',
    mother_name: 'Sunita Mehta',
    tenth_percent: '92',
    tenth_year: '2018',
    tenth_board: 'CBSE',
    twelfth_percent: '89.5',
    twelfth_year: '2020',
    twelfth_board: 'Telangana State Board of Intermediate Education',
    college: 'JNTU Hyderabad',
    university: 'Jawaharlal Nehru Technological University Hyderabad',
    degree: 'B.Tech',
    branch: 'Computer Science',
    cgpa: '8.4',
    grad_year: '2024',
    roll_number: '20J41A0512',
    current_company: 'Infosys',
    current_title: 'Systems Engineer',
    experience_years: '2',
    current_ctc: '650000',
    expected_ctc: '900000',
    notice_period: '30 days',
    linkedin: 'https://www.linkedin.com/in/aaravmehta',
    github: 'https://github.com/aaravmehta',
    portfolio: 'https://aarav.dev',
    skills: 'React, Node.js, TypeScript, SQL',
    languages: 'English, Hindi, Telugu',
    how_heard: 'LinkedIn',
    preferred_location: 'Hyderabad',
    relocate: 'Yes',
    work_authorization: 'Yes',
    sponsorship: 'No',
};

const ANSWERS = [
    ['Why do you want to join us?', 'I want to build products that millions of small businesses in India use every day, and your team ships fast and cares about quality.'],
];

const DOCS = [
    { kind: 'resume_file', path: 'C:/persona/Aarav_Mehta_Resume.pdf', name: 'Aarav_Mehta_Resume.pdf', tags: ['react', 'frontend', 'software', 'engineer'] },
    { kind: 'photo_file', path: 'C:/persona/aarav_photo.jpg', name: 'aarav_photo.jpg', tags: ['photo'] },
    { kind: 'signature_file', path: 'C:/persona/aarav_signature.png', name: 'aarav_signature.png', tags: ['signature'] },
];

function personaVault(createVault) {
    let text;
    const v = createVault({ load: () => text, save: (t) => { text = t; } });
    for (const [k, val] of Object.entries(PERSONA)) {
        v.set(k, val);
    }
    for (const [q, a] of ANSWERS) {
        v.addAnswer(q, a);
    }
    for (const d of DOCS) {
        v.addDoc(d);
    }
    return v;
}

module.exports = { PERSONA, ANSWERS, DOCS, personaVault };
