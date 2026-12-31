// Field order also determines reading order and the editable form.
const text = { type: 'string' }
const requiredText = { type: 'string', pattern: '\\S' }
const list = (items) => ({ type: 'array', items })
const object = (properties, required = []) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
})
const choice = (words) => ({ enum: words.split(' ') })
const fields = (words) =>
  Object.fromEntries(words.split(' ').map((k) => [k, text]))
const id = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]*$' }
const status = choice(
  'unassessed unknown disputed untested not-applicable open examining partial conditional satisfied contradicted failed premise',
)
const links = list(id)
const universal = list(
  object(
    {
      level: choice('series paper section paragraph sentence term'),
      location: requiredText,
      ...fields('existence distinction relation orientation'),
    },
    ['level', 'location'],
  ),
)
const common = { status, notes: text, questions: universal }
const specs = {
  identity: [
    'Identity',
    null,
    {
      id,
      title: requiredText,
      ...fields(
        'author series paperNumber version created modified genre domains lineage',
      ),
      canon: choice('unassessed draft proposed'),
    },
  ],
  purpose: [
    'Purpose',
    null,
    fields('question answer significance abandonment'),
  ],
  position: [
    'Position and limits',
    null,
    fields(
      'assumptions axioms perspective scope limitations unresolved nonClaims',
    ),
  ],
  definitions: [
    'Definitions',
    'DEF',
    {
      term: requiredText,
      ...fields(
        'meaning prerequisites agency time comparison exclusions consequences settlement domain meaningShift',
      ),
    },
  ],
  claims: [
    'Claims',
    'CLS',
    {
      quote: requiredText,
      offset: { type: 'integer', minimum: 0 },
      ...fields(
        'formulation location type domain assumptions verification confidence limitations',
      ),
      dependencies: links,
      support: links,
      counterevidence: links,
      related: list(requiredText),
    },
  ],
  spine: [
    'SPINE',
    'SPN',
    { ...fields('statement location registry role'), targets: links },
  ],
  orbits: [
    'ORBITS',
    null,
    {
      ...fields(
        'operator readout boundary invariant transition state agreements disagreements unanswered spineOnly orbitsOnly',
      ),
    },
  ],
  hypotheses: [
    'Hypotheses',
    'HYP',
    fields(
      'hypothesis assumptions observations alternatives predictions failureConditions',
    ),
  ],
  derivations: [
    'Derivation and proof',
    'DRV',
    {
      claims: links,
      ...fields(
        'logic mathematics steps premises gaps lean4 z3 python receipts theoremScope',
      ),
    },
  ],
  evidence: [
    'Evidence and witnesses',
    'EVD',
    {
      claims: links,
      ...fields(
        'kind source citation reliability supports contradicts witness',
      ),
    },
  ],
  relationships: [
    'Cross-domain relationships',
    'MAP',
    {
      kind: choice(
        'isomorphism homomorphism embedding partial-isomorphism analogy witness gap unassessed',
      ),
      ...fields(
        'fromDomain toDomain preserved lost direction breakdown justification',
      ),
    },
  ],
  rivals: [
    'Strongest rival',
    'RIV',
    fields('position evidence better worse survives distinguishingTest'),
  ],
  falsifiers: [
    'Falsification',
    'KILL',
    { claim: id, affected: links, ...fields('observation performed result') },
  ],
  connections: [
    'Connections and consequences',
    'REL',
    {
      from: id,
      to: id,
      paper: id,
      kind: choice(
        'DEPENDS_ON SUPPORTS CONTRADICTS DEFINES EXTENDS QUALIFIES ILLUSTRATES TESTS REFUTES DERIVED_FROM',
      ),
      consequences: text,
    },
  ],
  ruling: [
    'Present ruling',
    null,
    fields('holds partial open overstated failed assumed unperformed next'),
  ],
  reviews: [
    'Independent reviews',
    'REV',
    {
      reviewer: requiredText,
      kind: choice('human AI'),
      date: requiredText,
      version: requiredText,
      blind: { type: 'boolean' },
      ...fields(
        'model modelVersion questionsAsked answers criticisms improvements agreements disagreements favorites',
      ),
      targets: links,
    },
  ],
}
const mandatory = {
  identity: ['id', 'title', 'version', 'canon'],
  definitions: ['term'],
  claims: ['quote'],
  evidence: ['claims'],
  falsifiers: ['claim'],
  connections: ['from', 'to', 'kind'],
  relationships: ['kind'],
  reviews: ['reviewer', 'kind', 'date', 'version'],
}
const properties = {
  schema: { const: 'paper-lab/2' },
  source: text,
  sha256: { type: 'string', pattern: '^[a-f0-9]{64}$' },
}
for (const [key, [, prefix, props]] of Object.entries(specs)) {
  const row = object({ ...common, ...props }, mandatory[key] || [])
  if (prefix) {
    row.properties.id = {
      type: 'string',
      pattern:
        '^' + prefix + '-(?!0+$)[0-9]{' + (prefix === 'KILL' ? 2 : 3) + ',}$',
    }
    row.required = ['id', ...row.required]
  }
  properties[key] = prefix ? list(row) : row
}
properties.evidence.items.properties.claims = { ...links, minItems: 1 }
const schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  ...object(properties, Object.keys(properties)),
}
module.exports = { schema, specs }

// Optional draft extension. Private snapshots allow additional source fields.
const rowObject = { type: 'object' }
const strings = list(text)
const issue = {
  type: 'object',
  required: ['issue_id', 'opened_by', 'question', 'status', 'affects'],
  properties: {
    issue_id: { type: 'string', pattern: '^OI-[A-Za-z0-9._-]+$' },
    opened_by: {
      type: 'object',
      required: ['atom_id'],
      properties: { atom_id: text, paper_id: text },
    },
    question: text,
    status: choice(
      'open proposed_resolution partially_resolved resolved contested disputed blocked',
    ),
    affects: strings,
    components: list({
      type: 'object',
      required: ['component_id', 'question', 'status'],
      properties: {
        component_id: text,
        question: text,
        status: choice('open supported verified resolved contested falsified'),
      },
    }),
    candidate_resolutions: list(rowObject),
    resolved_by: list(rowObject),
    history: list(rowObject),
  },
}
const { tables } = require('./atoms')
schema.properties.atoms = {
  type: 'object',
  required: ['schema', ...tables],
  properties: {
    schema: { const: 'paper-lab/atoms/1' },
    ...Object.fromEntries(tables.map((k) => [k, list(rowObject)])),
    open_items: list(issue),
  },
}
