/**
 * Watcher: monitors .vouch/ledger/ for new files and triggers compaction.
 * Uses chokidar so the same code runs on Linux/WSL (inotify), macOS (FSEvents),
 * and Windows (ReadDirectoryChangesW).
 */

import chokidar, { type FSWatcher } from 'chokidar';

import { vouchPaths, type VouchPaths } from '../shared/paths.js';
import { compact } from './compactor.js';

export interface WatcherOptions {
    /** Debounce window. New files arriving within this window are batched. */
    debounceMs?: number;
    /** Called after each successful compaction. */
    onCompact?: (result: ReturnType<typeof compact>) => void;
    /** Called on watcher error. */
    onError?: (e: Error) => void;
}

export interface RunningWatcher {
    watcher: FSWatcher;
    stop: () => Promise<void>;
}

export function startWatcher(
    paths: VouchPaths = vouchPaths(),
    opts: WatcherOptions = {},
): RunningWatcher {
    const debounceMs = opts.debounceMs ?? 250;
    let pending: NodeJS.Timeout | null = null;

    const trigger = (): void => {
        if (pending) clearTimeout(pending);
        pending = setTimeout(() => {
            pending = null;
            try {
                const result = compact(paths);
                opts.onCompact?.(result);
            } catch (e) {
                opts.onError?.(e as Error);
            }
        }, debounceMs);
    };

    const watcher = chokidar.watch(paths.ledgerDir, {
        ignoreInitial: false,
        awaitWriteFinish: {
            stabilityThreshold: 50,
            pollInterval: 25,
        },
        persistent: true,
    });

    watcher.on('add', () => trigger());
    watcher.on('change', () => trigger());
    watcher.on('unlink', () => trigger());
    watcher.on('error', (e) => opts.onError?.(e as Error));

    const stop = async (): Promise<void> => {
        if (pending) {
            clearTimeout(pending);
            pending = null;
        }
        await watcher.close();
    };

    return { watcher, stop };
}

/**
 * One-shot compact, useful for tests and for `amnesia compact` CLI.
 */
export function runOnce(paths: VouchPaths = vouchPaths()): ReturnType<typeof compact> {
    return compact(paths);
}
