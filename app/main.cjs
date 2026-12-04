'use strict';

const { app, BrowserWindow, Notification, WebContentsView, clipboard, dialog, ipcMain, net, protocol, screen, session, shell } = require('electron');
const { execFile } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync, renameSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { gameOrigin, equipmentScript, inventoryScript, validEquipment } = require('./readers.cjs');
const { LIMIT } = require('./model.js');
const { backupData, readBackup, writeBackup } = require('./backup.cjs');
const { releaseFeed, releasePage, compareTags, newestCompatibleRelease } = require('./updates.cjs');

const panelURL = 'sanko-tools://app/index.html';
const gameURL = gameOrigin + '/';
const wikiURL = 'https://sankoquest.wiki/wiki/Main_Page';
const authOrigins = new Set(['https://auth.privy.io', 'https://accounts.google.com', 'https://accounts.youtube.com']);
const assets = new Set(['/index.html', '/panel.js', '/model.js', '/style.css']);
const untrustedPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false };
const smokeMode = !app.isPackaged && (process.argv.includes('--smoke') || process.argv.includes('--smoke-live'));
let mainWindow;

protocol.registerSchemesAsPrivileged([{ scheme: 'sanko-tools', privileges: { standard: true, secure: true } }]);
app.enableSandbox();

function origin(url) {
  try { return new URL(url).origin; } catch { return ''; }
}

function guardGame(contents) {
  const allowed = new Set([gameOrigin, ...authOrigins]);
  const guardNavigation = event => {
    if (!allowed.has(origin(event.url))) event.preventDefault();
  };
  contents.on('will-navigate', guardNavigation);
  contents.on('will-redirect', event => { if (event.isMainFrame) guardNavigation(event); });
  contents.setWindowOpenHandler(({ url }) => {
    if (url !== 'about:blank' && !allowed.has(origin(url))) return { action: 'deny' };
    return { action: 'allow', overrideBrowserWindowOptions: { webPreferences: untrustedPreferences } };
  });
  contents.on('did-create-window', child => guardGame(child.webContents));
}

function configurePermissions(browserSession) {
  browserSession.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  browserSession.setPermissionCheckHandler(() => false);
}

