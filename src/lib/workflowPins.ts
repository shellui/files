/** `owner/repo@<40 hex>` or `owner/repo/path@<40 hex>`. */
const USES_SHA = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*@[0-9a-f]{40}$/;
const STEP_START = /^[ \t]*- (?:name:|uses:|id:)/;

function stepsOf(text: string): string[] {
  const steps: string[] = [];
  let current: string[] | null = null;
  for (const line of text.split(/\r?\n/)) {
    if (STEP_START.test(line)) {
      if (current) steps.push(current.join('\n'));
      current = [line];
    } else if (current) {
      current.push(line);
    }
  }
  if (current) steps.push(current.join('\n'));
  return steps;
}

function fieldValue(line: string | undefined): string {
  if (!line) return '';
  const raw = line
    .slice(line.indexOf(':') + 1)
    .trim()
    .replace(/\s+#.*$/, '');
  const quoted = raw.match(/^(['"])(.*)\1$/);
  return (quoted ? quoted[2] : raw).trim();
}

/**
 * Workflow lint: every `uses:` is a 40-character commit SHA.
 * A checkout of `shellui/shellui` must set `ref`.
 */
export function lintWorkflowYaml(text: string): string[] {
  const errors: string[] = [];
  for (const step of stepsOf(text)) {
    const usesMatch = step.match(
      /(?:^|\n)[ \t]*(?:-[ \t]*)?uses:[ \t]*['"]?([^'"#\n]+?)['"]?[ \t]*(?:#.*)?$/m,
    );
    if (usesMatch) {
      const value = usesMatch[1].trim();
      if (!USES_SHA.test(value)) {
        errors.push(`uses is not a 40-character SHA: ${value}`);
      }
    }

    const repoLine = step
      .split('\n')
      .find((line) => /^[ \t]*repository:/.test(line) && !/^[ \t]*#/.test(line));
    if (fieldValue(repoLine) !== 'shellui/shellui') continue;

    const refLine = step
      .split('\n')
      .find((line) => /^[ \t]*ref:/.test(line) && !/^[ \t]*#/.test(line));
    if (!fieldValue(refLine)) errors.push('shellui checkout has no ref');
  }
  return errors;
}
