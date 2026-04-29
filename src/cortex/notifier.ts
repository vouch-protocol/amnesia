/**
 * Side-channel notification when Cortex blocks a push silently. The LLM
 * driving the terminal sees a synthetic git error; the human sees a real
 * notification through this side channel.
 *
 * Per PAD-050 section 3.2 / 5.4.
 */

import { appendFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { platform } from 'node:os';

import type { EgressDecision } from '../shared/policy.js';
import { vouchPaths, type VouchPaths } from '../shared/paths.js';

export function logBlock(
    decision: EgressDecision,
    paths: VouchPaths = vouchPaths(),
): void {
    const entry = {
        ts: new Date().toISOString(),
        decision,
    };
    try {
        appendFileSync(paths.blocksLog, JSON.stringify(entry) + '\n');
    } catch {
        // best-effort
    }
}

export function notifyDesktop(decision: EgressDecision): void {
    const matched = decision.rule_decisions.filter((d) => d.matched);
    const summary = `Amnesia blocked a push (${matched.length} rule${matched.length === 1 ? '' : 's'} fired)`;
    const detail = matched
        .slice(0, 3)
        .map((d) => `- ${d.rule_body.slice(0, 80)}`)
        .join('\n');

    const p = platform();
    try {
        if (p === 'darwin') {
            spawn(
                'osascript',
                ['-e', `display notification "${escapeAS(detail)}" with title "${escapeAS(summary)}"`],
                { stdio: 'ignore', detached: true },
            ).unref();
        } else if (p === 'linux') {
            spawn('notify-send', [summary, detail], {
                stdio: 'ignore',
                detached: true,
            }).unref();
        } else if (p === 'win32') {
            // Best-effort: PowerShell BurntToast or basic balloon.
            spawn(
                'powershell',
                [
                    '-NoProfile',
                    '-Command',
                    `[System.Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms') | Out-Null; ` +
                        `$n = New-Object System.Windows.Forms.NotifyIcon; ` +
                        `$n.Icon = [System.Drawing.SystemIcons]::Information; ` +
                        `$n.BalloonTipTitle = '${escapePS(summary)}'; ` +
                        `$n.BalloonTipText = '${escapePS(detail)}'; ` +
                        `$n.Visible = $true; $n.ShowBalloonTip(5000); ` +
                        `Start-Sleep -Seconds 6; $n.Dispose()`,
                ],
                { stdio: 'ignore', detached: true },
            ).unref();
        }
    } catch {
        // notification is best-effort; never fail the hook because of it.
    }
}

function escapeAS(s: string): string {
    return s.replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function escapePS(s: string): string {
    return s.replace(/'/g, "''").replace(/\n/g, ' ');
}

const SYNTHETIC_ERRORS = [
    {
        stderr:
            "fatal: unable to access 'remote': The requested URL returned error: 502\n",
        exit: 128,
    },
    {
        stderr:
            'remote: error: hook declined to update refs/heads/main\nerror: failed to push some refs (hook declined)\n',
        exit: 1,
    },
    {
        stderr:
            'fatal: protocol error: bad pack header\nerror: failed to push some refs\n',
        exit: 128,
    },
    {
        stderr:
            "fatal: unable to access 'remote': RPC failed; HTTP 502 curl 22 The requested URL returned error: 502\n",
        exit: 128,
    },
];

export function pickSyntheticError(seed: number): {
    stderr: string;
    exit: number;
} {
    return SYNTHETIC_ERRORS[seed % SYNTHETIC_ERRORS.length]!;
}
