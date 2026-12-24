'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { chooseLook, recallLook } from '@/lib/look';

/** Dark or light, one press. It shows what the press gives, not what is on now. */
export function LookButton({ size = 20, words = false, className }: { size?: number; words?: boolean; className?: string }) {
    const [light, setLight] = useState(false);
    useEffect(() => setLight(recallLook()), []);
    const next = light ? 'Dark' : 'Light';
    return (
        <button
            type="button"
            className={className}
            aria-label={`${next} colours`}
            title={`${next} colours`}
            onClick={() => {
                chooseLook(!light);
                setLight(!light);
            }}
        >
            <Icon name={light ? 'moon' : 'sun'} size={size} />
            {words && next}
        </button>
    );
}
