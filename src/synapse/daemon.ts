/**
 * Synapse daemon entry. Starts a long-running watcher on .vouch/ledger/.
 * Run via `tsx src/synapse/daemon.ts` or via `amnesia init` which sets up
 * a launch agent / systemd unit / pm2 entry.
 */

import { vouchPaths } from '../shared/paths.js';
import { startWatcher } from './watcher.js';

async function main(): Promise<void> {
    const paths = vouchPaths();
    process.stderr.write(
        `[amnesia.synapse] watching ${paths.ledgerDir}\n`,
    );

    const running = startWatcher(paths, {
        onCompact: (r) => {
            const n = r.policy.rules.length;
            const expired = r.expiredRuleIds.length;
            const folded = r.foldedFiles.length;
            const quarantined = r.quarantined;
            process.stderr.write(
                `[amnesia.synapse] compacted: ${n} active, ${folded} folded, ${expired} expired, ${quarantined} quarantined\n`,
            );
        },
        onError: (e) => {
            process.stderr.write(
                `[amnesia.synapse] error: ${e.message}\n`,
            );
        },
    });

    const shutdown = async (): Promise<void> => {
        process.stderr.write(`[amnesia.synapse] stopping\n`);
        await running.stop();
        process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}

main().catch((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    process.stderr.write(`[amnesia.synapse] fatal: ${msg}\n`);
    process.exit(1);
});
