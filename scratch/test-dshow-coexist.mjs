import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const electronPath = (await import('electron')).default;

console.log('Iniciando Electron con getUserMedia...');
const proc = spawn(electronPath, ['scratch/cam-main.js'], {
  cwd: process.cwd(),
  stdio: ['ignore', 'pipe', 'pipe']
});

proc.stdout.on('data', (d) => {
  const str = d.toString();
  console.log('stdout:', str.trim());
  if (str.includes('CHROMIUM_CAMERA_OPENED')) {
    console.log('>>> Chromium TIENE LA CÁMARA ABIERTA. Probando GStreamer dshowvideosrc en paralelo...');
    const gst = spawn('C:\\Users\\apere\\AppData\\Local\\Programs\\gstreamer\\1.0\\msvc_x86_64\\bin\\gst-launch-1.0.exe', [
      'dshowvideosrc', '!',
      'fakesink', 'num-buffers=30'
    ], { stdio: 'pipe' });

    let gstOutput = '';
    gst.stdout.on('data', (c) => { gstOutput += c.toString(); });
    gst.stderr.on('data', (c) => { gstOutput += c.toString(); });

    gst.on('close', (code) => {
      console.log(`>>> GStreamer dshowvideosrc terminó con código ${code}`);
      console.log('Salida GStreamer:', gstOutput);
      proc.kill();
      process.exit(code === 0 ? 0 : 1);
    });
  }
});

proc.stderr.on('data', (d) => console.log('stderr:', d.toString().trim()));

setTimeout(() => {
  console.log('Timeout alcanzado');
  proc.kill();
  process.exit(1);
}, 15000);
