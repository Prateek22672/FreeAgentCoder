import type { ReactNode } from 'react';
import type { Cover, Field, SceneName } from '@/lib/articles/art';

/**
 * The poster of a guide, 1600 by 900: flat colour, one drawn thing, one or two big words. scripts/guide-covers.mts makes
 * the image files from it, so a search engine and a link preview have a real picture to show. Every shape is our own.
 */
const FIELDS: Record<Field, { back: string; hit: string; soft: string; text: string }> = {
    orange: { back: '#f26b3e', hit: '#ffcf4a', soft: '#ffc9b0', text: '#121214' },
    peach: { back: '#ffc9b0', hit: '#f26b3e', soft: '#fff1e9', text: '#121214' },
    yellow: { back: '#ffcf4a', hit: '#f26b3e', soft: '#fff0bd', text: '#121214' },
    mint: { back: '#bfe8cf', hit: '#f26b3e', soft: '#e6f7ec', text: '#121214' },
    teal: { back: '#14663f', hit: '#ffcf4a', soft: '#bfe8cf', text: '#ffffff' },
    ink: { back: '#121214', hit: '#f26b3e', soft: '#ffc9b0', text: '#ffffff' },
    paper: { back: '#e9e9e5', hit: '#f26b3e', soft: '#ffffff', text: '#121214' },
    rose: { back: '#8f2d13', hit: '#ffcf4a', soft: '#ffc9b0', text: '#ffffff' },
};

type Tone = { hit: string; soft: string; ink: string };
const W = '#ffffff';

/** An editor or browser window at x, y. */
const Pane = ({ x, y, w, h, t, children }: { x: number; y: number; w: number; h: number; t: Tone; children?: ReactNode }) => (
    <g transform={`translate(${x} ${y})`}>
        <rect width={w} height={h} fill={W} />
        <rect width={w} height={46} fill={t.ink} />
        <rect x={18} y={16} width={14} height={14} fill={t.hit} />
        <rect x={42} y={16} width={14} height={14} fill={W} />
        <rect x={66} y={16} width={14} height={14} fill={W} opacity={0.45} />
        <g transform="translate(0 46)">{children}</g>
    </g>
);
const Line = ({ x, y, w, fill, h = 18 }: { x: number; y: number; w: number; fill: string; h?: number }) => <rect x={x} y={y} width={w} height={h} fill={fill} />;
const Key = ({ x, y, fill, hole, s = 1, r = 0 }: { x: number; y: number; fill: string; hole: string; s?: number; r?: number }) => (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
        <path d="M0 0h170v60h210v60h-40v50h-46v-50h-34v50h-46v-50h-44v50H0z" fill={fill} />
        <rect x="46" y="50" width="70" height="70" fill={hole} />
    </g>
);

