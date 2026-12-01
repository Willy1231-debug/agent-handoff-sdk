import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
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
  // Checkpoints can share a millisecond; compare the latest result to the on-disk order.
  const second = await store.publish({ ...input, agent: 'GPT', summary: 'Callback is complete.' });
  assert.equal(first.schemaVersion, 1);
  assert.notEqual(first.id, second.id);
  const history = await store.history('sample');
  assert.deepEqual(await store.latest('sample'), history.at(-1));
  assert.deepEqual(new Set(history.map(({ id }) => id)), new Set([first.id, second.id]));
  assert.match(formatHandoff(second), /Callback is complete/);
  assert.match(formatHandoff(second), /src\/auth\/session\.ts/);
});

test('reads legacy snapshots without relying on a stale, corrupt, or missing pointer', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-handoff-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new HandoffStore(directory);
  const snapshots = join(directory, 'sample', 'checkpoints');
  const pointer = join(directory, 'sample', 'latest.json');
  const older = await store.publish(input);
  const newer = {
    ...older,
    id: '654ad688-abd9-4e47-8f5d-dd08f3ba7816',
    createdAt: new Date(Date.parse(older.createdAt) + 1).toISOString(),
    summary: 'Saved by the private preview.',
  };
  const [olderName] = await readdir(snapshots);
  const newerName = `${newer.createdAt.replace(/[-:.]/g, '')}-${newer.id}.json`;
  await writeFile(join(snapshots, newerName), JSON.stringify(newer));
  await writeFile(pointer, JSON.stringify({ filename: olderName }));
  assert.deepEqual(await store.latest('sample'), newer);
  await writeFile(pointer, '{interrupted');
  assert.deepEqual(await store.latest('sample'), newer);
  await rm(pointer);
  assert.deepEqual(await store.latest('sample'), newer);
});

test('ignores unfinished writes and recovers from invalid finalized snapshots', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-handoff-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new HandoffStore(directory);
  const snapshots = join(directory, 'sample', 'checkpoints');
  const older = await store.publish(input);
  const newerName = '20990101T000000000Z-654ad688-abd9-4e47-8f5d-dd08f3ba7816.json';
  await writeFile(join(snapshots, `${newerName}.interrupted.tmp`), '{');
  assert.deepEqual(await store.latest('sample'), older);
  assert.deepEqual(await store.history('sample'), [older]);
  for (const data of ['{', JSON.stringify({ ...older, schemaVersion: 2 }), JSON.stringify(null)]) {
    await writeFile(join(snapshots, newerName), data);
    assert.deepEqual(await store.latest('sample'), older);
    await assert.rejects(store.history('sample'), (error) => error.message.includes(newerName));
  }
  const [olderName] = (await readdir(snapshots)).sort();
  await rm(join(snapshots, olderName));
  await assert.rejects(store.latest('sample'), /No readable checkpoints for sample/);
});

test('keeps concurrent saves and resolves timestamp ties by checkpoint ID', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-handoff-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const stores = [new HandoffStore(directory), new HandoffStore(directory)];
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-27T00:00:00Z') });
  const saved = await Promise.all(Array.from({ length: 24 }, (_, i) =>
    stores[i % 2].publish({ ...input, summary: `Checkpoint ${i}` })));
  const expectedIds = saved.map(({ id }) => id).sort();
  assert.deepEqual((await stores[0].history('sample')).map(({ id }) => id), expectedIds);
  assert.equal((await stores[1].latest('sample')).id, expectedIds.at(-1));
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

test('rejects sparse lists before saving and keeps the last readable checkpoint', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-handoff-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = new HandoffStore(directory);
  const original = await store.publish(input);
  for (const field of ['decisions', 'nextSteps', 'openQuestions', 'artifacts']) {
    await assert.rejects(store.publish({ ...input, [field]: Array(1) }), {
      name: 'TypeError',
      message: new RegExp(field + '\\[0\\]'),
    });
  }
  assert.deepEqual(await store.latest('sample'), original);
  assert.deepEqual(await store.history('sample'), [original]);
});
