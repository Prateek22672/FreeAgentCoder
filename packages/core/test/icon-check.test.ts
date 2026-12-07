import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { fixIconImports, iconNote, nearestIcon } from '../src/util/iconCheck';

const names = new Set(['Menu', 'X', 'House', 'House as Home', 'Home', 'CircleAlert', 'TriangleAlert', 'Search', 'Settings', 'Trash2', 'ShoppingCart', 'Calendar', 'CalendarDays']);

describe('icon names lucide-react does not have', () => {
    it('finds what a wrong name meant: case, an old word order, a synonym, a near miss', () => {
        expect(nearestIcon('search', names)).toBe('Search');
        expect(nearestIcon('AlertCircle', names)).toBe('CircleAlert');
        expect(nearestIcon('Hamburger', names)).toBe('Menu');
        expect(nearestIcon('ShopingCart', names)).toBe('ShoppingCart');
        expect(nearestIcon('Rocketship', names)).toBeUndefined();
    });

    it('maps them in the import so every use still works, and names brand logos instead of guessing', async () => {
        const root = mkdtempSync(path.join(tmpdir(), 'icons-'));
        const dist = path.join(root, 'node_modules', 'lucide-react', 'dist');
        mkdirSync(dist, { recursive: true });
        writeFileSync(path.join(root, 'node_modules', 'lucide-react', 'package.json'), JSON.stringify({ types: 'dist/lucide-react.d.ts' }));
        writeFileSync(path.join(dist, 'lucide-react.d.ts'), 'declare const Menu: LucideIcon;\nexport { Menu, CircleAlert, CircleAlert as AlertCircleIcon, House, House as Home, Search, type LucideProps };\n');
        const source = "import { Hamburger, AlertCircle as Warn, Home, Twitter, type LucideProps } from 'lucide-react';\nexport const Nav = () => <nav><Hamburger /><Warn /><Home /></nav>;\n";
        const out = await fixIconImports(new LocalWorkspace(root), path.join(root, 'src', 'Nav.tsx'), source);
        expect(out.content).toContain("import { Menu as Hamburger, CircleAlert as Warn, Home, Twitter, type LucideProps } from 'lucide-react'");
        expect(out.fixed).toEqual(['Hamburger → Menu', 'AlertCircle → CircleAlert']);
        expect(out.unknown).toEqual(['Twitter']);
        expect(iconNote(out)).toMatch(/brand logos were removed/);
    });
});
