/**
 * Compactor: reads ledger entries, applies expiry, applies tombstones,
 * resolves scope conflicts, writes consolidated .vouchpolicy.
 *
 * Per PAD-048 section 3.4 and PAD-053 section 3.2.
 */

import { writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

import type {
    LedgerEntry,
    Policy,
    Rule,
    Tombstone,
} from '../shared/policy.js';
import { vouchPaths, ensureVouchTree, type VouchPaths } from '../shared/paths.js';
import {
    archiveLedgerFile,
    quarantineLedgerFile,
    readLedgerEntries,
} from './ledger.js';

export interface CompactionResult {
    policy: Policy;
    foldedFiles: string[];
    expiredRuleIds: string[];
    quarantined: number;
}

export function compact(paths: VouchPaths = vouchPaths()): CompactionResult {
    ensureVouchTree(paths);
    const { entries, files, quarantined } = readLedgerEntries(paths);

    // Pair entries with their backing files for archive.
    const fileByIndex = new Map<LedgerEntry, string>();
    entries.forEach((e, i) => fileByIndex.set(e, files[i]!));

    // Quarantine malformed first.
    for (const q of quarantined) {
        quarantineLedgerFile(q.file, q.error, paths);
    }

    // Split into rules and tombstones.
    const tombstoneIds = new Set<string>();
    const ruleEntries: Rule[] = [];
    for (const e of entries) {
        if (isTombstone(e)) {
            tombstoneIds.add(e.rule_id);
        } else {
            ruleEntries.push(e);
        }
    }

    // Apply tombstones: drop any rule whose id is tombstoned.
    const liveRules = ruleEntries.filter((r) => !tombstoneIds.has(r.id));

    // Apply expiry.
    const now = new Date();
    const active: Rule[] = [];
    const expiredIds: string[] = [];
    for (const r of liveRules) {
        if (isExpired(r, now)) {
            expiredIds.push(r.id);
            logExpiryEvent(paths, r, now);
        } else {
            active.push(r);
        }
    }

    // Resolve scope conflicts: same (scope.kind, scope.target) tuple.
    const byScope = new Map<string, Rule>();
    for (const r of active.sort(byDeclaredAtAsc)) {
        const key = scopeKey(r);
        // Last writer wins per (scope, body)
        byScope.set(`${key}|${r.body}`, r);
    }
    const finalRules = Array.from(byScope.values());

    // Build policy artifact.
    const policy: Policy = {
        version: 1,
        generated_at: new Date().toISOString(),
        workspace_root: paths.workspaceRoot,
        rules: finalRules,
    };

    // Write atomically.
    const tmp = paths.policyFile + '.tmp';
    writeFileSync(tmp, JSON.stringify(policy, null, 2) + '\n');
    try {
        require('node:fs').renameSync(tmp, paths.policyFile);
    } catch (e) {
        // On some filesystems rename across paths can fail; fall back to write.
        writeFileSync(paths.policyFile, JSON.stringify(policy, null, 2) + '\n');
    }

    // Archive every ledger file we successfully consumed.
    const folded: string[] = [];
    for (const e of entries) {
        const f = fileByIndex.get(e);
        if (!f) continue;
        try {
            archiveLedgerFile(f, paths);
            folded.push(f);
        } catch {
            // best-effort
        }
    }

    return {
        policy,
        foldedFiles: folded,
        expiredRuleIds: expiredIds,
        quarantined: quarantined.length,
    };
}

export function policyHash(p: Policy): string {
    const canonical = JSON.stringify(p);
    return 'sha256-' + createHash('sha256').update(canonical).digest('hex');
}

function isTombstone(e: LedgerEntry): e is Tombstone {
    return (e as Tombstone).type === 'tombstone';
}

function isExpired(r: Rule, now: Date): boolean {
    if (!r.expires) return false;
    if (
        r.expires === 'end-of-session' ||
        r.expires === 'end-of-day' ||
        r.expires === 'next-push'
    ) {
        // Named anchors: handled by session/push hooks, not by wall-clock.
        return false;
    }
    const t = Date.parse(r.expires);
    if (Number.isNaN(t)) return false;
    return now.getTime() >= t;
}

function scopeKey(r: Rule): string {
    return `${r.scope.kind}|${r.scope.target ?? ''}`;
}

function byDeclaredAtAsc(a: Rule, b: Rule): number {
    return a.declared_at.localeCompare(b.declared_at);
}

function logExpiryEvent(paths: VouchPaths, r: Rule, now: Date): void {
    const ev = {
        ts: now.toISOString(),
        id: r.id,
        declared_at: r.declared_at,
        expired_at: r.expires,
        scope: r.scope,
        severity: r.severity,
        body_first_60: r.body.slice(0, 60),
    };
    try {
        appendFileSync(paths.expiryEventsLog, JSON.stringify(ev) + '\n');
    } catch {
        // best-effort
    }
}

export function policyExists(paths: VouchPaths = vouchPaths()): boolean {
    return existsSync(paths.policyFile);
}
