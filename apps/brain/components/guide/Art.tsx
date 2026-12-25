import { barWidth, type Art, type Screen } from '@/lib/articles/art';
import './guide.css';

function ScreenView({ screen }: { screen: Screen }) {
    switch (screen.type) {
        case 'terminal':
            return (
                <div className="ga-term">
                    {screen.lines.map((line, i) => (
                        <code key={i} className={/^[>$] /.test(line) ? 'ga-cmd' : /^[−-] /.test(line) ? 'ga-gone' : /^\+ /.test(line) ? 'ga-new' : undefined}>{line}</code>
                    ))}
                </div>
            );
        case 'button':
            return (
                <div className="ga-bar">
                    {screen.beside?.map((label) => <span key={label}>{label}</span>)}
                    <b>{screen.label}<i aria-hidden="true" className="ga-hand" /></b>
                </div>
            );
        case 'field':
            return (
                <div className="ga-field">
                    <span>{screen.label}</span>
                    <b>{screen.value}<i aria-hidden="true" /></b>
                </div>
            );
        case 'menu':
            return (
                <div className="ga-menu">
                    {screen.items.map((item, i) => (
                        <span key={item} data-pick={i === screen.pick || undefined}>{item}{i === screen.pick && <i aria-hidden="true" className="ga-hand" />}</span>
                    ))}
                </div>
            );
        case 'browser':
            return (
                <div className="ga-web">
                    <span>{screen.url}</span>
                    <b>{screen.text}</b>
                </div>
            );
        case 'files':
            return (
                <div className="ga-files">
                    {screen.names.map((name, i) => (
                        <span key={name} data-pick={i === screen.pick || undefined} data-in={name.startsWith('  ') || undefined}>{name.trim()}</span>
                    ))}
                </div>
            );
        case 'chat':
            return (
                <div className="ga-chat">
                    <b>{screen.you}</b>
                    {screen.it && <span>{screen.it}</span>}
                </div>
            );
        case 'done':
            return (
                <div className="ga-done">
                    <i aria-hidden="true" />
                    <b>{screen.text}</b>
                </div>
            );
    }
}

function Body({ art }: { art: Art }) {
    switch (art.kind) {
        case 'message':
            return (
                <div className="ga-message">
                    <p className="ga-from">{art.from}</p>
                    <dl>
                        {art.lines.map((line, i) => (
                            <div key={i} data-note={line.note ? '' : undefined}>
                                <dt>{line.text}</dt>
                                {line.note && <dd>{line.note}</dd>}
                            </div>
                        ))}
                    </dl>
                </div>
            );
        case 'steps':
            return (
                <ol className="ga-steps" data-count={art.steps.length}>
                    {art.steps.map((step, i) => (
                        <li key={i}>
                            <div className="ga-screen"><ScreenView screen={step.screen} /></div>
                            <p><em aria-hidden="true">{i + 1}</em><strong>{step.title}</strong></p>
                            {step.text && <p className="ga-text">{step.text}</p>}
                        </li>
                    ))}
                </ol>
            );
        case 'bars':
            return (
                <div className="ga-bars">
                    <p className="ga-title">{art.title}</p>
                    <dl>
                        {art.bars.map((bar) => (
                            <div key={bar.name}>
                                <dt>{bar.name}</dt>
                                <dd><i aria-hidden="true" style={{ width: `${barWidth(bar.share)}%` }} /><b>{bar.value}</b></dd>
                            </div>
                        ))}
                    </dl>
                </div>
            );
        case 'clock': {
            const turn = (art.hour % 12) * 30;
            return (
                <div className="ga-clock">
                    <svg viewBox="0 0 200 200" aria-hidden="true">
                        <circle cx="100" cy="100" r="96" fill="#121214" />
                        {Array.from({ length: 12 }, (_, i) => (
                            <rect key={i} x="97" y="14" width="6" height={i % 3 ? 10 : 20} fill="#fff" transform={`rotate(${i * 30} 100 100)`} />
                        ))}
                        <rect x="94" y="52" width="12" height="54" fill="#f26b3e" transform={`rotate(${turn} 100 100)`} />
                        <rect x="96" y="28" width="8" height="76" fill="#fff" transform={`rotate(${(art.hour % 1) * 360} 100 100)`} />
                        <rect x="91" y="91" width="18" height="18" fill="#f26b3e" />
                    </svg>
                    <div>
                        <p className="ga-title">{art.title}</p>
                        <dl>
                            {art.places.map(([place, time]) => (
                                <div key={place}><dt>{place}</dt><dd>{time}</dd></div>
                            ))}
                        </dl>
                    </div>
                </div>
            );
        }
        case 'choose':
            return (
                <div className="ga-choose">
                    <p className="ga-ask">{art.ask}</p>
                    <dl>
                        {art.ways.map((way) => (
                            <div key={way.when}><dt>{way.when}</dt><dd>{way.go}</dd></div>
                        ))}
                    </dl>
                </div>
            );
        case 'chain':
            return (
                <ol className="ga-chain">
                    {art.nodes.map((node) => (
                        <li key={node.name} data-state={node.state}><b>{node.name}</b><span>{node.note}</span></li>
                    ))}
                </ol>
            );
        case 'sides':
            return (
                <div className="ga-sides">
                    {art.sides.map((side) => (
                        <section key={side.title} data-tone={side.tone}>
                            <p className="ga-title">{side.title}</p>
                            <ul>{side.items.map((item) => <li key={item}>{item}</li>)}</ul>
                        </section>
                    ))}
                </div>
            );
    }
}

/** A picture in a guide, made of real text. */
export function ArtView({ art, caption }: { art: Art; caption?: string }) {
    return (
        <figure className="ga" data-kind={art.kind}>
            <Body art={art} />
            {caption && <figcaption>{caption}</figcaption>}
        </figure>
    );
}
