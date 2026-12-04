# SankoQuest Desktop

An unofficial desktop companion for Sigma SankoQuest. The live game opens on the left and a collapsible plugin sidebar sits on the right.

## Download

Choose your build from [Releases](https://github.com/dexedrne/sankoquest-desktop/releases) and extract the full archive.
Use **Check for updates** in the sidebar to look for a newer release for your platform. Expand **Release notes** to see what changed. **View release** opens the download page in your browser.

If the game freezes, fails to load, or crashes, **Retry game** appears in the play area, including when the sidebar is collapsed. If a frozen view starts responding on its own, it returns to the play area.

| Platform | Download | Open |
| --- | --- | --- |
| Windows x64 | `win-x64.zip` | `SankoQuest-Desktop.exe` |
| Linux x64 | `linux-x64.tar.gz` | `SankoQuest-Desktop` |
| Mac with Apple silicon | `mac-arm64.zip` | `SankoQuest-Desktop.app` |
| Mac with Intel | `mac-x64.zip` | `SankoQuest-Desktop.app` |

Windows SmartScreen and macOS Gatekeeper may flag these previews. The Windows executable is unsigned. The Mac apps are ad hoc signed and lack notarization.

## Plugins

- **Caves** keeps manual timers for the Oasis snail and Frost Cave enemies. Use **Edit timer** to rename a spawn or set a known interval while it is idle. Leave the interval blank to start in measuring mode. Each observed return updates the estimate from up to five measurements. **Undo reading** restores the previous estimate and measurement history. Turn on desktop respawn alerts to see all due spawns in the sidebar, including after reopening the client. System notifications are sent while the app is running. Linux uses `notify-send` when available.
- **Gear** opens Equipment Stats when you choose **Read equipment**. Expand **Equipped items** and select a name to look it up on the Wiki. You can compare your bonuses against up to five named snapshots.
- **Supplies** opens your bag when you choose **Read inventory**, compares it to up to eight stock targets, and copies a restock list. Abbreviated stacks such as `2K` display a minimum count and an upper bound for the shortfall.
- **Wiki** opens the community SankoQuest Wiki in a separate window while the game stays open. Search for items, monsters, and guides from the sidebar.

Press **Ctrl+Shift+B** to toggle the sidebar and **Ctrl+K** to focus Wiki search. Use **Command** instead of Ctrl on Mac. Both shortcuts work while you're focused on the game.

The sidebar narrows on smaller windows to give the game more room. The plugin tabs and collapse button stay visible while you scroll.

Opening the app again brings your existing game window forward. When you close and reopen the app, it restores your window size and maximized setting.

Use **Save backup** to export a local JSON file with your timers, gear baselines, and stock goals. **Restore backup** can replace those entries on another computer after you confirm. Restored timers begin idle. The backup contains no wallet or account session data.

Plugin data stays in the local desktop app. The live game handles sign-in in a separate sandboxed browser view. The desktop browser does not inherit extensions or sign-in sessions from your regular browser. Sign-in compatibility can vary by provider.

To connect a mobile wallet, choose **Log In**, **Continue with a wallet**, and your wallet. Scan the QR code from your wallet app when prompted.

## Develop

Run `npm ci`, then `npm start`. Run `npm test` for model checks and `npm run test:desktop` for the fixture-driven Electron smoke test. Use a disposable app data directory for the desktop test. On Linux, run Electron through a display server such as Xvfb. To package the app, run `npm run package:win`, `npm run package:linux`, or `npm run package:mac`. The packaging scripts write to `dist/`.

To check WalletConnect against the live game, run `npm run test:wallet -- --user-data-dir=<disposable-directory>` with a fresh app data directory. The check opens the MetaMask QR screen and verifies that the code renders.

To check freeze recovery in a packaged build, run `node tests/packaged-recovery.mjs <path-to-executable>` with Node.js 22 or newer. The check opens the live game login screen in a temporary profile, freezes the game view, and verifies that **Retry game** opens a fresh game page.
