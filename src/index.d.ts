export interface Artifact {
  uri: string;
  note: string;
}

export interface CheckpointInput {
  project: string;
  agent: string;
  goal: string;
  summary: string;
  decisions?: string[];
  nextSteps?: string[];
  openQuestions?: string[];
  artifacts?: Artifact[];
}

export interface Checkpoint extends Required<CheckpointInput> {
  schemaVersion: 1;
  id: string;
  createdAt: string;
}

export class HandoffStore {
  readonly directory: string;
  constructor(directory?: string);
  publish(input: CheckpointInput): Promise<Checkpoint>;
  latest(project: string): Promise<Checkpoint | null>;
  history(project: string): Promise<Checkpoint[]>;
}

export function formatHandoff(checkpoint: Checkpoint): string;
