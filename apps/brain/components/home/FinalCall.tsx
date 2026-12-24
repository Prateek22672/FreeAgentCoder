import { InstallLink } from '@/components/InstallLink';
import { Arrow } from './bits';

/** The last word. The logo that opened at the top of the page closes again here. */
export function FinalCall() {
    return (
        <section id="start" className="final" aria-labelledby="start-title">
            <div className="wrap final-row">
                <div>
                    <h2 id="start-title" className="home-h2 final-title">
                        Give it the task you keep putting off
                    </h2>
                    <div className="mt-11 flex flex-wrap gap-3">
                        <InstallLink className="btn btn-dark">
                            Install for VS Code <Arrow />
                        </InstallLink>
                        <a href="/fyxable" className="btn btn-clear">
                            Try it in the browser
                        </a>
                    </div>
                </div>
                <svg className="final-mark" viewBox="3 3 18 18" aria-hidden>
                    <path d="M3 3h13v4H7v9H3z" />
                    <path d="M21 21H8v-4h9V8h4z" />
                    <path d="M10 10h4v4h-4z" />
                </svg>
            </div>
        </section>
    );
}
