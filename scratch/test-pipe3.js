const { spawn } = require('child_process');
const ffmpegStatic = require('ffmpeg-static');

console.log('Testing FFmpeg with pipe:3 on Windows...');
const proc = spawn(ffmpegStatic, [
  '-f', 'h264', '-i', 'pipe:0',
  '-f', 'webm', '-i', 'pipe:3',
  '-c', 'copy',
  '-f', 'flv', 'pipe:1'
], {
  stdio: ['pipe', 'pipe', 'pipe', 'pipe']
});

proc.stderr.on('data', (d) => {
  console.log('FFmpeg stderr:', d.toString());
});

proc.on('close', (code) => {
  console.log('FFmpeg exited with code:', code);
});

setTimeout(() => {
  proc.kill();
}, 2000);
