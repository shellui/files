import { beforeAll, describe, expect, it } from 'vitest';
import { lintWorkflowYaml } from '@/lib/workflowPins';

const CHECKOUT_SHA = '3d3c42e5aac5ba805825da76410c181273ba90b1';

type WorkflowFile = { name: string; text: string };

async function readWorkflows(): Promise<WorkflowFile[]> {
  // Typed through strings so this file needs no @types/node.
  const nodeFs: string = 'node:fs';
  const nodePath: string = 'node:path';
  const nodeUrl: string = 'node:url';
  const fs = (await import(/* @vite-ignore */ nodeFs)) as {
    readdirSync: (dir: string) => string[];
    readFileSync: (path: string, encoding: 'utf8') => string;
  };
  const path = (await import(/* @vite-ignore */ nodePath)) as {
    dirname: (path: string) => string;
    join: (...parts: string[]) => string;
  };
  const url = (await import(/* @vite-ignore */ nodeUrl)) as {
    fileURLToPath: (url: string) => string;
  };
  const workflowsDir = path.join(
    path.dirname(url.fileURLToPath(import.meta.url)),
    '../../.github/workflows',
  );
  return fs
    .readdirSync(workflowsDir)
    .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
    .map((name) => ({ name, text: fs.readFileSync(path.join(workflowsDir, name), 'utf8') }));
}

describe('workflow pins', () => {
  let workflows: WorkflowFile[] = [];

  beforeAll(async () => {
    workflows = await readWorkflows();
  });

  it('fails if uses is not a 40-character SHA', () => {
    const errors = lintWorkflowYaml(`
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6
    `);
    expect(errors.some((error) => error.includes('actions/checkout@v7'))).toBe(true);
    expect(errors.some((error) => error.includes('pnpm/action-setup@v6'))).toBe(true);
  });

  it('fails if the shellui checkout has no ref', () => {
    const errors = lintWorkflowYaml(`
      - name: Checkout shellui monorepo
        uses: actions/checkout@${CHECKOUT_SHA}
        with:
          repository: shellui/shellui
          path: shellui
    `);
    expect(errors).toContain('shellui checkout has no ref');
  });

  it('accepts a shellui checkout that sets ref', () => {
    const errors = lintWorkflowYaml(`
      - uses: actions/checkout@${CHECKOUT_SHA}
        with:
          repository: shellui/shellui
          ref: v0.8.7
    `);
    expect(errors).toEqual([]);
  });

  it('accepts the workflows in this repo', () => {
    expect(workflows.length).toBeGreaterThan(0);
    for (const file of workflows) {
      expect(lintWorkflowYaml(file.text), file.name).toEqual([]);
    }
  });
});
