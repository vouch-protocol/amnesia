/**
 * `amnesia compact` - run the Compactor once.
 */

import { runOnce } from '../synapse/watcher.js';

export async function compactCmd(): Promise<void> {
    const r = runOnce();
    process.stdout.write(
        `compacted: ${r.policy.rules.length} active rules, ${r.foldedFiles.length} folded, ${r.expiredRuleIds.length} expired, ${r.quarantined} quarantined\n`,
    );
}
