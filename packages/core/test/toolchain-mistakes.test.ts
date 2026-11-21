import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cdTarget, killAllMistake, loginMistake, prismaSqliteMistake, scaffoldMistake, toolchainMistake } from '../src/node/toolchain-mistakes';

function project(tailwind?: string): string {
    const root = mkdtempSync(path.join(tmpdir(), 'fac-tw-'));
    const app = path.join(root, 'site');
    mkdirSync(app);
    if (tailwind) {
        mkdirSync(path.join(app, 'node_modules', 'tailwindcss'), { recursive: true });
        writeFileSync(path.join(app, 'node_modules', 'tailwindcss', 'package.json'), JSON.stringify({ name: 'tailwindcss', version: tailwind }));
    }
    return root;
}

describe('npx tsc where TypeScript is not installed', () => {
    // The real case: `npx tsc --noEmit` at zip-chore's root fetched tsc@2.0.4, "This is not the tsc command you are looking for".
    const root = mkdtempSync(path.join(tmpdir(), 'fac-tsc-'));
    mkdirSync(path.join(root, 'packlight', 'client', 'node_modules', 'typescript'), { recursive: true });
    writeFileSync(path.join(root, 'packlight', 'client', 'node_modules', 'typescript', 'package.json'), '{"version":"5.9.3"}');

    it('is refused before npx downloads the wrong package, pointing at the folder that has TypeScript', () => {
        expect(toolchainMistake('npx tsc --noEmit', root)).toBe(
            'Not run: TypeScript is not installed in this folder, so `npx tsc` would download an unrelated old package also called tsc and fail ("This is not the tsc command you are looking for"). Type-check in the folder that has it: `cd packlight/client && npx tsc --noEmit`, or run its own build script (`npm run build --prefix packlight/client`).',
        );
    });

    it('runs where TypeScript is installed, or when the command names the package', () => {
        expect(toolchainMistake('cd packlight/client && npx tsc --noEmit', root)).toBeUndefined();
        expect(toolchainMistake('npx -p typescript tsc --noEmit', root)).toBeUndefined();
        expect(toolchainMistake('npx --prefix packlight/client tsc --noEmit', root)).toBeUndefined();
        expect(toolchainMistake('npm run build --prefix packlight/client', root)).toBeUndefined();
    });

    it("follows Git Bash's escaped spaces and drive paths in the cd (21 Nov: refused as not installed)", () => {
        const spaced = mkdtempSync(path.join(tmpdir(), 'fac tsc '));
        const app = path.join(spaced, 'FreeAgentCoder release check');
        mkdirSync(path.join(app, 'node_modules', 'typescript'), { recursive: true });
        writeFileSync(path.join(app, 'node_modules', 'typescript', 'package.json'), '{"version":"5.9.3"}');
        const escaped = app.replace(/ /g, '\\ ');
        expect(cdTarget(`cd ${escaped} && npx tsc --noEmit`, root)).toBe(app);
        expect(toolchainMistake(`cd ${escaped} && npx tsc --noEmit`, root)).toBeUndefined();
        expect(toolchainMistake(`cd "${app}" && npx tsc --noEmit`, root)).toBeUndefined();
        // /c/Users/… is C:/Users/… on Windows; elsewhere a path like any other.
        expect(cdTarget('cd /c/Users/me/My\\ App && npx tsc', 'C:\\work', 'win32').replace(/\\/g, '/')).toBe('C:/Users/me/My App');
        expect(cdTarget('cd /mnt/d/site && ls', 'C:\\work', 'win32').replace(/\\/g, '/')).toBe('D:/site');
        expect(cdTarget('npx tsc', root)).toBe(root);
    });
});

describe('commands for an older version of a tool', () => {
    it('refuses tailwindcss init on Tailwind 4 with the setup that works, in every spelling a real task tried', () => {
        const root = project('4.3.3');
        for (const command of [
            'cd site && npx tailwindcss init -p',
            'cd site && bash -c "npx tailwindcss init -p"',
            'cd site && ./node_modules/.bin/tailwindcss init -p',
            'cd site\nnpm install\nnpx tailwindcss init -p',
        ]) {
            const message = toolchainMistake(command, root);
            expect(message, command).toContain('@tailwindcss/vite');
            expect(message).toContain('@import "tailwindcss";');
        }
    });

    it('also refuses it when Tailwind is not installed yet, since npx would fetch version 4', () => {
        expect(toolchainMistake('npx tailwindcss init -p', project())).toMatch(/^Not run/);
    });

    it('leaves a project on Tailwind 3, an explicit tailwindcss@3 and other commands alone', () => {
        expect(toolchainMistake('cd site && npx tailwindcss init -p', project('3.4.7'))).toBeUndefined();
        expect(toolchainMistake('npx tailwindcss@3 init -p', project())).toBeUndefined();
        expect(toolchainMistake('npm install -D tailwindcss @tailwindcss/vite', project())).toBeUndefined();
        expect(toolchainMistake('npm run build', project('4.3.3'))).toBeUndefined();
    });
});

