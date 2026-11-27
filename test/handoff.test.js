import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HandoffStore, formatHandoff } from '../src/index.js';

const input = {
  project: 'sample',
  agent: 'Claude Code',
  goal: 'Finish sign-in',
  summary: 'Form is complete; callback remains.',
  decisions: ['Use the existing session helper'],
  nextSteps: ['Wire up callback'],
  openQuestions: ['Where should expired sessions redirect?'],
  artifacts: [{ uri: 'src/auth/session.ts', note: 'Existing session helper' }],
};

test('publishes checkpoints and reads the latest and full history', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-handoff-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new HandoffStore(directory);
  assert.equal(await store.latest('sample'), null);
  assert.deepEqual(await store.history('sample'), []);

  const first = await store.publish(input);
  const second = await store.publish({ ...input, agent: 'GPT', summary: 'Callback is complete.' });
  assert.equal(first.schemaVersion, 1);
  assert.notEqual(first.id, second.id);
  assert.deepEqual(await store.latest('sample'), second);
  assert.deepEqual(new Set((await store.history('sample')).map(({ id }) => id)), new Set([first.id, second.id]));
  assert.match(formatHandoff(second), /Callback is complete/);
  assert.match(formatHandoff(second), /src\/auth\/session\.ts/);
  const pointer = JSON.parse(await readFile(join(directory, 'sample', 'latest.json'), 'utf8'));
  assert.match(pointer.filename, /\.json$/);
});

test('rejects malformed input and unsafe project IDs', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-handoff-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new HandoffStore(directory);
  await assert.rejects(store.publish({ ...input, project: '../escape' }), /project must be a simple ID/);
  await assert.rejects(store.publish({ ...input, summary: '' }), /summary must be a nonempty string/);
  await assert.rejects(store.publish({ ...input, artifacts: [{ uri: 'x' }] }), /artifacts\[0\]\.note/);
  assert.throws(() => formatHandoff({ ...input, schemaVersion: 2 }), /version 1/);
});
