declare const __FYX_BETA__: boolean | undefined;

/**
 * Whether the Fyx beta shows in this build: the header orb, its card, Try it beside VS Code and the offers. Off for
 * 0.6.9, a fix release (the owner, 14 Nov: "postpone the Fyx beta button to 7.0"); on in every build from 0.7.0
 * (esbuild.js), FYX_BETA=0 at build time turns it off. Unbuilt (tests), it is off.
 * The "Coming soon" note on the home screen, as 0.6.8 had it, stays either way.
 */
export const FYX_BETA = typeof __FYX_BETA__ === 'boolean' ? __FYX_BETA__ : false;
