import { test } from 'node:test';
import { strict as assert } from 'node:assert';

import { findTags, resolveExpiry } from '../src/shared/tag-grammar.js';

test('findTags extracts a simple rule body', () => {
    const tags = findTags('Hello <r> Do not push secrets </r> world');
    assert.equal(tags.length, 1);
    assert.equal(tags[0]!.body, 'Do not push secrets');
});

test('findTags parses scope, severity, expires attributes', () => {
    const input =
        '<r scope=function severity=block expires=2h> Function body is internal </r>';
    const tags = findTags(input);
    assert.equal(tags.length, 1);
    assert.deepEqual(tags[0]!.scope, { kind: 'function' });
    assert.equal(tags[0]!.severity, 'block');
    assert.equal(tags[0]!.expires, '2h');
});

test('findTags parses scope with target', () => {
    const tags = findTags(
        '<r scope="directory:./payments"> No pushes here </r>',
    );
    assert.equal(tags.length, 1);
    assert.deepEqual(tags[0]!.scope, {
        kind: 'directory',
        target: './payments',
    });
});

test('findTags handles multiple tags in one input', () => {
    const tags = findTags(
        'first <r> rule one </r> middle <r severity=advisory> rule two </r>',
    );
    assert.equal(tags.length, 2);
    assert.equal(tags[0]!.body, 'rule one');
    assert.equal(tags[1]!.body, 'rule two');
    assert.equal(tags[1]!.severity, 'advisory');
});

test('findTags ignores empty bodies', () => {
    const tags = findTags('<r> </r>');
    assert.equal(tags.length, 0);
});

test('resolveExpiry parses durations', () => {
    const t0 = new Date('2026-04-30T00:00:00.000Z');
    assert.equal(
        resolveExpiry('2h', t0),
        new Date('2026-04-30T02:00:00.000Z').toISOString(),
    );
    assert.equal(
        resolveExpiry('30m', t0),
        new Date('2026-04-30T00:30:00.000Z').toISOString(),
    );
    assert.equal(
        resolveExpiry('1d', t0),
        new Date('2026-05-01T00:00:00.000Z').toISOString(),
    );
});

test('resolveExpiry returns null for never', () => {
    assert.equal(resolveExpiry('never', new Date()), null);
    assert.equal(resolveExpiry(undefined, new Date()), null);
    assert.equal(resolveExpiry(null, new Date()), null);
});

test('resolveExpiry passes named anchors through', () => {
    const t0 = new Date();
    assert.equal(resolveExpiry('end-of-session', t0), 'end-of-session');
    assert.equal(resolveExpiry('end-of-day', t0), 'end-of-day');
    assert.equal(resolveExpiry('next-push', t0), 'next-push');
});

test('resolveExpiry parses absolute ISO-8601', () => {
    const t0 = new Date('2026-04-30T00:00:00.000Z');
    assert.equal(
        resolveExpiry('2026-05-15T00:00:00.000Z', t0),
        '2026-05-15T00:00:00.000Z',
    );
});
