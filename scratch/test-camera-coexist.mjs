import { spawn } from 'node:child_process';
import path from 'node:path';

const electronPath = (await import('electron')).default;

console.log('Iniciando Electron con cámara abierta...');
const proc = spawn(electronPath, ['scratch/cam-main.js'], {
  cwd: process.cwd(),
  stdio: ['ignore', 'pipe', 'inherit']
});

proc.stdout.on('data', (d) => {
  const str = d.toString();
  if (str.includes('CHROMIUM_CAMERA_OPENED')) {
    console.log('>>> CHROMIUM TIENE LA CÁMARA ABIERTA. Probando GStreamer...');
    
    // Probar primero mfvideosrc
    const gstMF = spawn('C:\\Users\\apere\\AppData\\Local\\Programs\\gstreamer\\1.0\\msvc_x86_64\\bin\\gst-launch-1.0.exe', [
      'mfvideosrc', 'device-index=0', '!', 'fakesink', 'num-buffers=15'
    ], { stdio: 'pipe' });
    let mfErr = '';
    gstMF.stderr.on('data', c => mfErr += c);
    gstMF.on('close', (codeMF) => {
      console.log('GStreamer mfvideosrc code:', codeMF);
      if (codeMF !== 0) console.log('mfvideosrc error:', mfErr.split('\n').filter(l => l.includes('ERROR')).join(' | '));

      // Probar dshowvideosrc
      const gstDShow = spawn('C:\\Users\\apere\\AppData\\Local\\Programs\\gstreamer\\1.0\\msvc_x86_64\\bin\\gst-launch-1.0.exe', [
        'dshowvideosrc', '!', 'fakesink', 'num-buffers=15'
      ], { stdio: 'pipe' });
      let dsErr = '';
      gstDShow.stderr.on('data', c => dsErr += c);
      gstDShow.on('close', (codeDS) => {
        console.log('GStreamer dshowvideosrc code:', codeDS);
        if (codeDS !== 0) console.log('dshowvideosrc error:', dsErr.split('\n').filter(l => l.includes('ERROR')).join(' | '));
        proc.kill();
        process.exit(0);
      });
    });
  }
});

setTimeout(() => {
  console.log('Timeout general');
  proc.kill();
  process.exit(1);
}, 10000);
