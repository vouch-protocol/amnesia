/**
 * Path resolution helpers. The .vouch/ directory tree:
 *
 *   <workspace>/
 *     .vouch/
 *       ledger/                  immutable per-rule files
 *       archive/<date>/          compacted-then-archived rules
 *       expired/<date>/          expired rules (PAD-053)
 *       quarantine/              malformed entries
 *       blocks.log               side-channel block log
 *       expiry-events.log        rule expiry events
 *       session-anchors.log      cross-session anchor events (PAD-055)
 *       merge-audit.log          policy-inheritance merge events (PAD-054)
 *       approvals/               one-time bypass tokens
 *       cache/                   resolved-policy cache
 *     .vouchpolicy               consolidated active policy artifact
 */

import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export interface VouchPaths {
    workspaceRoot: string;
    vouchDir: string;
    ledgerDir: string;
    archiveDir: string;
    expiredDir: string;
    quarantineDir: string;
    approvalsDir: string;
    cacheDir: string;
    policyFile: string;
    blocksLog: string;
    expiryEventsLog: string;
    sessionAnchorsLog: string;
    mergeAuditLog: string;
    configFile: string;
}

const WORKSPACE_MARKERS = ['.git', '.vouch/workspace-root', 'package.json'];

export function findWorkspaceRoot(start: string = process.cwd()): string {
    let cur = resolve(start);
    while (true) {
        for (const marker of WORKSPACE_MARKERS) {
            if (existsSync(join(cur, marker))) {
                return cur;
            }
        }
        const parent = dirname(cur);
        if (parent === cur) {
            return resolve(start); // No marker found; use the starting dir.
        }
        cur = parent;
    }
}

export function vouchPaths(workspaceRoot?: string): VouchPaths {
    const root = workspaceRoot
        ? resolve(workspaceRoot)
        : findWorkspaceRoot();
    const vouchDir = join(root, '.vouch');
    return {
        workspaceRoot: root,
        vouchDir,
        ledgerDir: join(vouchDir, 'ledger'),
        archiveDir: join(vouchDir, 'archive'),
        expiredDir: join(vouchDir, 'expired'),
        quarantineDir: join(vouchDir, 'quarantine'),
        approvalsDir: join(vouchDir, 'approvals'),
        cacheDir: join(vouchDir, 'cache'),
        policyFile: join(root, '.vouchpolicy'),
        blocksLog: join(vouchDir, 'blocks.log'),
        expiryEventsLog: join(vouchDir, 'expiry-events.log'),
        sessionAnchorsLog: join(vouchDir, 'session-anchors.log'),
        mergeAuditLog: join(vouchDir, 'merge-audit.log'),
        configFile: join(vouchDir, 'config.json'),
    };
}

export function ensureVouchTree(paths: VouchPaths): void {
    for (const dir of [
        paths.vouchDir,
        paths.ledgerDir,
        paths.archiveDir,
        paths.expiredDir,
        paths.quarantineDir,
        paths.approvalsDir,
        paths.cacheDir,
    ]) {
        if (!existsSync(dir)) {
            mkdirSync(dir, { recursive: true });
        }
    }
}

export function isWorkspace(path: string): boolean {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
}

/**
 * Walks ancestors from `start` to the workspace root, returning the chain of
 * directories that contain a .vouchpolicy file. Used by the policy
 * inheritance resolver (PAD-054).
 */
export function ancestorPolicyChain(start: string): string[] {
    const chain: string[] = [];
    let cur = resolve(start);
    let safety = 64;
    while (safety-- > 0) {
        if (existsSync(join(cur, '.vouchpolicy'))) {
            chain.push(cur);
        }
        // Stop at workspace root
        const isRoot = WORKSPACE_MARKERS.some((m) =>
            existsSync(join(cur, m)),
        );
        if (isRoot && cur !== start) break;
        const parent = dirname(cur);
        if (parent === cur) break;
        cur = parent;
    }
    return chain;
}
