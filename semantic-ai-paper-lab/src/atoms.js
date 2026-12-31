// Append-only paper snapshots. The usage map is disposable.
const roles = 'FND AXA DEF PRO DEP DER EVD SUP CHL ALT INT ORB ASM'.split(' ')
const names =
  'Foundation|Axiom|Definition|Proposition|Dependency|Derivation|Evidence|Support|Challenge|Alternative|Interpretation|ORBITS check|Assessment'.split(
    '|',
  )
const lenses = 'operator readout boundary invariant transition state'.split(' ')
const convention =
  'Unicode code points [start,end), zero-based; UTF-8 SHA-256; exact line endings'
const listFields = (role) => [
  'location_event_ids',
  'source_refs',
  'review_ids',
  'tags',
  ...({
    FND: ['admitted_objects', 'admitted_rules', 'dependent_ids'],
    AXA: ['dependent_ids'],
    PRO: ['conditions'],
    DER: ['premise_ids', 'intermediate_ids', 'side_conditions'],
    EVD: ['custody_refs'],
    SUP: ['supporting_ids', 'shared_sources'],
    ALT: ['shared_facts', 'distinct_premises'],
    INT: ['added_premises'],
    ASM: ['unresolved_items'],
  }[role] || []),
]
const profile = [
  'slides_into',
  'wrong_meanings',
  'kinds',
  'belongs_inside',
  'several_things',
  'weakest',
  'anything_else',
]
const tables = [
  'subjects',
  'occurrences',
  'pending',
  'links',
  'open_items',
  'events',
  'receipts',
  'reviews',
  'transfers',
  'imports',
]
const local = () => 'local-' + crypto.randomUUID()
const blank = () => ({
  schema: 'paper-lab/atoms/1',
  ...Object.fromEntries(tables.map((k) => [k, []])),
})
const unique = (rows, key) => new Map(rows.map((row) => [row[key], row]))
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const cp = (s, i, j) => Array.from(s).slice(i, j).join('')
const uses = (a) => [...a.occurrences, ...a.pending]
function check(ok, msg) {
  if (!ok) throw Error(msg)
}
function text(s) {
  return typeof s === 'string' && s.trim().length > 0
}
function sense(a, id, sid) {
  return a.subjects
    .find((x) => x.atom_id === id)
    ?.senses.find((x) => x.sense_id === sid)
}
const sources = new WeakMap()
function points(r) {
  let cached = sources.get(r)
  if (cached?.source !== r.source) {
    cached = { source: r.source, chars: Array.from(r.source) }
    sources.set(r, cached)
  }
  return cached.chars
}
function anchor(r, o) {
  return (
    !r.sourceUnavailable &&
    o.paper_id === r.identity.id &&
    o.revision_sha256 === r.sha256 &&
    o.offset_convention === convention &&
    Number.isSafeInteger(o.start) &&
    o.start >= 0 &&
    o.end > o.start &&
    Number.isSafeInteger(o.end) &&
    o.end <= points(r).length &&
    points(r).slice(o.start, o.end).join('') === o.verbatim_quote
  )
}
function observe(
  r,
  start,
  end,
  { atom_id, sense_id, role, scope, argument_id, provenance, ...extra },
) {
  const a = (r.atoms ??= blank())
  const o = {
    ...extra,
    occurrence_id: local(),
    atom_id,
    sense_id,
    paper_id: r.identity.id,
    argument_id,
    revision_sha256: r.sha256,
    locator: cp(r.source, 0, start).split(/\r\n?|\n/).length,
    start,
    end,
    offset_convention: convention,
    verbatim_quote: cp(r.source, start, end),
    scope,
    role,
    provenance: provenance || {
      method: 'confirmed selection',
      observed_utc: new Date().toISOString(),
    },
    status: 'draft',
  }
  check(anchor(r, o) && text(o.verbatim_quote), 'Select an exact passage')
  if (role && role !== 'Unassigned') {
    check(
      roles.includes(role) &&
        sense(a, atom_id, sense_id) &&
        text(scope) &&
        text(argument_id),
      'Check role, scope, argument and sense',
    )
    Object.assign(o, {
      schema_version: 'spine.card.draft.1',
      record_type: role === 'ORB' ? 'audit' : 'occurrence',
      position: roles.indexOf(role) + 1,
    })
    for (const k of listFields(role)) o[k] ??= []
    a.occurrences.push(o)
  } else a.pending.push(o)
  return o
}
function verify(r) {
  const a = r.atoms
  if (!a) return
  const seen = new Set()
  function reserve(id) {
    check(text(id) && !seen.has(id), 'Missing or duplicate ATOMS ID ' + id)
    seen.add(id)
  }
  for (const x of a.subjects) {
    reserve(x.atom_id)
    check(
      text(x.statement) && Array.isArray(x.senses),
      'Missing subject statement or senses',
    )
    for (const y of x.senses) {
      reserve(y.sense_id)
      check(text(y.definition), 'Missing sense definition')
    }
  }
  for (const o of uses(a)) {
    reserve(o.occurrence_id)
    check(
      text(o.verbatim_quote) &&
        text(o.paper_id) &&
        /^[a-f0-9]{64}$/.test(o.revision_sha256),
      'Missing occurrence provenance',
    )
    if (a.occurrences.includes(o)) {
      check(
        sense(a, o.atom_id, o.sense_id) &&
          roles.includes(o.role) &&
          roles.indexOf(o.role) + 1 === o.position &&
          listFields(o.role).every((k) => !(k in o) || Array.isArray(o[k])) &&
          Number.isSafeInteger(o.start) &&
          Number.isSafeInteger(o.end) &&
          o.start >= 0 &&
          o.end > o.start &&
          o.record_type === (o.role === 'ORB' ? 'audit' : 'occurrence') &&
          text(o.scope) &&
          text(o.argument_id) &&
          o.paper_id === r.identity.id &&
          o.offset_convention === convention &&
          o.provenance &&
          o.locator,
        'Invalid SPINE occurrence ' + o.occurrence_id,
      )
    }
    if (
      o.offset_convention === convention &&
      o.revision_sha256 === r.sha256 &&
      o.paper_id === r.identity.id
    )
      check(anchor(r, o), 'Quotation does not match exact offset')
  }
  for (const l of a.links) {
    reserve(l.link_id)
    check([l.source_id, l.relation, l.target_id].every(text), 'Incomplete link')
  }
  for (const i of a.open_items) reserve(i.issue_id)
  for (const x of a.receipts) reserve(x.receipt_id)
  for (const x of a.reviews) reserve(x.review_id)
}
function preserveAtoms(old, r) {
  if (!old.atoms) return
  check(r.atoms, 'Cannot drop ATOMS history')
  for (const k of tables) {
    const rows = old.atoms[k],
      next = r.atoms[k]
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i],
        n = next[i]
      check(n, 'Missing ' + k)
      if (k === 'subjects')
        check(
          eq(row, { ...n, senses: n.senses.slice(0, row.senses.length) }),
          'Append a new sense or correction event',
        )
      else if (k === 'open_items') {
        const fixed = { ...n, status: row.status }
        for (const key of ['history', 'candidate_resolutions', 'resolved_by']) {
          if (row[key]) fixed[key] = n[key]?.slice(0, row[key].length)
          else delete fixed[key]
        }
        check(
          eq(fixed, row) &&
            (n.status === row.status ||
              n.history?.length > (row.history?.length || 0)),
          'Preserve issue and decision history',
        )
      } else check(eq(row, n), 'Immutable ATOMS ' + k)
    }
  }
}
function importFixture(raw) {
  const a = blank(),
    x = raw.atom
  check(
    x && Array.isArray(x.senses) && Array.isArray(raw.occurrences),
    'Expected an atom and occurrences',
  )
  a.imports.push(structuredClone(raw))
  a.subjects.push(structuredClone(x))
  for (const o of raw.occurrences) {
    const reasons = ['unverified source revision']
    if (!sense(a, o.atom_id, o.sense_id)) reasons.push('unresolved sense')
    if (!o.argument_id) reasons.push('missing argument')
    if (!o.scope) reasons.push('missing scope')
    const role = names.indexOf(o.role)
    if (role < 0 && !roles.includes(o.role)) reasons.push('unknown role')
    a.pending.push({
      ...o,
      intake: { reasons, role_candidate: roles[role] || null },
    })
  }
  verify({ atoms: a })
  return a
}
function link(a, source_id, relation, target_id, extra = {}) {
  const row = { link_id: local(), source_id, relation, target_id, ...extra }
  a.links.push(row)
  return row
}
function switches(r) {
  const a = r.atoms,
    prev = new Map(),
    out = []
  for (const o of a.occurrences
    .filter((o) => anchor(r, o))
    .sort((x, y) => x.start - y.start)) {
    const key = JSON.stringify([o.atom_id, o.argument_id]),
      p = prev.get(key)
    if (p && p.sense_id !== o.sense_id) {
      const b = a.links.find(
        (l) =>
          l.source_id === p.occurrence_id &&
          l.target_id === o.occurrence_id &&
          l.relation === 'bridge' &&
          text(l.reason) &&
          text(l.support) &&
          r.source.includes(l.support),
      )
      out.push({
        from: p.sense_id,
        to: o.sense_id,
        argument: o.argument_id,
        reason: b?.reason,
        support: b?.support,
        status: b
          ? 'named bridge · review support'
          : 'What bridge justifies this switch?',
      })
    }
    prev.set(key, o)
  }
  return out
}
function drawerTitle(a) {
  const n = a.subjects.length,
    m = a.occurrences.length + a.pending.length
  return [
    'Atoms',
    n + ' subject' + (n === 1 ? '' : 's'),
    m + ' occurrence' + (m === 1 ? '' : 's'),
    a.pending.length + ' pending',
  ].join(' · ')
}
function drawer(r) {
  if (!r.atoms) return null
  const a = r.atoms,
    rows = uses(a),
    subjects = new Map()
  for (const x of a.subjects)
    subjects.set(x.atom_id, {
      id: x.atom_id,
      title: x.label || x.atom_id,
      statement: x.statement,
      meanings: x.senses.map((s) => ({ ...s, uses: [] })),
    })
  for (const o of rows) {
    const id = o.atom_id || 'Unsure'
    if (!subjects.has(id)) subjects.set(id, { id, title: id, meanings: [] })
    const meanings = subjects.get(id).meanings
    let y = meanings.find((s) => s.sense_id === o.sense_id)
    if (!y) {
      y = { sense_id: o.sense_id, label: 'Unresolved', uses: [] }
      meanings.push(y)
    }
    const pending = a.pending.includes(o),
      valid = anchor(r, o)
    y.uses.push({
      o,
      valid,
      caption: [
        o.paper_id,
        pending ? 'Pending' : o.role,
        valid ? 'line ' + o.locator : 'unresolved or stale',
        o.verbatim_quote,
        o.proposal ? 'Draft · ' + o.proposal : '',
        o.comment,
      ]
        .filter(Boolean)
        .join(' · '),
    })
  }
  return {
    title: drawerTitle(a),
    subjects: [...subjects.values()],
    alerts: [
      ...a.transfers.map(
        (x) => 'Transfer · ' + x.status + ' · ' + x.original + ' → ' + x.output,
      ),
      ...switches(r).map((s) =>
        [s.argument, s.from + ' → ' + s.to, s.status, s.reason, s.support]
          .filter(Boolean)
          .join(' · '),
      ),
    ],
    questions: [
      ...a.open_items.map((i) => i.status + ' · ' + i.question),
      ...a.pending
        .filter((o) => o.question)
        .map((o) => 'Pending · ' + o.question),
    ],
  }
}
function address(p, id) {
  return JSON.stringify([p, id])
}
function index(records) {
  const nodes = new Map(),
    edges = [],
    observations = [],
    issues = [],
    subjects = [],
    warnings = new Set()
  const ids = new Set()
  for (const r of records) {
    const p = r.identity.id
    check(!ids.has(p), 'Ambiguous document ' + p)
    ids.add(p)
    const add = (id, x) => nodes.set(address(p, id), x)
    add(p, r.identity)
    for (const k of [
      'definitions',
      'claims',
      'spine',
      'reviews',
      'connections',
      'relationships',
      'derivations',
      'evidence',
      'falsifiers',
    ])
      for (const x of r[k]) add(x.id, x)
    for (const k of lenses) add('orbits.' + k, r.orbits[k])
    const edge = (from, to, kind, paper) =>
      edges.push({ from: address(p, from), to: address(paper || p, to), kind })
    for (const x of r.claims)
      for (const dep of x.dependencies || []) edge(x.id, dep, 'DEPENDS_ON')
    for (const x of r.connections) edge(x.from, x.to, x.kind, x.paper)
    if (!r.atoms) continue
    const a = r.atoms
    for (const x of a.subjects) {
      add(x.atom_id, x)
      for (const s of x.senses) {
        add(s.sense_id, s)
        if (
          subjects.some(
            (y) =>
              y.x.atom_id === x.atom_id &&
              y.s.sense_id === s.sense_id &&
              (!eq(s, y.s) || x.statement !== y.x.statement),
          )
        )
          warnings.add(
            'Conflicting snapshot ' + s.sense_id + ' · reconcile before reuse',
          )
        subjects.push({ x, s, p })
      }
    }
    for (const o of uses(a)) {
      add(o.occurrence_id, o)
      observations.push({
        o,
        r,
        valid: anchor(r, o),
        pending: a.pending.includes(o),
      })
      if (!anchor(r, o)) warnings.add('Check source · ' + o.occurrence_id)
    }
    for (const x of a.receipts) add(x.receipt_id, x)
    for (const x of a.reviews) add(x.review_id, x)
    for (const i of a.open_items) {
      add(i.issue_id, i)
      issues.push(i)
    }
    for (const l of a.links)
      edge(l.source_id, l.target_id, l.relation, l.target_paper_id)
  }
  for (const e of edges)
    if (!nodes.get(e.from) || !nodes.get(e.to))
      warnings.add('Unresolved ' + e.from + ' → ' + e.to)
  function affected(start) {
    const found = new Set([start])
    for (const target of found)
      for (const e of edges)
        if (e.to === target && ['DEPENDS_ON', 'DERIVED_FROM'].includes(e.kind))
          found.add(e.from)
    found.delete(start)
    return [...found]
  }
  for (const { o, r, valid } of observations)
    if (
      !valid ||
      r.atoms.transfers.some(
        (x) => x.occurrence_id === o.occurrence_id && x.status !== 'kept',
      )
    ) {
      for (const id of affected(address(r.identity.id, o.occurrence_id)))
        warnings.add('Review dependent conclusion ' + id)
    }
  return {
    nodes,
    edges,
    observations,
    issues,
    subjects,
    warnings: [...warnings],
    affected,
  }
}
module.exports = {
  listFields,
  tables,
  roles,
  names,
  profile,
  lenses,
  local,
  blank,
  uses,
  sense,
  anchor,
  observe,
  verify,
  preserveAtoms,
  importFixture,
  link,
  switches,
  drawerTitle,
  drawer,
  index,
  address,
  check,
  cp,
  eq,
  text,
}
