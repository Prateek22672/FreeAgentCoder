# Fyx on the Microsoft Store

The Store build is the same Fyx as the installer, packed as an MSIX/AppX package. The Store signs it when you upload it,
and that is what ends the SmartScreen warnings people get with the unsigned installer. The installer's own build
(`npm run dist`) is unchanged.

## 1. The three values to fill in: `store/identity.json`

This is the only file with placeholders. Every value comes from **Partner Center → Apps and games → Fyx → Product
management → Product identity**. That page shows them once the app name is reserved.

| Key in `identity.json` | Partner Center label | Looks like |
| --- | --- | --- |
| `identityName` | **Package/Identity/Name** | `12345Codeloft.Fyx` |
| `publisher` | **Package/Identity/Publisher** | `CN=1A2B3C4D-....` (the whole `CN=` string) |
| `publisherDisplayName` | **Package/Properties/PublisherDisplayName** | `Codeloft`, exactly as your developer account shows it |

Copy each value exactly as Partner Center shows it. A package whose identity doesn't match is refused on upload.

The app's name in the package is `Fyx` (`displayName` in `store/electron-builder.store.js`). It must be a name you
reserved in Partner Center. If "Fyx" is taken and you reserve something else, change `displayName` there too.

## 2. Build

```
npm run store:tiles   # only if build/icon.png changes: remakes the tiles in build/appx from it
npm run build:store   # the package
```

- While `identity.json` still holds the placeholders, the package goes to `out/store-test/`. It's a check that it builds,
  not something to upload.
- Once the identity is filled in, it goes to `out/store/Fyx-<version>-store.appx`. Upload that file under
  **Submission → Packages**.
- Don't sign it: the Store signs it. electron-builder notes "AppX is not signed, Windows Store only build", which is
  expected.
- Every upload needs a higher version than the last. The package's version is `package.json`'s with `.0` on the end
  (0.8.67 becomes 0.8.67.0).

### Tools

Nothing extra to install. electron-builder brings its own `makeappx.exe` and `makepri.exe` (its `winCodeSign-2.6.0`
download, kept in `%LOCALAPPDATA%\electron-builder\Cache`). If that cache is ever cleared, it downloads again on the next
build.

Before uploading, it's worth running the **Windows App Certification Kit** on the package. The kit comes with the Windows
SDK: https://developer.microsoft.com/windows/downloads/windows-sdk/ (choose "Windows App Certification Kit" in the
installer).

Installing the package on this PC to try it needs a test certificate whose subject equals `publisher`, plus Developer
Mode. None of that is needed to upload.

## 3. What a Store copy does differently

Everything switches on `process.windowsStore`, which is true only inside the package.

- **No self-update.** `lib/update.js` does nothing, Settings says "The Microsoft Store keeps it up to date", and nothing
  downloads or starts an installer. The pill's "Get Fyx for desktop" is off too (Store policy 10.2). Voice models are
  data, not code: they still download, with their size shown first, progress and a working Cancel (policy 10.1.2.10).
- **Starting with Windows.** `app.setLoginItemSettings` does nothing inside a package. The package declares a startup task
  (`store/appx-extensions.xml`, id `FyxStartup`, off at install). Fyx's first start turns it on when "Start with my
  computer" is on, which is the default, the same as the installer's copy. After that Windows has the last word: Fyx
  reads the state back through `lib/startupTask.js`. If the person turned it off in Windows, or Fyx can't read it,
  Settings and the tray say "Turn this on or off in Settings > Apps > Startup" and open that page instead of showing a
  switch.
- **FreeAgentCoder starting Fyx.** A Store copy can't be started from its own folder. Fyx writes `store: true` and its
  `appId` to `~/.freeagentcoder/fyx-usage.json`. For "start Fyx with VS Code" to work with a Store copy, the extension
  needs to start it with `explorer.exe shell:AppsFolder\<appId>`; that's not built yet.

## 4. Partner Center, beyond the package

- **Privacy policy URL:** https://brain-rho-roan.vercel.app/privacy
- **runFullTrust** is a restricted capability, so Partner Center asks why. Suggested answer: "Fyx is a desktop (Electron)
  app. It needs full trust for its desktop widget, its global keyboard shortcut, its tray icon, and Windows' own speech
  recognizer for the optional 'Hey Fyx' wake word."
- **Microphone:** used only when the person presses the mic, or after they turn on "Hey Fyx" in Settings (off by default).
- **Report this answer:** every AI answer has a quiet "Report". Reports go to `/api/fyx/report` on the site and are listed
  on the admin Testing page. That endpoint has to be deployed before the button works live.
- The store listing text, keywords, screenshot list, age-rating answers and the notes for certification are in
  `store/listing.md`.
