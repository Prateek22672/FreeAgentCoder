import 'server-only';
import { hashOf, today } from './extTrial';
import { store } from './kv';

/**
 * Fyx's free voice: someone with no key of their own can still talk to it, a few times a day. Past that it asks them to
 * add their own free Groq key, which has no such limit. Only a count is kept, by day and against a hashed id; the sound
 * goes to Groq to become words, and nothing of it is stored here.
 */

export const VOICE_PER_DAY = 20;
/** A shared office or campus still gets through; a fresh install id does not reset the day. */
export const VOICE_PER_ADDRESS = 60;
export const MAX_AUDIO_BYTES = 2_000_000;
/**
 * Groq allows 2,000 recordings a day on a key. Free voice stops a little short of that for the day, so the same keys still
 * answer everything else on them. It grows by itself as keys join the pool.
 */
export const VOICE_PER_KEY_A_DAY = 1_500;

const TWO_DAYS = 2 * 24 * 60 * 60;
const installKey = (install: string) => `pb:fyxvoice:i:${today()}:${hashOf(install)}`;
const addressKey = (address: string) => `pb:fyxvoice:a:${today()}:${address}`;
const everyoneKey = () => `pb:fyxvoice:all:${today()}`;

export interface VoiceAllowance {
    ok: boolean;
    left: number;
}

export async function voiceAllowance(install: string, address: string): Promise<VoiceAllowance> {
    const [mine, net] = await Promise.all([store.counts(installKey(install)), store.counts(addressKey(address))]);
    const used = mine.used ?? 0;
    const left = Math.max(0, VOICE_PER_DAY - used);
    return { ok: left > 0 && (net.used ?? 0) < VOICE_PER_ADDRESS, left };
}

/** Whether the pool's keys have room left today, for everyone together. */
export async function voiceRoom(keys: number): Promise<boolean> {
    const everyone = await store.counts(everyoneKey());
    return (everyone.used ?? 0) < keys * VOICE_PER_KEY_A_DAY;
}

export async function chargeVoice(install: string, address: string): Promise<void> {
    await Promise.all([store.addCounts(installKey(install), { used: 1 }, TWO_DAYS), store.addCounts(addressKey(address), { used: 1 }, TWO_DAYS), store.addCounts(everyoneKey(), { used: 1 }, TWO_DAYS)]);
}
