/**
 * Public API surface. CLI users go through bin/amnesia. Programmatic
 * consumers (e.g., a Vouch Protocol pro-mode integration) import from here.
 */

export * as Synapse from './synapse/index.js';
export * as Cortex from './cortex/index.js';
export type {
    Rule,
    Tombstone,
    LedgerEntry,
    Policy,
    Pattern,
    Severity,
    Scope,
    ScopeKind,
    EgressDecision,
    RuleDecision,
} from './shared/policy.js';
export {
    findTags,
    resolveExpiry,
    type ParsedTag,
} from './shared/tag-grammar.js';
export {
    findWorkspaceRoot,
    vouchPaths,
    ensureVouchTree,
    ancestorPolicyChain,
    type VouchPaths,
} from './shared/paths.js';
export { main as runCli } from './cli.js';
