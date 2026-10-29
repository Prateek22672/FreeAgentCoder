/**
 * A command's output in one line, for its folded card: what came of it, not how it got there. curl's progress
 * meter and its -v chatter filled whole cards ("% Total % Received % Xferd…") above the one line that mattered,
 * {"habits":[]}. A dev server shows its address, a failure its error line, anything else its last real line.
 */

/** curl's progress meter row; what follows its last speed is the body, printed without a newline. */
const METER = /^\s*\d+\s+[\d.]+[kKMG]?\s+\d+\s+[\d.]+[kKMG]?\s+\d+\s+\d+\s+[\d.]+[kKMG]?\s+[\d.]+[kKMG]?\s+(?:[\d:-]{8}\s+){3}[\d.]+[kKMG]?(.*)$/;

/** Lines that are a tool's bookkeeping, never what it produced. */
const NOISE = [
    /^%\s+Total\b|^Dload\b/, // curl's meter heading
    /^[*<>] |^[{}] \[|^Note: Unnecessary use of -X/, // curl -v
    /^> \S/, // npm's "> app@0.0.0 build" and "> vite build" echo
    /^npm (?:notice|warn)\b|^npm error (?:A complete log|code\b|path\b|errno\b|command\b)|^npm error\s*$/i,
    /^(?:Exit code: \d+|\(no output(?: yet)?\))$/,
];

const FAILED_LINE = /\b(?:error|failed|fail|cannot|can't|could not|not found|no such|denied|refused|exception|traceback|missing|invalid|EADDRINUSE|ENOENT|EACCES)\b/i;
/** Where a server is: the page's own "Local:" line before an API's "listening on port 4000". */
const ADDRESS_LINES = [/\bLocal:\s+https?:\/\/\S+/i, /\blistening (?:on|at)\b.*\d{2,5}/i];

export function outputSummary(output: string, exitCode?: number | null, max = 120): string {
    const lines = output
        .split(/\r?\n/)
        .map((line) => (METER.exec(line)?.[1] ?? line).replace(/\*\s*(?:Connection #\d+|Closing connection).*$/, '').trim())
        .filter((line) => line && !NOISE.some((noise) => noise.test(line)));
    if (!lines.length) {
        return '';
    }
    const failed = exitCode !== undefined && exitCode !== null && exitCode !== 0;
    const line = (failed ? lines.find((l) => FAILED_LINE.test(l)) : ADDRESS_LINES.map((address) => lines.find((l) => address.test(l))).find(Boolean)) ?? lines[lines.length - 1]!;
    // concurrently's "[1]" or "[server]" before each line, and Vite's arrow.
    const plain = line.replace(/^\[[\w-]+\]\s*/, '').replace(/^[➜→]\s*/, '').replace(/\s+/g, ' ');
    return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}
