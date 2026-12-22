import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

describe('links to an app on this computer', () => {
    it('get an Open button beside them, so they are hard to miss', () => {
        const html = renderMarkdown('Open http://127.0.0.1:8080 in your browser.');
        expect(html).toContain('<a href="http://127.0.0.1:8080" data-external="1">http://127.0.0.1:8080</a> <a class="open-link"');
        expect(renderMarkdown('[the app](http://localhost:5173/)')).toContain('class="open-link"');
    });

    it('other links stay plain', () => {
        expect(renderMarkdown('See https://flutter.dev for more.')).not.toContain('open-link');
    });
});

describe('links to a published site', () => {
    it('shows the address behind a label, with an Open button', () => {
        const html = renderMarkdown('[Play Snake on Vercel](https://snake-jade-delta.vercel.app)');
        expect(html).toContain('Play Snake on Vercel (snake-jade-delta.vercel.app)</a>');
        expect(html).toContain('class="open-link"');
    });

    it('does not repeat an address the label already shows', () => {
        expect(renderMarkdown('https://my-shop.pages.dev').match(/>[^<]*my-shop\.pages\.dev/g)).toHaveLength(1);
        expect(renderMarkdown('[docs](https://vercel.com/docs)')).not.toContain('open-link');
    });
});
