import type { Metadata } from 'next';
import { isSignedIn } from '@/lib/admin';
import { configuredProviders, providerLabel } from '@/lib/ai';
import { listPool } from '@/lib/keypool';
import { readPlans } from '@/lib/plans';
import { readSpecialists, SPECIALIST_INFO } from '@/lib/specialists';
import { readStats } from '@/lib/stats';
import { trialUsage } from '@/lib/trial';
import { Card } from '../charts';
import { SpecialistsForm } from '../engine-forms';
import { PlansForm } from '../plans-form';

export const metadata: Metadata = { title: 'Settings · Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const PHOTOS = new Set(['pexels', 'pixabay', 'unsplash']);
const n = (value: number) => value.toLocaleString('en-US');

/** How the engine is set up: specialists, the paid tier and this site's own keys. */
export default async function SettingsPage() {
    if (!(await isSignedIn())) {
        return (
            <main className="mx-auto max-w-xl px-4 py-16 text-fg">
                <p>
                    Sign in on the <a href="/admin" className="text-accent underline">admin page</a> first.
                </p>
            </main>
        );
    }
    const [stats, plans, pool, specialists] = await Promise.all([readStats(30), readPlans(), listPool().catch(() => []), readSpecialists()]);
    const trial = trialUsage();
    const ownKeys = configuredProviders();
    const order = [
        ...pool.filter((k) => k.enabled && !k.benched && !PHOTOS.has(k.provider)).map((k) => `${k.label} (pool)`),
        ...ownKeys.map((p) => `${providerLabel(p)} (environment)`),
    ];

    return (
        <main className="mx-auto w-full max-w-350 px-4 pb-16 pt-6 text-fg">
            <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
            <p className="mt-1 text-[13.5px] text-muted">How each kind of work is done, the paid tier, and this site&rsquo;s own keys.</p>

            <section className="mt-5 grid gap-4 lg:grid-cols-3">
                <Card title="In the extension" subtitle="Each task is classified, then matched to a specialist (the method) and a playbook (the checks).">
                    <p className="text-[13px] leading-relaxed text-muted">
                        It runs on the user&rsquo;s own keys, moving to the next key when one hits a limit. {SPECIALIST_INFO.filter((i) => specialists[i.id].enabled).length} of{' '}
                        {SPECIALIST_INFO.length} specialists are on
                        {SPECIALIST_INFO.some((i) => specialists[i.id].model) ? `; preferred models set for ${SPECIALIST_INFO.filter((i) => specialists[i.id].model).map((i) => i.name).join(', ')}` : ''}.
                    </p>
                </Card>
                <Card title="On this site" subtitle="Ask and Fyxable use the visitor’s own key when they have one.">
                    <p className="text-[13px] leading-relaxed text-muted">Otherwise a free request, tried in this order: {order.length ? order.join(' → ') : 'no keys yet, so the free trial is off'}.</p>
                </Card>
                <Card title="This site’s keys" subtitle="Keys set in the deployment’s environment.">
                    <div className="grid grid-cols-3 gap-2 text-[12.5px]">
                        <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                            <div className="text-[11px] text-muted">Keys here</div>
                            <div className="text-lg font-semibold tabular-nums">{ownKeys.length}</div>
                        </div>
                        <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                            <div className="text-[11px] text-muted">Questions today</div>
                            <div className="text-lg font-semibold tabular-nums">
                                {trial.used} / {trial.cap}
                            </div>
                        </div>
                        <div className="rounded-lg border border-line bg-bg/40 p-2.5">
                            <div className="text-[11px] text-muted">Visitors</div>
                            <div className="text-lg font-semibold tabular-nums">{n(trial.visitors)}</div>
                        </div>
                    </div>
                    <p className="mt-2 text-[11.5px] text-faint">{ownKeys.map(providerLabel).join(', ') || 'None configured'} · counted in this server&rsquo;s memory, reset on restart.</p>
                </Card>
            </section>

            <div className="mt-4">
                <Card title="Specialists" subtitle="How each kind of work is done, and how it is going.">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                        <SpecialistsForm info={SPECIALIST_INFO} settings={specialists} stats={stats.bySpecialist} />
                    </div>
                </Card>
            </div>
            <div className="mt-4">
                <Card title="Paid tier">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                        <PlansForm plans={plans} />
                    </div>
                </Card>
            </div>
        </main>
    );
}
