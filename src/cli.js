#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { HandoffStore, formatHandoff } from './index.js';
import { launch } from './launch.js';

function usage() {
  return `Usage:
  agent-handoff start <claude|codex> [--project <id>] [--dir <path>] [--binary <path>] [-- <agent args>]
  agent-handoff resume <claude|codex> [--project <id>] [--dir <path>] [--binary <path>] [-- <agent options>]
  agent-handoff publish <checkpoint.json> [--dir <path>]
  agent-handoff latest <project> [--dir <path>] [--json]
  agent-handoff history <project> [--dir <path>]
`;
}

async function main(args) {
  const [command, target, ...options] = args;
  if (command === '--help' || command === '-h') {
    process.stdout.write(usage());
    return;
  }
  if (!command || !target) {
    process.stdout.write(usage());
    process.exitCode = 1;
    return;
  }
  if (command === 'start' || command === 'resume') {
    process.exitCode = await launch(command, target, options);
    return;
  }

  const flags = { dir: { type: 'string', multiple: true } };
  if (command === 'latest') flags.json = { type: 'boolean' };
  const { values } = parseArgs({ args: options, options: flags });
  if (values.dir && (values.dir.length !== 1 || !values.dir[0])) {
    throw new Error('--dir requires exactly one path');
  }
  const store = new HandoffStore(values.dir?.[0]);

  if (command === 'publish') {
    const input = JSON.parse(await readFile(target, 'utf8'));
    const checkpoint = await store.publish(input);
    process.stdout.write(`${checkpoint.id}\n`);
  } else if (command === 'latest') {
    const checkpoint = await store.latest(target);
    if (!checkpoint) throw new Error(`No checkpoint found for ${target}`);
    process.stdout.write(`${values.json ? JSON.stringify(checkpoint, null, 2) : formatHandoff(checkpoint)}\n`);
  } else if (command === 'history') {
    const checkpoints = await store.history(target);
    process.stdout.write(`${JSON.stringify(checkpoints, null, 2)}\n`);
  } else {
    throw new Error(`Unknown command: ${command}\n${usage()}`);
  }
}

main(process.argv.slice(2)).catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
