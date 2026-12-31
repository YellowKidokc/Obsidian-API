const test = require('node:test')
const assert = require('node:assert/strict')
const { example, all } = require('./example.cjs')
const { validate, preserve, copy, newRow, hash } = require('../src/record')
const { extract, render } = require('../src/portable')
test('published schema matches the validator', () =>
  assert.deepEqual(
    require('../paper-lab-2.schema.json'),
    require('../src/schema').schema,
  ))
test('MD → record → HTML → record → identical MD, all sections', async () => {
  const r = await example()
  const first = await render(r, all(r))
  const fromMD = await extract(first.md)
  assert.deepEqual(fromMD, r)
  const second = await render(fromMD, all(fromMD))
  const fromHTML = await extract(second.html)
  assert.deepEqual(fromHTML, r)
  assert.deepEqual(await extract(first.json), r)
  assert.equal((await render(fromHTML, all(fromHTML))).md, first.md)
  assert.match(first.html, /<h1>The two lamps<\/h1>/)
  assert.match(first.html, /<strong>Two lamps were burning.<\/strong>/)
  assert.match(first.html, /Claims<span>2</)
  assert.match(first.html, /ORBITS<span>6</)
  assert.deepEqual(
    JSON.parse(Buffer.from(first.html.match(/base64,([^"]+)/)[1], 'base64')),
    r,
  )
})
test('preserve bytes and inert markup in article, fields, and JSON', async () => {
  const r = await example()
  r.source +=
    '\r\n<script>alert(1)</script> [x](javascript:alert(1)) 👁️\r\n  \r\n'
  r.sha256 = await hash(r.source)
  r.reviews[0].answers = '</script><img src=x onerror=alert(1)> -->\n\n~~~'
  const { md, html } = await render(r, all(r))
  assert.deepEqual(await extract(md), r)
  assert.deepEqual(await extract(html), r)
  assert.equal(html.match(/<script/gi).length, 1)
  assert.doesNotMatch(html, /<img|href="javascript:/)
  await assert.rejects(extract(md.replace('Mara', 'John')), /Prose differs/)
  await assert.rejects(extract(html + html), /one fpData/)
})
test('public projection omits private entries from every layer', async () => {
  const r = await example()
  r.reviews[0].answers = 'PRIVATE_SENTINEL'
  r.identity.author = 'PRIVATE_SENTINEL'
  const data = await render(r, new Set(['purpose']))
  for (const value of Object.values(data)) {
    assert.doesNotMatch(value, /PRIVATE_SENTINEL/)
    const record = await extract(value)
    assert.deepEqual(record.reviews, [])
    assert.equal(record.identity.author, undefined)
    assert.deepEqual(record.purpose, r.purpose)
  }
  await assert.rejects(render(r, new Set(['claims/CLS-001'])), /Unresolved/)
  assert.deepEqual(await extract(JSON.stringify(r)), r)
})
test('reject malformed records, unsupported assertions, and broken links', async () => {
  for (const mutate of [
    (r) => (r.schema = 'paper-lab/9'),
    (r) => (r.apiKey = 'secret'),
    (r) => (r.source += '!'),
    (r) => (r.identity.canon = 'canonical'),
    (r) => r.claims.push(r.claims[0]),
    (r) => (r.claims[0].quote = 'invented'),
    (r) => (r.claims[0].offset = 0),
    (r) => (r.claims[0].dependencies = ['DEF-001']),
    (r) => (r.connections[0].to = 'CLS-100'),
    (r) => (r.evidence[0].claims = ['CLS-002']),
    (r) => (r.reviews[0].targets = ['REV-999']),
    (r) => (r.falsifiers[0].claim = 'CLS-999'),
    (r) => (r.relationships[0].kind = 'isomorphism'),
    (r) => (r.spine[0].role = 'invented'),
  ]) {
    const r = await example()
    mutate(r)
    await assert.rejects(validate(r))
  }
})
test('permanent addresses and append-only reviews', async () => {
  const r = await example(),
    edited = copy(r)
  assert.equal(newRow(edited, 'falsifiers').id, 'KILL-02')
  edited.reviews.push({ ...r.reviews[0], ...newRow(edited, 'reviews') })
  preserve(r, edited)
  edited.reviews[0].answers = 'changed'
  assert.throws(() => preserve(r, edited), /immutable/)
  edited.claims.pop()
  assert.throws(() => preserve(r, edited), /permanent ID/)
})
test('external references require matching documents in corpus mode', async () => {
  const { validateCorpus } = require('../src/record')
  const a = await example(),
    b = await example()
  b.identity.id = 'FP.OTHER'
  a.claims[0].related = ['FP.OTHER#CLS-002']
  a.connections[0].paper = 'FP.OTHER'
  await validateCorpus([a, b])
  await assert.rejects(validateCorpus([a]), /Unresolved/)
  a.claims[0].related = ['FP.OTHER#CLS-777']
  await assert.rejects(validateCorpus([a, b]), /Unresolved/)
})
test('private note markers and credential patterns block public output', async () => {
  for (const addition of [
    '%%private%%',
    '<!-- COUNCIL:1 -->',
    'api_key: example',
    'sk-1234567890123456789',
  ]) {
    const r = await example()
    r.source += addition
    r.sha256 = await hash(r.source)
    await assert.rejects(render(r, all(r)), /private metadata|credential/)
  }
})
