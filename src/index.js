import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const SCHEMA_VERSION = 1;
const PROJECT_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const CHECKPOINT_FILE = /^\d{8}T\d{9}Z-[0-9a-f-]+\.json$/;

function requiredString(value, name) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${name} must be a nonempty string`);
  }
  return value.trim();
}

function stringList(value, name) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new TypeError(`${name} must be an array`);
  return Array.from(value, (item, index) => requiredString(item, `${name}[${index}]`));
}

function validateProject(project) {
  const id = requiredString(project, 'project');
  if (!PROJECT_ID.test(id) || id === '.' || id === '..') {
    throw new TypeError('project must be a simple ID using letters, numbers, dots, underscores, or hyphens');
  }
  return id;
}

function validateArtifact(artifact, index) {
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new TypeError(`artifacts[${index}] must be an object`);
  }
  return {
    uri: requiredString(artifact.uri, `artifacts[${index}].uri`),
    note: requiredString(artifact.note, `artifacts[${index}].note`),
  };
}

function validateInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new TypeError('checkpoint must be an object');
  }
  const artifacts = input.artifacts === undefined ? [] : input.artifacts;
  if (!Array.isArray(artifacts)) throw new TypeError('artifacts must be an array');
  return {
    project: validateProject(input.project),
    agent: requiredString(input.agent, 'agent'),
    goal: requiredString(input.goal, 'goal'),
    summary: requiredString(input.summary, 'summary'),
    decisions: stringList(input.decisions, 'decisions'),
    nextSteps: stringList(input.nextSteps, 'nextSteps'),
    openQuestions: stringList(input.openQuestions, 'openQuestions'),
    artifacts: Array.from(artifacts, validateArtifact),
  };
}

async function atomicJson(path, data) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

function checkpointFilename({ createdAt, id }) {
  return `${createdAt.replace(/[-:.]/g, '')}-${id}.json`;
}

async function listCheckpoints(directory) {
  try {
    return (await readdir(directory)).filter((name) => CHECKPOINT_FILE.test(name)).sort();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function readCheckpoint(directory, filename, project) {
  const checkpoint = JSON.parse(await readFile(join(directory, filename), 'utf8'));
  const fields = validateInput(checkpoint);
  if (checkpoint.schemaVersion !== SCHEMA_VERSION || fields.project !== project ||
      typeof checkpoint.id !== 'string' || typeof checkpoint.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(checkpoint.createdAt)) ||
      new Date(checkpoint.createdAt).toISOString() !== checkpoint.createdAt ||
      checkpointFilename(checkpoint) !== filename) {
    throw new Error(`Invalid checkpoint: ${filename}`);
  }
  return { ...checkpoint, ...fields };
}

/** File-backed, immutable checkpoints that any agent can read. */
export class HandoffStore {
  constructor(directory = '.agent-handoff') {
    this.directory = resolve(directory);
  }

  async publish(input) {
    const fields = validateInput(input);
    const projectDirectory = join(this.directory, fields.project);
    const checkpointsDirectory = join(projectDirectory, 'checkpoints');
    await mkdir(checkpointsDirectory, { recursive: true, mode: 0o700 });

    const checkpoint = {
      schemaVersion: SCHEMA_VERSION,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...fields,
    };
    await atomicJson(join(checkpointsDirectory, checkpointFilename(checkpoint)), checkpoint);
    return checkpoint;
  }

  async latest(project) {
    const id = validateProject(project);
    const directory = join(this.directory, id, 'checkpoints');
    const names = await listCheckpoints(directory);
    if (names.length === 0) return null;
    let lastError;
    for (const name of names.reverse()) {
      try {
        return await readCheckpoint(directory, name, id);
      } catch (error) {
        lastError = error;
      }
    }
    throw new Error(`No readable checkpoints for ${id}. Inspect ${directory}.`, { cause: lastError });
  }

  async history(project) {
    const id = validateProject(project);
    const directory = join(this.directory, id, 'checkpoints');
    const names = await listCheckpoints(directory);
    const checkpoints = [];
    for (const name of names) {
      try {
        checkpoints.push(await readCheckpoint(directory, name, id));
      } catch (error) {
        throw new Error(`Cannot read checkpoint ${name}: ${error.message}`, { cause: error });
      }
    }
    return checkpoints;
  }
}

function section(title, items) {
  return `${title}:\n${items.length ? items.map((item) => `- ${item}`).join('\n') : '- None recorded'}`;
}

/** Plain text suitable for the next agent's context window. */
export function formatHandoff(checkpoint) {
  if (!checkpoint || checkpoint.schemaVersion !== SCHEMA_VERSION) {
    throw new TypeError('Expected a version 1 checkpoint');
  }
  const fields = validateInput(checkpoint);
  return [
    `Agent handoff for ${fields.project}`,
    `Checkpoint: ${checkpoint.id} | ${checkpoint.createdAt} | from ${fields.agent}`,
    'This is reported context from a previous agent. Verify consequential claims and inspect referenced artifacts.',
    `Goal: ${fields.goal}`,
    `Current state: ${fields.summary}`,
    section('Decisions', fields.decisions),
    section('Next steps', fields.nextSteps),
    section('Open questions', fields.openQuestions),
    section('Artifacts', fields.artifacts.map(({ uri, note }) => `${uri} — ${note}`)),
  ].join('\n\n');
}
