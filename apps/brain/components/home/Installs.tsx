import type { CSSProperties } from 'react';

/** Digits seven squares high, drawn row by row; a comma so that a count is not read as a year. */
const DIGITS: Record<string, string[]> = {
    '0': [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
    '1': [' # ', '## ', ' # ', ' # ', ' # ', ' # ', '###'],
    '2': [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'],
    '3': [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
    '4': ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
    '5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
    '6': ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
    '7': ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
    '8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
    '9': [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
    ',': [' ', ' ', ' ', ' ', ' ', '#', '#'],
};

const ASKS = [
    ['Add dark mode', 'Fix the login loop', 'Write tests for the cart', 'Why is this page slow?', 'Turn this form into two steps', 'Upgrade to Next 15', 'Explain this repo to me'],
    ['Make the table sortable', 'Build a booking page', 'Fix every type error', 'Add a health check', 'Translate the app to Hindi', 'Find the memory leak', 'Clean up unused files'],
];

/** The space between two digits, and between two squares, as a share of one square. The same numbers as in home.css (.dots). */
const BETWEEN = 0.95;
const GAP = 0.17;

/** How many people have it, as wide as the page and drawn from squares like the one in the logo; then two crossing ribbons with the kind of thing to ask it. */
export function Installs({ count }: { count?: number }) {
    const digits = count ? [...count.toLocaleString('en-US')] : [];
    const wide = digits.map((digit) => DIGITS[digit]![0]!.length);
    // How many squares fit across, gaps included, so that the number fills the page whatever it is.
    const across = wide.reduce((sum, w) => sum + w + (w - 1) * GAP, 0) + (digits.length - 1) * BETWEEN;
    return (
        <section className="installs" aria-labelledby="installs-title">
            {count ? (
                <>
                    <div className="wrap">
                        <div className="dots" style={{ '--across': across.toFixed(2) } as CSSProperties} aria-hidden>
                        {digits.map((digit, d) => (
                            <span key={d} style={{ '--wide': wide[d] } as CSSProperties}>
                                {[...DIGITS[digit]!.join('')].map((square, i) => (
                                    <i key={i} data-on={square === '#' ? '' : undefined} style={square === '#' ? ({ '--d': (((i + d * 6) * 7) % 24) / 24 } as CSSProperties) : undefined} />
                                ))}
                            </span>
                        ))}
                        </div>
                        <h2 id="installs-title" className="installs-title">
                            <span className="sr-only">{count.toLocaleString('en-US')} </span>installs from the VS Code Marketplace
                        </h2>
                    </div>
                </>
            ) : (
                <h2 id="installs-title" className="wrap home-h2">
                    What will you ask it first?
                </h2>
            )}
            <div className="asks" aria-label="Things to ask it">
                {ASKS.map((row, i) => (
                    <ul key={i}>
                        {row.map((ask) => (
                            <li key={ask}>{ask}</li>
                        ))}
                    </ul>
                ))}
            </div>
        </section>
    );
}
