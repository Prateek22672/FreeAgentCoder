/**
 * A step that did not work, said as a teammate would: what happened and what comes next, with no tool words. The
 * agent misses an edit or a click now and then and puts it right in the next step; shown as red alerts full of
 * "old_string was not found" and "Your script threw", a working task read to the user as a project that had failed.
 * The words the agent got stay one click away.
 */
/**
 * What is still broken, said in words a person reads: "src/pages/Home.tsx(1,34): error TS2305: Module
 * '"../components/desk"' has no exported member 'StatCard'." on a paused task's card (28 Nov) read as a crash log.
 * The compiler's own words stay in the line's tooltip.
 */
export function plainProblem(text: string): string {
    const line = text.replace(/\s+/g, ' ').trim();
    const ts = /^(?:Error: )?([\w./\\-]+\.[cm]?[jt]sx?)[(:](\d+)[,:]\d+\)?:? ?error TS(\d+): (.*)$/.exec(line);
    if (ts) {
        const [, file, row, code, rest] = ts as unknown as [string, string, string, string, string];
        const page = file.replace(/\\/g, '/').replace(/^.*\/src\//, 'src/');
        const name = /'([\w$]+)'/.exec(rest.replace(/^Module '[^']*' /, ''))?.[1];
        const from = /(?:Module )?'"?([^'"]+)"?'/.exec(rest)?.[1];
        switch (code) {
            case '2305':
            case '2724':
            case '2614':
                return `${page} uses ${name ?? 'a part'} from ${from ?? 'another file'}, which does not have it, so the build stops there.`;
            case '2307':
                return `${page} imports ${from ?? 'a file'}, which is not there, so the build stops there.`;
            case '2304':
                return `${page} (line ${row}) uses ${name ?? 'a name'} without bringing it in, so the build stops there.`;
            case '2339':
                return `${page} (line ${row}) asks for ${name ?? 'something'} on a value that does not have it.`;
            case '2322':
            case '2345':
            case '2741':
            case '2739':
                return `${page} (line ${row}) passes a value of the wrong shape, so the build stops there.`;
            default:
                return `The build stops at ${page}, line ${row}.`;
        }
    }
    const vite = /(?:Failed to resolve import|Could not resolve) "([^"]+)" from "([^"]+)"/.exec(line);
    if (vite) {
        return `${vite[2]} imports ${vite[1]}, which is not there.`;
    }
    return line.length > 180 ? `${line.slice(0, 177)}…` : line;
}

export function plainStep(tool: string, error: string): string {
    const text = error.replace(/\s+/g, ' ');
    if (tool === 'edit_file' || tool === 'write_file' || tool === 'multi_edit') {
        if (/not found|differ|appears \d+ times|matches line|no longer matches/i.test(text)) {
            return 'The file had changed since it was read, so it reads it again and puts the change in the right place.';
        }
        if (/read (?:it|the file)? ?(?:first|before)|has not been read|not been read/i.test(text)) {
            return 'Reading the file first, then making the change.';
        }
        if (/start_line|end_line|past the end/i.test(text)) {
            return 'The change was aimed at the wrong lines, so it places it again.';
        }
        return "That change didn't go in, so it tries again.";
    }
    if (tool === 'check_page') {
        const missing = /"([^"]{1,60})" never appeared/.exec(text)?.[1];
        if (/^Not loaded again/.test(text)) {
            return 'Nothing has changed since it last looked at this page, so it does not load it again.';
        }
        // Using the app broke it: the cause, not the text that never came (22 Nov, eight times "2000" did not show up).
        const pressed = /\b(Pressing|Filling|Opening) ("[^"]{1,60}"|[\w/.-]{1,60}) made the app throw/.exec(text);
        if (pressed) {
            return `Tried it in the browser: ${pressed[1]!.toLowerCase()} ${pressed[2]} breaks the app, so it fixes that code next.`;
        }
        if (/the app's own code threw/.test(text)) {
            return 'Tried it in the browser: the app breaks when it is used, so it fixes that code next.';
        }
        if (/crashed while drawing|error page|error screen|Vite shows an error/i.test(text)) {
            return 'A screen breaks in the browser, so it is fixing that next.';
        }
        if (/\d+ errors?\./.test(text) && !/no errors/.test(text)) {
            return 'The page shows an error in the browser, so it is fixing that next.';
        }
        if (missing) {
            return `Tried it in the browser: "${missing}" did not show up yet, so it looks into why.`;
        }
        if (/address never became/.test(text)) {
            return 'Tried it in the browser: the page did not move on as expected, so it looks into why.';
        }
        if (/No field|Nothing to click/.test(text)) {
            return 'Tried it in the browser: a button or field had another name, so it tries again with what the page shows.';
        }
        if (/is not available in this check|is not a function/.test(text)) {
            return 'Tries the browser check again a slightly different way.';
        }
        if (/blank/i.test(text)) {
            return 'The page came up empty in the browser, so it looks into why.';
        }
        return 'Tried it in the browser and found something to fix, so it is on it.';
    }
    if (/^Not run:|^Not started:/.test(text)) {
        return 'Skipped that step: there is a better way to do it, which it takes instead.';
    }
    if (/timed out/i.test(text)) {
        return 'That step took too long, so it carries on another way.';
    }
    return "That step didn't work out, so it tries another way.";
}
