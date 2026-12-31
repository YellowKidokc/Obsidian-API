const { verify, preserveAtoms } = require('./atoms')
const Ajv = require('ajv')
const { specs, schema } = require('./schema')
const ajv = new Ajv({ ownProperties: true })
let check
const hash = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)),
    ),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('')
const sections = Object.keys(specs)
const items = (r) =>
  sections.flatMap((k) => (Array.isArray(r[k]) ? r[k] : [r[k]]))
const copy = (x) => JSON.parse(JSON.stringify(x))
const ensure = (condition, message) => {
  if (!condition) throw Error(message)
}
const today = () => new Date().toISOString()
async function fresh(title, source) {
  const r = { schema: 'paper-lab/2', source, sha256: await hash(source) }
  for (const k of sections) r[k] = specs[k][1] ? [] : {}
  r.identity = {
    id: 'FP-' + crypto.randomUUID(),
    title,
    version: '1',
    created: today(),
    modified: today(),
    canon: 'draft',
  }
  return r
}
function newRow(r, k) {
  const prefix = specs[k][1]
  const n = Math.max(0, ...r[k].map((x) => Number(x.id.split('-')[1]))) + 1
  return {
    id: prefix + '-' + String(n).padStart(prefix === 'KILL' ? 2 : 3, '0'),
  }
}
async function validate(r) {
  check ??= ajv.compile(schema)
  ensure(
    check(r),
    ajv.errorsText(check.errors, { dataVar: 'record' }) || 'Invalid record',
  )
  ensure((await hash(r.source)) === r.sha256, 'Source digest mismatch')
  verify(r)
  const ids = new Set()
  for (const row of items(r)) {
    if (!row.id) continue
    ensure(!ids.has(row.id), 'Duplicate ' + row.id)
    ids.add(row.id)
  }
  const ref = (id, group) =>
    ensure(
      group ? r[group].some((x) => x.id === id) : ids.has(id),
      'Unresolved ' + id,
    )
  for (const row of items(r)) {
    for (const k of [
      'claims',
      'dependencies',
      'affected',
      'targets',
      'support',
      'counterevidence',
    ]) {
      for (const id of row[k] || [])
        ref(
          id,
          k === 'targets'
            ? null
            : ['support', 'counterevidence'].includes(k)
              ? 'evidence'
              : 'claims',
        )
    }
  }
  for (const x of r.claims) {
    for (const link of x.related || []) {
      const [paper, id] = link.includes('#')
        ? link.split('#')
        : [r.identity.id, link]
      ensure(
        /^[A-Za-z0-9._-]+$/.test(paper) &&
          /^CLS-[0-9]{3,}$/.test(id) &&
          link.split('#').length <= 2,
        'Use CLS-001 or paper#CLS-001 for related claims',
      )
      if (paper === r.identity.id) ref(id, 'claims')
    }
    const at = x.offset ?? r.source.indexOf(x.quote)
    ensure(
      at >= 0 && r.source.startsWith(x.quote, at),
      'Quotation mismatch ' + x.id,
    )
    for (const id of [...(x.support || []), ...(x.counterevidence || [])])
      ensure(
        r.evidence.find((e) => e.id === id).claims.includes(x.id),
        'Inconsistent evidence ' + id,
      )
  }
  for (const x of r.falsifiers) ref(x.claim, 'claims')
  for (const x of r.connections) {
    ref(x.from)
    if (!x.paper || x.paper === r.identity.id) ref(x.to)
  }
  for (const x of r.spine)
    ensure(
      !x.role || x.registry?.trim(),
      'Supply the authoritative registry for each SPINE role',
    )
  for (const x of r.relationships)
    ensure(
      ['analogy', 'gap', 'witness', 'unassessed'].includes(x.kind) ||
        x.justification?.trim(),
      'Mapping requires justification',
    )
  return r
}
// Strict mode for callers that can provide the other papers in the corpus.
async function validateCorpus(records) {
  const corpus = new Map()
  for (const r of records) {
    await validate(r)
    ensure(!corpus.has(r.identity.id), 'Duplicate paper ID')
    corpus.set(r.identity.id, r)
  }
  for (const r of records) {
    for (const edge of r.connections.filter((x) => x.paper))
      ensure(
        corpus.has(edge.paper) &&
          items(corpus.get(edge.paper)).some((x) => x.id === edge.to),
        'Unresolved ' + edge.paper + '#' + edge.to,
      )
    for (const link of r.claims
      .flatMap((x) => x.related || [])
      .filter((x) => x.includes('#'))) {
      const [paper, id] = link.split('#')
      ensure(
        corpus.get(paper)?.claims.some((x) => x.id === id),
        'Unresolved ' + link,
      )
    }
  }
}
function preserve(old, r) {
  preserveAtoms(old, r)
  ensure(old.identity.id === r.identity.id, 'Different document ID')
  for (const k of sections.filter((k) => Array.isArray(old[k]))) {
    for (const x of old[k]) {
      const y = r[k].find((y) => y.id === x.id)
      ensure(y, 'Cannot remove permanent ID ' + x.id)
      if (k === 'reviews')
        ensure(
          JSON.stringify(x) === JSON.stringify(y),
          'Review is immutable ' + x.id,
        )
    }
  }
}
async function publish(r, selected) {
  await validate(r)
  const out = copy(r)
  delete out.atoms
  for (const k of sections) {
    if (Array.isArray(out[k]))
      out[k] = out[k].filter((row) => selected.has(k + '/' + row.id))
    else if (!selected.has(k)) {
      const { id, title, version, canon } = r.identity
      out[k] = k === 'identity' ? { id, title, version, canon } : {}
    }
  }
  ensure(
    !/<!--\s*(?:COUNCIL:1|PAPER-LAB-DATA)|%%|^---\r?\n[\s\S]*?\n---(?:\r?\n|$)/.test(
      r.source,
    ),
    'Inspect private metadata and use a clean publication source',
  )
  ensure(
    !/(?:sk-[\w-]{16,}|(?:api[_ -]?key|password|access[_-]?token|authorization)["']?\s*[:=]\s*\S+)/i.test(
      JSON.stringify(out),
    ),
    'Possible credential in publication',
  )
  return validate(out)
}
module.exports = {
  validateCorpus,
  fresh,
  hash,
  validate,
  preserve,
  newRow,
  sections,
  copy,
  publish,
  ensure,
}
