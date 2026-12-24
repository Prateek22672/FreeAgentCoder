import { Heading } from './bits';

/** Real requests, with the commands Fyx really runs for them. */
const JOBS = [
    ['run the website locally', 'npm --prefix homes run dev'],
    ['zip the homes folder', 'tar -a -c -f homes.zip homes'],
    ['commit with message “fix navbar” and push', 'git commit -m "fix navbar" && git push'],
] as const;

/** Fyx: the built-in helper for everyday jobs, which uses no AI at all. Blue and round, as Fyx is everywhere. */
export function SmallJobs() {
    return (
        <section id="small-jobs" className="fyx" aria-labelledby="jobs-title">
            <div className="fyx-ball" aria-hidden />
            <div className="wrap">
                <Heading id="jobs-title" title="Small jobs use no AI at all" className="fyx-head">
                    Fyx is built in. It knows the everyday commands by heart, so they run at once and your free keys are saved for real work.
                </Heading>
                <ul className="jobs">
                    {JOBS.map(([ask, command]) => (
                        <li key={ask} className="rise">
                            <span className="jobs-ask">{ask}</span>
                            <code>{command}</code>
                            <span className="jobs-cost">0 tokens</span>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
