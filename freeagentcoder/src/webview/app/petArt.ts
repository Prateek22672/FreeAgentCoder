/**
 * The pet's drawing (pet.ts): our own little panda, black and white, round eye patches and big shiny eyes. Fixed markup,
 * no user text. Colours and which pose shows are set in styles.css by the classes here.
 *
 * Both arms are drawn twice: down, in front of the body, and up, behind it, so a raised paw shows beside the head and
 * never over the face.
 */
export const PANDA_SVG = `<svg viewBox="0 0 100 106" xmlns="http://www.w3.org/2000/svg" focusable="false">
<g class="pet-up pet-l"><g><path class="pp-black" d="M36 64C26 62 14 56 7 46C2 38-12 40-11 51C-10 62 6 74 32 77Z"/><circle class="pp-pad" cx="-1.5" cy="50" r="4.8"/></g></g>
<g class="pet-up pet-r"><g transform="matrix(-1 0 0 1 100 0)"><path class="pp-black" d="M36 64C26 62 14 56 7 46C2 38-12 40-11 51C-10 62 6 74 32 77Z"/><circle class="pp-pad" cx="-1.5" cy="50" r="4.8"/></g></g>
<path class="pp-white" d="M32 64C22 76 23 97 40 98L60 98C77 97 78 76 68 64Z"/>
<g><ellipse class="pp-black" cx="29" cy="94" rx="14" ry="11"/><ellipse class="pp-pad" cx="29" cy="97" rx="5.6" ry="4.4"/><circle class="pp-pad" cx="22.3" cy="91.2" r="2.1"/><circle class="pp-pad" cx="29" cy="89" r="2.3"/><circle class="pp-pad" cx="35.7" cy="91.2" r="2.1"/></g>
<g transform="matrix(-1 0 0 1 100 0)"><ellipse class="pp-black" cx="29" cy="94" rx="14" ry="11"/><ellipse class="pp-pad" cx="29" cy="97" rx="5.6" ry="4.4"/><circle class="pp-pad" cx="22.3" cy="91.2" r="2.1"/><circle class="pp-pad" cx="29" cy="89" r="2.3"/><circle class="pp-pad" cx="35.7" cy="91.2" r="2.1"/></g>
<g class="pet-down pet-l"><g><path class="pp-black" d="M31 65C22 68 20 79.5 28 83.5C35 86.5 45 83.5 46 77.5C46.5 72.5 41 71 37 72.5C36.5 69 34.5 66 31 65Z"/></g></g>
<g class="pet-down pet-r"><g transform="matrix(-1 0 0 1 100 0)"><path class="pp-black" d="M31 65C22 68 20 79.5 28 83.5C35 86.5 45 83.5 46 77.5C46.5 72.5 41 71 37 72.5C36.5 69 34.5 66 31 65Z"/></g></g>
<circle class="pp-black" cx="20" cy="17" r="13.5"/><circle class="pp-black" cx="80" cy="17" r="13.5"/>
<path class="pp-white" d="M50 9C73 9 92 23 92 43C93 61 76 72 50 72C24 72 7 61 8 43C8 23 27 9 50 9Z"/>
<ellipse class="pp-patch" cx="32" cy="43" rx="10.5" ry="13.5" transform="rotate(38 32 43)"/><ellipse class="pp-patch" cx="68" cy="43" rx="10.5" ry="13.5" transform="rotate(-38 68 43)"/>
<g class="pet-eyes">
<g class="pet-open"><g class="pet-eye"><circle class="pp-white-of-eye" cx="34" cy="42" r="5.8"/><circle class="pp-pupil" cx="34.4" cy="42.4" r="4.5"/><circle class="pp-glint" cx="36" cy="40.4" r="1.9"/><circle class="pp-glint" cx="33" cy="44.4" r="0.9"/></g><g class="pet-eye"><circle class="pp-white-of-eye" cx="66" cy="42" r="5.8"/><circle class="pp-pupil" cx="65.6" cy="42.4" r="4.5"/><circle class="pp-glint" cx="67.2" cy="40.4" r="1.9"/><circle class="pp-glint" cx="64.2" cy="44.4" r="0.9"/></g></g>
<g class="pet-happy"><path class="pp-arc" d="M28 45Q34 36 40 45"/><path class="pp-arc" d="M60 45Q66 36 72 45"/></g>
</g>
<path class="pp-ink" d="M45 53.5Q50 51 55 53.5Q54 58 50 59Q46 58 45 53.5Z"/>
<path class="pet-smile pp-mouth" d="M50 59V61.5M44 61.5Q47 66 50 61.5Q53 66 56 61.5"/>
<g class="pet-laugh"><path class="pp-ink" d="M43.5 61H56.5C56 67.5 53.5 69.5 50 69.5C46.5 69.5 44 67.5 43.5 61Z"/><path class="pp-tongue" d="M46 67Q50 64 54 67Q52 69 50 69Q48 69 46 67Z"/></g>
<ellipse class="pp-blush" cx="19" cy="57" rx="6" ry="3.6"/><ellipse class="pp-blush" cx="81" cy="57" rx="6" ry="3.6"/>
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
