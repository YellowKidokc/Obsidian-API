const { check, eq, text, local, anchor, profile, sense } = require('./atoms')
const { hash } = require('./record')

// A path names a paper, a precise occurrence and one execution receipt.
// Never follow a numerical suffix or an unqualified cross-paper reference.
async function assess(issue, records) {
  const papers = new Map()
  for (const r of records) {
    check(!papers.has(r.identity.id), 'Duplicate paper')
    papers.set(r.identity.id, r)
  }
  const opening = papers.get(issue.opened_by.paper_id)
  const origin = opening?.atoms?.occurrences.find(
    (x) => x.occurrence_id === issue.opened_by.occurrence_id,
  )
  const fixed =
    origin &&
    anchor(opening, origin) &&
    origin.scope === issue.scope &&
    origin.sense_id === issue.sense_id &&
    origin.atom_id === issue.opened_by.atom_id &&
    origin.verbatim_quote === issue.statement &&
    opening?.atoms &&
    sense(opening.atoms, issue.opened_by.atom_id, issue.sense_id)
  async function walk(path, trail) {
    const r = papers.get(path.paper_id),
      a = r?.atoms
    const o = a?.occurrences.find((x) => x.occurrence_id === path.occurrence_id)
    if (!o || !anchor(r, o) || r.sha256 !== (await hash(r.source)))
      return 'missing or stale occurrence'
    if (trail.has(o.occurrence_id)) return 'circular dependency'
    const h = a.receipts.find((x) => x.receipt_id === path.receipt_id)
    if (
      !h ||
      h.occurrence_id !== o.occurrence_id ||
      h.revision_sha256 !== o.revision_sha256 ||
      !['Lean', 'Z3', 'Python'].includes(h.method) ||
      h.execution_status !== 'completed' ||
      !text(h.output) ||
      !text(h.statement) ||
      h.statement !== o.verbatim_quote ||
      h.output_sha256 !== (await hash(h.output)) ||
      h.scope !== o.scope ||
      h.sense_id !== o.sense_id
    )
      return 'missing or mismatched receipt'
    if (
      a.events.some(
        (e) => e.kind === 'receipt_withdrawn' && e.receipt_id === h.receipt_id,
      )
    )
      return 'withdrawn receipt'
    if (h.result !== 'passed') return 'failed support path'
    if (!Array.isArray(h.dependencies)) return 'unknown dependencies'
    for (const edge of a.links.filter(
      (l) =>
        l.source_id === o.occurrence_id &&
        ['DEPENDS_ON', 'DERIVED_FROM'].includes(l.relation),
    )) {
      if (
        !h.dependencies.some(
          (dep) =>
            dep.paper_id === (edge.target_paper_id || r.identity.id) &&
            dep.occurrence_id === edge.target_id,
        )
      )
        return 'unaccounted prerequisite'
    }
    for (const dep of h.dependencies) {
      const reason = await walk(dep, new Set([...trail, o.occurrence_id]))
      if (reason) return reason
    }
    return ''
  }
  const results = []
  for (const p of issue.candidate_resolutions || []) {
    const a = papers.get(p.paper_id)?.atoms,
      o = a?.occurrences.find((x) => x.occurrence_id === p.occurrence_id)
    const same =
      fixed &&
      o &&
      o.atom_id === issue.opened_by.atom_id &&
      o.sense_id === issue.sense_id &&
      eq(sense(a, o.atom_id, o.sense_id), fixed) &&
      text(issue.scope) &&
      o.scope === issue.scope &&
      text(issue.statement) &&
      issue.statement === o.verbatim_quote
    const reason = same
      ? await walk(p, new Set([issue.opened_by.occurrence_id, issue.issue_id]))
      : 'meaning, statement or scope mismatch'
    results.push({
      paper_id: p.paper_id,
      occurrence_id: p.occurrence_id,
      receipt_id: p.receipt_id,
      reason,
    })
  }
  return results
}
async function scan(issue, records) {
  const results = await assess(issue, records)
  const history = (issue.history ??= [])
  const prior = history.filter((x) => x.kind === 'support_scan').at(-1)
  const surviving = results.filter((x) => !x.reason)
  const reopen =
    !surviving.length &&
    ['resolved', 'partially_resolved'].includes(issue.status)
  if (reopen || !eq(prior?.results, results)) {
    history.push({
      kind: 'support_scan',
      at: new Date().toISOString(),
      previous: issue.status,
      results,
      reason: reopen
        ? 'Last support unavailable. Claim needs review, not refuted.'
        : 'Review signal only',
    })
    if (reopen) issue.status = 'open'
  }
  return surviving
}
function readingPacket(r, route) {
  check(['SPINE', 'ORBITS', 'Run 03'].includes(route), 'Unknown route')
  return {
    source: r.source,
    revision_sha256: r.sha256,
    route,
    ...(route === 'Run 03' ? { questions: profile } : {}),
  }
}
function review(r, reader, answers) {
  check(
    text(reader) && profile.every((k) => Object.hasOwn(answers, k)),
    'Answer each question or enter uncertainty',
  )
  function verifyQuotes(x) {
    if (!x || typeof x !== 'object') return
    for (const [k, v] of Object.entries(x)) {
      if (['quote', 'covered'].includes(k))
        check(typeof v === 'string' && r.source.includes(v), 'Inexact quote')
      else verifyQuotes(v)
    }
  }
  const known = (x) => x !== "I don't know"
  if (known(answers.kinds))
    check(
      Array.isArray(answers.kinds) &&
        [1, 2].includes(answers.kinds.length) &&
        answers.kinds.every(
          (x) =>
            [
              'person',
              'place',
              'story',
              'measurement',
              'relation',
              'action',
              'state',
              'property',
              'thing',
            ].includes(x.kind) && text(x.quote),
        ),
      'Supply one or two quoted kinds',
    )
  if (known(answers.wrong_meanings))
    check(
      Array.isArray(answers.wrong_meanings) &&
        answers.wrong_meanings.length === 3 &&
        answers.wrong_meanings.every(
          (x) =>
            text(x.meaning) && text(x.who) && typeof x.covered === 'string',
        ),
      'Supply three wrong meanings',
    )
  if (known(answers.slides_into))
    check(
      text(answers.slides_into.answer) && text(answers.slides_into.quote),
      'Supply a confusion and quote',
    )
  if (known(answers.belongs_inside))
    check(
      /^(no|inside:@[^\s]+)$/.test(answers.belongs_inside),
      'Use no or inside:@WORD',
    )
  if (known(answers.several_things))
    check(
      ['yes', 'no'].includes(answers.several_things.answer) &&
        Array.isArray(answers.several_things.list),
      'Supply answer and list',
    )
  if (known(answers.weakest))
    check(
      text(answers.weakest.quote) &&
        text(answers.weakest.why) &&
        ['yes', 'no'].includes(answers.weakest.serious),
      'Supply weakest quote, why and seriousness',
    )
  verifyQuotes(answers)
  const a = r.atoms
  const entry = {
    review_id: local(),
    reader,
    answers: structuredClone(answers),
    profile: 'Run 03',
    revision_sha256: r.sha256,
    reviewed_utc: new Date().toISOString(),
  }
  const other = a.reviews.find(
    (x) =>
      x.profile === entry.profile &&
      x.reader !== reader &&
      x.revision_sha256 === r.sha256,
  )
  a.reviews.push(entry)
  return other
    ? profile.filter(
        (k) =>
          eq(other.answers[k], answers[k]) && answers[k] !== "I don't know",
      )
    : []
}
function transfer(
  r,
  occurrence_id,
  input,
  output,
  assessment = 'review',
  reason = '',
) {
  const a = r.atoms,
    o = a.occurrences.find((x) => x.occurrence_id === occurrence_id)
  check(o && anchor(r, o), 'Stale transfer input')
  const fixed = sense(a, o.atom_id, o.sense_id)
  const same = input === output && input === o.verbatim_quote
  const modality = /\bmay\b/i.test(input) && /\bmust\b/i.test(output)
  const status = modality
    ? 'review'
    : same && assessment === 'kept' && text(reason)
      ? 'kept'
      : text(reason) &&
          ['missed', 'added', 'contradicted', 'expanded', 'kept'].includes(
            assessment,
          )
        ? assessment
        : 'review'
  const comparison = {
    occurrence_id,
    input,
    output,
    original: o.verbatim_quote,
    revision_sha256: r.sha256,
    fixed,
    reason,
    status,
    modality,
  }
  if (!a.transfers.some((x) => eq(x, comparison))) a.transfers.push(comparison)
  return comparison
}
module.exports = { scan, assess, review, readingPacket, transfer }
