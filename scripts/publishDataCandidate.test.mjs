import { execFileSync, spawnSync } from 'node:child_process';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(
	new URL('./publishDataCandidate.sh', import.meta.url)
);
const candidate = 'refs/heads/generate-data';
const manifest = 'static/catalogs.json';
const courseData = 'static/courseData.json';
const requirements = 'static/_catalogs/requirementsData.json';

describe('publishing nightly SAP data', () => {
	let root, repo, remote, file;
	const git = (...args) =>
		execFileSync('git', args, {
			cwd: repo,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	const write = (path, value) => writeFileSync(join(repo, path), value);
	const head = () => git('rev-parse', 'HEAD');
	const tip = () =>
		git('ls-remote', '--refs', 'origin', candidate).split('\t')[0];
	const calls = () => readFileSync(join(root, 'gh.log'), 'utf8');
	const resetToMain = () => git('reset', '--hard', 'origin/main');
	const run = (extraEnv = {}, success = true) => {
		const result = spawnSync('bash', [script], {
			cwd: repo,
			encoding: 'utf8',
			env: {
				...process.env,
				...extraEnv,
				PATH: join(root, 'bin') + ':' + process.env.PATH,
				MOCK_GH_STATE: file,
				MOCK_GH_LOG: join(root, 'gh.log')
			}
		});
		expect(result.status, result.stderr).toBe(success ? 0 : 1);
		return result.stdout + result.stderr;
	};

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'planit-publish-'));
		repo = join(root, 'local');
		remote = join(root, 'remote.git');
		file = join(root, 'open-pr');
		mkdirSync(repo);
		mkdirSync(join(root, 'bin'));
		execFileSync('git', ['init', '--bare', '--initial-branch=main', remote], {
			stdio: 'ignore'
		});
		git('init', '--initial-branch=main');
		git('config', 'user.email', 'test@example.test');
		git('config', 'user.name', 'Test');
		git('remote', 'add', 'origin', remote);
		mkdirSync(join(repo, 'static', '_catalogs'), { recursive: true });
		for (const path of [manifest, courseData, requirements])
			write(path, '{}\n');
		git('add', '.');
		git('commit', '-m', 'initial');
		git('push', 'origin', 'main');
		writeFileSync(join(root, 'gh.log'), '');
		writeFileSync(
			join(root, 'bin', 'gh'),
			`#!/usr/bin/env bash
set -eu
echo "$*" >>"$MOCK_GH_LOG"
case "$1 $2" in
  'pr list')
    if [[ -f "$MOCK_GH_STATE" ]]; then cat "$MOCK_GH_STATE"; fi
    ;;
  'pr create')
    if [[ -e "$MOCK_GH_STATE" ]]; then exit 9; fi
    if [[ "${'${'}MOCK_GH_FAIL:-}" == hard ]]; then exit 9; fi
    echo 'https://example.test/pull/242' >"$MOCK_GH_STATE"
    if [[ "${'${'}MOCK_GH_FAIL:-}" == concurrent ]]; then exit 9; fi
    ;;
  *) exit 55 ;;
esac
`,
			{ mode: 0o755 }
		);
	});

	afterEach(() => rmSync(root, { recursive: true, force: true }));

	it('exits successfully without an empty commit or pull request on no change', () => {
		const base = head();
		expect(run()).toContain('nothing to publish');
		expect(head()).toBe(base);
		expect(tip()).toBe('');
		expect(calls()).not.toContain('pr create');
	});

	it('publishes an untracked requirements file even when existing data files did not change', () => {
		const added = 'static/_catalogs/untracked.json';
		write(added, '{"credit":1}\n');
		write('unrelated.txt', 'not generated\n');
		run();
		expect(git('show', `HEAD:${added}`)).toBe('{"credit":1}');
		expect(
			git('diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')
		).toBe(added);
		expect(tip()).toBe(head());
		expect(calls()).toContain('pr create');
	});

	it('updates the existing PR without recreating it', () => {
		write(courseData, '{"first":1}\n');
		run();
		const prior = tip();
		resetToMain();
		rmSync(join(repo, requirements));
		expect(run()).toContain('Use existing data pull request');
		expect(tip()).not.toBe(prior);
		expect(
			git('diff-tree', '--no-commit-id', '--name-status', '-r', 'HEAD')
		).toBe(`D\t${requirements}`);
		expect(calls().match(/pr create/g)).toHaveLength(1);
	});

	it('keeps the exact pending SHA when the snapshot and base are unchanged', () => {
		write(courseData, '{"same":1}\n');
		run();
		const pending = tip();
		resetToMain();
		write(courseData, '{"same":1}\n');
		expect(run()).toContain('already has this snapshot and base');
		expect(tip()).toBe(pending);
		expect(calls().match(/pr create/g)).toHaveLength(1);
	});

	it('republishes the same generated values when main advances', () => {
		write(courseData, '{"same":1}\n');
		run();
		const pending = tip();
		resetToMain();
		write('note.txt', 'different base');
		git('add', 'note.txt');
		git('commit', '-m', 'advance base');
		git('push', 'origin', 'main');
		const base = head();
		write(courseData, '{"same":1}\n');
		run();
		expect(tip()).not.toBe(pending);
		expect(git('rev-parse', 'HEAD^')).toBe(base);
		expect(calls().match(/pr create/g)).toHaveLength(1);
	});

	it('reports a superseded PR without pushing or changing the open PR', () => {
		write(courseData, '{"prior":1}\n');
		run();
		const pending = tip();
		resetToMain();
		expect(run()).toContain('previously pending data candidate is superseded');
		expect(tip()).toBe(pending);
		expect(calls().match(/pr create/g)).toHaveLength(1);
	});

	it('can recover a prior push whose PR creation genuinely failed', () => {
		write(courseData, '{"pending":1}\n');
		expect(run({ MOCK_GH_FAIL: 'hard' }, false)).toContain(
			'Could not create or find'
		);
		const pending = tip();
		resetToMain();
		write(courseData, '{"pending":1}\n');
		expect(run()).toContain('already has this snapshot and base');
		expect(tip()).toBe(pending);
		expect(readFileSync(file, 'utf8')).toContain('/pull/242');
	});

	it('accepts a PR opened concurrently after the initial lookup', () => {
		write(courseData, '{"pending":1}\n');
		expect(run({ MOCK_GH_FAIL: 'concurrent' })).toContain(
			'Use existing data pull request'
		);
		expect(calls().match(/pr create/g)).toHaveLength(1);
	});

	it('does not overwrite a candidate published just before the push', () => {
		const otherCandidate = head();
		const binary = execFileSync('which', ['git'], { encoding: 'utf8' }).trim();
		writeFileSync(
			join(root, 'bin', 'git'),
			`#!/usr/bin/env bash
if [[ "$1" == push && "$2" == --force-with-lease=* ]]; then
	"${binary}" --git-dir="${remote}" update-ref "${candidate}" "${otherCandidate}"
fi
exec "${binary}" "$@"
`,
			{ mode: 0o755 }
		);
		write(courseData, '{"change":1}\n');
		expect(run({}, false)).toContain('stale info');
		expect(tip()).toBe(otherCandidate);
		expect(calls()).not.toContain('pr create');
	});

	it('refuses to update the branch when main changed during generation', () => {
		const base = head();
		write('note.txt', 'different base');
		git('add', 'note.txt');
		git('commit', '-m', 'advance base');
		git('push', 'origin', 'main');
		git('reset', '--hard', base);
		write(courseData, '{"pending":1}\n');
		expect(run({}, false)).toContain('main changed during the refresh');
		expect(tip()).toBe('');
		expect(calls()).toBe('');
	});
});
