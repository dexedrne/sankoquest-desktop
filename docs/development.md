# Build and test

You need Node.js 22.12 or newer.

```sh
git clone https://github.com/dexedrne/sankoquest-desktop.git
cd sankoquest-desktop
npm ci
npm start
```

Electron downloads itself the first time you start the app.

| Command | What it does |
| --- | --- |
| `npm test` | checks the timer, gear and supplies logic |
| `npm run test:desktop -- --user-data-dir=<empty folder>` | runs the app against a made-up game page |
| `npm run test:wallet -- --user-data-dir=<empty folder>` | opens the live game's MetaMask QR screen and checks that the code shows |
| `node tests/packaged-recovery.mjs <path to the packaged app>` | freezes the live game's login screen and checks that **Retry game** opens a fresh page |
| `npm run package:win`, `package:linux`, `package:mac` | writes the app to `dist/` |
| `npm run archive:linux` | packs the Linux build as the release's `.tar.gz`, without your account name in it |

Use a new empty folder for the desktop and wallet checks, so they never touch your own app data. On Linux they need a display, for example Xvfb.

The **Package macOS previews** workflow on GitHub builds, ad hoc signs and zips both Mac apps.
