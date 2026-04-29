# Amnesia: Architectural Prior Art Disclosures

The architectural mechanisms underlying Amnesia were published as a defensive prior-art disclosure series in the **Vouch Protocol** repository on April 30, 2026. They are listed below for reference. Implementation in this repository follows the disclosed mechanisms.

| PAD | Title | Maps to Amnesia component |
|---|---|---|
| [PAD-048](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-048-write-only-async-context-ledger.md) | Write-Only Asynchronous Context Ledger for LLM Coding Assistants | `Synapse.Ledger`, `CLAUDE.md` directive |
| [PAD-049](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-049-decoupled-semantic-policy-extraction.md) | Decoupled Semantic Policy Extraction via Passive Source Monitoring | `Synapse.Watcher` (source-comment mode, planned alpha-2) |
| [PAD-050](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-050-zero-context-deterministic-egress-interception.md) | Zero-Context Deterministic Egress Interception | `Cortex.PrePush`, `Cortex.Notifier` |
| [PAD-051](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-051-parallel-intent-extraction-shadow-models.md) | Parallel Intent Extraction via Local Shadow Models | Optional `Synapse.Proxy` (planned beta) |
| [PAD-052](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-052-ui-state-sniffing-closed-box-ai-tools.md) | UI State Sniffing for Closed-Box AI Coding Tools | `Synapse.Sniffer` (planned beta; per-tool probe library) |
| [PAD-053](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-053-time-bounded-ephemeral-rules.md) | Time-Bounded Ephemeral Rules with Auto-Expiry | `Synapse.Compactor` expiry filter, `expires` tag attribute |
| [PAD-054](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-054-filesystem-hierarchy-policy-inheritance.md) | Filesystem-Hierarchy Policy Inheritance for AI Coding Workspaces | `shared/paths.ancestorPolicyChain`, cascade resolver |
| [PAD-055](https://github.com/vouch-protocol/vouch/blob/main/docs/disclosures/PAD-055-cross-session-policy-re-anchoring.md) | Cross-Session Policy Re-Anchoring via Pre-Flight Context Replay | `Cortex.Anchor` (planned alpha-2) |

## Why the disclosures live in `vouch-protocol/vouch`, not here

The disclosure series is part of a broader 55-PAD defensive-publication corpus covering AI agent identity, accountability, post-quantum cryptography, content provenance, and AI-coding-assistant governance. Keeping the corpus in one repository simplifies citation, indexing, and the W3C-CCG submission process. Amnesia is the reference implementation for PADs 048-055; the canonical text of the disclosures lives upstream.

## Inventions explicitly **not** implemented in Amnesia

A small set of related inventions are deliberately **not** implemented in this repository or disclosed publicly. They are reserved for separate handling. Specifically: stateless dual-model evaluation, AI-invisible cryptographic honeytokens, cryptographic handshake via injected pre-flight prompts, AI-generated negative test vectors, and reverse tool manifests with cryptographic denied-tool mocking. If you encounter a third party offering features that resemble these descriptions, the implementations are not derived from Amnesia.

## License

Apache 2.0. Same as the rest of Amnesia.
