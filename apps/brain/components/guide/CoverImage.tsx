import './guide.css';
import type { Cover } from '@/lib/articles/art';
import { coverUrl, coverWords } from '@/lib/articles/covers';

/**
 * The poster of a guide, as a real image file (scripts/guide-covers.mts makes them). `plain` is for a card that already
 * says the title beside it: read aloud, the poster would only say it twice. `first` is for one that is seen at once.
 */
export function CoverImage({ slug, cover, plain, first }: { slug: string; cover: Cover; plain?: boolean; first?: boolean }) {
    return (
        // eslint-disable-next-line @next/next/no-img-element -- already the right sizes and format
        <img
            src={coverUrl(slug, plain ? 800 : 1600)}
            srcSet={`${coverUrl(slug, 800)} 800w, ${coverUrl(slug)} 1600w`}
            sizes={plain ? '(min-width: 1000px) 370px, (min-width: 620px) 46vw, 94vw' : '(min-width: 1000px) 600px, 94vw'}
            width={1600}
            height={900}
            alt={plain ? '' : coverWords(cover)}
            loading={first ? 'eager' : 'lazy'}
            fetchPriority={first && !plain ? 'high' : undefined}
            decoding="async"
            className="guide-cover"
        />
    );
}
