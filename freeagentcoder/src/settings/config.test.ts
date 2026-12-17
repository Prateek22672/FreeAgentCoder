import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_SPECS, checkConfigChange, configViews, isConfigKey } from './config';

const manifest = JSON.parse(readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8')) as {
    contributes: { configuration: { properties: Record<string, { type: string; default: unknown; minimum?: number }> } };
};
const properties = manifest.contributes.configuration.properties;

describe('the VS Code settings the panel may change', () => {
    it('lists only settings that exist, with the same kind and default as package.json', () => {
        for (const spec of CONFIG_SPECS) {
            const declared = properties[`freeagentcoder.${spec.key}`];
            expect(declared, spec.key).toBeDefined();
            expect(declared.default, spec.key).toBe(spec.fallback);
            expect(declared.type, spec.key).toBe(typeof spec.fallback);
            if (declared.minimum !== undefined) {
                expect(spec.min, spec.key).toBe(declared.minimum);
            }
        }
    });

    it('lists the eight settings that were only in VS Code, once each, each on a page of its own kind', () => {
        expect(CONFIG_SPECS.map((s) => s.key).sort()).toEqual(['autoResume', 'checkPages', 'freeTrial', 'fyx', 'fyxWithVSCode', 'notifyWhenAway', 'openPreview', 'taskTokenLimit']);
        expect(Object.fromEntries(CONFIG_SPECS.map((s) => [s.key, s.section]))).toEqual({
            autoResume: 'agent',
            taskTokenLimit: 'agent',
            checkPages: 'quality',
            openPreview: 'quality',
            fyx: 'desktop',
            fyxWithVSCode: 'desktop',
            notifyWhenAway: 'desktop',
            freeTrial: 'keys',
        });
        for (const spec of CONFIG_SPECS) {
            expect(spec.label.length, spec.key).toBeGreaterThan(3);
            // One plain line: no markdown from package.json, no emoji.
            expect(spec.description, spec.key).not.toMatch(/\*\*|`|[\u{1F300}-\u{1FAFF}]/u);
        }
    });

    it('refuses every key not on the list, including ones that exist in package.json', () => {
        for (const key of ['labToken', 'mcpServers', 'usageDataEndpoint', 'stepByStepBuilder', 'freeagentcoder.fyx', '__proto__', 'constructor', 'toString', '', 'FYX']) {
            expect(isConfigKey(key), key).toBe(false);
            expect(checkConfigChange(key, true), key).toBeUndefined();
        }
        for (const key of [undefined, null, 1, {}, ['fyx']]) {
            expect(checkConfigChange(key, true)).toBeUndefined();
        }
    });

    it('takes a yes/no only for a switch', () => {
        expect(checkConfigChange('fyx', false)).toEqual({ key: 'fyx', value: false });
        expect(checkConfigChange('notifyWhenAway', true)).toEqual({ key: 'notifyWhenAway', value: true });
        for (const value of ['true', 1, 0, null, undefined, {}]) {
            expect(checkConfigChange('autoResume', value), String(value)).toBeUndefined();
        }
    });

    it('takes a whole number in range only for the token limit, 0 included (it turns the limit off)', () => {
        expect(checkConfigChange('taskTokenLimit', 0)).toEqual({ key: 'taskTokenLimit', value: 0 });
        expect(checkConfigChange('taskTokenLimit', 1_000_000)).toEqual({ key: 'taskTokenLimit', value: 1_000_000 });
        for (const value of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2_000_000_000, '500000', true, null]) {
            expect(checkConfigChange('taskTokenLimit', value), String(value)).toBeUndefined();
        }
    });

    it('shows each value as read, and the default when settings.json holds the wrong kind', () => {
        const stored: Record<string, unknown> = { fyx: false, taskTokenLimit: 750_000, checkPages: 'yes', autoResume: Number.NaN, openPreview: undefined };
        const views = configViews((key) => stored[key]);
        const value = (key: string) => views.find((v) => v.key === key)?.value;
        expect(value('fyx')).toBe(false);
        expect(value('taskTokenLimit')).toBe(750_000);
        expect(value('checkPages')).toBe(true);
        expect(value('autoResume')).toBe(true);
        expect(value('openPreview')).toBe(true);
        expect(views).toHaveLength(CONFIG_SPECS.length);
        expect(views.every((v) => v.fallback === CONFIG_SPECS.find((s) => s.key === v.key)?.fallback)).toBe(true);
    });
});