const SCENES: Record<SceneName, (t: Tone, back: string) => ReactNode> = {
    gate: (t) => (
        <>
            {[0, 1, 2, 3].map((i) => <rect key={i} x={20 + i * 98} y={350 - (i === 3 ? 26 : 0)} width={76} height={76} fill={i === 3 ? t.hit : W} transform={i === 3 ? 'rotate(-12 352 362)' : undefined} />)}
            <rect x="20" y="426" width="560" height="26" fill={t.ink} />
            <rect x="452" y="120" width="60" height="332" fill={t.ink} />
            <g transform="rotate(-4 480 230)">
                <rect x="60" y="196" width="440" height="58" fill={W} />
                {[0, 1, 2, 3].map((i) => <path key={i} d={`M${84 + i * 106} 196h52l-30 58h-52z`} fill={t.hit} />)}
            </g>
            <rect x="436" y="92" width="92" height="92" fill={t.hit} />
        </>
    ),
    clock: (t) => (
        <>
            <circle cx="300" cy="300" r="262" fill={t.ink} />
            <path d="M300 300V60a240 240 0 0 1 208 360z" fill={t.hit} />
            {Array.from({ length: 12 }, (_, i) => <rect key={i} x="292" y="66" width="16" height={i % 3 ? 26 : 48} fill={W} transform={`rotate(${i * 30} 300 300)`} />)}
            <rect x="288" y="104" width="24" height="210" fill={W} />
            <rect x="286" y="160" width="28" height="156" fill={W} transform="rotate(120 300 300)" />
            <rect x="272" y="272" width="56" height="56" fill={W} />
        </>
    ),
    key: (t, back) => (
        <>
            <rect x="60" y="60" width="480" height="480" fill={t.soft} />
            <Key x={78} y={330} r={-24} s={1.12} fill={t.ink} hole={t.soft} />
            <rect x="440" y="78" width="82" height="82" fill={t.hit} />
            <rect x="466" y="104" width="30" height="30" fill={back} />
        </>
    ),
    keys: (t, back) => (
        <>
            <Key x={20} y={50} s={1.3} fill={t.hit} hole={back} />
            <Key x={92} y={236} s={1.3} fill={W} hole={back} />
            <Key x={20} y={422} s={1.3} fill={t.ink} hole={back} />
        </>
    ),
    window: (t) => (
        <Pane x={10} y={70} w={580} h={460} t={t}>
            <rect width="150" height="414" fill={t.soft} />
            {[36, 82, 128, 174, 220].map((y, i) => <Line key={y} x={24} y={y} w={i % 2 ? 78 : 102} fill={i === 1 ? t.hit : t.ink} />)}
            {[36, 82].map((y, i) => <Line key={y} x={182} y={y} w={i ? 250 : 330} fill="#d5d5d1" />)}
            <rect x="150" y="116" width="430" height="136" fill={t.hit} />
            {[136, 178, 214].map((y, i) => <Line key={y} x={i === 1 ? 216 : 182} y={y} w={[290, 220, 260][i]!} fill={t.ink} />)}
            {[280, 326].map((y, i) => <Line key={y} x={182} y={y} w={i ? 180 : 300} fill="#d5d5d1" />)}
        </Pane>
    ),
    chat: (t) => (
        <Pane x={10} y={60} w={580} h={480} t={t}>
            <rect width="250" height="434" fill={t.soft} />
            <rect x="96" y="30" width="130" height="50" fill={t.ink} />
            <rect x="24" y="100" width="170" height="82" fill={W} />
            <rect x="40" y="118" width="20" height="20" fill={t.hit} /><Line x={72} y={120} w={96} fill={t.ink} h={14} />
            <rect x="40" y="148" width="20" height="20" fill={t.hit} /><Line x={72} y={150} w={74} fill={t.ink} h={14} />
            <rect x="24" y="360" width="202" height="48" fill={W} stroke={t.ink} strokeWidth="6" />
            {[34, 78, 122].map((y, i) => <Line key={y} x={284} y={y} w={[240, 180, 210][i]!} fill="#d5d5d1" />)}
            <rect x="250" y="164" width="330" height="96" fill={t.hit} />
            <Line x={284} y={184} w={200} fill={t.ink} /><Line x={284} y={220} w={250} fill={t.ink} />
            {[288, 332].map((y, i) => <Line key={y} x={284} y={y} w={i ? 140 : 226} fill="#d5d5d1" />)}
        </Pane>
    ),
    terminal: (t, back) => (
        <>
            <rect x="10" y="80" width="580" height="440" fill={back === '#121214' ? '#2a2a2f' : t.ink} />
            <rect x="10" y="80" width="580" height="50" fill={t.hit} />
            <path d="M52 186l46 40-46 40" fill="none" stroke={W} strokeWidth="20" />
            <Line x={128} y={216} w={250} fill={W} h={24} />
            <Line x={52} y={306} w={330} fill={t.soft} h={18} /><Line x={52} y={346} w={250} fill={t.soft} h={18} />
            <rect x="52" y="404" width="60" height="60" fill={t.hit} />
            <path d="M66 434l12 13 22-26" fill="none" stroke={t.ink} strokeWidth="10" />
            <Line x={134} y={424} w={200} fill={W} h={22} />
        </>
    ),
    undo: (t) => (
        <>
            <rect x="250" y="70" width="290" height="370" fill={t.soft} transform="rotate(7 390 250)" />
            <rect x="222" y="86" width="290" height="370" fill={W} />
            {[130, 176, 222, 268].map((y, i) => <Line key={y} x={262} y={y} w={[210, 150, 190, 120][i]!} fill={i === 1 ? t.hit : '#cfcfca'} />)}
            <path d="M90 330h250a110 110 0 0 1 0 220H190" fill="none" stroke={t.ink} strokeWidth="60" />
            <path d="M160 210v240L24 330z" fill={t.ink} />
        </>
    ),
    box: (t) => (
        <>
            <path d="M80 250h440v290H80z" fill={t.soft} />
            <path d="M80 250l-60-84h230l50 84zM520 250l60-84H350l-50 84z" fill={t.ink} />
            <path d="M260 40h80v190h76L300 372 184 230h76z" fill={t.hit} />
            {[0, 1, 2, 3].map((i) => <rect key={i} x={i % 2 ? 300 : 276} y={420 + i * 26} width={24} height={26} fill={t.ink} />)}
        </>
    ),
    shield: (t) => (
        <>
            <path d="M300 30l240 80v190c0 140-100 220-240 270C160 520 60 440 60 300V110z" fill={t.ink} />
            <path d="M300 84l186 62v154c0 108-76 172-186 214z" fill={t.hit} />
            <path d="M178 300l88 92 160-186" fill="none" stroke={W} strokeWidth="50" />
        </>
    ),
    leak: (t, back) => (
        <>
            <rect x="60" y="40" width="480" height="250" fill={t.ink} />
            <rect x="60" y="40" width="480" height="52" fill={t.hit} />
            <path d="M250 290h100l-20 46h-60z" fill={t.ink} />
            {[150, 196].map((y, i) => <Line key={y} x={104} y={y} w={i ? 200 : 300} fill={W} />)}
            <Key x={312} y={346} r={30} s={0.74} fill={t.hit} hole={back} />
            <rect x="180" y="366" width="34" height="34" fill={t.soft} /><rect x="120" y="446" width="26" height="26" fill={t.soft} /><rect x="214" y="484" width="44" height="44" fill={t.soft} />
        </>
    ),
    page: (t) => (
        <Pane x={10} y={50} w={580} h={500} t={t}>
            <rect width="580" height="240" fill={t.hit} />
            <Line x={40} y={52} w={270} fill={t.ink} h={42} /><Line x={40} y={108} w={200} fill={t.ink} h={42} />
            <rect x="40" y="174" width="120" height="38" fill={t.ink} />
            <circle cx="446" cy="120" r="84" fill={t.soft} /><rect x="410" y="84" width="72" height="72" fill={t.ink} />
            {[0, 1, 2].map((i) => <g key={i} transform={`translate(${40 + i * 172} 272)`}><rect width="156" height="100" fill={t.soft} /><Line x={0} y={118} w={110} fill={t.ink} h={16} /></g>)}
        </Pane>
    ),
    code: (t) => (
        <>
            <rect x="20" y="90" width="560" height="420" fill={t.ink} />
            <path d="M206 196l-104 104 104 104M394 196l104 104-104 104" fill="none" stroke={W} strokeWidth="46" />
            <path d="M344 160l-88 280" stroke={t.hit} strokeWidth="46" />
        </>
    ),
    plug: (t) => (
        <>
            <path d="M0 262h120v76H0z" fill={t.ink} /><path d="M110 190h130v220H110z" fill={t.ink} />
            <path d="M240 226h70v40h-70zM240 334h70v40h-70z" fill={W} />
            <path d="M360 190h130v220H360z" fill={t.hit} /><path d="M480 262h120v76H480z" fill={t.hit} />
            <path d="M360 226h38v40h-38zM360 334h38v40h-38z" fill={t.ink} />
            <path d="M300 60l-34 84h40l-12 60 60-92h-42l22-52z" fill={W} />
            <rect x="286" y="450" width="30" height="80" fill={W} /><rect x="222" y="436" width="28" height="60" fill={W} transform="rotate(32 236 466)" /><rect x="352" y="436" width="28" height="60" fill={W} transform="rotate(-32 366 466)" />
        </>
    ),
    laptop: (t) => (
        <>
            <rect x="70" y="80" width="460" height="320" fill={t.ink} /><rect x="96" y="106" width="408" height="268" fill={t.soft} />
            <path d="M10 400h580l-46 74H56z" fill={t.ink} /><rect x="236" y="400" width="128" height="22" fill={W} />
            <rect x="214" y="154" width="172" height="172" fill={t.hit} /><rect x="256" y="196" width="88" height="88" fill={t.ink} />
            {[0, 1, 2].map((i) => <g key={i} fill={t.ink}><rect x={236 + i * 54} y="126" width="20" height="28" /><rect x={236 + i * 54} y="326" width="20" height="28" /><rect x="186" y={176 + i * 54} width="28" height="20" /><rect x="386" y={176 + i * 54} width="28" height="20" /></g>)}
        </>
    ),
    swap: (t) => (
        <>
            <rect x="20" y="70" width="210" height="210" fill={W} /><rect x="370" y="320" width="210" height="210" fill={t.hit} />
            <path d="M280 130h150v-60l130 105-130 105v-60H280z" fill={t.ink} /><path d="M320 380H170v-60L40 425l130 105v-60h150z" fill={t.ink} />
            <rect x="84" y="134" width="82" height="82" fill="#cfcfca" /><path d="M424 426l38 40 68-80" fill="none" stroke={t.ink} strokeWidth="24" />
        </>
    ),
    map: (t) => (
        <>
            <path d="M120 130h180v180h180M300 310v170H130M300 130h190" fill="none" stroke={t.ink} strokeWidth="22" />
            <rect x="50" y="60" width="140" height="140" fill={t.hit} /><rect x="430" y="70" width="120" height="120" fill={W} />
            <rect x="222" y="232" width="156" height="156" fill={t.ink} /><rect x="266" y="276" width="68" height="68" fill={t.hit} />
            <rect x="430" y="250" width="120" height="120" fill={W} /><rect x="70" y="420" width="120" height="120" fill={W} /><rect x="400" y="440" width="100" height="100" fill={t.soft} />
            <path d="M378 380l60 70" stroke={t.ink} strokeWidth="22" />
        </>
    ),
    gauge: (t) => (
        <>
            <path d="M20 430a280 280 0 0 1 560 0h-120a160 160 0 0 0-320 0z" fill={W} />
            <path d="M20 430a280 280 0 0 1 420-242l-60 104a160 160 0 0 0-240 138z" fill={t.ink} />
            <path d="M440 188a280 280 0 0 1 140 242H460a160 160 0 0 0-80-138z" fill={t.hit} />
            <path d="M276 430l190-190-140 226z" fill={t.ink} /><rect x="262" y="394" width="76" height="76" fill={t.ink} />
            <rect x="20" y="490" width="560" height="22" fill={t.ink} />
        </>
    ),
};

