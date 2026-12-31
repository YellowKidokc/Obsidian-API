const { test } = require('node:test')
const assert = require('node:assert/strict')
const { compile, scan } = require('../src/word-index')
const tree = compile([
  { atom_id: 'a', label: 'Grace', aliases: ['unearned grace'] },
  { atom_id: 'b', label: 'Another', aliases: ['grace'] },
  { atom_id: 'c', label: 'Faith' },
])
test('whole words, ambiguity, case, exact Unicode offsets and longest phrase', () => {
  const s = '🌿 Graceful Grace\r\nGRACE. Unearned grace. faithful'
  const hits = scan(s, tree)
  assert.deepEqual(
    hits.map((h) => h.word),
    ['Grace', 'GRACE', 'Unearned grace'],
  )
  assert.deepEqual(hits[0].ids, ['a', 'b'])
  assert.equal(hits[1].line, 2)
  for (const h of hits)
    assert.equal([...s].slice(h.start, h.end).join(''), h.word)
  assert.deepEqual(scan(s, tree), hits)
})
test('ignore metadata, code, private comments, URLs and portable copies', () => {
  const s =
    '---\ntitle: Grace\n---\n`Grace` %%Faith%% <!-- Grace --> https://a/grace\n~~~js\nGrace\n~~~\nFaith'
  assert.deepEqual(
    scan(s, tree).map((h) => h.word),
    ['Faith'],
  )
  assert.deepEqual(scan('Grace <!-- PAPER-LAB-DATA v2 x -->', tree), [])
})
