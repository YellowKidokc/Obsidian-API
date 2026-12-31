const { fresh, sections } = require('../src/record')
const { render } = require('../src/portable')
async function example() {
  const source =
    '# The two lamps\n\nAt dusk, Mara lit a lamp in the window. Across the river someone answered with a second light.\n\n**Two lamps were burning.** That much she knew. Whether anyone had seen her was another question.\n\n> A reply, or only the hour?\n'
  const r = await fresh('The two lamps', source)
  r.identity = {
    id: 'FP.LAMPS.01',
    title: 'The two lamps',
    version: '1',
    canon: 'draft',
    genre: 'Fiction · synthetic test fixture',
    questions: [
      {
        level: 'paper',
        location: 'whole',
        existence: 'Two lights',
        distinction: 'Signal or coincidence?',
        relation: 'Across the river',
        orientation: 'Contact',
      },
    ],
  }
  r.purpose = {
    question: 'Does timing establish intent?',
    answer: 'The story leaves intent open.',
  }
  r.position = {
    scope: 'Narrative coherence',
    nonClaims: 'No historical event is asserted.',
  }
  r.definitions = [
    {
      id: 'DEF-001',
      term: 'Answer',
      meaning: 'A deliberate reply',
      exclusions: 'Mere sequence',
      meaningShift: 'The narrator interprets the light before Mara does.',
    },
  ]
  r.claims = [
    {
      id: 'CLS-001',
      quote: 'Two lamps were burning.',
      location: 'Paragraph 2',
      formulation: 'There were two lit lamps.',
      support: ['EVD-001'],
      status: 'examining',
    },
    {
      id: 'CLS-002',
      quote: 'someone answered',
      dependencies: ['CLS-001'],
      formulation: 'The second light was a reply.',
      status: 'open',
    },
  ]
  r.spine = [
    { id: 'SPN-001', targets: ['CLS-002'], notes: 'Awaiting registry.' },
  ]
  r.orbits = {
    operator: 'Mara',
    readout: 'Light',
    boundary: 'What Mara sees',
    invariant: 'Distance',
    transition: 'Ignition',
    state: 'Two lights',
    unanswered: 'Was it intentional?',
  }
  r.hypotheses = [
    { id: 'HYP-001', hypothesis: 'The second light was deliberate.' },
  ]
  r.derivations = [
    {
      id: 'DRV-001',
      status: 'not-applicable',
      gaps: 'No inference of intent from timing alone.',
    },
  ]
  r.evidence = [
    {
      id: 'EVD-001',
      claims: ['CLS-001'],
      kind: 'Internal textual witness',
      citation: 'Paragraph 2',
    },
  ]
  r.relationships = [
    {
      id: 'MAP-001',
      kind: 'analogy',
      fromDomain: 'Light',
      toDomain: 'Conversation',
      lost: 'Intent',
    },
  ]
  r.rivals = [
    { id: 'RIV-001', position: 'Both households light lamps at dusk.' },
  ]
  r.falsifiers = [
    {
      id: 'KILL-01',
      claim: 'CLS-002',
      observation: 'A timed switch with no human observer.',
      status: 'untested',
    },
  ]
  r.connections = [
    { id: 'REL-001', from: 'CLS-002', to: 'CLS-001', kind: 'DEPENDS_ON' },
  ]
  r.ruling = { open: 'Intent remains uncertain.' }
  r.reviews = [
    {
      id: 'REV-001',
      kind: 'AI',
      reviewer: 'Synthetic example',
      version: '1',
      date: '2026-01-01',
      blind: true,
      criticisms: 'The word “answered” implies intent.',
      targets: ['CLS-002'],
    },
  ]
  return r
}
const all = (r) =>
  new Set(
    sections.flatMap((k) =>
      Array.isArray(r[k]) ? r[k].map((x) => k + '/' + x.id) : [k],
    ),
  )
if (require.main === module)
  example().then(async (r) => {
    const fs = require('node:fs')
    fs.mkdirSync('demo', { recursive: true })
    for (const [ext, data] of Object.entries(await render(r, all(r))))
      fs.writeFileSync('demo/two-lamps.' + ext, data)
  })
module.exports = { example, all }
