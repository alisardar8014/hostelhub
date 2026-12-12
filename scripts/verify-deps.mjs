#!/usr/bin/env node
/**
 * Prints what the npm registry currently reports for every external dependency declared in
 * the workspace manifests: the declared range, the newest version that satisfies it, the
 * latest published version, and that version's Node engine and peer dependencies.
 *
 * Needs network access to the npm registry. It only READS information (npm view); it does not
 * install or change anything. Review the output, then run `npm install`, `npm run pin:deps`
 * and the test suites. See docs/DEPENDENCY_VERIFICATION.md.
 */
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SECTIONS = ['dependencies', 'devDependencies'];

/** Returns Map<name, { ranges: Set<string>, where: Set<string> }> for external dependencies. */
export function collectDeclaredDependencies(rootDir) {
  const rootManifest = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));
  const directories = ['.', ...(rootManifest.workspaces ?? [])];
  const found = new Map();
  for (const directory of directories) {
    const manifestPath = join(rootDir, directory, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    for (const section of SECTIONS) {
      for (const [name, range] of Object.entries(manifest[section] ?? {})) {
        if (name.startsWith('@hostelhub/')) continue;
        const entry = found.get(name) ?? { ranges: new Set(), where: new Set() };
        entry.ranges.add(range);
        entry.where.add(directory);
        found.set(name, entry);
      }
    }
  }
  return found;
}

function npmView(spec, fields) {
  const result = spawnSync('npm', ['view', spec, ...fields, '--json'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0)
    return { error: (result.stderr || result.stdout || 'npm view failed').trim() };
  try {
    return { value: JSON.parse(result.stdout) };
  } catch {
    return { error: 'could not parse npm output' };
  }
}

function main() {
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
  let failures = 0;

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  console.log(
    `Node.js ${process.version} (project baseline: 24.x) ${nodeMajor === 24 ? 'OK' : 'MISMATCH'}`,
  );
  if (nodeMajor !== 24) failures += 1;

  const dependencies = collectDeclaredDependencies(rootDir);
  for (const [name, { ranges, where }] of [...dependencies].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    for (const range of ranges) {
      const matching = npmView(`${name}@${range}`, ['version']);
      const latest = npmView(name, ['dist-tags.latest', 'engines.node', 'peerDependencies']);
      if (matching.error || latest.error) {
        failures += 1;
        console.log(`FAIL  ${name}@${range}  ${matching.error ?? latest.error}`);
        continue;
      }
      const versions = Array.isArray(matching.value) ? matching.value : [matching.value];
      const highest = versions[versions.length - 1];
      console.log(`${name}  declared=${range}  highestMatching=${highest}`);
      console.log(`    latest=${JSON.stringify(latest.value)}  used-in=${[...where].join(',')}`);
    }
  }
  console.log(
    failures === 0
      ? '\nDone: review the output above before installing.'
      : `\n${failures} problem(s) found.`,
  );
  process.exitCode = failures === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
