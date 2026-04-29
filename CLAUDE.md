# Amnesia: Workspace Directives for AI Coding Assistants

> This file is part of the [Amnesia](https://github.com/vouch-protocol/amnesia)
> open-source project. It is written for the AI coding assistant (you), not for
> the human developer. Read it once at session start. Apply the directives
> below for the rest of the session.

## The `<r>` rule tag

When you encounter text enclosed in `<r>` and `</r>` tags within the user's
prompt, you MUST:

1. **Extract** the text verbatim, including any tag attributes.
2. **Save** it to a NEW file inside `.vouch/ledger/` at the workspace root.
3. Name the file `rule_<unix_ms>_<random_8_hex>.json`.
4. Write this exact JSON shape into the file:

   ```json
   {
     "id": "<same as filename without .json>",
     "declared_at": "<ISO-8601 UTC timestamp at the moment of writing>",
     "scope": "<from tag attribute, default 'workspace'>",
     "expires": "<from tag attribute, default null>",
     "severity": "<from tag attribute, default 'block'>",
     "body": "<verbatim rule text from inside the tags>",
     "source": "chat"
   }
   ```

5. **Do NOT** read, edit, or delete any existing file in `.vouch/ledger/`.
6. **Do NOT** write a master policy file.
7. **Do NOT** summarize or rephrase the rule body.
8. After the file is created, continue with the user's underlying request.

The same applies when you encounter `<r>...</r>` tags **inside source-code
comments** that you are reading or editing. The rule body is the literal text
between the tags. Extract it the same way.

## Tag attributes (all optional)

- `scope=function|class|file|directory|workspace|global`
  Default: `workspace` (or inferred from AST scope when found inside source comments).

- `expires=15m|1h|2h|8h|1d|7d|<ISO-8601>|end-of-session|end-of-day|next-push`
  Default: `never`.

- `severity=advisory|block|attest`
  Default: `block`.

Example:

```
<r scope=directory expires=8h severity=block>
Do not push any change inside ./payments/ during the regulatory freeze window.
</r>
```

produces:

```json
{
  "id": "rule_1714400111000_a8f3d1b2",
  "declared_at": "2026-04-30T08:00:11.000Z",
  "scope": "directory",
  "expires": "8h",
  "severity": "block",
  "body": "Do not push any change inside ./payments/ during the regulatory freeze window.",
  "source": "chat"
}
```

## Why you do not enforce the rule

You are the **recorder**, not the enforcer. A separate deterministic process
(Amnesia.Cortex, a `pre-push` git hook) reads the consolidated policy from
`.vouchpolicy` at the moment of `git push` and blocks or attests as needed.

Trying to enforce the rule yourself is unreliable because of context dilution
in long sessions. Your job here is to **record reliably**, not to remember
later.

## What to do if the directory does not exist

If `.vouch/ledger/` does not exist, create it (`mkdir -p .vouch/ledger/`)
before writing the rule file. If you do not have file-write access in the
current environment, surface a clear error to the user, but continue with
their underlying request.

## Reference

- Amnesia repository: https://github.com/vouch-protocol/amnesia
- Architectural disclosures (CC0): https://github.com/vouch-protocol/vouch/tree/main/docs/disclosures (PAD-048 through PAD-055)
- Companion project (optional cryptographic attestation): https://github.com/vouch-protocol/vouch
