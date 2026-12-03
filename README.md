# SankoQuest Desktop

An unofficial Windows companion for Sigma SankoQuest. The live game opens on the left and a collapsible plugin sidebar sits on the right.

## Install on Windows

Download the Windows x64 ZIP from [Releases](https://github.com/dexedrne/sankoquest-desktop/releases), extract the entire ZIP, then run `SankoQuest-Desktop.exe` from the extracted folder. This preview is unsigned, so Windows may show a SmartScreen prompt.

## Plugins

- **Caves** keeps manual timers for the Oasis snail and Frost Cave enemies. Mark a spawn down and back to build a countdown estimate from your last five measurements.
- **Gear** reads the open Equipment Stats dialog and compares it against up to five named snapshots.
- **Supplies** reads the open inventory and compares it to up to eight stock targets. Abbreviated stacks such as `2K` display a minimum count and an upper bound for the shortfall.

Plugin data stays in the local desktop app. The live game handles sign-in in a separate sandboxed browser view. The desktop browser does not inherit extensions or sign-in sessions from your regular browser. Sign-in compatibility can vary by provider.

## Develop

Run `npm ci`, then `npm start`. Run `npm test` for model checks and `npm run test:desktop` for the fixture-driven Electron smoke test. Use a disposable app data directory for the desktop test. On Linux, run Electron through a display server such as Xvfb. Run `npm run package:win` to create the portable app folder.
