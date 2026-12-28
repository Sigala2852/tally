import test from 'node:test';
import { execFileSync } from 'node:child_process';
test('sw.js matches the current files (run npm run build)', () => { execFileSync('node', ['tools/build-sw.mjs', '--check']); });
