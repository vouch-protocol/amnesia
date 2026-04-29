/**
 * Ledger I/O. Per PAD-048, ledger entries are immutable: written once,
 * never edited or deleted by the LLM. The Compactor moves them to archive
 * after folding into .vouchpolicy.
 */

import {
    chmodSync,
    existsSync,
    readFileSync,
    readdirSync,
    renameSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

import type { LedgerEntry, Rule, Tombstone } from '../shared/policy.js';
import { ensureVouchTree, vouchPaths, type VouchPaths } from '../shared/paths.js';

export function writeRule(
    rule: Omit<Rule, 'id' | 'declared_at'> & {
        id?: string;
        declared_at?: string;
    },
    paths: VouchPaths = vouchPaths(),
): string {
    ensureVouchTree(paths);
    const declared_at = rule.declared_at ?? new Date().toISOString();
    const id = rule.id ?? newRuleId();
    const full: Rule = {
        ...rule,
        id,
        declared_at,
    } as Rule;
    const file = join(paths.ledgerDir, `${id}.json`);
    writeFileSync(file, JSON.stringify(full, null, 2) + '\n', { flag: 'wx' });
    try {
        chmodSync(file, 0o444);
    } catch {
        // Best-effort. Some filesystems (Windows, WSL across mounts) ignore chmod.
    }
    return id;
}

export function writeTombstone(
    rule_id: string,
    reason: Tombstone['reason'] = 'source-removed',
    paths: VouchPaths = vouchPaths(),
): string {
    ensureVouchTree(paths);
    const declared_at = new Date().toISOString();
    const id = `tomb_${Date.now()}_${randomHex(8)}`;
    const tomb: Tombstone = {
        type: 'tombstone',
        rule_id,
        declared_at,
        reason,
    };
    const file = join(paths.ledgerDir, `${id}.json`);
    writeFileSync(file, JSON.stringify(tomb, null, 2) + '\n', { flag: 'wx' });
    try {
        chmodSync(file, 0o444);
    } catch {
        // ignore
    }
    return id;
}

export function readLedgerEntries(paths: VouchPaths = vouchPaths()): {
    entries: LedgerEntry[];
    files: string[];
    quarantined: Array<{ file: string; error: string }>;
} {
    if (!existsSync(paths.ledgerDir)) {
        return { entries: [], files: [], quarantined: [] };
    }
    const names = readdirSync(paths.ledgerDir).filter((n) => n.endsWith('.json'));
    const entries: LedgerEntry[] = [];
    const files: string[] = [];
    const quarantined: Array<{ file: string; error: string }> = [];
    for (const name of names) {
        const file = join(paths.ledgerDir, name);
        try {
            const raw = readFileSync(file, 'utf8');
            const parsed = JSON.parse(raw) as LedgerEntry;
            if (validateEntry(parsed)) {
                entries.push(parsed);
                files.push(file);
            } else {
                quarantined.push({ file, error: 'invalid shape' });
            }
        } catch (e) {
            quarantined.push({ file, error: (e as Error).message });
        }
    }
    return { entries, files, quarantined };
}

export function archiveLedgerFile(
    file: string,
    paths: VouchPaths = vouchPaths(),
): void {
    ensureVouchTree(paths);
    const day = new Date().toISOString().slice(0, 10);
    const archDayDir = join(paths.archiveDir, day);
    if (!existsSync(archDayDir)) {
        // mkdir recursive via paths helper:
        ensureVouchTree(paths);
        // Now ensure the dated subdir specifically
        try {
            require('node:fs').mkdirSync(archDayDir, { recursive: true });
        } catch {
            // ignore
        }
    }
    const base = file.split(/[\\/]/).pop()!;
    const dest = join(archDayDir, base);
    try {
        chmodSync(file, 0o644); // restore writable for the move
    } catch {
        // ignore
    }
    renameSync(file, dest);
}

export function quarantineLedgerFile(
    file: string,
    error: string,
    paths: VouchPaths = vouchPaths(),
): void {
    ensureVouchTree(paths);
    const base = file.split(/[\\/]/).pop()!;
    const dest = join(paths.quarantineDir, `${Date.now()}_${base}`);
    try {
        chmodSync(file, 0o644);
    } catch {
        // ignore
    }
    try {
        renameSync(file, dest);
        const sidecar = dest + '.error.txt';
        writeFileSync(sidecar, error + '\n');
    } catch {
        // ignore; the entry remains in the ledger and will be retried.
    }
}

function newRuleId(): string {
    return `rule_${Date.now()}_${randomHex(8)}`;
}

function randomHex(bytes: number): string {
    return randomBytes(Math.ceil(bytes / 2))
        .toString('hex')
        .slice(0, bytes);
}

function validateEntry(e: unknown): e is LedgerEntry {
    if (!e || typeof e !== 'object') return false;
    const obj = e as Record<string, unknown>;
    if (obj.type === 'tombstone') {
        return (
            typeof obj.rule_id === 'string' &&
            typeof obj.declared_at === 'string'
        );
    }
    return (
        typeof obj.id === 'string' &&
        typeof obj.declared_at === 'string' &&
        typeof obj.body === 'string' &&
        typeof obj.severity === 'string'
    );
}

export function ledgerFileAge(file: string): number {
    try {
        const st = statSync(file);
        return Date.now() - st.mtimeMs;
    } catch {
        return 0;
    }
}
