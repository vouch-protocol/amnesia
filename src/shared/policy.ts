/**
 * Core type definitions for Amnesia policy rules and ledger entries.
 *
 * The policy schema is intentionally minimal so that hand-edited rules,
 * AI-recorded rules, and machine-generated rules all land in the same
 * canonical shape.
 */

export type Severity = 'advisory' | 'block' | 'attest';

export type ScopeKind =
    | 'function'
    | 'class'
    | 'file'
    | 'directory'
    | 'workspace'
    | 'global';

export interface Scope {
    kind: ScopeKind;
    /**
     * Target identifier for the scope. For 'function' it is the function name
     * (qualified with file path), for 'file' or 'directory' it is the path
     * relative to the workspace root, for 'workspace' or 'global' it is empty.
     */
    target?: string;
}

export type ExpiryAtom =
    | { kind: 'never' }
    | { kind: 'duration'; durationMs: number }
    | { kind: 'absolute'; atIso: string }
    | { kind: 'end-of-session' }
    | { kind: 'end-of-day' }
    | { kind: 'next-push' };

/**
 * A single rule as it sits in the ledger or in the consolidated .vouchpolicy.
 *
 * Ledger entries are immutable per-rule files. The Compactor folds them into
 * a single .vouchpolicy artifact for the egress hook to consume.
 */
export interface Rule {
    /** Unique identifier; matches the ledger filename without the .json extension. */
    id: string;
    /** ISO-8601 timestamp at the moment the rule was written. */
    declared_at: string;
    /** Scope of applicability. */
    scope: Scope;
    /** Optional expiry. Null/absent means "never". */
    expires?: string | null;
    /** What the egress hook should do on a match. */
    severity: Severity;
    /** Verbatim natural-language rule body. */
    body: string;
    /**
     * Provenance of the rule. 'chat' for chat-tag, 'source:<file>:<line>' for
     * source-comment extraction, 'proxy' for shadow-model extraction,
     * 'sniff:<app>' for UI state sniffing.
     */
    source: string;
    /**
     * Optional structured patterns that the egress evaluator can match
     * deterministically. Generated either by the developer, by a side script,
     * or (in pro mode) by an offline analyzer.
     */
    patterns?: Pattern[];
    /**
     * Optional flag controlling whether severity escalates from 'block' to
     * 'attest' in the final 10% of the rule's lifetime. See PAD-053.
     */
    escalate?: boolean;
}

export interface Pattern {
    kind: 'regex' | 'literal' | 'glob' | 'ast';
    /** The pattern string. For 'regex', a JavaScript regex source. */
    value: string;
    /** Optional regex flags for kind='regex'. */
    flags?: string;
    /** Human description of what the pattern matches. */
    description?: string;
}

/**
 * The compacted on-disk policy artifact written by Synapse and consumed by
 * Cortex.
 */
export interface Policy {
    version: 1;
    generated_at: string;
    workspace_root: string;
    /** All rules currently active (post-expiry filter). */
    rules: Rule[];
    /**
     * Optional inheritance directive. See PAD-054.
     * 'union' (default): inherit all parent rules.
     * 'none': do not inherit from any ancestor.
     * 'explicit': inherit only the rules whose ids appear in inherit_from.
     */
    inherit?: 'union' | 'none' | 'explicit';
    inherit_from?: string[];
}

/**
 * A tombstone entry written to the ledger by the source-comment extractor when
 * a rule is removed from a source file. The Compactor consumes tombstones to
 * remove the corresponding rule from the active policy.
 */
export interface Tombstone {
    type: 'tombstone';
    rule_id: string;
    declared_at: string;
    reason: 'source-removed' | 'expired' | 'manual';
}

export type LedgerEntry = Rule | Tombstone;

/**
 * A decision produced by the Cortex evaluator for a single rule against a
 * single diff hunk.
 */
export interface RuleDecision {
    rule_id: string;
    rule_body: string;
    severity: Severity;
    matched: boolean;
    matched_patterns: string[];
    matched_lines: { file: string; line: number; content: string }[];
}

export interface EgressDecision {
    workspace: string;
    decided_at: string;
    diff_hash: string;
    policy_hash: string;
    rule_decisions: RuleDecision[];
    overall: 'allow' | 'block' | 'attest';
    block_reason?: string;
}

export const DEFAULT_SEVERITY: Severity = 'block';
export const DEFAULT_SCOPE: Scope = { kind: 'workspace' };
