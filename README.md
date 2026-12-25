# SankoQuest Desktop

An unofficial desktop companion for [Sigma SankoQuest](https://sigma.sankoquest.com/), the fantasy MMORPG from Sanko GameCorp. The live game runs on the left, and a sidebar on the right has cave timers, gear comparison, a supplies list and a wiki search. For Windows, Mac and Linux.

## Download

Get the newest archive for your computer from [Releases](https://github.com/dexedrne/sankoquest-desktop/releases), extract all of it and open the app. The builds are still previews.

| Computer | Archive ends in | Open |
| --- | --- | --- |
| Windows x64 | `win-x64.zip` | `SankoQuest-Desktop.exe` |
| Mac with Apple silicon | `mac-arm64.zip` | `SankoQuest-Desktop.app` |
| Mac with Intel | `mac-x64.zip` | `SankoQuest-Desktop.app` |
| Linux x64 | `linux-x64.tar.gz` | `SankoQuest-Desktop` |

Windows SmartScreen and macOS Gatekeeper may warn you: the Windows app is unsigned, and the Mac apps are ad hoc signed but not notarized. Each release lists SHA-256 checksums.

## Log in

Log in inside the game view. The app does not use the extensions or sign-ins of your normal browser. For a mobile wallet choose **Log In**, **Continue with a wallet** and your wallet, then scan the QR code with your wallet app. Some sign-in providers may not work.

## Sidebar

- **Caves**: timers you start by hand for the Oasis snail and the Frost Cave enemies. They estimate the respawn from up to five readings and can alert you.
- **Gear**: reads your equipment bonuses, compares them with up to five saved sets and looks up items on the wiki.
- **Supplies**: compares your bag with up to eight stock goals and copies a restock list.
- **Wiki**: opens the community SankoQuest Wiki in its own window.

**Ctrl+Shift+B** hides or shows the sidebar and **Ctrl+K** jumps to the wiki search. On a Mac use **Command**. If the game freezes, crashes or won't load, press **Retry game**. **Check for updates** shows newer releases, you download them yourself.

Your timers, gear sets and stock goals stay on your computer. **Save backup** writes them to a file you can restore on another one. It holds no wallet or account data.

[How each part works](docs/plugins.md) · [Build and test it yourself](docs/development.md)
