#!/usr/bin/env node
/**
 * Replaces the version ranges in every workspace package.json with the EXACT versions that are
 * currently installed in node_modules. Run it after a successful `npm install` and a passing
 * `npm run check`. It does not contact the network.
 *
 *   node scripts/pin-deps.mjs            # dry run: shows what would change
 *   node scripts/pin-deps.mjs --write    # rewrites the package.json files
 *
 * "Pinned" means "the versions I installed", not "verified": the test results are the evidence.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SECTIONS = ['dependencies', 'devDependencies'];

function installedVersion(rootDir, directory, name) {
  const candidates = [
    join(rootDir, directory, 'node_modules', name, 'package.json'),
    join(rootDir, 'node_modules', name, 'package.json'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return JSON.parse(readFileSync(candidate, 'utf8')).version;
  }
  return undefined;
}

/** Returns { plans: [{manifestPath, manifest, changes}], missing: ["name (in dir)"] } without writing. */
export function planPins(rootDir) {
  const rootManifest = JSON.parse(readFileSync(join(rootDir, 'package.json'), 'utf8'));
  const directories = ['.', ...(rootManifest.workspaces ?? [])];
  const plans = [];
  const missing = [];
  for (const directory of directories) {
    const manifestPath = join(rootDir, directory, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const changes = [];
    for (const section of SECTIONS) {
      for (const [name, range] of Object.entries(manifest[section] ?? {})) {
        if (name.startsWith('@hostelhub/')) continue;
        const version = installedVersion(rootDir, directory, name);
        if (version === undefined) {
          missing.push(`${name} (in ${directory})`);
          continue;
        }
        if (version !== range) changes.push({ section, name, from: range, to: version });
      }
    }
    plans.push({ manifestPath, manifest, changes });
  }
  return { plans, missing };
}

export function applyPins(plans, isoDate) {
  for (const { manifestPath, manifest, changes } of plans) {
    for (const { section, name, to } of changes) manifest[section][name] = to;
    manifest.hostelhub = {
      ...(manifest.hostelhub ?? {}),
      dependencyVersionStatus: `PINNED to the versions installed on ${isoDate}. Pinned is not verified: confirm with npm run check.`,
    };
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}

function main() {
  const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');
  const write = process.argv.includes('--write');
  const { plans, missing } = planPins(rootDir);
  if (missing.length > 0) {
    console.error('Not installed (run npm install first):');
    for (const item of missing) console.error(`  - ${item}`);
    process.exitCode = 1;
    return;
  }
  for (const { manifestPath, changes } of plans) {
    for (const { section, name, from, to } of changes)
      console.log(`${manifestPath}: ${section}.${name} ${from} -> ${to}`);
  }
  if (write) {
    applyPins(plans, new Date().toISOString().slice(0, 10));
    console.log(
      'Written. Run `npm run format` and re-run `npm install` to refresh package-lock.json.',
    );
  } else {
    console.log('Dry run only. Re-run with --write to apply.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
