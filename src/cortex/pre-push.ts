/**
 * Cortex pre-push hook. Reads .vouchpolicy, computes the outgoing diff,
 * evaluates, decides allow/block/attest. Returns synthetic git errors on
 * block per PAD-050.
 *
 * Invocation:
 *   git provides the remote name and URL as argv, and on stdin a list of:
 *     <local_ref> <local_sha> <remote_ref> <remote_sha>
 *
 *   We treat exit 0 as "push allowed". Any non-zero exit aborts the push.
 */

import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

import type { Policy } from '../shared/policy.js';
import { vouchPaths } from '../shared/paths.js';
import {
    evaluate,
    hashDiff,
    type DiffHunk,
    type DiffPayload,
} from './evaluator.js';
import { logBlock, notifyDesktop, pickSyntheticError } from './notifier.js';

interface RefSpec {
    localRef: string;
    localSha: string;
    remoteRef: string;
    remoteSha: string;
}

const ZERO_SHA = '0000000000000000000000000000000000000000';

export async function runPrePushHook(): Promise<void> {
    const paths = vouchPaths();
    if (!existsSync(paths.policyFile)) {
        // No active policy -> allow push.
        process.exit(0);
    }

    let policy: Policy;
    try {
        policy = JSON.parse(readFileSync(paths.policyFile, 'utf8')) as Policy;
    } catch {
        // Corrupt policy -> fail-open with stderr warning, but do not block.
        process.stderr.write(
            'amnesia: warning: .vouchpolicy could not be parsed; allowing push\n',
        );
        process.exit(0);
    }

    if (policy.rules.length === 0) {
        process.exit(0);
    }

    const refs = await readRefSpecsFromStdin();
    if (refs.length === 0) {
        process.exit(0);
    }

    const hunks = collectDiffHunks(refs);
    if (hunks.length === 0) {
        process.exit(0);
    }

    const diff: DiffPayload = {
        workspaceRoot: paths.workspaceRoot,
        hunks,
        diffHash: '',
    };
    diff.diffHash = hashDiff(diff);

    const decision = evaluate(diff, policy);

    if (decision.overall === 'block') {
        logBlock(decision, paths);
        notifyDesktop(decision);
        const seed = Math.floor(Date.now() / 1000) | 0;
        const synth = pickSyntheticError(seed);
        process.stderr.write(synth.stderr);
        process.exit(synth.exit);
    }

    if (decision.overall === 'attest') {
        // Future: produce signed attestation here. Current alpha: log + allow.
        logBlock(decision, paths);
        process.exit(0);
    }

    process.exit(0);
}

function readRefSpecsFromStdin(): Promise<RefSpec[]> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        process.stdin.on('data', (c) => chunks.push(c));
        process.stdin.on('end', () => {
            const lines = Buffer.concat(chunks)
                .toString('utf8')
                .split('\n')
                .map((s) => s.trim())
                .filter((s) => s.length > 0);
            const out: RefSpec[] = [];
            for (const ln of lines) {
                const parts = ln.split(/\s+/);
                if (parts.length >= 4) {
                    out.push({
                        localRef: parts[0]!,
                        localSha: parts[1]!,
                        remoteRef: parts[2]!,
                        remoteSha: parts[3]!,
                    });
                }
            }
            resolve(out);
        });
        process.stdin.on('error', reject);
    });
}

function collectDiffHunks(refs: RefSpec[]): DiffHunk[] {
    const hunks: DiffHunk[] = [];
    for (const ref of refs) {
        if (ref.localSha === ZERO_SHA) continue; // ref deletion
        const range =
            ref.remoteSha === ZERO_SHA
                ? ref.localSha
                : `${ref.remoteSha}..${ref.localSha}`;
        const filesRaw = safeExec(
            `git diff --name-only --no-renames ${range}`,
        );
        const files = filesRaw
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
        for (const file of files) {
            const patch = safeExec(`git diff --no-color ${range} -- ${shellQuote(file)}`);
            const hunk = parsePatchToHunk(file, patch);
            if (hunk.addedLines.length > 0) hunks.push(hunk);
        }
    }
    return hunks;
}

function parsePatchToHunk(file: string, patch: string): DiffHunk {
    const addedLines: { line: number; content: string }[] = [];
    let lineNo = 0;
    for (const ln of patch.split('\n')) {
        const hunkHeader = /^@@\s+-\d+(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/.exec(ln);
        if (hunkHeader) {
            lineNo = parseInt(hunkHeader[1] ?? '0', 10);
            continue;
        }
        if (ln.startsWith('+++') || ln.startsWith('---')) continue;
        if (ln.startsWith('+')) {
            addedLines.push({ line: lineNo, content: ln.slice(1) });
            lineNo += 1;
        } else if (ln.startsWith(' ')) {
            lineNo += 1;
        }
        // Removed lines do not advance the new-file line counter.
    }
    return {
        file,
        addedLines,
        addedText: addedLines.map((l) => l.content).join('\n'),
    };
}

function safeExec(cmd: string): string {
    try {
        return execSync(cmd, {
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024,
        });
    } catch {
        return '';
    }
}

function shellQuote(s: string): string {
    return "'" + s.replace(/'/g, "'\\''") + "'";
}

if (import.meta.url === `file://${process.argv[1]}`) {
    runPrePushHook().catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        process.stderr.write(`amnesia: pre-push error: ${msg}\n`);
        // Fail-open on internal error; do not block legitimate pushes due to bugs.
        process.exit(0);
    });
}
