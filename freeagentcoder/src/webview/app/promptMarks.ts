/** The first line of a message, short enough for a hover card. */
export function promptLabel(text: string, max = 90): string {
    const line = text.replace(/\s+/g, ' ').trim();
    return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Which of the prompts is the one being read: the last whose top has passed the upper third of the view. */
export function currentPrompt(tops: number[], viewTop: number, viewHeight: number): number {
    const line = viewTop + viewHeight / 3;
    let current = 0;
    tops.forEach((top, i) => {
        if (top <= line) {current = i;}
    });
    return current;
}
