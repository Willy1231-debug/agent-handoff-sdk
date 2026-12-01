import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { HandoffStore } from '../src/index.js';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const example = fileURLToPath(new URL('../examples/checkpoint.json', import.meta.url));

test('CLI rejects a missing directory without reading or writing a different store', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'handoff-cli-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const args of [
    ['publish', example, '--dir', '--dir'],
    ['history', 'example-app', '--dir', ''],
    ['latest', 'example-app', '--dir', '--json'],
    ['start', 'codex', '--dir', '', '--binary', 'unused'],
  ]) {
    await assert.rejects(run(process.execPath, [cli, ...args], { cwd }), (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, /--dir/);
      return true;
    });
  }
  assert.deepEqual(await readdir(cwd), []);
  const dir = './store with spaces';
  const saved = await run(process.execPath, [cli, 'publish', example, '--dir', dir], { cwd });
  const latest = await run(process.execPath, [cli, 'latest', 'example-app', '--json', '--dir', dir], { cwd });
  assert.equal(JSON.parse(latest.stdout).id, saved.stdout.trim());
});

test('CLI reads long history with a limited number of open files', {
  skip: process.platform === 'win32' && 'requires POSIX file descriptor limits',
}, async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'handoff-history-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const store = new HandoffStore(cwd);
  for (let i = 0; i < 180; i++) {
    await store.publish({ project: 'demo', agent: 'test', goal: 'Verify history', summary: String(i) });
  }
  const { stdout } = await run('/bin/sh', [
    '-c', 'ulimit -n 96 && ulimit -Hn 96 && exec "$@"', 'test',
    process.execPath, cli, 'history', 'demo', '--dir', cwd,
  ]);
  const history = JSON.parse(stdout);
  assert.equal(history.length, 180);
  assert.equal(new Set(history.map(item => item.id)).size, 180);
});
