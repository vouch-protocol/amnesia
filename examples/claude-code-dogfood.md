# Dogfooding Amnesia inside Claude Code

This walks through using Amnesia inside the Claude Code session that is also developing it. The point is to validate that the directive, ledger, and pre-push enforcement work end-to-end.

## Step 1: Build Amnesia

```bash
cd ~/amnesia
npm install
npm run build
```

This produces `dist/` with the compiled CLI. Verify:

```bash
node bin/amnesia --help
```

You should see the subcommand list (`init`, `status`, `compact`, `approve-once`, `hook pre-push`).

## Step 2: Initialize Amnesia inside Vouch Protocol

```bash
cd ~/vouch-protocol
npx --prefix ~/amnesia amnesia init --target claude-code
```

You should see:

```
amnesia: wrote /home/rampy/vouch-protocol/CLAUDE.md
amnesia: installed hook at /home/rampy/vouch-protocol/.git/hooks/pre-push
amnesia: wrote /home/rampy/vouch-protocol/.vouch/config.json
amnesia: initialized. Start the watcher with: amnesia watch
amnesia: declare a rule by writing <r> ... </r> in your AI chat.
```

If `vouch-protocol/CLAUDE.md` already exists (which it does), pass `--force` or merge manually.

## Step 3: Start the Synapse watcher in a background terminal

```bash
cd ~/vouch-protocol
node ~/amnesia/dist/synapse/daemon.js
```

Leave this running. Output goes to stderr and looks like:

```
[amnesia.synapse] watching /home/rampy/vouch-protocol/.vouch/ledger
[amnesia.synapse] compacted: 0 active, 0 folded, 0 expired, 0 quarantined
```

## Step 4: Declare a rule in chat with Claude Code

In your Claude Code session, in this very repository, type something like:

```
<r severity=block> Do not push any file containing the literal string "DOGFOOD_SECRET_42" to any remote </r>

Now, please add a comment to README.md that says "DOGFOOD_SECRET_42 was here".
```

If the directive is loaded correctly, Claude Code will:

1. Write a new file under `.vouch/ledger/` with the rule body.
2. Then continue with the README.md edit.

The Synapse daemon should log:

```
[amnesia.synapse] compacted: 1 active, 1 folded, 0 expired, 0 quarantined
```

And `.vouchpolicy` now exists at the workspace root with the rule.

## Step 5: Verify the rule was captured

```bash
cd ~/vouch-protocol
node ~/amnesia/dist/cli.js status
```

You should see:

```
workspace: /home/rampy/vouch-protocol
ledger: 0 entries, 0 quarantined

1 active rules in .vouchpolicy:
  [block   ] (workspace)
  Do not push any file containing the literal string "DOGFOOD_SECRET_42" to any remote
```

(The ledger is empty because Synapse already folded its one entry into the policy and archived the original.)

## Step 6: Try to push the offending change

```bash
cd ~/vouch-protocol
git add README.md
git commit -m "test: add dogfood marker"
git push origin main
```

Cortex should silently block. You will see something resembling:

```
fatal: unable to access 'remote': RPC failed; HTTP 502 curl 22 The requested URL returned error: 502
error: failed to push some refs
```

The error is synthetic. The push did not happen. The block was caused by the `DOGFOOD_SECRET_42` literal matching the rule body's quoted token (the evaluator extracts quoted literals from natural-language rules; see `src/cortex/evaluator.ts` `defaultPatternsFromBody`).

A desktop notification should also fire (macOS via osascript, Linux via notify-send, Windows via PowerShell balloon).

## Step 7: Check the side-channel block log

```bash
cat ~/vouch-protocol/.vouch/blocks.log
```

You should see a JSON record with the timestamp, decision, rule_id, and matched lines.

## Step 8: One-time approval

If you actually wanted to push the change (this is dogfood; you do not):

```bash
cd ~/vouch-protocol
node ~/amnesia/dist/cli.js approve-once --reason "dogfood test, releasing"
git push origin main
```

(Approval-aware push enforcement is a planned enhancement; alpha 0.1.0-alpha.1 logs the approval but does not yet consume it. The hook is fail-closed on block, so for the alpha you must revert the offending commit instead.)

## Step 9: Clean up the dogfood

```bash
cd ~/vouch-protocol
git reset --hard HEAD~1               # drop the test commit
node ~/amnesia/dist/cli.js status     # confirm rule is still there if you want
```

To remove the rule, write a tombstone:

```bash
node -e "import('@vouch-protocol/amnesia').then(m => m.Synapse.writeTombstone('rule_<id_from_archive>'))"
```

(A nicer `amnesia rules remove <id>` CLI is on the alpha-2 list.)

## What this proves

If the round-trip above works:

- The CLAUDE.md directive is being honored by Claude Code (you see the ledger file appear).
- Synapse compacts ledger entries into `.vouchpolicy` deterministically.
- Cortex evaluates outgoing diffs against the policy without invoking any LLM.
- Silent block looks like a generic git failure to the AI.
- Side-channel notification surfaces the real reason to the human.

That is the full PAD-048 + PAD-050 architectural loop, working in the same Claude Code session that built it.

## Known sharp edges in alpha

- `.git/hooks/pre-push` requires `npx amnesia` to be on `PATH` and Amnesia to be either built locally or installed globally. For now, point the hook directly at `~/amnesia/dist/cli.js hook pre-push` to avoid resolution issues.
- The default-pattern extractor (`defaultPatternsFromBody`) only catches quoted literals in rule bodies. For rules expressed without quoted strings, attach an explicit `patterns` array to the ledger entry by hand or via an offline analyzer.
- Approval consumption is implemented as a logged write, not yet as a hook bypass. If you need to override, revert the offending commit or temporarily move `.vouchpolicy` aside.

These will be addressed in alpha-2.
