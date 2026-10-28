import { describe, expect, it } from 'vitest';
import { platformBlock, platformsFor } from './platforms';

const names = (prompt: string, files?: string[]) => platformsFor(prompt, new Set(files)).map((p) => p.id);

describe('platform notes', () => {
    it('picks the platforms a request names', () => {
        expect(names('deploy it to vercel and push the code to github')).toEqual(['github', 'vercel']);
        expect(names('add google login with supabase')).toEqual(['supabase', 'google-auth']);
        expect(names('host the api on render.com and use mongodb atlas')).toEqual(['render', 'atlas']);
        expect(names('put it on cloudflare pages')).toEqual(['cloudflare']);
        expect(names('add stripe checkout for the pro plan')).toEqual(['stripe']);
        expect(names('add sign in with google')).toEqual(['google-auth']);
    });

    it('leaves out words that only sound like a platform', () => {
        expect(names('render the chart on the server')).toEqual([]);
        expect(names('fix the login form validation')).toEqual([]);
        expect(names('make the cards look better')).toEqual([]);
    });

    it('adds the host a project is set up for when it is deployed, and not otherwise', () => {
        expect(names('deploy it', ['netlify.toml', 'package.json'])).toEqual(['netlify']);
        expect(names('make the header sticky', ['netlify.toml'])).toEqual([]);
    });

    it('picks the host that suits the project when "put it online" names none', () => {
        // Left alone, a model tried four hosts in turn.
        expect(names('put it online and give me a link', ['index.html', 'css', 'js'])).toEqual(['vercel']);
        expect(names('deploy this project', ['crumb-co', 'crumb-co/index.html'])).toEqual(['vercel']);
        expect(names('make it live', ['package.json', 'client', 'server'])).toEqual(['render', 'github', 'atlas']);
        expect(names('deploy this and give me the live link', ['habit-tracker', 'habit-tracker/client', 'habit-tracker/server'])).toEqual(['render', 'github', 'atlas']);
        const notes = platformBlock('Deploy this project and give me the live link', new Set(['index.html']))!;
        expect(notes.block).toContain('Once it is live: fetch_url the address to confirm it answers');
        expect(platformBlock('add stripe checkout')!.block).not.toContain('Once it is live');
    });

    it('says how logins work and gives the commands', () => {
        const notes = platformBlock('deploy to vercel')!;
        expect(notes.names).toEqual(['Vercel']);
        expect(notes.block).toContain('Only the user can log in');
        expect(notes.block).toContain('npx vercel deploy --prod --yes');
        expect(notes.block).toContain('"destination": "/index.html"');
        expect(platformBlock('make the cards look better')).toBeUndefined();
    });
});
