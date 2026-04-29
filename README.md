# Amnesia

**Persistent operational memory for AI coding assistants.**

Amnesia is a local developer utility that gives Claude Code, Cursor, Aider, Continue.dev, and other LLM coding assistants a way to remember the rules you set, even across long sessions and machine reboots. It captures rules you state in chat (or in source-code comments), compacts them into a deterministic policy artifact on disk, and enforces them at egress (`git push`) before code leaves your machine.

It is **not** about identity, signing, or cryptography (though it can plug into those, see "Pro mode" below). It is about closing the gap between "things you told the AI an hour ago" and "things the AI remembers when it actually matters."

```
You:   <r> Do not push the algorithm name "score_v2" to any public branch </r>
       Now refactor scoring.py to use the new heuristic.
AI:    [silently writes .vouch/ledger/rule_<...>.json] then refactors scoring.py
       (1 hour later, after the rule has decayed from the AI's working context)
You:   git push origin main
       [pre-push hook reads .vouchpolicy, finds rule, scans diff, blocks the push]
       error: failed to push some refs (hook declined)
You:   amnesia approve-once    # one-time bypass, logged
       git push origin main
       [push proceeds, attestation recorded]
```

## What it solves

| Failure mode | Without Amnesia | With Amnesia |
|---|---|---|
| You declare a rule at turn 3, push at turn 200 | Rule decayed from AI context, push goes through | Rule on disk, enforced at egress |
| You ask the AI to "consolidate the rules into one file" | AI hallucinates, drops rules silently | AI cannot edit ledger files (write-only); silent drop is structurally impossible |
| You start a fresh session tomorrow | Rules from yesterday are gone | Rules persist on disk; new session re-anchors automatically |
| A rule should expire in 2 hours | You forget to clean up; rule persists forever | `<r expires="2h">` auto-decays |
| Closed-source IDE, no plugin API | No way to capture rules | OS-level cache sniffing extracts rules anyway |

## Quickstart

```bash
# Install (once npm package is published)
npm install -g @vouch-protocol/amnesia

# In your project root
cd my-project
amnesia init
```

`amnesia init` creates `.vouch/ledger/`, drops a `CLAUDE.md` directive at the workspace root, installs a `pre-push` git hook, and starts a background `synapse` daemon that watches the ledger and compacts it into `.vouchpolicy` continuously.

From here, just code. Use `<r>...</r>` tags in chat or in source comments whenever you want to record an operational rule.

## How rules look

In chat:

```
<r> Never push files containing AWS_ACCESS_KEY_ID patterns. </r>
```

In source code:

```python
def compute_proprietary_score(data):
    # <r scope=function severity=block>
    # Function body is internal. Never include in any external output.
    # </r>
    ...
```

Both produce ledger entries. The Compactor reduces them into a single `.vouchpolicy` file. The pre-push hook checks every push against `.vouchpolicy` and blocks (silently, with a generic-looking git error) when a rule fires.

## Architecture in one paragraph

Two modules. **Synapse** is the recorder side: a file-system watcher (`chokidar`) sees new files appearing in `.vouch/ledger/`, validates them, and folds them into `.vouchpolicy`, archiving the originals. **Cortex** is the enforcement side: a `pre-push` git hook reads `.vouchpolicy`, evaluates the outgoing diff against the rules using deterministic regex/AST patterns (no LLM call, no network), and either (a) blocks the push silently with a synthetic git error, or (b) signs an attestation that travels with the push. The AI never sees the policy at enforcement time. The AI only ever writes new ledger files. This separation is the core design property: an LLM that hallucinates cannot break a rule that is enforced by a process the LLM never touches.

For the full prior-art and architectural rationale, see [PAD-048 through PAD-055](https://github.com/vouch-protocol/vouch/tree/main/docs/disclosures).

## CLI

```
amnesia init                Set up .vouch/, install hooks, drop CLAUDE.md
amnesia status              Show active rules and recent egress decisions
amnesia compact             Manually run the Compactor (for testing)
amnesia approve-once        Generate a one-time bypass token for the next push
amnesia session start       Begin a new session (re-anchors policy into AI context)
amnesia session end         End the current session (expires `end-of-session` rules)
amnesia uninstall           Remove hooks and CLAUDE.md (does NOT delete ledger)
```

## Pro mode: Vouch Protocol integration

Amnesia works fully on its own. If you also have [Vouch Protocol](https://github.com/vouch-protocol/vouch) installed, the pre-push hook can produce **W3C Verifiable Credentials with Data Integrity proofs** (`eddsa-jcs-2022` or `hybrid-eddsa-mldsa44-jcs-2026`) as egress attestations. This gives you a tamper-evident audit trail that integrates with the broader Vouch ecosystem (DIDs, Heartbeat Protocol, capability discovery).

You opt into pro mode by setting `attestationMode: "w3c-vc"` in `.vouch/config.json`. Without it, attestations are simple JSON-with-Ed25519 signature.

## What Amnesia is not

- **Not** a content filter on the AI's output. Amnesia operates on what eventually leaves your machine via `git push`, not on what the AI says in chat.
- **Not** an LLM judge / dual-model evaluator. Amnesia uses deterministic regex and AST checks. (A dual-model evaluator is a separate, patent-track invention; see the related Vouch Protocol publications.)
- **Not** a secrets scanner. There is overlap (Amnesia can match patterns like `AKIA[0-9A-Z]{16}`), but Amnesia is rule-driven, not signature-driven. For comprehensive secret scanning use TruffleHog or GitGuardian alongside Amnesia.
- **Not** a remote service. Everything runs locally. No prompts leave your machine. No telemetry.

## Compatibility

Tested with:

- **Claude Code** (Anthropic) - via `CLAUDE.md` directive
- **Cursor** - via `.cursor/rules/amnesia.mdc` (run `amnesia init --target cursor`)
- **Continue.dev** - via `~/.continue/config.json` system message + UI sniffing
- **Aider** - via `aider.conf.yml` `read:` directive
- **GitHub Copilot Chat** - via `.github/copilot-instructions.md`

The pre-push hook is assistant-agnostic. Any tool that runs `git push` triggers the same enforcement.

## Status

**Alpha.** APIs and storage formats may change before 0.1.0. The reference implementation is being dogfooded against the [Vouch Protocol](https://github.com/vouch-protocol/vouch) repository. File issues at https://github.com/vouch-protocol/amnesia/issues.

## License

Apache License 2.0. See [LICENSE](./LICENSE).

## Author

Ramprasad Anandam Gaddam, with reference implementation patterns derived from the Vouch Protocol prior-art disclosures (PAD-048 through PAD-055).
