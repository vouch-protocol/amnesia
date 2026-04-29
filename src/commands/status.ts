/**
 * `amnesia status` - show active rules and recent egress decisions.
 */

import { existsSync, readFileSync } from 'node:fs';

import type { Policy } from '../shared/policy.js';
import { vouchPaths } from '../shared/paths.js';
import { readLedgerEntries } from '../synapse/ledger.js';

export async function status(): Promise<void> {
    const paths = vouchPaths();
    const out = process.stdout;

    out.write(`workspace: ${paths.workspaceRoot}\n`);

    const ledger = readLedgerEntries(paths);
    out.write(
        `ledger: ${ledger.entries.length} entries, ${ledger.quarantined.length} quarantined\n`,
    );

    if (existsSync(paths.policyFile)) {
        try {
            const policy = JSON.parse(
                readFileSync(paths.policyFile, 'utf8'),
            ) as Policy;
            out.write(
                `\n${policy.rules.length} active rules in .vouchpolicy:\n`,
            );
            for (const r of policy.rules) {
                const sev = r.severity.padEnd(8);
                const scope =
                    r.scope.kind +
                    (r.scope.target ? ':' + r.scope.target : '');
                const expiry = r.expires ? ` expires=${r.expires}` : '';
                out.write(
                    `  [${sev}] (${scope})${expiry}\n  ${r.body}\n\n`,
                );
            }
        } catch (e) {
            out.write(`\n.vouchpolicy is unreadable: ${(e as Error).message}\n`);
        }
    } else {
        out.write(
            '\nno .vouchpolicy yet. Run `amnesia compact` or start the watcher.\n',
        );
    }

    if (existsSync(paths.blocksLog)) {
        const lines = readFileSync(paths.blocksLog, 'utf8').trim().split('\n');
        const recent = lines.slice(-5);
        if (recent.length > 0 && recent[0] !== '') {
            out.write(`\nrecent blocks:\n`);
            for (const ln of recent) {
                try {
                    const ev = JSON.parse(ln) as {
                        ts: string;
                        decision: { overall: string; block_reason?: string };
                    };
                    out.write(
                        `  ${ev.ts}  ${ev.decision.overall}  ${ev.decision.block_reason ?? ''}\n`,
                    );
                } catch {
                    // skip malformed lines
                }
            }
        }
    }
}
