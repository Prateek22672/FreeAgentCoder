import { Fragment, type CSSProperties } from 'react';
import { Logo } from '@/components/Logo';

/** One thought, said as large as it will go. Each word darkens as it is reached (see .words in home.css). */
export function Words({ text }: { text: string }) {
    const words = text.split(' ');
    return (
        <section className="wrap words-room">
            <p className="words" style={{ '--n': words.length } as CSSProperties}>
                {words.map((word, i) => (
                    <Fragment key={i}>
                        <span style={{ '--i': i } as CSSProperties}>
                            {word === 'FreeAgentCoder' && <Logo size={0} className="words-mark" />}
                            {word}
                        </span>{' '}
                    </Fragment>
                ))}
            </p>
        </section>
    );
}
