// Run locally with the private handoff directory. Never write the fixture.
const fs = require('fs'),
  assert = require('node:assert/strict')
const A = require('../src/atoms'),
  { fresh } = require('../src/record'),
  { privateEdition, extract, render } = require('../src/portable')
const read = (name) => JSON.parse(fs.readFileSync(process.argv[2] + '/' + name))
async function exercise() {
  const g = read('Grammar/Example/grammar.json')
  assert.deepEqual(
    g.types.open_item.schema,
    read('Source/_schema/atlas_open_item.schema.json'),
  )
  for (const [i, k] of A.roles.entries()) {
    assert.deepEqual([...A.listFields(k)].sort(), [...g.types[k].lists].sort())
    assert.equal(g.roles[k].position, i + 1)
    assert.equal(g.roles[k].role, A.names[i])
    const card = fs.readFileSync(
      process.argv[2] + '/Templates/' + g.types[k].template,
      'utf8',
    )
    assert.match(
      card,
      new RegExp('role: ' + k + '\\s+position: ' + (i + 1) + '\\s'),
    )
  }
  const raw = read('SUF.json'),
    r = await fresh('Private intake', 'Fixture inventory only.')
  r.atoms = A.importFixture(raw)
  const a = r.atoms
  assert.equal(a.subjects[0].senses.length, 13)
  assert.equal(a.pending.length, 14)
  assert.equal(
    a.pending.filter((o) => o.intake.reasons.includes('unresolved sense'))
      .length,
    3,
  )
  for (const o of a.pending)
    console.log(o.occurrence_id, o.sense_id, o.intake.reasons.join(', '))
  const d = await privateEdition(r)
  assert.deepEqual((await extract(d.html)).atoms.imports[0], raw)
  assert.deepEqual(await extract(d.md), r)
  const pub = await render(r, new Set())
  for (const v of Object.values(pub))
    assert.doesNotMatch(v, /SUF|U-d460|current_path|claimBeacon|PROPOSED/)
  console.log('All occurrences retained. Schema and card positions checked.')
}
exercise()