describe('a project scaffolded by hand while create_project is on offer', () => {
    const offered = new Set(['run_command', 'create_project']);

    it('points to create_project, in the spellings models use', () => {
        for (const command of [
            'npm create vite@latest portfolio-website -- --template react-ts',
            'npx --yes create-vite@latest app --template react-ts --no-interactive',
            'cd sites && npx create-next-app@latest blog --ts',
            'yarn create vite shop',
            'pnpm create vite my-app',
            'npx create-react-app old-school',
        ]) {
            expect(scaffoldMistake(command, offered), command).toMatch(/^Not run: use create_project/);
        }
    });

    it('refuses create_project run as an npm package, offered or not', () => {
        // The real command: the task did not have the tool, the playbook named it, and the model made up a package.
        for (const command of ['npm create @freeagentcoder/create-project@latest packlight -- --kind fullstack --yes', 'npx create-project packlight --kind fullstack', 'cd app && npx -y @freeagentcoder/create-project my-app']) {
            expect(scaffoldMistake(command, offered), command).toMatch(/^Not run: create_project is a FreeAgentCoder tool.*Call the create_project tool/);
            expect(scaffoldMistake(command, new Set(['run_command'])), command).toMatch(/does not have it\. Set the project up by hand/);
        }
    });

    it('lets it run when create_project is not offered, and leaves other commands alone', () => {
        expect(scaffoldMistake('npm create vite@latest app -- --template react-ts', new Set(['run_command']))).toBeUndefined();
        expect(scaffoldMistake('npm create vite@latest app', undefined)).toBeUndefined();
        expect(scaffoldMistake('npm install -D vite @vitejs/plugin-react', offered)).toBeUndefined();
        expect(scaffoldMistake('npm run build', offered)).toBeUndefined();
    });
});

describe('a login answered with something made up', () => {
    it('is refused, and the user is asked to log in', () => {
        for (const command of ['npx vercel --prod --yes --token=test', 'echo "test@test.com" | surge dist portfolio-test.surge.sh', 'netlify deploy --token fake']) {
            expect(loginMistake(command), command).toMatch(/^Not run: that is a made-up credential/);
        }
        expect(loginMistake('npx vercel deploy --prod --yes')).toBeUndefined();
        expect(loginMistake('npx vercel --token=$VERCEL_TOKEN --prod')).toBeUndefined();
    });
});

describe('stopping every Node.js program on the computer', () => {
  it('refuses the commands a real task ran to free a port or a locked database, and says what to do instead', () => {
    for (const command of [
      'taskkill //F //IM node.exe',
      'taskkill //F //IM node.exe 2>&1; sleep 2; npm run dev',
      'taskkill /F /IM node.exe /T',
      'taskkill /im "node.exe" /f',
      'killall node',
      'pkill -9 node',
      'pkill -f node',
      'Stop-Process -Name node -Force',
      'Get-Process node | Stop-Process',
      "wmic process where name='node.exe' delete",
    ]) {
      expect(killAllMistake(command), command).toContain('process tool');
    }
  });

  it('lets a stop of one process, one port or this task’s own server through', () => {
    for (const command of ['taskkill /PID 9612 /T /F', 'kill 9612', 'pkill -f "vite --port 5173"', 'npx kill-port 5173', 'node server.js', 'npm run dev']) {
      expect(killAllMistake(command), command).toBeUndefined();
    }
  });
});

describe('sqlite3 on a file Prisma does not use', () => {
  // The finance tracker's layout: server/.env says file:./dev.db, which Prisma reads from server/prisma/.
  const project = () => {
    const root = mkdtempSync(path.join(tmpdir(), 'fac-prisma-'));
    mkdirSync(path.join(root, 'server', 'prisma'), { recursive: true });
    writeFileSync(path.join(root, 'server', 'prisma', 'schema.prisma'), 'datasource db {\n  provider = "sqlite"\n  url      = env("DATABASE_URL")\n}\n');
    writeFileSync(path.join(root, 'server', '.env'), 'DATABASE_URL="file:./dev.db"\nPORT="4000"\n');
    writeFileSync(path.join(root, 'server', 'prisma', 'dev.db'), 'SQLite format 3');
    writeFileSync(path.join(root, 'server', 'dev.db'), '');
    return root;
  };

  it('points a query at the database Prisma really uses', () => {
    const root = project();
    const said = prismaSqliteMistake('cd server && sqlite3 dev.db "SELECT * FROM User;"', root);
    expect(said).toContain('the database is prisma/dev.db; dev.db is another file, which is why it looks empty');
    expect(said).toContain('sqlite3 prisma/dev.db');
    expect(prismaSqliteMistake('sqlite3 dev.db ".tables"', path.join(root, 'server'))).toContain('prisma/dev.db');
  });

  it('lets the right file, other projects and other commands through', () => {
    const root = project();
    expect(prismaSqliteMistake('cd server && sqlite3 prisma/dev.db ".tables"', root)).toBeUndefined();
    expect(prismaSqliteMistake('sqlite3 data.db ".tables"', tmpdir())).toBeUndefined();
    expect(prismaSqliteMistake('cd server && npx prisma db push', root)).toBeUndefined();
    // A schema that names its file directly works the same way.
    writeFileSync(path.join(root, 'server', 'prisma', 'schema.prisma'), 'datasource db {\n  provider = "sqlite"\n  url      = "file:./app.db"\n}\n');
    writeFileSync(path.join(root, 'server', 'prisma', 'app.db'), 'SQLite format 3');
    expect(prismaSqliteMistake('cd server && sqlite3 app.db ".tables"', root)).toContain('the database is prisma/app.db');
    // Postgres: not sqlite3's business.
    writeFileSync(path.join(root, 'server', 'prisma', 'schema.prisma'), 'datasource db {\n  provider = "postgresql"\n  url      = env("DATABASE_URL")\n}\n');
    expect(prismaSqliteMistake('cd server && sqlite3 dev.db ".tables"', root)).toBeUndefined();
  });
});
