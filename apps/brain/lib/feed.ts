import { canonical } from '@/lib/site';

/** The guides as a feed (app/feed.xml), and the free public hub that passes its news on to whoever follows it. */
export const FEED = canonical('/feed.xml');
export const FEED_HUB = 'https://pubsubhubbub.appspot.com/';
