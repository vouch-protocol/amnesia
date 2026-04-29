/**
 * Parser for the <r>...</r> rule tag grammar.
 *
 * Examples:
 *   <r> Body </r>
 *   <r scope=function expires=2h severity=block> Body </r>
 *   <r scope="directory:./payments" expires="2026-05-15T00:00:00Z"> Body </r>
 */

import type { Severity, Scope, ScopeKind } from './policy.js';

export interface ParsedTag {
    body: string;
    scope?: Scope;
    expires?: string;
    severity?: Severity;
    /** Whether escalate=true was specified. See PAD-053. */
    escalate?: boolean;
}

const TAG_RE = /<r\b([^>]*)>([\s\S]*?)<\/r>/g;

export function findTags(input: string): ParsedTag[] {
    const out: ParsedTag[] = [];
    TAG_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TAG_RE.exec(input)) !== null) {
        const attrs = parseAttributes(m[1] ?? '');
        const body = (m[2] ?? '').trim();
        if (!body) continue;
        out.push({
            body,
            scope: attrs.scope,
            expires: attrs.expires,
            severity: attrs.severity,
            escalate: attrs.escalate,
        });
    }
    return out;
}

interface ParsedAttrs {
    scope?: Scope;
    expires?: string;
    severity?: Severity;
    escalate?: boolean;
}

const ATTR_RE = /(\w+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;

function parseAttributes(raw: string): ParsedAttrs {
    const out: ParsedAttrs = {};
    ATTR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ATTR_RE.exec(raw)) !== null) {
        const key = (m[1] ?? '').toLowerCase();
        const value = m[2] ?? m[3] ?? m[4] ?? '';
        switch (key) {
            case 'scope':
                out.scope = parseScope(value);
                break;
            case 'expires':
                out.expires = value;
                break;
            case 'severity':
                if (isSeverity(value)) {
                    out.severity = value;
                }
                break;
            case 'escalate':
                out.escalate = value === 'true' || value === '1';
                break;
        }
    }
    return out;
}

function parseScope(raw: string): Scope {
    // Accepted forms:
    //   "workspace"           -> {kind: workspace}
    //   "function"            -> {kind: function} (target inferred at extraction site)
    //   "directory:./foo"     -> {kind: directory, target: ./foo}
    //   "file:src/x.ts"       -> {kind: file, target: src/x.ts}
    const colon = raw.indexOf(':');
    if (colon < 0) {
        const kind = raw as ScopeKind;
        if (isScopeKind(kind)) return { kind };
        return { kind: 'workspace' };
    }
    const kind = raw.slice(0, colon) as ScopeKind;
    const target = raw.slice(colon + 1);
    if (isScopeKind(kind)) {
        return { kind, target };
    }
    return { kind: 'workspace' };
}

function isScopeKind(s: string): s is ScopeKind {
    return [
        'function',
        'class',
        'file',
        'directory',
        'workspace',
        'global',
    ].includes(s);
}

function isSeverity(s: string): s is Severity {
    return s === 'advisory' || s === 'block' || s === 'attest';
}

const DURATION_RE = /^(\d+)(ms|s|m|h|d|w)$/;

/**
 * Parse an `expires=` attribute value into an ISO-8601 timestamp relative to
 * a reference moment. Returns null if the form is "never" or not parseable.
 *
 * Accepts:
 *   - durations: "30m", "2h", "8h", "1d", "7d"
 *   - absolute ISO-8601: "2026-05-15T00:00:00Z"
 *   - named anchors: "end-of-session", "end-of-day", "next-push"
 *   - "never"
 *
 * For named anchors, returns the literal string (the Compactor handles them).
 */
export function resolveExpiry(
    raw: string | undefined | null,
    declaredAt: Date,
): string | null {
    if (!raw || raw === 'never') return null;
    if (
        raw === 'end-of-session' ||
        raw === 'end-of-day' ||
        raw === 'next-push'
    ) {
        return raw;
    }
    const m = DURATION_RE.exec(raw);
    if (m) {
        const n = parseInt(m[1] ?? '0', 10);
        const unit = m[2] ?? 'm';
        const ms = durationToMs(n, unit);
        return new Date(declaredAt.getTime() + ms).toISOString();
    }
    // Try ISO-8601
    const t = Date.parse(raw);
    if (!Number.isNaN(t)) {
        return new Date(t).toISOString();
    }
    return null;
}

function durationToMs(n: number, unit: string): number {
    switch (unit) {
        case 'ms':
            return n;
        case 's':
            return n * 1000;
        case 'm':
            return n * 60_000;
        case 'h':
            return n * 3_600_000;
        case 'd':
            return n * 86_400_000;
        case 'w':
            return n * 604_800_000;
        default:
            return 0;
    }
}
