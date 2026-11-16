const path = require('path');
const fs = require('fs');
const { createProgramCore } = require('../electron/program-core.js');
const ffmpegStatic = require('ffmpeg-static');

console.log('Testing programCore recording directly...');

const testDir = path.join(__dirname, 'test-core');
if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

const sessionEncoder = {
  getEncoder: async () => 'libx264',
  noteEncoderFailure: () => {}
};

const core = createProgramCore({
  ffmpegPath: ffmpegStatic,
  sessionEncoder,
  sessionsDir: path.join(testDir, 'sessions'),
  selfTestDir: path.join(testDir, 'selftest'),
  onRecordingStderr: (t) => {},
  onRecordingFailed: (m) => console.log('REC FAILED:', m)
});

(async () => {
  const partialPath = path.join(testDir, 'test_output.partial.mp4');
  console.log('Attaching recording...');
  const attach = await core.attachRecording({ partialPath });
  console.log('Attach result:', attach);

  console.log('Generating sample WebM chunks from ffmpeg...');
  const { spawn } = require('child_process');
  const gen = spawn(ffmpegStatic, [
    '-f', 'lavfi', '-i', 'testsrc=duration=5:size=1280x720:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:duration=5',
    '-c:v', 'libvpx', '-b:v', '1M',
    '-c:a', 'libopus', '-b:a', '128k',
    '-f', 'webm', 'pipe:1'
  ]);

  gen.stdout.on('data', (chunk) => {
    core.writeWebmChunk(chunk);
  });

  gen.on('close', async (code) => {
    console.log('Generator finished, stopping recording...');
    await new Promise((r) => setTimeout(r, 1000));
    const stop = await core.stopRecording();
    console.log('Stop result:', stop);
    if (fs.existsSync(partialPath)) {
      const stats = fs.statSync(partialPath);
      console.log('Recorded file exists! Size:', stats.size);
    } else {
      console.log('File does not exist at partialPath');
    }
    process.exit(0);
  });
})();
