/**
 * `amnesia approve-once` - generate a single-use bypass token that the next
 * pre-push invocation will consume. Per PAD-050 section 5.5.
 *
 * The approval is tied to a specific ref (default: current HEAD).
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execSync } from 'node:child_process';

import { ensureVouchTree, vouchPaths } from '../shared/paths.js';

export interface ApproveOnceOptions {
    ref?: string;
    reason?: string;
}

export async function approveOnce(
    opts: ApproveOnceOptions = {},
): Promise<void> {
    const paths = vouchPaths();
    ensureVouchTree(paths);
    const ref = opts.ref ?? currentHead();
    const token = {
        token: randomBytes(16).toString('hex'),
        ref,
        reason: opts.reason ?? 'approved by developer',
        issued_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
    };
    const file = join(paths.approvalsDir, `${token.token}.json`);
    writeFileSync(file, JSON.stringify(token, null, 2) + '\n');
    process.stdout.write(
        `amnesia: one-time approval written for ref ${ref} (valid 5 minutes)\n`,
    );
}

function currentHead(): string {
    try {
        return execSync('git rev-parse --abbrev-ref HEAD', {
            encoding: 'utf8',
        }).trim();
    } catch {
        return 'HEAD';
    }
}
