'use strict';

/**
 * The Microsoft Store build: npm run build:store. The same app as the installer, packed as an MSIX (AppX) package for
 * Partner Center. The Store signs it on upload, which is what ends the SmartScreen warnings the unsigned installer gets.
 * The installer's own build (npm run dist, "build" in package.json) is untouched: this file starts from it and changes
 * only the target and the package details.
 *
 * The package's identity comes from store/identity.json, the one file to fill in from Partner Center (store/STORE.md).
 * While it still holds placeholders, the package goes to out/store-test: good for checking that it builds, not for
 * uploading. Filled in, it goes to out/store.
 */

const base = require('../package.json').build;
const identity = require('./identity.json');

const placeholder = /PLACEHOLDER/i.test(identity.identityName) || /^CN=0{8}-0{4}-0{4}-0{4}-0{12}$/.test(identity.publisher);

module.exports = {
    ...base,
    directories: { ...base.directories, output: placeholder ? 'out/store-test' : 'out/store' },
    // electron-builder leaves out only its own output folder, which here is out/store-test: without these, the installers
    // already in out/ (600 MB) were packed into the app. The Store copy needs no test harness, Store papers or the
    // developers' notes either.
    win: { ...base.win, target: [{ target: 'appx', arch: ['x64'] }], files: [...(base.win.files || []), '!out{,/**/*}', '!store{,/**/*}', '!test{,/**/*}', '!{ARCHITECTURE,HANDOFF,README}.md'] },
    // What Windows shows under the app's name (Settings > Apps, the Start menu tile's details): what Fyx is on its own,
    // since a Store customer may never use FreeAgentCoder. Only the Store package's copy of package.json carries it.
    extraMetadata: { description: 'A desktop assistant for Windows: ask by typing or talking, keep reminders and to-dos, and see your day on a desktop widget and an island at the top of the screen.' },
    appx: {
        identityName: identity.identityName,
        publisher: identity.publisher,
        publisherDisplayName: identity.publisherDisplayName,
        applicationId: 'Fyx',
        displayName: 'Fyx',
        // White, the icon's own tile (build/icon.svg): the larger tiles and the splash screen are the orange F on it.
        backgroundColor: '#FFFFFF',
        languages: ['en-US'],
        // Only what Fyx really uses: a desktop app (runFullTrust), the internet for answers, voice to text and weather,
        // and the microphone, which listens only when the person presses the mic or turns on "Hey Fyx".
        capabilities: ['runFullTrust', 'internetClient', 'microphone'],
        // Its own startup task (id FyxStartup, off until Fyx's setting turns it on) rather than electron-builder's,
        // whose task id is fixed to someone else's name and starts already on.
        addAutoLaunchExtension: false,
        customExtensionsPath: 'store/appx-extensions.xml',
        // Windows 10 1809 and later (the StartupTask API for desktop apps, and what Electron 45 runs on).
        minVersion: '10.0.17763.0',
        maxVersionTested: '10.0.26100.0',
        artifactName: 'Fyx-${version}-store.${ext}',
        // The Store updates it; electron-updater has nothing to do here (lib/update.js does nothing in a Store copy).
        electronUpdaterAware: false,
    },
};
