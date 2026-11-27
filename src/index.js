import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const SCHEMA_VERSION = 1;
const PROJECT_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

function requiredString(value, name) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${name} must be a nonempty string`);
  }
  return value.trim();
}

function stringList(value, name) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new TypeError(`${name} must be an array`);
  return value.map((item, index) => requiredString(item, `${name}[${index}]`));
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
    artifacts: artifacts.map(validateArtifact),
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
    const filename = `${checkpoint.createdAt.replace(/[-:.]/g, '')}-${checkpoint.id}.json`;
    await atomicJson(join(checkpointsDirectory, filename), checkpoint);
    await atomicJson(join(projectDirectory, 'latest.json'), { filename });
    return checkpoint;
  }

  async latest(project) {
    const projectDirectory = join(this.directory, validateProject(project));
    let pointer;
    try {
      pointer = JSON.parse(await readFile(join(projectDirectory, 'latest.json'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
    if (typeof pointer.filename !== 'string' || !/^[A-Za-z0-9-]+\.json$/.test(pointer.filename)) {
      throw new Error('Invalid latest checkpoint pointer');
    }
    return JSON.parse(await readFile(join(projectDirectory, 'checkpoints', pointer.filename), 'utf8'));
  }

  async history(project) {
    const checkpointsDirectory = join(this.directory, validateProject(project), 'checkpoints');
    let files;
    try {
      files = await readdir(checkpointsDirectory);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
    const names = files.filter((name) => /^[A-Za-z0-9-]+\.json$/.test(name)).sort();
    return Promise.all(names.map(async (name) =>
      JSON.parse(await readFile(join(checkpointsDirectory, name), 'utf8'))));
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
