/**
 * Cortex evaluator: deterministic regex/literal/glob matching of a code diff
 * against the active policy. NO LLM call. Pure function.
 *
 * Per PAD-050.
 */

import { createHash } from 'node:crypto';

import type {
    EgressDecision,
    Policy,
    Rule,
    RuleDecision,
    Pattern,
} from '../shared/policy.js';

export interface DiffHunk {
    /** Path of the file being changed, relative to workspace root. */
    file: string;
    /** Added lines (the "+" lines from a unified diff). One entry per line. */
    addedLines: { line: number; content: string }[];
    /** The full added-content string (joined for cross-line patterns). */
    addedText: string;
}

export interface DiffPayload {
    workspaceRoot: string;
    hunks: DiffHunk[];
    /** SHA-256 of the canonical diff representation. */
    diffHash: string;
}

export function evaluate(diff: DiffPayload, policy: Policy): EgressDecision {
    const decisions: RuleDecision[] = [];
    let overall: 'allow' | 'block' | 'attest' = 'allow';
    let blockReason: string | undefined;

    for (const rule of policy.rules) {
        const decision = evaluateRule(diff, rule);
        decisions.push(decision);
        if (decision.matched) {
            if (rule.severity === 'block' && overall !== 'block') {
                overall = 'block';
                blockReason = `rule ${rule.id} matched: ${rule.body.slice(0, 80)}`;
            } else if (rule.severity === 'attest' && overall === 'allow') {
                overall = 'attest';
            }
        }
    }

    const result: EgressDecision = {
        workspace: policy.workspace_root,
        decided_at: new Date().toISOString(),
        diff_hash: diff.diffHash,
        policy_hash: hashPolicy(policy),
        rule_decisions: decisions,
        overall,
    };
    if (blockReason) result.block_reason = blockReason;
    return result;
}

function evaluateRule(diff: DiffPayload, rule: Rule): RuleDecision {
    const inScope = (file: string): boolean => {
        const k = rule.scope.kind;
        const t = rule.scope.target;
        if (k === 'workspace' || k === 'global') return true;
        if (!t) return true;
        if (k === 'file') return file === t || file.endsWith('/' + t);
        if (k === 'directory') return file.startsWith(t.replace(/^\.\//, ''));
        // function/class scopes: not applied here without an AST diff;
        // those are tested by the more sophisticated evaluator (future work).
        return true;
    };

    const matchedPatterns: string[] = [];
    const matchedLines: RuleDecision['matched_lines'] = [];

    const patterns = rule.patterns ?? defaultPatternsFromBody(rule);

    for (const hunk of diff.hunks) {
        if (!inScope(hunk.file)) continue;
        for (const pattern of patterns) {
            const matches = matchPattern(pattern, hunk);
            if (matches.length > 0) {
                matchedPatterns.push(patternLabel(pattern));
                for (const m of matches) {
                    matchedLines.push({
                        file: hunk.file,
                        line: m.line,
                        content: m.content,
                    });
                }
            }
        }
    }

    return {
        rule_id: rule.id,
        rule_body: rule.body,
        severity: rule.severity,
        matched: matchedPatterns.length > 0,
        matched_patterns: matchedPatterns,
        matched_lines: matchedLines,
    };
}

function matchPattern(
    pattern: Pattern,
    hunk: DiffHunk,
): { line: number; content: string }[] {
    const out: { line: number; content: string }[] = [];
    if (pattern.kind === 'regex') {
        let re: RegExp;
        try {
            re = new RegExp(pattern.value, pattern.flags ?? 'm');
        } catch {
            return out;
        }
        for (const ln of hunk.addedLines) {
            re.lastIndex = 0;
            if (re.test(ln.content)) out.push(ln);
        }
        return out;
    }
    if (pattern.kind === 'literal') {
        const needle = pattern.value;
        for (const ln of hunk.addedLines) {
            if (ln.content.includes(needle)) out.push(ln);
        }
        return out;
    }
    if (pattern.kind === 'glob') {
        // Globs are intended for filename matching, not content. If a glob
        // matches the file path, every added line is reported once.
        const re = globToRegExp(pattern.value);
        if (re.test(hunk.file)) {
            for (const ln of hunk.addedLines) out.push(ln);
        }
        return out;
    }
    if (pattern.kind === 'ast') {
        // AST patterns require a parser per language. Reserved for future;
        // current implementation falls back to literal substring match.
        for (const ln of hunk.addedLines) {
            if (ln.content.includes(pattern.value)) out.push(ln);
        }
        return out;
    }
    return out;
}

function defaultPatternsFromBody(rule: Rule): Pattern[] {
    // When the developer states a rule in natural language without explicit
    // patterns, try to extract obvious literal tokens that the rule mentions.
    // This is conservative: we only auto-extract quoted strings and clearly
    // identifier-shaped tokens. Anything else needs explicit `patterns` on the
    // rule (added by hand or by an offline analyzer).
    const out: Pattern[] = [];
    const quoted = rule.body.match(/"([^"]+)"|'([^']+)'/g);
    if (quoted) {
        for (const q of quoted) {
            const v = q.replace(/^['"]|['"]$/g, '');
            if (v.length >= 3) {
                out.push({
                    kind: 'literal',
                    value: v,
                    description: `auto: quoted literal from rule body`,
                });
            }
        }
    }
    return out;
}

function patternLabel(p: Pattern): string {
    return `${p.kind}:${p.value.slice(0, 40)}`;
}

function globToRegExp(glob: string): RegExp {
    let s = '^';
    for (const ch of glob) {
        if (ch === '*') s += '.*';
        else if (ch === '?') s += '.';
        else if ('.+()[]{}|^$\\'.includes(ch)) s += '\\' + ch;
        else s += ch;
    }
    s += '$';
    return new RegExp(s);
}

export function hashPolicy(p: Policy): string {
    return 'sha256-' + createHash('sha256').update(JSON.stringify(p)).digest('hex');
}

export function hashDiff(d: DiffPayload): string {
    const canonical = JSON.stringify({
        workspaceRoot: d.workspaceRoot,
        hunks: d.hunks.map((h) => ({
            file: h.file,
            added: h.addedText,
        })),
    });
    return 'sha256-' + createHash('sha256').update(canonical).digest('hex');
}
