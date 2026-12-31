const { test } = require('node:test')
const assert = require('node:assert/strict')
const { demo } = require('./atoms-demo.cjs')
const A = require('../src/atoms')
const { fresh, validate, copy, preserve, hash } = require('../src/record')
const { privateEdition, render, extract } = require('../src/portable')
const { scan, transfer, readingPacket, review } = require('../src/reasoning')
const { batch } = require('../src/analysis')
const fs = require('node:fs')
const options = {
  atom_id: 'SUF',
  sense_id: 'SUF-LOSS',
  role: 'PRO',
  scope: 'local',
  argument_id: 'a',
}
test('one unexplained switch, one bridge, no inferred identity', async () => {
  const r = await demo(),
    d = A.drawer(r)
  assert.equal(d.subjects.length, 1)
  assert.equal(d.subjects[0].meanings[0].uses.length, 2)
  assert.match(d.alerts[0], /justifies/)
  assert.match(d.alerts[1], /named bridge/)
  const old = copy(r)
  r.atoms.occurrences[0].sense_id = 'SUF-BIO'
  assert.throws(() => preserve(old, r), /Immutable/)
  r.atoms.occurrences[0].sense_id = 'SUF-BI0'
  await assert.rejects(validate(r), /SPINE/)
})
test('Unicode, CRLF, repeated passages, pending observations and stale revisions', async () => {
  const r = await fresh('Test', '😀\r\nmay\r\nmay')
  r.atoms = A.blank()
  r.atoms.subjects = (await demo()).atoms.subjects
  const o = A.observe(r, 8, 11, options)
  assert.equal(o.verbatim_quote, 'may')
  assert.equal(o.locator, 3)
  A.observe(r, 3, 6, { ...options, sense_id: 'SUF-BIO' })
  A.observe(r, 0, 6, {})
  assert.equal(r.atoms.pending.length, 1)
  assert.equal(r.atoms.pending[0].verbatim_quote, '😀\r\nmay')
  await validate(r)
  assert.equal(transfer(r, o.occurrence_id, 'may', 'must').status, 'review')
  const old = copy(r)
  r.source = r.source.replace('may', 'must')
  r.sha256 = await hash(r.source)
  await validate(r)
  preserve(old, r)
  assert.equal(A.anchor(r, o), false)
  assert.equal(A.drawer(r).subjects[0].meanings[0].uses[0].valid, false)
})
test('private MD → HTML → MD exact, private fields absent from public representations', async () => {
  const r = await demo()
  r.atoms.unknown = {
    future: 'SECRET</script><script>bad()</script>',
    path: 'C:\\private',
  }
  r.atoms.reviews.push({
    review_id: 'local-r',
    signature: 'SECRET',
    answers: {},
  })
  r.identity.author = 'SECRET'
  const d = await privateEdition(r),
    next = await privateEdition(await extract(d.md))
  assert.deepEqual(await extract(next.html), r)
  assert.equal((await privateEdition(await extract(next.html))).md, d.md)
  assert.equal((next.html.match(/<script/g) || []).length, 1)
  const pub = await render(
    r,
    new Set(['use/' + r.atoms.occurrences[0].occurrence_id]),
  )
  assert.equal(JSON.parse(pub.json).passages.length, 1)
  for (const v of Object.values(pub))
    assert.doesNotMatch(
      v,
      /SECRET|SUF-|local-|signed|current_path|C:\\private|unknown|signature/,
    )
  for (const route of ['Run 03', 'SPINE', 'ORBITS'])
    assert.doesNotMatch(JSON.stringify(readingPacket(r, route)), /SECRET|SUF-/)
})
test('Run 03 retains two responses, checks quotes and does not issue rulings', async () => {
  const r = await demo(),
    answers = Object.fromEntries(A.profile.map((k) => [k, "I don't know"]))
  answers.slides_into = { answer: 'grief', quote: 'Grief' }
  review(r, 'one', answers)
  assert.deepEqual(review(r, 'two', answers), ['slides_into'])
  answers.slides_into.quote = 'False quote'
  assert.throws(() => review(r, 'three', answers))
  assert.equal(r.atoms.reviews.length, 2)
  assert.equal(r.atoms.reviews[0].answers.slides_into.quote, 'Grief')
  assert.equal(r.identity.canon, 'draft')
})
test('graph follows exact addresses and reports missing papers without merging numeric suffixes', async () => {
  const r = await demo(),
    p = r.identity.id
  const [o, t] = r.atoms.occurrences
  A.link(r.atoms, t.occurrence_id, 'DEPENDS_ON', o.occurrence_id)
  A.link(r.atoms, 'CLS-003', 'DEPENDS_ON', 'CLS-0003', {
    target_paper_id: 'missing',
  })
  const x = A.index([r])
  assert.deepEqual(x.affected(A.address(p, o.occurrence_id)), [
    A.address(p, t.occurrence_id),
  ])
  assert.match(x.warnings.join(' '), /missing/)
})
test('two roles, indirect cycle, missing receipt, two paths, failure, reopen and recheck', async () => {
  const source = 'A subject may grieve.'
  const docs = [],
    refs = []
  for (const role of ['PRO', 'AXA', 'PRO', 'DEP']) {
    const r = await fresh(role, source)
    r.atoms = A.blank()
    r.atoms.subjects = (await demo()).atoms.subjects
    const o = A.observe(r, 0, source.length, { ...options, role })
    const h = {
      receipt_id: A.local(),
      method: 'Lean',
      statement: source,
      output: 'synthetic receipt for unit test',
      result: 'passed',
      execution_status: 'completed',
      dependencies: [],
      occurrence_id: o.occurrence_id,
      revision_sha256: r.sha256,
      scope: o.scope,
      sense_id: o.sense_id,
    }
    h.output_sha256 = await hash(h.output)
    r.atoms.receipts.push(h)
    refs.push({
      paper_id: r.identity.id,
      occurrence_id: o.occurrence_id,
      receipt_id: h.receipt_id,
    })
    docs.push(await validate(r))
  }
  const i = {
    issue_id: 'OI-local',
    question: 'What holds?',
    opened_by: { ...refs[0], atom_id: 'SUF' },
    status: 'resolved',
    statement: source,
    scope: 'local',
    sense_id: 'SUF-LOSS',
    affects: [],
    history: [{ signed: 'prior decision', reason: 'previous evidence' }],
    candidate_resolutions: [refs[1], refs[2]],
  }
  docs[0].atoms.open_items.push(i)
  const h = (n) => docs[n].atoms.receipts[0]
  assert.equal((await scan(i, docs)).length, 2)
  h(1).dependencies = [refs[3]]
  h(3).dependencies = [refs[1]]
  assert.equal((await scan(i, docs)).length, 1)
  assert.match(i.history.at(-1).results[0].reason, /circular/)
  h(1).dependencies = []
  h(1).execution_status = 'planned'
  assert.equal((await scan(i, docs)).length, 1)
  h(1).execution_status = 'completed'
  h(1).result = 'failed'
  assert.equal((await scan(i, docs)).length, 1)
  assert.equal(i.status, 'resolved')
  h(2).result = 'failed'
  assert.equal((await scan(i, docs)).length, 0)
  assert.equal(i.status, 'open')
  const count = i.history.length
  await scan(i, docs)
  assert.equal(i.history.length, count)
  h(2).result = 'passed'
  assert.equal((await scan(i, docs)).length, 1)
  assert.equal(i.status, 'open')
  assert.equal(i.history[0].reason, 'previous evidence')
  i.scope = 'other'
  assert.equal((await scan(i, docs)).length, 0)
})
test('parallel jobs isolated, duplicates coalesced, cached per selection and model', async () => {
  const cache = new Map(),
    store = { read: (k) => cache.get(k), write: (k, x) => cache.set(k, x) }
  let calls = 0,
    peak = 0,
    running = 0
  const jobs = ['a', 'b', 'c'].map((id) => ({
    id,
    version: 1,
    run: async (t) => {
      calls++
      peak = Math.max(peak, ++running)
      await new Promise((ok) => setTimeout(ok, 15))
      running--
      if (id === 'c') throw Error('private')
      return t
    },
  }))
  const input = { path: 'sample', text: 'passage', sha: 'x', start: 0, end: 7 }
  const [out] = await Promise.all([
    batch(jobs, input, store),
    batch(jobs, input, store),
  ])
  assert.equal(peak, 3)
  assert.equal(calls, 3)
  assert.ok(out[2].error)
  assert.ok(
    (await batch(jobs.slice(0, 2), input, store)).every((x) => x.cached),
  )
  jobs[0].version = 2
  await batch(jobs.slice(0, 1), input, store)
  assert.equal(calls, 4)
})
test('stale sources invalidate support and flag dependent conclusions', async () => {
  const r = await demo(),
    a = r.atoms
  A.link(
    a,
    a.occurrences[1].occurrence_id,
    'DEPENDS_ON',
    a.occurrences[0].occurrence_id,
  )
  r.source += '!'
  r.sha256 = await hash(r.source)
  const graph = A.index([r])
  assert.ok(
    graph.warnings.some((x) => x.includes('Review dependent conclusion')),
  )
  assert.ok(!A.anchor(r, a.occurrences[0]))
})
test('open-item constraints, preservation of signed entries and existing paired IDs', async () => {
  const r = await demo()
  const a = r.atoms
  a.reviews.push({ review_id: 'review-1', signature: 'opaque' })
  a.links.push({
    link_id: 'link-1',
    source_id: 'G-IS.09.CLS-0004',
    target_id: 'G-IS.09.ATM-0004',
    relation: 'paired',
  })
  const old = copy(await validate(r))
  a.open_items[0].status = 'verified'
  await assert.rejects(validate(r))
  a.open_items[0].status = 'open'
  a.reviews[0].signature = 'altered'
  assert.throws(() => preserve(old, r))
  const restored = await extract((await privateEdition(old)).html)
  assert.deepEqual(restored, old)
})
