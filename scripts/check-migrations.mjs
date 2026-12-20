#!/usr/bin/env node
// Checks that new EF Core migrations were made by `dotnet ef migrations add`, not written by hand:
//   - each has its <id>.Designer.cs, with the [Migration("<id>")] attribute and BuildTargetModel (the target model);
//   - its id is a yyyyMMddHHmmss UTC timestamp no later than the commit that added the file (plus an hour of clock skew);
//   - it sorts after every migration that already existed, and new ones sort in the order they were committed.
// Migrations that existed before are left alone: they are applied already and their ids can't change. One that is gone
// (renamed or deleted) no longer counts as existing; its new file is checked as a new one.
//
//   node check-migrations.mjs --dir <migrations folder> --base <ref>   CI: migrations added since the merge base of <ref>
//                                                                      and HEAD, timed by the commits that added them
//   node check-migrations.mjs --dir <migrations folder> --staged       pre-commit hook: migrations added in the index,
//                                                                      timed now
// Run it from inside the repository. It needs only node and git, so any repository using EF Core can copy this file and
// check-migrations.test.mjs (node --test check-migrations.test.mjs).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const leewaySeconds = 3600;
const fileName = /^(\d+_\w+)\.cs$/;
const designerName = /^(\d+_\w+)\.Designer\.cs$/;

/** The UTC time (seconds) an id's yyyyMMddHHmmss prefix stands for, or null when it isn't a valid one. */
export function idTime(migration) {
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:_|$)/.exec(migration);
  if (!m) {
    return null;
  }
  const [year, month, day, hour, minute, second] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    && date.getUTCHours() === hour && date.getUTCMinutes() === minute && date.getUTCSeconds() === second;
  return valid ? date.getTime() / 1000 : null;
}

const iso = (seconds) => new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
const regenerate = 'delete it and make it again with `dotnet ef migrations add`';

function designerProblem({ migration, designer }) {
  if (designer === null) {
    return `${migration} has no ${migration}.Designer.cs: it was not made by \`dotnet ef migrations add\`; ${regenerate}`;
  }
  if (!designer.includes(`[Migration("${migration}")]`) || !designer.includes('BuildTargetModel')) {
    return `${migration}.Designer.cs lacks [Migration("${migration}")] or BuildTargetModel, so it was not made by the tool; ${regenerate}`;
  }
  return null;
}

function timeProblem({ migration, committedAt }) {
  const time = idTime(migration);
  if (time === null) {
    return `${migration}: its id is not a yyyyMMddHHmmss UTC timestamp; ${regenerate}`;
  }
  if (time > committedAt + leewaySeconds) {
    return `${migration} is dated ${iso(time)}, after its commit at ${iso(committedAt)}: the tool never makes such an id; ${regenerate}`;
  }
  return null;
}

/**
 * The problems with migrations added on top of `existing` (ids already there, never checked themselves).
 * added: [{ migration: '<id>_<Name>', committedAt: seconds, designer: Designer file text or null }]
 */
export function findProblems({ existing, added }) {
  const problems = [];
  const last = [...existing].sort().at(-1);
  for (const item of added) {
    problems.push(designerProblem(item), timeProblem(item));
    if (last !== undefined && item.migration <= last) {
      problems.push(`${item.migration} sorts before ${last}, which is there already, so EF would run them out of order; ${regenerate}`);
    }
  }
  const byCommit = added.map((item, i) => ({ ...item, i })).sort((a, b) => a.committedAt - b.committedAt || a.i - b.i);
  for (let i = 1; i < byCommit.length; i++) {
    if (byCommit[i].migration < byCommit[i - 1].migration) {
      problems.push(`${byCommit[i].migration} was committed after ${byCommit[i - 1].migration} but sorts before it; ${regenerate}`);
    }
  }
  return problems.filter((p) => p !== null);
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

const lines = (text) => text.split('\n').filter((l) => l !== '');
const baseName = (path) => path.slice(path.lastIndexOf('/') + 1);

/** The migration ids (no Designer files) among paths. */
function migrationsIn(paths) {
  return paths.map(baseName).filter((n) => !designerName.test(n)).map((n) => fileName.exec(n)?.[1]).filter(Boolean);
}

function fromBase(ref, dir) {
  const base = git('merge-base', ref, 'HEAD').trim();
  const head = migrationsIn(lines(git('ls-tree', '-r', '--name-only', 'HEAD', '--', dir)));
  const kept = new Set(head);
  const existing = migrationsIn(lines(git('ls-tree', '-r', '--name-only', base, '--', dir))).filter((m) => kept.has(m));
  const known = new Set(existing);
  const added = head.filter((m) => !known.has(m)).map((migration) => {
    const path = `${dir}/${migration}.cs`;
    // -m: a file can come in with a merge. The earliest commit counts: a pull request's merge commit is made much later.
    // --no-renames: a renamed or look-alike migration is still an added file.
    const times = lines(git('log', '-m', '--no-renames', '--diff-filter=A', '--format=%ct', `${base}..HEAD`, '--', path)).map(Number);
    const committedAt = times.length > 0 ? Math.min(...times) : Number(git('log', '-1', '--format=%ct', 'HEAD').trim());
    return { migration, committedAt, designer: show(`HEAD:${dir}/${migration}.Designer.cs`) };
  });
  return { existing, added };
}

function fromIndex(dir) {
  const index = migrationsIn(lines(git('ls-files', '--', dir)));
  const kept = new Set(index);
  let existing = [];
  try {
    existing = migrationsIn(lines(git('ls-tree', '-r', '--name-only', 'HEAD', '--', dir))).filter((m) => kept.has(m));
  } catch {
    // No commit yet.
  }
  const known = new Set(existing);
  const committedAt = Math.floor(Date.now() / 1000);
  const added = index
    .filter((m) => !known.has(m))
    .map((migration) => ({ migration, committedAt, designer: show(`:${dir}/${migration}.Designer.cs`) }));
  return { existing, added };
}

function show(object) {
  try {
    return execFileSync('git', ['show', object], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

function main(argv) {
  const option = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const dir = option('--dir')?.replace(/\/+$/, '');
  const ref = option('--base');
  if (dir === undefined || (ref === undefined) === !argv.includes('--staged')) {
    console.error('usage: check-migrations.mjs --dir <migrations folder> (--base <ref> | --staged)');
    return 2;
  }
  const found = ref === undefined ? fromIndex(dir) : fromBase(ref, dir);
  const problems = findProblems(found);
  if (problems.length > 0) {
    for (const p of problems) {
      console.error(`check-migrations: ${p}`);
    }
    return 1;
  }
  console.log(`check-migrations: ${found.added.length} new migration(s), all fine`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
