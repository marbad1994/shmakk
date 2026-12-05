#!/usr/bin/env node
// Stage the shmakk app + its production node_modules for packaging.
//
// electron-builder's extraResources filter refuses to copy a root
// `node_modules` directory (app-builder-lib/out/util/filter.js returns false
// whenever the relative path is exactly "node_modules"), so the old
// `{ from: "..", filter: ["node_modules/**"] }` copied nothing and the
// packaged server crashed with "Cannot find module 'ws'".
//
// We stage everything one level deeper instead:
//
//   desktop/stage/shmakk/{bin,src,skills,scripts,package.json,node_modules}
//
// and point extraResources at `stage` with `to: "."`, which lands the files in
// resources/shmakk/... without tripping the root-node_modules exclusion.

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..', '..');
const stageDir = path.join(__dirname, '..', 'stage');
const appDir = path.join(stageDir, 'shmakk');

function copyTree(src, dest) {
  fs.cpSync(src, dest, { recursive: true, dereference: false, force: true });
}

// Production dependency closure (omit dev and optional), as flat hoisted
// paths under the repo's node_modules. Optional deps (transformers, kokoro-js,
// better-sqlite3, dbus-next) are deliberately left out: they are huge or
// native, and every consumer in src/ lazy-loads them behind a guard, so the
// app degrades gracefully without them.
function listProdPackages() {
  const out = execFileSync(
    'npm',
    ['ls', '--omit=dev', '--omit=optional', '--parseable', '--all'],
    { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const nodeModules = path.join(repoRoot, 'node_modules') + path.sep;
  const pkgs = new Set();
  for (const line of out.split('\n')) {
    const p = line.trim();
    if (p.startsWith(nodeModules)) {
      const rel = path.relative(nodeModules, p);
      if (rel && rel !== '.') pkgs.add(rel);
    }
  }
  return [...pkgs].sort();
}

function main() {
  fs.rmSync(stageDir, { recursive: true, force: true });
  fs.mkdirSync(appDir, { recursive: true });

  // App files (the same set the old extraResources filter copied).
  for (const name of ['bin', 'src', 'skills', 'scripts']) {
    const src = path.join(repoRoot, name);
    if (fs.existsSync(src)) copyTree(src, path.join(appDir, name));
  }
  fs.copyFileSync(path.join(repoRoot, 'package.json'), path.join(appDir, 'package.json'));

  // Production node_modules.
  const pkgs = listProdPackages();
  const destNodeModules = path.join(appDir, 'node_modules');
  fs.mkdirSync(destNodeModules, { recursive: true });
  for (const rel of pkgs) {
    const src = path.join(repoRoot, 'node_modules', rel);
    const dest = path.join(destNodeModules, rel);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    copyTree(src, dest);
  }

  console.log(`staged ${pkgs.length} production packages into ${path.relative(process.cwd(), appDir)}`);
}

main();
