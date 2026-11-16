const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const html = `<!DOCTYPE html>
<html><body><script>
(async () => {
  try {
    const config = {
      codec: 'avc1.640028',
      width: 1920,
      height: 1080,
      bitrate: 10000000,
      framerate: 30,
      latencyMode: 'realtime',
      avc: { format: 'annexb' },
      hardwareAcceleration: 'prefer-hardware'
    };
    const res = await VideoEncoder.isConfigSupported(config);
    console.log('RESULT_CONFIG:' + JSON.stringify(res));
  } catch (err) {
    console.log('ERROR_CONFIG:' + err.message);
  }
})();
</script></body></html>`;

fs.writeFileSync(path.join(__dirname, 'test-ve.html'), html);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  win.webContents.on('console-message', (e, level, msg) => {
    console.log('LOG:', msg);
    if (msg.includes('RESULT_CONFIG') || msg.includes('ERROR_CONFIG')) {
      app.quit();
    }
  });
  await win.loadFile(path.join(__dirname, 'test-ve.html'));
  setTimeout(() => app.quit(), 4000);
});
