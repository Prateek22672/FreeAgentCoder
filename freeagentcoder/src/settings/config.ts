import type { ConfigKey, ConfigView, SettingsSection } from '../shared/protocol';

/**
 * The VS Code settings the panel may show and change (UX phase 6): before, these lived only in VS Code's own settings
 * page, where few people look. Only the keys listed here can be written from the panel; every other key (labToken,
 * mcpServers, the usage endpoint) is refused. Each fallback is the default in package.json, and a test holds them equal.
 */
export interface ConfigSpec {
    key: ConfigKey;
    /** The Settings page it is shown on. */
    section: SettingsSection;
    label: string;
    description: string;
    fallback: boolean | number;
    /** For a number: the smallest and largest value accepted from the panel. */
    min?: number;
    max?: number;
}

export const CONFIG_SPECS: ConfigSpec[] = [
    {
        key: 'autoResume',
        section: 'agent',
        label: 'Pick up again by itself',
        description: 'When every key hits its limit, the task goes on about 15 seconds after one is free. A task paused at its token limit goes on while it is making progress.',
        fallback: true,
    },
    {
        key: 'taskTokenLimit',
        section: 'agent',
        label: 'Token limit per task',
        description: 'A task pauses here and asks you to continue; nothing is lost. It keeps one runaway task from using up your free allowance or a paid key.',
        fallback: 500_000,
        min: 0,
        max: 1_000_000_000,
    },
    {
        key: 'checkPages',
        section: 'quality',
        label: 'Check pages in a browser',
        description: 'Before calling a web page done, it opens it in a hidden browser already on this computer and sends any error back to be fixed. Nothing is sent anywhere.',
        fallback: true,
    },
    {
        key: 'openPreview',
        section: 'quality',
        label: 'Show new pages beside your code',
        description: 'When a task makes a web page or leaves a server running, it opens beside your code. Off: open it with the Open preview button.',
        fallback: true,
    },
    {
        key: 'fyx',
        section: 'desktop',
        label: 'Fyx does quick chores',
        description: "Zip, git, installs, your project's scripts and file moves run on this computer in seconds, with no AI model and no tokens. Each command still asks as usual.",
        fallback: true,
    },
    {
        key: 'fyxWithVSCode',
        section: 'desktop',
        label: 'Open Fyx with VS Code',
        description: 'When Fyx for the desktop is installed, it starts with VS Code so it can follow your tasks over any app. Off: start Fyx yourself.',
        fallback: true,
    },
    {
        key: 'notifyWhenAway',
        section: 'desktop',
        label: "Tell me when I'm in another app",
        description: 'When VS Code is not in front, a notification says when a task needs your OK, and when a task of a minute or more finishes or stops.',
        fallback: true,
    },
    {
        key: 'freeTrial',
        section: 'keys',
        label: 'Use the free trial until I add a key',
        description: "A daily allowance on FreeAgentCoder's keys, so you can build before adding your own. Those requests go through FreeAgentCoder's server to the provider. Off: only your own keys.",
        fallback: true,
    },
];

const BY_KEY = new Map<string, ConfigSpec>(CONFIG_SPECS.map((spec) => [spec.key, spec]));

export function isConfigKey(value: unknown): value is ConfigKey {
    return typeof value === 'string' && BY_KEY.has(value);
}

/**
 * A change sent from the panel, checked before anything is written: a key on the list above and a value of its kind
 * (a number a whole one within its range). Anything else gives undefined, and nothing is written.
 */
export function checkConfigChange(key: unknown, value: unknown): { key: ConfigKey; value: boolean | number } | undefined {
    if (!isConfigKey(key)) {
        return undefined;
    }
    const spec = BY_KEY.get(key)!;
    if (typeof spec.fallback === 'boolean') {
        return typeof value === 'boolean' ? { key, value } : undefined;
    }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < (spec.min ?? 0) || value > (spec.max ?? Number.MAX_SAFE_INTEGER)) {
        return undefined;
    }
    return { key, value };
}

/** Each setting as the panel shows it, read through `read`; a value of the wrong kind in settings.json shows as the default. */
export function configViews(read: (key: ConfigKey) => unknown): ConfigView[] {
    return CONFIG_SPECS.map((spec) => {
        const raw = read(spec.key);
        const value = typeof raw === typeof spec.fallback && (typeof raw !== 'number' || Number.isFinite(raw)) ? (raw as boolean | number) : spec.fallback;
        return { key: spec.key, section: spec.section, label: spec.label, description: spec.description, value, fallback: spec.fallback };
    });
}
