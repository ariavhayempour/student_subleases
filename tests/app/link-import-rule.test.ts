import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const SOURCE = "import Link from 'next/link';\nexport const x = Link;\n";

async function restrictedImportRuleIds(filePath: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: process.cwd() });
  const [result] = await eslint.lintText(SOURCE, { filePath });
  return result.messages
    .map((message) => message.ruleId)
    .filter((ruleId) => ruleId === 'no-restricted-imports');
}

describe('next/link import rule', { timeout: 30_000 }, () => {
  it('rejects next/link outside the app link', async () => {
    expect(await restrictedImportRuleIds('app/example.tsx')).toEqual(['no-restricted-imports']);
  });

  it('allows next/link inside the app link', async () => {
    expect(await restrictedImportRuleIds('app/_components/app-link.tsx')).toEqual([]);
  });
});
