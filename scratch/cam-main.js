const { app, BrowserWindow, session } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('use-fake-ui-for-media-stream');

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    callback(true);
  });
  const win = new BrowserWindow({ width: 400, height: 300, show: true });
  win.loadFile(path.join(__dirname, 'cam-test.html'));
  win.webContents.on('console-message', (e, level, msg) => {
    process.stdout.write('BROWSER: ' + msg + '\n');
  });
});
