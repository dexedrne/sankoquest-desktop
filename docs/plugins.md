# How the plugins work

## Caves

- The timers are manual. Press **Mark down** when an enemy dies and **Mark back** when it returns. Each return updates the estimate from up to five measurements.
- **Edit timer** renames a spawn or, while it is idle, sets a known interval. Leave the interval blank to start in measuring mode.
- **Undo reading** brings back the previous estimate and measurements.
- Turn on **Desktop respawn alerts** to see every due spawn in the sidebar, also after you reopen the app. System notifications only come while the app is running. Linux uses `notify-send` when it is available.

## Gear

- **Read equipment** opens Equipment Stats in the game and reads your bonuses. You can save up to five named baselines and compare against one.
- Open **Equipped items** and choose a name to look it up on the wiki.

## Supplies

- Set up to eight targets with exact item names, then press **Read inventory**. It opens your bag and compares it with the targets.
- **Copy restock list** copies what is missing. The game shortens big stacks such as `2K`, so for those the count is a minimum and the shortfall is the most you could need.

## Wiki

The community SankoQuest Wiki opens in a separate window while the game stays open. You can search it for items, monsters and guides from the sidebar.

## Window, game and updates

- Both shortcuts also work while the game has the focus. The sidebar gets narrower in small windows, and the plugin tabs and the collapse button stay visible while you scroll.
- Opening the app a second time brings the open window forward. The app remembers its window size and whether it was maximized.
- When the game freezes, crashes or fails to load, **Retry game** appears in the play area, even with the sidebar collapsed. A frozen game that starts to respond again comes back by itself.
- **Check for updates** looks for a newer release for your platform. **Release notes** shows what changed and **View release** opens the download page in your browser.

## Your data

- Plugin data stays in the app on your computer. The game handles sign-in in a separate sandboxed browser view.
- **Save backup** exports a JSON file with your timers, gear baselines and stock goals, without wallet or account session data. **Restore backup** replaces the saved entries after you confirm. Restored timers start idle.
