'use strict';

const { app, BrowserWindow, WebContentsView, ipcMain, net, protocol, session, shell } = require('electron');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { gameOrigin, equipmentScript, inventoryScript, validEquipment } = require('./readers.cjs');

const panelURL = 'sanko-tools://app/index.html';
const gameURL = gameOrigin + '/';
const authOrigins = new Set(['https://auth.privy.io', 'https://accounts.google.com', 'https://accounts.youtube.com']);
const assets = new Set(['/index.html', '/panel.js', '/model.js', '/style.css']);
const untrustedPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false };
const smokeMode = !app.isPackaged && (process.argv.includes('--smoke') || process.argv.includes('--smoke-live'));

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

  const win = new BrowserWindow({
    title: 'SankoQuest Desktop', width: 1400, height: 880, minWidth: 850, minHeight: 550,
    autoHideMenuBar: true, backgroundColor: '#101419',
    webPreferences: { ...untrustedPreferences, preload: join(__dirname, 'preload.cjs') },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => { if (event.url !== panelURL) event.preventDefault(); });

  const game = new WebContentsView({ webPreferences: { ...untrustedPreferences, session: gameSession } });
  guardGame(game.webContents);
  win.contentView.addChildView(game);
  let collapsed = false;
  const resize = () => {
    const [width, height] = win.getContentSize();
    const sidebarWidth = collapsed ? 64 : 380;
    game.setBounds({ x: 0, y: 0, width: width - sidebarWidth, height });
  };
  win.on('resize', resize);
  resize();

  const internal = (channel, handler) => ipcMain.handle(channel, (event, argument) => {
    if (event.sender !== win.webContents || event.senderFrame?.url !== panelURL) return null;
    return handler(argument);
  });

  internal('desktop:collapse', value => {
    if (typeof value !== 'boolean') return;
    collapsed = value;
    resize();
  });
  internal('desktop:reload', () => game.webContents.loadURL(gameURL).then(() => true, () => false));
  internal('desktop:browser', () => shell.openExternal(gameURL));
  internal('desktop:equipment', async () => {
    const value = await read(equipmentScript());
    return validEquipment(value) ? value : null;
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
    if (origin(contents.getURL()) !== gameOrigin) return null;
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
    if (!game.webContents.isDestroyed()) game.webContents.close();
  });
  const panelReady = win.loadURL(panelURL);
  const gameReady = game.webContents.loadURL(gameURL).catch(() => false);
  if (smokeMode) {
    try {
      await Promise.all([panelReady, gameReady]);
      await require('../tests/desktop.cjs').run({ win, game, live: process.argv.includes('--smoke-live') });
      app.exit(0);
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  } else {
    await panelReady;
    if (await gameReady === false && !win.isDestroyed()) {
      await win.webContents.executeJavaScript("document.getElementById('app-status').textContent = 'The game could not be reached. Try Reload game or Open in browser.'");
    }
  }
}
app.whenReady().then(launch).catch(error => { console.error(error); app.exit(1); });
app.on('window-all-closed', () => app.quit());