async function launch() {
  protocol.handle('sanko-tools', request => {
    const url = new URL(request.url);
    if (url.host !== 'app' || !assets.has(url.pathname) || url.search) return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(join(__dirname, url.pathname.slice(1))).href);
  });

  const gameSession = session.fromPartition('persist:sankoquest-game');
  configurePermissions(gameSession);
  configurePermissions(session.defaultSession);
  if (smokeMode && process.argv.includes('--smoke')) require('../tests/desktop.cjs').fixture(gameSession);

  const windowStatePath = join(app.getPath('userData'), 'window-state.json');
  let restoredWindow;
  try { restoredWindow = JSON.parse(readFileSync(windowStatePath, 'utf8')); } catch {}
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;
  const minWidth = 850, minHeight = 550;
  const fit = (value, fallback, minimum, available) => {
    const preferred = Number.isSafeInteger(value) && value >= minimum ? value : fallback;
    return Math.max(minimum, Math.min(preferred, available));
  };
  const win = new BrowserWindow({
    title: 'SankoQuest Desktop', minWidth, minHeight,
    width: fit(restoredWindow?.width, 1400, minWidth, screenWidth),
    height: fit(restoredWindow?.height, 880, minHeight, screenHeight),
    autoHideMenuBar: true, backgroundColor: '#101419',
    webPreferences: { ...untrustedPreferences, preload: join(__dirname, 'preload.cjs') },
  });
  if (restoredWindow?.maximized === true) win.maximize();
  win.on('close', () => {
    const { width, height } = win.getNormalBounds();
    const temporary = windowStatePath + '.tmp';
    try {
      writeFileSync(temporary, JSON.stringify({ width, height, maximized: win.isMaximized() }) + '\n', { mode: 0o600 });
      renameSync(temporary, windowStatePath);
    } catch (error) {
      console.warn('Unable to save window size:', error.message);
    }
  });
  mainWindow = win;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => { if (event.url !== panelURL) event.preventDefault(); });

  const game = new WebContentsView({ webPreferences: { ...untrustedPreferences, session: gameSession } });
  guardGame(game.webContents);
  win.contentView.addChildView(game);
  let gameAvailable = true;
  let gameFrozen = false;
  let gameProbe;
  const publishGameState = () => {
    if (win.isDestroyed()) return;
    const visible = gameAvailable && !gameFrozen;
    game.setVisible(visible);
    if (win.webContents.getURL() === panelURL) win.webContents.send('desktop:game-state', visible);
  };
  const setGameAvailable = available => {
    gameAvailable = available;
    publishGameState();
  };
  const clearGameProbe = () => {
    clearTimeout(gameProbe);
    gameProbe = undefined;
  };
  const gameWatch = setInterval(() => {
    const contents = game.webContents;
    if (gameProbe || !gameAvailable || !win.isVisible() || win.isMinimized() || contents.isLoadingMainFrame()) return;
    const probe = setTimeout(() => {
      gameFrozen = true;
      publishGameState();
    }, 4000);
    gameProbe = probe;
    contents.executeJavaScript('true').then(() => {
      if (gameProbe !== probe) return;
      clearGameProbe();
      if (gameFrozen) {
        gameFrozen = false;
        publishGameState();
      }
    }, () => {
      if (gameProbe === probe) clearGameProbe();
    });
  }, 3000);
  win.webContents.on('did-finish-load', publishGameState);
  game.webContents.on('render-process-gone', () => {
    clearGameProbe();
    gameFrozen = false;
    setGameAvailable(false);
  });
  game.webContents.on('did-fail-load', (_event, code, _description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) {
      clearGameProbe();
      gameFrozen = false;
      setGameAvailable(false);
    }
  });
  const loadGame = async () => {
    clearGameProbe();
    try {
      if (gameFrozen) {
        const stopped = once(game.webContents, 'render-process-gone', { signal: AbortSignal.timeout(10000) });
        game.webContents.forcefullyCrashRenderer();
        await stopped;
      }
      await game.webContents.loadURL(gameURL);
      setGameAvailable(true);
      return true;
    } catch (error) {
      if (error.code !== 'ERR_ABORTED') setGameAvailable(false);
      return false;
    }
  };
  let collapsed = false;
  const resize = () => {
    const [width, height] = win.getContentSize();
    const sidebarWidth = collapsed ? 64 : Math.max(300, Math.min(380, width - 700));
    game.setBounds({ x: 0, y: 0, width: width - sidebarWidth, height });
  };
  win.on('resize', resize);
  resize();

  const mac = process.platform === 'darwin';
  for (const contents of [win.webContents, game.webContents]) {
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.alt || input.isComposing ||
          input.meta !== mac || input.control === mac || win.webContents.getURL() !== panelURL) return;
      const key = input.key.toLowerCase();
      const action = key === 'b' && input.shift ? 'sidebar' : key === 'k' && !input.shift ? 'wiki' : null;
      if (!action) return;
      event.preventDefault();
      if (input.isAutoRepeat) return;
      if (action === 'wiki') win.webContents.focus();
      win.webContents.send('desktop:shortcut', action);
    });
  }

  const internal = (channel, handler) => ipcMain.handle(channel, (event, argument) => {
    if (event.sender !== win.webContents || event.senderFrame?.url !== panelURL) return null;
    return handler(argument);
  });

  internal('desktop:collapse', value => {
    if (typeof value !== 'boolean') return;
    collapsed = value;
    resize();
    if (collapsed && gameAvailable && !gameFrozen && !game.webContents.isDestroyed()) game.webContents.focus();
  });
  let spawnTimeouts = [];
  internal('desktop:spawn-alerts', alerts => {
    const now = Date.now();
    if (!Array.isArray(alerts) || alerts.length > 12 || alerts.some(alert =>
      typeof alert?.name !== 'string' || !alert.name.trim() || alert.name.length > 32 ||
      /[\u0000-\u001f\u007f\u0085\u2028\u2029]/u.test(alert.name) ||
      !Number.isSafeInteger(alert.dueAt) || alert.dueAt > now + LIMIT * 1000)) return false;
    spawnTimeouts.forEach(clearTimeout);
    spawnTimeouts = alerts.filter(({ dueAt }) => dueAt > now).map(({ name, dueAt }) => setTimeout(() => {
      if (win.isDestroyed()) return;
      const panel = win.webContents;
      if (panel.getURL() !== panelURL) return;
      panel.send('desktop:spawn-due', name);
      const title = 'SankoQuest respawn timer';
      const body = 'Check ' + name;
      if (process.platform === 'linux') {
        // Keep a slow or missing desktop notification service out of Electron's main process.
        execFile('notify-send', ['--app-name=SankoQuest Desktop', '--', title, body], { timeout: 3000 }, () => {});
        return;
      }
      try {
        if (Notification.isSupported()) new Notification({ title, body }).show();
      } catch (error) { console.warn('Unable to show a desktop respawn notification:', error.message); }
    }, dueAt - now));
    return true;
  });
  internal('desktop:reload', loadGame);
  internal('desktop:browser', () => shell.openExternal(gameURL));
  let availableUpdate = null;
  internal('desktop:check-update', async () => {
    availableUpdate = null;
    const response = await net.fetch(releaseFeed, {
      headers: { Accept: 'application/vnd.github+json' },
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Could not read releases');
    const newest = newestCompatibleRelease(await response.json(), process.platform, process.arch);
    if (!newest) throw new Error('No compatible release found');
    const current = 'v' + app.getVersion();
    const newer = compareTags(newest.tag, current);
    availableUpdate = newer > 0 ? newest.tag : null;
    return { current, available: availableUpdate, notes: newer >= 0 ? newest.notes : '' };
  });
  internal('desktop:open-update', () => availableUpdate ? shell.openExternal(releasePage + availableUpdate) : false);
  const backupFilter = [{ name: 'SankoQuest backup', extensions: ['json'] }];
  internal('desktop:export-backup', async value => {
    const data = backupData(value);
    if (!data) throw new Error('Invalid plugin data');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Save SankoQuest backup', defaultPath: 'sankoquest-desktop-backup.json', filters: backupFilter,
    });
    if (canceled || !filePath) return false;
    await writeBackup(filePath, data);
    return true;
  });
  internal('desktop:restore-backup', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Open SankoQuest backup', properties: ['openFile'], filters: backupFilter,
    });
    if (canceled || !filePaths[0]) return { status: 'canceled' };
    const data = await readBackup(filePaths[0]);
    if (!data) return { status: 'invalid' };
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning', title: 'Restore SankoQuest backup', message: 'Replace your saved plugin data?',
      detail: 'This backup has ' + data.timers.length + ' timer(s), ' + data.baselines.length + ' gear baseline(s), and ' +
        data.targets.length + ' stock goal(s). Current saved entries will be replaced and running timers will stop.',
      buttons: ['Cancel', 'Replace saved data'], cancelId: 0, defaultId: 0,
    });
    return response === 1 ? { status: 'restored', data } : { status: 'canceled' };
  });
  let wiki;
  internal('desktop:wiki', async (value = '') => {
    if (typeof value !== 'string' || value.length > 100 || /[\u0000-\u001f\u007f]/u.test(value)) return false;
    const query = value.trim();
    const target = query ? new URL('/w/index.php', wikiURL) : new URL(wikiURL);
    if (query) target.search = new URLSearchParams({ title: 'Special:Search', search: query, fulltext: '1' });

    const createWindow = !wiki || wiki.isDestroyed();
    if (createWindow) {
      const wikiSession = session.fromPartition('sankoquest-wiki');
      configurePermissions(wikiSession);
      wiki = new BrowserWindow({
        parent: win, title: 'SankoQuest Wiki', width: 1060, height: 800,
        webPreferences: { ...untrustedPreferences, session: wikiSession },
      });
      const guard = event => {
        if (origin(event.url) !== origin(wikiURL)) event.preventDefault();
      };
      wiki.webContents.on('will-navigate', guard);
      wiki.webContents.on('will-redirect', event => { if (event.isMainFrame) guard(event); });
      wiki.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    } else {
      wiki.focus();
      if (!query) return true;
    }
    const window = wiki;
    try {
      await window.loadURL(target.href);
      return true;
    } catch {
      if (createWindow && !window.isDestroyed()) window.close();
      return false;
    }
  });
  internal('desktop:copy-restock', async items => {
    if (!Array.isArray(items) || items.length < 1 || items.length > 8 || items.some(item =>
      typeof item?.name !== 'string' || !item.name.trim() || item.name.length > 60 ||
      /[\u0000-\u001f\u007f\u0085\u2028\u2029]/u.test(item.name) || typeof item.minimum !== 'boolean' ||
      !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100000)) return false;
    await clipboard.writeText(items.map(({ name, quantity, minimum }) =>
      (minimum ? 'Up to ' : '') + quantity.toLocaleString() + ' × ' + name).join('\n'));
    return true;
  });
  internal('desktop:equipment', async () => {
    const { stats, items } = await read(equipmentScript()) ?? {};
    if (!validEquipment(stats)) return null;
    const names = Array.isArray(items) && items.length <= 16 ? items.map(name =>
      typeof name === 'string' && name.trim() && name.length <= 100 &&
      !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(name) ? name : null) : null;
    return { stats, items: names };
  });
  internal('desktop:supplies', async names => {
    if (!Array.isArray(names) || names.length < 1 || names.length > 8 ||
        names.some(name => typeof name !== 'string' || !name.trim() || name.length > 60) ||
        new Set(names.map(name => name.toLowerCase())).size !== names.length) return null;
    const data = await read(inventoryScript(names));
    return Array.isArray(data) && data.length === names.length && data.every((item, index) =>
      item?.name === names[index] && Number.isSafeInteger(item.count) && item.count >= 0 && typeof item.minimum === 'boolean')
      ? data : null;
  });

  async function read(source) {
    const contents = game.webContents;
    if (!gameAvailable || gameFrozen || origin(contents.getURL()) !== gameOrigin) return null;
    let timeout;
    try {
      const result = await Promise.race([
        contents.executeJavaScriptInIsolatedWorld(1001, [{ code: source }]),
        new Promise(resolve => { timeout = setTimeout(() => resolve(null), 2000); }),
      ]);
      return origin(contents.getURL()) === gameOrigin ? result : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  win.on('closed', () => {
    mainWindow = null;
    clearInterval(gameWatch);
    clearGameProbe();
    spawnTimeouts.forEach(clearTimeout);
    if (!game.webContents.isDestroyed()) game.webContents.close();
  });
  const panelReady = win.loadURL(panelURL);
  const gameReady = loadGame();
  if (smokeMode) {
    const live = process.argv.includes('--smoke-live');
    const deadline = setTimeout(() => {
      console.error(live ? 'Live wallet smoke test timed out.' : 'Desktop smoke test timed out.');
      app.exit(1);
    }, live ? 90000 : 45000);
    try {
      await Promise.all([panelReady, gameReady]);
      await require('../tests/desktop.cjs').run({ win, game, live });
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    } finally {
      clearTimeout(deadline);
    }
  } else {
    await panelReady;
  }
}
function revealMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', revealMainWindow);
  app.on('activate', revealMainWindow);
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(launch).catch(error => { console.error(error); app.exit(1); });
} else {
  app.quit();
}
