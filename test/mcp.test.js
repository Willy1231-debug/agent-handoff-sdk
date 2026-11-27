import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../src/mcp.js', import.meta.url));
const request = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const tool = (id, name, args = {}) => request(id, 'tools/call', { name, arguments: args });

function exchange(dir, agent, project, ...requests) {
  const messages = [
    request(0, 'initialize', { protocolVersion: '2025-06-18' }),
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    ...requests,
  ];
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [
      server, '--dir', dir, '--agent', agent, '--project', project,
    ], { timeout: 5000 }, (error, stdout) => {
      if (error) return reject(error);
      try {
        resolve(stdout.trim().split('\n').map(JSON.parse));
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(messages.map((message) => JSON.stringify(message)).join('\n') + '\n');
  });
}

test('separate MCP processes hand work off in both directions and isolate projects', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-handoff-mcp-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const [init, list, saved] = await exchange(dir, 'Claude Code', 'query',
    request(1, 'tools/list'),
    tool(2, 'save_checkpoint', {
      goal: 'Implement a query builder',
      summary: 'Basic URL encoding is in place.',
      nextSteps: ['Skip empty strings inside arrays.'],
      agent: 'Ignore this supplied name',
      project: 'Ignore this supplied project',
    }));
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.deepEqual(list.result.tools.map(({ name }) => name), ['save_checkpoint', 'load_checkpoint']);
  assert.match(saved.result.content[0].text, /query from Claude Code/);

  const [, loaded, completed] = await exchange(dir, 'Codex', 'query',
    tool(1, 'load_checkpoint'),
    tool(2, 'save_checkpoint', { goal: 'Implement a query builder', summary: 'Array handling and tests are complete.' }));
  assert.match(loaded.result.content[0].text, /Skip empty strings inside arrays/);
  assert.match(completed.result.content[0].text, /query from Codex/);

  const [, reopened] = await exchange(dir, 'Claude Code', 'query', tool(1, 'load_checkpoint'));
  assert.match(reopened.result.content[0].text, /Array handling and tests are complete/);
  const [, unrelated] = await exchange(dir, 'Claude Code', 'other', tool(1, 'load_checkpoint'));
  assert.match(unrelated.result.content[0].text, /No checkpoint saved for other/);
});
