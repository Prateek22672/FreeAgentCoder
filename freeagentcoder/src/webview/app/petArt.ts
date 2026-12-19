/**
 * The pet's drawing (pet.ts): our own panda bot in FreeAgentCoder's orange and white. Fixed markup, no user text.
 * Colours and which pose shows are set in styles.css by the classes here.
 *
 * Both arms are drawn twice: down, in front of the body, and up, behind it, so a raised paw shows beside the head and
 * never over the face.
 */
export const PANDA_SVG = `<svg viewBox="0 0 100 106" xmlns="http://www.w3.org/2000/svg" focusable="false">
<g class="pet-up pet-l"><path class="pp-dark" d="M36 64C26 62 16 56 10 46C5 38-7 40-7 50C-7 61 8 73 32 76Z"/><circle class="pp-orange" cx="1" cy="49" r="4.6"/></g>
<g class="pet-up pet-r"><path class="pp-dark" d="M64 64C74 62 84 56 90 46C95 38 107 40 107 50C107 61 92 73 68 76Z"/><circle class="pp-orange" cx="99" cy="49" r="4.6"/></g>
<path class="pp-white" d="M31 62C27 76 27 91 39 95L61 95C73 91 73 76 69 62Z"/>
<circle class="pp-badge" cx="50" cy="78" r="9"/>
<rect class="pp-orange" x="44.6" y="72.6" width="10.8" height="10.8" rx="2.6"/>
<rect class="pp-light" x="47.8" y="75.8" width="4.4" height="4.4" rx="1"/>
<ellipse class="pp-dark" cx="30" cy="93" rx="13" ry="10.5"/><ellipse class="pp-orange" cx="30" cy="94.5" rx="6" ry="4.8"/>
<ellipse class="pp-dark" cx="70" cy="93" rx="13" ry="10.5"/><ellipse class="pp-orange" cx="70" cy="94.5" rx="6" ry="4.8"/>
<g class="pet-down pet-l"><path class="pp-dark" d="M33 64C23 64 14 71 13 80C12 89 22 90 26 83C28 79 31 74 36 71Z"/></g>
<g class="pet-down pet-r"><path class="pp-dark" d="M67 64C77 64 86 71 87 80C88 89 78 90 74 83C72 79 69 74 64 71Z"/></g>
<circle class="pp-dark" cx="21" cy="17" r="13"/><circle class="pp-orange" cx="21" cy="17" r="5.6"/>
<circle class="pp-dark" cx="79" cy="17" r="13"/><circle class="pp-orange" cx="79" cy="17" r="5.6"/>
<path class="pp-white" d="M50 11C77 11 92 25 92 42C92 60 73 69 50 69C27 69 8 60 8 42C8 25 23 11 50 11Z"/>
<rect class="pp-cap" x="41" y="8" width="18" height="8" rx="4"/>
<path class="pp-visor" d="M50 29C63 25 83 25 83 41C83 54 68 56 61 52C56 49.5 54 48 50 48C46 48 44 49.5 39 52C32 56 17 54 17 41C17 25 37 25 50 29Z"/>
<g class="pet-eyes">
<g class="pet-open"><g class="pet-eye"><ellipse class="pp-eye" cx="34" cy="40" rx="5" ry="6.6"/><circle class="pp-glint" cx="35.8" cy="37.4" r="1.8"/></g><g class="pet-eye"><ellipse class="pp-eye" cx="66" cy="40" rx="5" ry="6.6"/><circle class="pp-glint" cx="67.8" cy="37.4" r="1.8"/></g></g>
<g class="pet-happy"><path class="pp-arc" d="M27.5 43Q34 33 40.5 43"/><path class="pp-arc" d="M59.5 43Q66 33 72.5 43"/></g>
</g>
<ellipse class="pp-ink" cx="50" cy="56.5" rx="4.6" ry="3.1"/>
<path class="pet-smile pp-mouth" d="M45.5 61.5Q50 65 54.5 61.5"/>
<g class="pet-laugh"><path class="pp-ink" d="M43.5 60.5H56.5C56 66 53.5 68 50 68C46.5 68 44 66 43.5 60.5Z"/><path class="pp-tongue" d="M46.5 66Q50 63.8 53.5 66Q51.8 67.4 50 67.4Q48.2 67.4 46.5 66Z"/></g>
<ellipse class="pp-blush" cx="18" cy="56" rx="4.6" ry="3"/><ellipse class="pp-blush" cx="82" cy="56" rx="4.6" ry="3"/>
</svg>`;

/** The parachute it comes down under, drawn behind it: canopy above, a cord from it to each raised paw. */
export const PARACHUTE_SVG = `<svg viewBox="-16 -80 132 132" xmlns="http://www.w3.org/2000/svg" focusable="false">
<path class="pp-cord" d="M-14-36L1 48M37.2-36L1 48M62.8-36L99 48M114-36L99 48"/>
<path class="pp-gore" d="M50-78C12.9-78 -14-64 -14-36Q-1.2-47 11.6-36C11.6-64 27.7-78 50-78Z"/>
<path class="pp-gore-light" d="M50-78C27.7-78 11.6-64 11.6-36Q24.4-47 37.2-36C37.2-64 42.6-78 50-78Z"/>
<path class="pp-gore" d="M50-78C42.6-78 37.2-64 37.2-36Q50-47 62.8-36C62.8-64 57.4-78 50-78Z"/>
<path class="pp-gore-light" d="M50-78C57.4-78 62.8-64 62.8-36Q75.6-47 88.4-36C88.4-64 72.3-78 50-78Z"/>
<path class="pp-gore" d="M50-78C72.3-78 88.4-64 88.4-36Q101.2-47 114-36C114-64 87.1-78 50-78Z"/>
</svg>`;
