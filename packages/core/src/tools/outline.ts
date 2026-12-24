/**
 * A finished, tested file (the shop desk's screens, the pages add_records writes), read whole while unchanged: what is
 * in it and on which lines, not the code. On 16 Dec a model was told not to read the desk's screens, read all of them
 * twice (about 1,100 lines, sent again with every later step) and changed nothing in most. The code still comes back
 * for any lines asked for.
 */

const TOP = /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\s+(\w+)\s*(\([^)]{0,80}\))?|(?:const|let)\s+([A-Za-z_]\w*)\s*[=:]|class\s+(\w+)|type\s+(\w+)\s*=|interface\s+(\w+))/;
const INNER = /^ {2,4}(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>)/;
/** Words a person sees: a heading, a button or a label written out. */
const SEEN = /<(h[1-3]|button|Button|label|th)\b[^>]*>\s*([A-Z][^<>{}]{1,40}?)\s*<\//;
const MOST = 45;

export function outlineOf(text: string): string[] {
  const out: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const top = TOP.exec(line);
    const inner = top ? null : INNER.exec(line);
    const seen = SEEN.exec(line);
    if (top) out.push(`- line ${i + 1}: ${top[1] ?? top[3] ?? top[4] ?? top[5] ?? top[6]}${top[2] ?? ''}`);
    else if (inner) out.push(`-   line ${i + 1}: ${inner[1] ?? inner[2]}`);
    else if (seen) out.push(`-   line ${i + 1}: “${seen[2]}” (${seen[1]!.toLowerCase()})`);
  });
  return out.length > MOST ? [...out.slice(0, MOST), `- … ${out.length - MOST} more`] : out;
}

/** What a whole read of an unchanged, tested file returns. */
export function testedCard(shown: string, text: string): string {
  return [
    `${shown} is finished and tested, unchanged since FreeAgentCoder wrote it (${text.split(/\r?\n/).length} lines), so here is what is in it instead of the code:`,
    ...outlineOf(text),
    '',
    'Leave it as it is unless the request asks for something it does not do. To change it, read only the lines around the change (offset and limit, up to 80 lines), or grep for a name.',
  ].join('\n');
}
