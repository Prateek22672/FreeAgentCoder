import { describe, expect, it } from 'vitest';
import { webRequest, webTargets } from './webRequest';

const asked = (kind: string, request: string, inputs: string[] = []) => ({ kind: kind as never, request, inputs });

describe('a question about a web page or site', () => {
    it('finds the addresses a request names, full or bare, and not file names, local servers or e-mail addresses', () => {
        expect(webTargets('Read this page: https://foliofyx.in, then https://freellmapi.co/pricing.')).toEqual({ full: ['https://foliofyx.in/', 'https://freellmapi.co/pricing'], bare: [] });
        expect(webTargets('who founded foliofyx.in?').bare).toEqual(['https://foliofyx.in/']);
        expect(webTargets('fix styles.css, build.sh, next.config.js and README.md').bare).toEqual([]);
        expect(webTargets('open http://localhost:5173 and mail me@foliofyx.in')).toEqual({ full: [], bare: [] });
    });

    it('reads the page for the user’s tests: the page itself, then follow-ups about it', () => {
        expect(webRequest('Read this page: https://foliofyx.in', asked('explain', 'Read the web page at https://foliofyx.in and provide its content or summary'))).toEqual(['https://foliofyx.in/']);
        expect(webRequest('who is the founder of it?', asked('question', 'Find out who the founder of the site foliofyx.in (or its associated company) is'))).toEqual(['https://foliofyx.in/']);
        expect(webRequest('pricing plans for this?', asked('question', 'Provide the pricing plans for the service at https://freellmapi.co/'))).toEqual(['https://freellmapi.co/']);
    });

    it('leaves work on this project alone, and a library name is not a site', () => {
        expect(webRequest('change the footer link to https://foliofyx.in', asked('change', 'Change the footer link to https://foliofyx.in'))).toEqual([]);
        expect(webRequest('build a site like https://stripe.com', asked('build', 'Build a site like https://stripe.com'))).toEqual([]);
        expect(webRequest('explain how socket.io is used here', asked('explain', 'Explain how socket.io is used in this project'))).toEqual([]);
        expect(webRequest('Explain how this project is structured', asked('explain', 'Explain how this project is structured'))).toEqual([]);
    });
});
