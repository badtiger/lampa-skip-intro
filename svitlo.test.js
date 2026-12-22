// TZ=Europe/Kyiv node svitlo.test.js
const assert = require('assert')
const {parse, check} = require('./svitlo.js')

const T = s => Date.parse(s + '+02:00') / 1000
const day = o => Object.fromEntries(Array.from({length: 24}, (_, i) => [i + 1, o[i + 1] || 'yes']))
const json = {fact: {data: {
    [T('2026-12-22T00:00:00')]: {'GPV1.1': day({22: 'second', 23: 'no', 24: 'no'})},
    [T('2026-12-23T00:00:00')]: {'GPV1.1': day({1: 'first', 10: 'maybe', 24: 'no'})}
}}}
const s = parse(json, 'GPV1.1')

// отключение через полночь склеивается
assert.deepStrictEqual(s.list[0], {start: T('2026-12-22T21:30:00'), end: T('2026-12-23T00:30:00'), type: 1})
assert.strictEqual(s.list.length, 3)

const c = (a, b) => (check(s, T(a), T(b)) || {}).type
assert.strictEqual(c('2026-12-22T20:00:00', '2026-12-22T21:42:00'), 'lack')
assert.strictEqual(c('2026-12-22T20:00:00', '2026-12-22T21:30:00'), 'enough')
assert.strictEqual(c('2026-12-22T22:00:00', '2026-12-22T23:00:00'), 'off_now')
assert.strictEqual(c('2026-12-23T08:30:00', '2026-12-23T09:30:00'), 'maybe')
assert.strictEqual(c('2026-12-24T08:30:00', '2026-12-24T09:30:00'), undefined)
assert.strictEqual(parse(json, 'GPV9.9').list.length, 0)

// сутки, помеченные полуночью UTC, начинаются в полночь по Киеву
const utc = parse({fact: {data: {[Date.parse('2026-12-22T00:00:00Z') / 1000]: {G: day({1: 'no'})}}}}, 'G')
assert.strictEqual(utc.list[0].start, T('2026-12-22T00:00:00'))

console.log('ok')
