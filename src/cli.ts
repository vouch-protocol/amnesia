/**
 * Amnesia CLI entry. `commander` parses subcommands.
 */

import { Command } from 'commander';

import { init } from './commands/init.js';
import { status } from './commands/status.js';
import { compactCmd } from './commands/compact.js';
import { approveOnce } from './commands/approve-once.js';
import { runPrePushHook } from './cortex/pre-push.js';

export async function main(argv: string[]): Promise<void> {
    const program = new Command();
    program
        .name('amnesia')
        .description(
            'Persistent operational memory for AI coding assistants. ' +
                'Captures rules declared in chat or source comments, compacts them ' +
                'into .vouchpolicy, and enforces them at git push.',
        )
        .version('0.1.0-alpha.1');

    program
        .command('init')
        .description('Set up .vouch/, drop CLAUDE.md, install pre-push hook')
        .option(
            '--target <assistant>',
            'claude-code | cursor | aider | continue | copilot',
            'claude-code',
        )
        .option('--force', 'Overwrite existing CLAUDE.md if present')
        .action(async (opts) => {
            await init({ target: opts.target, force: !!opts.force });
        });

    program
        .command('status')
        .description('Show active rules and recent egress decisions')
        .action(async () => {
            await status();
        });

    program
        .command('compact')
        .description('Run the Compactor once (for testing or manual use)')
        .action(async () => {
            await compactCmd();
        });

    program
        .command('approve-once')
        .description('Generate a single-use bypass token for the next push')
        .option('--ref <ref>', 'Ref this approval applies to', undefined)
        .option('--reason <reason>', 'Free-text reason logged with the approval', undefined)
        .action(async (opts) => {
            await approveOnce({ ref: opts.ref, reason: opts.reason });
        });

    const hook = program
        .command('hook')
        .description('Internal: run a git hook entry point');
    hook.command('pre-push')
        .description('Internal: run the pre-push hook')
        .action(async () => {
            await runPrePushHook();
        });

    await program.parseAsync(argv);
}