/** How wide a letter is beside its height, in this font at this weight and spacing. */
const LETTER = 0.545;
const ROOM = { wide: 760, high: 630 };

/** The lines a text takes at a size, broken at spaces the way the browser breaks it. */
function linesAt(text: string, size: number): number {
    let lines = 1;
    let used = 0;
    for (const word of text.split(' ')) {
        const wide = word.length * size * LETTER;
        if (used && used + size * 0.24 + wide > ROOM.wide) {
            lines++;
            used = wide;
        } else {
            used += (used ? size * 0.24 : 0) + wide;
        }
    }
    return lines;
}

/** The largest size at which the big words fit beside the drawing and under the mark. */
export function sizeOf(cover: Cover): number {
    const longest = Math.max(...cover.big.split(' ').map((word) => word.length));
    const small = linesAt(cover.small, 72) * 78 + 36;
    for (let size = 300; size > 100; size -= 4) {
        if (longest * size * LETTER <= ROOM.wide && linesAt(cover.big, size) * size * 0.9 + small <= ROOM.high) return size;
    }
    return 100;
}

export function CoverArt({ cover }: { cover: Cover }) {
    const f = FIELDS[cover.field];
    const tone: Tone = { hit: f.hit, soft: f.soft, ink: cover.field === 'ink' ? '#3a3a41' : '#121214' };
    return (
        <div style={{ position: 'relative', width: 1600, height: 900, overflow: 'hidden', background: f.back, color: f.text, fontFamily: "'Inter Tight', system-ui, sans-serif" }}>
            <svg viewBox="0 0 600 600" style={{ position: 'absolute', right: 64, top: 130, width: 640, height: 640 }}>{SCENES[cover.scene](tone, f.back)}</svg>
            <div style={{ position: 'absolute', left: 84, top: 150, bottom: 76, width: 800, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                <div style={{ fontSize: sizeOf(cover), fontWeight: 700, lineHeight: 0.9, letterSpacing: '-.045em' }}>{cover.big}</div>
                <div style={{ marginTop: 36, fontSize: 72, fontWeight: 600, lineHeight: 1.08, letterSpacing: '-.028em', textWrap: 'balance' }}>{cover.small}</div>
            </div>
            <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: 84, top: 70, width: 64, height: 64 }} fill={f.text}>
                <path d="M3 3h13v4H7v9H3z" /><path d="M21 21H8v-4h9V8h4z" /><path d="M10 10h4v4h-4z" />
            </svg>
        </div>
    );
}
