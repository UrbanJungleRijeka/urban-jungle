// One place that decides how the test tools start Chrome.
//   default        software drawing (SwiftShader): works on any machine, slow, says nothing about speed
//   UJ_GPU=1       the real graphics card: use this on a PC that has one
//   CHROME=<path>  another Chrome or Edge
import fs from 'node:fs'; import path from 'node:path';
const E = process.env, found = [E.CHROME, ...[E.PROGRAMFILES, E['PROGRAMFILES(X86)'], E.LOCALAPPDATA].filter(Boolean).flatMap(d => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')]), '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(f => fs.existsSync(f));
if (!found) throw new Error('No Chrome or Edge found. Set CHROME=<path to the browser>.');
export const CHROME = found, GPU = E.UJ_GPU === '1';
export const DRAW = GPU ? ['--enable-gpu', '--ignore-gpu-blocklist', '--force_high_performance_gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
