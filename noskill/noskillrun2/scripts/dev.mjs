// Starts the backend API (port 4000) and the Expo web app (port 8081) together. Ctrl+C stops both.
import { spawn } from 'node:child_process';

const procs = [
  spawn('npm', ['--prefix', 'server', 'start'], { stdio: 'inherit', shell: process.platform === 'win32' }),
  spawn('npm', ['--prefix', 'app', 'run', 'web'], { stdio: 'inherit', shell: process.platform === 'win32' }),
];
const stop = () => procs.forEach((p) => p.kill('SIGINT'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
procs.forEach((p) => p.on('exit', (code) => { if (code) { console.error(`A process exited with code ${code}; stopping.`); stop(); process.exitCode = code; } }));
