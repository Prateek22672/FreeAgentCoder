import { createServer, type Server } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listeners, netstatListening, ownersFromConnections } from '../src/node/servers';

// netstat -ano on a usual Windows: listeners with their processes.
const USUAL = [
    '  Proto  Local Address          Foreign Address        State           PID',
    '  TCP    0.0.0.0:135            0.0.0.0:0              LISTENING       1124',
    '  TCP    0.0.0.0:445            0.0.0.0:0              LISTENING       4',
    '  TCP    127.0.0.1:4000         0.0.0.0:0              LISTENING       26820',
    '  TCP    [::1]:5173             [::]:0                 LISTENING       1888',
    '  TCP    0.0.0.0:49664          0.0.0.0:0              LISTENING       1012',
].join('\r\n');

// The same app on the Windows 11 preview build (26300): no listener shown with its process, connections are.
const HIDDEN = [
    '  TCP    127.0.0.1:50217        127.0.0.1:0            LISTENING       0',
    '  TCP    127.0.0.1:61151        127.0.0.1:0            LISTENING       0',
    '  TCP    [::1]:5173             [::1]:49343            ESTABLISHED     1888',
    '  TCP    [::1]:49343            [::1]:5173             ESTABLISHED     28780',
    '  TCP    [::1]:5173             [::1]:61001            ESTABLISHED     1888',
    '  TCP    [::1]:61001            [::1]:5173             ESTABLISHED     13208',
    '  TCP    127.0.0.1:4000         127.0.0.1:61002        ESTABLISHED     26820',
    '  TCP    127.0.0.1:61002        127.0.0.1:4000         ESTABLISHED     13208',
].join('\r\n');

describe('reading netstat', () => {
    it('takes the listeners in the dev range with their processes, and knows the list is real', () => {
        const { found, shown } = netstatListening(USUAL);
        expect(shown).toBe(true);
        expect([...found]).toEqual([
            [4000, 26820],
            [5173, 1888],
        ]);
    });

    it('knows when no listener is shown with its process, as on the preview build', () => {
        const { found, shown } = netstatListening(HIDDEN);
        expect(shown).toBe(false);
        expect(found.size).toBe(0);
    });

    it('names the server at the other end of each connection we hold, not the browser holding another', () => {
        const owners = ownersFromConnections(HIDDEN, [
            { port: 5173, localPort: 61001 },
            { port: 4000, localPort: 61002 },
        ]);
        expect([...owners]).toEqual([
            [5173, 1888],
            [4000, 26820],
        ]);
    });
});

describe('a server listening on this computer, found for real', () => {
    let server: Server;
    let port = 0;
    beforeAll(async () => {
        server = createServer(() => undefined);
        // 5175 is one of the dev ports tried when the listener list is hidden; any free port is fine when it is not.
        await new Promise<void>((resolve, reject) => {
            server.once('error', reject);
            server.listen(5175, '127.0.0.1', () => resolve());
        }).catch(
            () =>
                new Promise<void>((resolve) => {
                    server = createServer(() => undefined);
                    server.listen(0, '127.0.0.1', () => resolve());
                }),
        );
        port = (server.address() as { port: number }).port;
    });
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

    it.skipIf(process.platform !== 'win32')('is in the list with this process, whether or not the system lists listeners', async () => {
        const found = (await listeners([port])).find((l) => l.port === port);
        expect(found?.pid).toBe(process.pid);
    }, 30_000);
});
