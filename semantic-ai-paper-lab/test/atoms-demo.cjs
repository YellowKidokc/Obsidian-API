const { fresh } = require('../src/record')
const A = require('../src/atoms')
const { privateEdition, render } = require('../src/portable')
async function demo() {
  const first = 'Grief may change how we respond to loss.'
  const second = 'Selection pressure may change a population.'
  const bridge =
    'I am comparing responses to pressure, without attributing grief to a population.'
  const source =
    [
      '# Two uses of suffering',
      'A teaching example.',
      '## An unexplained switch',
      first,
      second,
      '## A named comparison',
      first,
      bridge,
      second,
    ].join('\n\n') + '\n'
  const r = await fresh('Two uses of suffering', source)
  r.identity.id = 'local-example'
  const a = (r.atoms = A.blank())
  a.subjects.push({
    atom_id: 'SUF',
    label: 'Suffering',
    record_type: 'concept',
    statement:
      'This example distinguishes felt loss from an evolutionary comparison.',
    origin_basis: 'Synthetic illustration',
    senses: [
      {
        sense_id: 'SUF-LOSS',
        label: 'Grief',
        definition: 'Grief is suffering experienced in loss.',
        boundary: 'Not a biological mechanism.',
        predicate: 'IS',
      },
      {
        sense_id: 'SUF-BIO',
        label: 'Comparison',
        definition:
          'Selection pressure stands for suffering only in this comparison.',
        boundary: 'No inference of felt pain.',
        predicate: 'STANDS FOR',
      },
    ],
  })
  let at = 0
  for (const [arg, q, id] of [
    ['A', first, 'SUF-LOSS'],
    ['A', second, 'SUF-BIO'],
    ['B', first, 'SUF-LOSS'],
    ['B', second, 'SUF-BIO'],
  ]) {
    at = source.indexOf(q, at)
    A.observe(r, at, at + q.length, {
      atom_id: 'SUF',
      sense_id: id,
      role: 'PRO',
      scope: 'illustration',
      argument_id: arg,
    })
    at += q.length
  }
  A.link(
    a,
    a.occurrences[2].occurrence_id,
    'bridge',
    a.occurrences[3].occurrence_id,
    { reason: 'Explicit analogy', support: bridge },
  )
  a.open_items.push({
    issue_id: 'OI-local-example',
    opened_by: { atom_id: 'SUF', paper_id: r.identity.id },
    question: 'What licenses the first comparison?',
    status: 'open',
    affects: [a.occurrences[0].occurrence_id],
  })
  return r
}
if (require.main === module)
  demo().then(async (r) => {
    const fs = require('fs'),
      dir = process.argv[2]
    fs.mkdirSync(dir, { recursive: true })
    for (const [ext, data] of Object.entries(await privateEdition(r)))
      fs.writeFileSync(dir + '/private.' + ext, data)
    fs.writeFileSync(
      dir + '/public.html',
      (
        await render(
          r,
          new Set(['use/' + r.atoms.occurrences[0].occurrence_id]),
        )
      ).html,
    )
  })
module.exports = { demo }
