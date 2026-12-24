import { ImageResponse } from 'next/og';
import { articleBySlug, topicOf } from '@/lib/articles';
import { PRODUCT } from '@/lib/site';

export const alt = 'A FreeAgentCoder guide';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * The card a guide shows when it is shared: its own question in large type.
 * Guides had no picture at all before this, because a page that sets its own
 * openGraph does not take the site's one.
 */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const title = articleBySlug(slug)?.h1;
    if (!title) return new Response('Not found', { status: 404 });
    const topic = topicOf(slug)?.title ?? 'Guide';

    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    background: '#0b0b0d',
                    padding: 72,
                    color: '#f4f4f5',
                    fontFamily: 'sans-serif',
                }}
            >
                <div style={{ display: 'flex', fontSize: 30, color: '#d97757' }}>{topic}</div>
                <div style={{ display: 'flex', fontSize: title.length > 46 ? 68 : 82, fontWeight: 700, letterSpacing: -2, lineHeight: 1.1, maxWidth: 1040 }}>{title}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 30, color: '#a1a1aa' }}>
                    <svg viewBox="0 0 24 24" width={40} height={40} fill="#d97757">
                        <path d="M3 3h13v4H7v9H3z" />
                        <path d="M21 21H8v-4h9V8h4z" />
                        <path d="M10 10h4v4h-4z" />
                    </svg>
                    {PRODUCT} · free AI coding agent for VS Code
                </div>
            </div>
        ),
        size,
    );
}
