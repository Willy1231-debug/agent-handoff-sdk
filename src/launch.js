import { spawn } from 'node:child_process';
import { access, readdir } from 'node:fs/promises';
import { X_OK } from 'node:constants';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const agents = { claude: 'Claude Code', codex: 'Codex' };
const resumePrompt = 'Use the agent_handoff load_checkpoint tool to pick up where the previous agent left off. If there is no checkpoint, tell me. Verify the relevant files before continuing the recorded task.';
const server = fileURLToPath(new URL('./mcp.js', import.meta.url));

async function desktopClaude() {
  const directory = join(homedir(), 'Library/Application Support/Claude/claude-code');
  const versions = await readdir(directory).catch(() => []);
  versions.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const version of versions) {
    const path = join(directory, version, 'claude.app/Contents/MacOS/claude');
    if (await access(path, X_OK).then(() => true, () => false)) return path;
  }
}

async function run(binary, args) {
  const child = spawn(binary, args, { stdio: 'inherit' });
  const relaySignal = (signal) => child.kill(signal);
  process.on('SIGINT', relaySignal);
  process.on('SIGTERM', relaySignal);
  try {
    return await new Promise((resolveExit, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolveExit(code ?? (signal === 'SIGINT' ? 130 : 1)));
    });
  } finally {
    process.off('SIGINT', relaySignal);
    process.off('SIGTERM', relaySignal);
  }
}

export async function launch(mode, client, args) {
  if (!Object.hasOwn(agents, client)) throw new Error('Choose claude or codex');

  const separator = args.indexOf('--');
  const options = separator < 0 ? args : args.slice(0, separator);
  const forwarded = separator < 0 ? [] : args.slice(separator + 1);
  const { values } = parseArgs({
    args: options,
    options: {
      dir: { type: 'string', default: '.agent-handoff' },
      project: { type: 'string', default: 'workspace' },
      binary: { type: 'string' },
    },
  });
  if (!values.dir) throw new Error('--dir requires a path');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(values.project)) {
    throw new Error('--project must be a simple ID');
  }

  const command = process.execPath;
  const serverArgs = [server, '--dir', resolve(values.dir), '--project', values.project, '--agent', agents[client]];
  const config = client === 'claude'
    ? [
        '--mcp-config', JSON.stringify({ mcpServers: { agent_handoff: { type: 'stdio', command, args: serverArgs } } }),
        '--append-system-prompt', 'Use agent_handoff tools when the user asks to save or resume a handoff.',
      ]
    : [
        '-c', `mcp_servers.agent_handoff.command=${JSON.stringify(command)}`,
        '-c', `mcp_servers.agent_handoff.args=${JSON.stringify(serverArgs)}`,
        '-c', 'mcp_servers.agent_handoff.required=true',
      ];
  const nativeArgs = mode === 'resume' ? [...forwarded, '--', resumePrompt] : forwarded;
  const override = values.binary ?? process.env[`AGENT_HANDOFF_${client.toUpperCase()}`];
  const binary = override ?? client;
  const commandArgs = [...config, ...nativeArgs];
  try {
    return await run(binary, commandArgs);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (!override && client === 'claude' && process.platform === 'darwin') {
      const path = await desktopClaude();
      if (path) return run(path, commandArgs);
    }
    throw new Error(`Could not start ${agents[client]} (${binary}). Set --binary to its executable path.`);
  }
}
