/**
 * The pet's drawing (pet.ts): our own baby otter, brown and cream, with a small pebble in the accent colour in its paws.
 * Fixed markup, no user text. Colours and which pose shows are set in styles.css by the classes here.
 *
 * Both arms are drawn twice: down, in front of the body, and up, behind it, so a raised paw shows beside the head and
 * never over the face.
 */
export const OTTER_SVG = `<svg viewBox="0 0 100 106" xmlns="http://www.w3.org/2000/svg" focusable="false">
<path class="po-dark" d="M66 97C82 101 101 97 106 84C110 73 104 64 97 66C91 68 95 75 91 81C87 87 77 86 69 82Z"/>
<g class="pet-up pet-l"><g><path class="po-fur" d="M35 66C24 64 12 57 5 47C1 40-11 42-10 52C-8 63 8 76 33 79Z"/><path class="po-pad" d="M-5.5 50a4.6 4.6 0 1 1 9 1.6a4.6 4.6 0 0 1-9-1.6Z"/></g></g>
<g class="pet-up pet-r"><g transform="matrix(-1 0 0 1 100 0)"><path class="po-fur" d="M35 66C24 64 12 57 5 47C1 40-11 42-10 52C-8 63 8 76 33 79Z"/><path class="po-pad" d="M-5.5 50a4.6 4.6 0 1 1 9 1.6a4.6 4.6 0 0 1-9-1.6Z"/></g></g>
<path class="po-fur" d="M31 62C19 75 20 99 39 100L61 100C80 99 81 75 69 62Z"/>
<path class="po-cream" d="M38 66C30 77 31 96 43 97.5L57 97.5C69 96 70 77 62 66Z"/>
<g><path class="po-dark" d="M43 97C43 91 36 88 29 89C20 90 13 95 15 99C16 101.5 19 101 20.5 99.8C21.5 102.8 26 102.8 27.5 100.4C29.5 103 34 102.6 35 100.2C38 102 43 101 43 97Z"/></g><g transform="matrix(-1 0 0 1 100 0)"><path class="po-dark" d="M43 97C43 91 36 88 29 89C20 90 13 95 15 99C16 101.5 19 101 20.5 99.8C21.5 102.8 26 102.8 27.5 100.4C29.5 103 34 102.6 35 100.2C38 102 43 101 43 97Z"/></g>
<g class="pet-down pet-l"><g><path class="po-stone" d="M50 74.5C56.5 74.5 60 78.5 60 83C60 88 56 90.5 50 90.5C44 90.5 40 88 40 83C40 78.5 43.5 74.5 50 74.5Z"/><path class="po-shine" d="M45 80Q47 77.6 50.5 77.6"/><path class="po-fur" d="M29 66C20 70 19 82 28 86.5C34 89.3 43 88.5 45.5 84.5C47 81 43 78.5 39 79C36.5 76 34 69 29 66Z"/></g></g>
<g class="pet-down pet-r"><g transform="matrix(-1 0 0 1 100 0)"><path class="po-fur" d="M29 66C20 70 19 82 28 86.5C34 89.3 43 88.5 45.5 84.5C47 81 43 78.5 39 79C36.5 76 34 69 29 66Z"/></g></g>
<g><circle class="po-fur" cx="12.5" cy="29" r="8"/><circle class="po-ear" cx="12.5" cy="29.5" r="4"/></g><g transform="matrix(-1 0 0 1 100 0)"><circle class="po-fur" cx="12.5" cy="29" r="8"/><circle class="po-ear" cx="12.5" cy="29.5" r="4"/></g>
<path class="po-fur" d="M50 8C72 8 90 20 91.5 41C93 60 77 71.5 50 71.5C23 71.5 7 60 8.5 41C10 20 28 8 50 8Z"/>
<path class="po-cream" d="M50 46C55 37 79 38 88.5 48C90 61 74 70 50 70C26 70 10 61 11.5 48C21 38 45 37 50 46Z"/>
<path class="po-brow" d="M27 24.5Q31.5 21.2 36 23.5M64 23.5Q68.5 21.2 73 24.5"/>
<g class="pet-eyes">
<g class="pet-open"><g class="pet-eye"><circle class="po-pupil" cx="31.5" cy="37" r="7.4"/><circle class="pp-glint" cx="34" cy="34.2" r="2.7"/><circle class="pp-glint" cx="29.2" cy="40.2" r="1.3"/></g><g class="pet-eye"><circle class="po-pupil" cx="68.5" cy="37" r="7.4"/><circle class="pp-glint" cx="71" cy="34.2" r="2.7"/><circle class="pp-glint" cx="66.2" cy="40.2" r="1.3"/></g></g>
<g class="pet-happy"><path class="po-arc" d="M25 40Q31.5 30 38 40"/><path class="po-arc" d="M62 40Q68.5 30 75 40"/></g>
</g>
<path class="po-whisker" d="M22 54L4 51M22 58L5 60.5M78 54L96 51M78 58L95 60.5"/>
<path class="po-nose" d="M41.5 46.5C41.5 42.8 45 42 50 42C55 42 58.5 42.8 58.5 46.5C58.5 50.5 54 53 50 53C46 53 41.5 50.5 41.5 46.5Z"/><path class="po-shine" d="M46 45Q48.5 43.9 51.5 44.2"/>
<path class="pet-smile po-mouth" d="M50 53V56.5M40.5 56Q45 62.5 50 56.5Q55 62.5 59.5 56"/>
<g class="pet-laugh"><path class="po-mouth" d="M39.5 55.5Q45 60 50 56Q55 60 60.5 55.5"/><path class="po-ink" d="M42.5 58Q46.5 59.6 50 56.8Q53.5 59.6 57.5 58C57.5 64.5 54.5 67.5 50 67.5C45.5 67.5 42.5 64.5 42.5 58Z"/><path class="pp-tongue" d="M45 64Q50 60.6 55 64Q53.4 67.5 50 67.5Q46.6 67.5 45 64Z"/></g>
<ellipse class="pp-blush" cx="21" cy="50" rx="5.5" ry="3.2"/><ellipse class="pp-blush" cx="79" cy="50" rx="5.5" ry="3.2"/>
</svg>`;

/** The parachute it comes down under, drawn behind it: canopy above, a cord from it to each raised paw. */
export const PARACHUTE_SVG = `<svg viewBox="-16 -80 132 132" xmlns="http://www.w3.org/2000/svg" focusable="false">
<path class="pp-cord" d="M-14-36L-2 49M37.2-36L-2 49M62.8-36L102 49M114-36L102 49"/>
<path class="pp-gore" d="M50-78C12.9-78 -14-64 -14-36Q-1.2-47 11.6-36C11.6-64 27.7-78 50-78Z"/>
<path class="pp-gore-light" d="M50-78C27.7-78 11.6-64 11.6-36Q24.4-47 37.2-36C37.2-64 42.6-78 50-78Z"/>
<path class="pp-gore" d="M50-78C42.6-78 37.2-64 37.2-36Q50-47 62.8-36C62.8-64 57.4-78 50-78Z"/>
<path class="pp-gore-light" d="M50-78C57.4-78 62.8-64 62.8-36Q75.6-47 88.4-36C88.4-64 72.3-78 50-78Z"/>
<path class="pp-gore" d="M50-78C72.3-78 88.4-64 88.4-36Q101.2-47 114-36C114-64 87.1-78 50-78Z"/>
</svg>`;
