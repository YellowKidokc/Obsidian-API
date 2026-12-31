const A = require('./atoms')
const W = require('./word-index')
const { hash, validate, fresh, copy, ensure } = require('./record')
const { privateEdition } = require('./portable')
const { review, scan, transfer } = require('./reasoning')
const { installMenus } = require('./analysis')
const pretty = (x) => JSON.stringify(x, null, 2)
function field(el, name, value = '', options) {
  const l = el.createEl('label', { text: name })
  const t = l.createEl(options ? 'select' : 'textarea')
  if (options)
    for (const option of options)
      t.createEl('option', {
        text: option || 'Unknown · review',
        value: option,
      })
  t.value = value
  return t
}
function showDrawer(el, r, stale, { fold, button }, jump) {
  if (!r.atoms) return
  const root = fold(el, A.drawerTitle(r.atoms))
  root.addEventListener(
    'toggle',
    () => {
      const d = A.drawer(r)
      for (const line of [...d.alerts, ...d.questions])
        root.createEl('p', { text: line })
      for (const x of d.subjects) {
        const box = fold(root, x.title + ' · ' + x.id)
        box.createEl('p', { text: x.statement || 'Pending' })
        for (const s of x.meanings) {
          const sub = fold(
            box,
            [s.sense_id, s.label].filter(Boolean).join(' · ') || 'Unsure',
          )
          sub.createEl('p', {
            text: [s.definition, s.boundary].filter(Boolean).join('\n'),
          })
          for (const u of s.uses) {
            if (jump && !stale && u.valid)
              button(sub, u.caption, () => jump(u.o))
            else
              sub.createEl('p', { text: u.caption + (stale ? ' · stale' : '') })
          }
        }
      }
    },
    { once: true },
  )
}
function installAtoms(plugin, helpers) {
  const { modal, button, fold, report, save, context, root } = helpers
  const { app } = plugin,
    v = app.vault,
    a = v.adapter
  let cached
  for (const name of ['modify', 'rename', 'delete', 'create'])
    plugin.registerEvent(
      v.on(name, () => {
        cached = null
      }),
    )
  async function load() {
    if (!(await a.exists(root))) return []
    const records = []
    // Compute only path hashes on demand. Read prose only for registered papers.
    const files = new Map()
    const notes = v.getMarkdownFiles()
    for (let i = 0; i < notes.length; i += 64)
      await Promise.all(
        notes
          .slice(i, i + 64)
          .map(async (f) =>
            files.set(root + '/' + (await hash(f.path)) + '.json', f),
          ),
      )
    for (const path of (await a.list(root)).files.filter((p) =>
      p.endsWith('.json'),
    )) {
      const r = JSON.parse(await a.read(path))
      if (r.schema === 'paper-lab/2') {
        await validate(r)
        const f = files.get(path)
        if (!f || (await hash(await v.cachedRead(f))) !== r.sha256)
          Object.defineProperty(r, 'sourceUnavailable', { value: true })
        records.push(r)
      }
    }
    return records
  }
  async function rebuild() {
    const records = await load(),
      map = A.index(records)
    return { records, map }
  }
  async function catalog() {
    if (!cached)
      cached = rebuild().catch((e) => {
        cached = null
        throw e
      })
    return cached
  }
  async function draft(ctx) {
    ensure(
      !ctx.prior || ctx.prior.schema === 'paper-lab/2',
      'Migrate the legacy footer first',
    )
    const r = ctx.prior
      ? copy(ctx.prior)
      : await fresh(ctx.f.basename, ctx.body)
    ensure(
      r.source === ctx.body,
      'Source changed. Review and save a new footer version first.',
    )
    r.atoms ??= A.blank()
    return r
  }
  function command(id, name, run) {
    plugin.addCommand({
      id,
      name,
      callback: () => Promise.resolve().then(run).catch(report),
    })
  }
  const words = W.watch(plugin, { button, modal, report, command, find, root })
  async function browse() {
    const { map } = await catalog()
    const m = modal('ATOMS · usage index'),
      el = m.contentEl
    const filter = field(el, 'Filter by exact ID or text')
    const list = el.createDiv()
    function update() {
      list.empty()
      const q = filter.value.toLowerCase()
      const show = (s) => {
        if (s.toLowerCase().includes(q)) list.createEl('p', { text: s })
      }
      for (const w of map.warnings) show(w)
      for (const { r, o, pending } of map.observations) {
        const key = A.address(r.identity.id, o.occurrence_id)
        show(
          [
            o.atom_id,
            o.sense_id,
            o.paper_id,
            o.occurrence_id,
            pending ? 'Pending' : o.role,
            o.verbatim_quote,
            o.question,
            ...map.affected(key).map((x) => 'Review ' + x),
          ].join(' · '),
        )
      }
      for (const e of map.edges)
        show(
          e.from +
            ' → ' +
            e.kind +
            ' → ' +
            e.to +
            ' · affected ' +
            map.affected(e.to).join(', '),
        )
      for (const i of map.issues)
        show(
          [
            i.issue_id,
            i.opened_by.atom_id,
            i.status,
            i.question,
            ...i.affects,
          ].join(' · '),
        )
    }
    filter.oninput = update
    update()
    m.open()
  }
  async function localAnalysis(text) {
    const { map } = await catalog()
    const all = await candidatesFor(map, text)
    const matches = all.filter((c) => c.hit)
    return [
      'Possible matches · confirm each meaning',
      ...matches.map(
        ({ x, s }) =>
          x.label +
          ' · ' +
          s.sense_id +
          ' · ' +
          s.definition +
          ' · ' +
          s.boundary,
      ),
      ...map.issues
        .filter((i) => matches.some((y) => y.x.atom_id === i.opened_by.atom_id))
        .map((i) => i.question),
      ...text
        .split(/(?<=[.!?])\s+/)
        .filter((x) => /\b(must|may|if|therefore|because)\b/i.test(x))
        .map((s) => 'Check scope and force · ' + s),
    ].join('\n')
  }
  async function candidatesFor(map, quote) {
    const { subjects, tree } = await words.library()
    const known = subjects.flatMap((x) =>
      x.senses.map((s) => ({ x, s, p: 'Starter catalog · ' + x.atom_id })),
    )
    const hits = new Set(W.scan(quote, tree).flatMap((h) => h.ids))
    const seen = new Set()
    return [...map.subjects, ...known]
      .filter(({ x, s }) => {
        const key = pretty([x.atom_id, x.statement, s])
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      .map((c) => ({
        ...c,
        hit:
          hits.has(c.x.atom_id) ||
          [c.x.label, c.s.label, c.x.atom_id, c.s.sense_id].some(
            (t) => t && quote.toLowerCase().includes(t.toLowerCase()),
          ),
      }))
  }
  async function find(editor) {
    const from = editor.getCursor('from'),
      to = editor.getCursor('to'),
      selection = editor.getSelection()
    ensure(selection, 'Select a passage first')
    const ctx = await context()
    // Editor columns count UTF-16 units. Resolve the line against original bytes, including CRLF.
    function offset(pos) {
      const start = ctx.body
        .split(/(?<=\n)/)
        .slice(0, pos.line)
        .join('').length
      return Array.from(ctx.body.slice(0, start + pos.ch)).length
    }
    const start = offset(from),
      end = offset(to)
    const quote = A.cp(ctx.body, start, end)
    ensure(
      quote.replaceAll('\r\n', '\n') === selection.replaceAll('\r\n', '\n'),
      'Selection changed. Save and select again.',
    )
    const r = await draft(ctx),
      { map } = await catalog()
    const m = modal('Find or create atom'),
      el = m.contentEl
    el.createEl('blockquote', { text: quote })
    el.createEl('small', {
      text: A.cp(ctx.body, Math.max(0, start - 100), end + 100),
    })
    const search = field(el, 'Search all candidates')
    const choices = field(el, 'Existing subject and meaning', '', [])
    const preview = el.createDiv()
    const mode = field(el, 'Decision', 'Unsure', [
      'Unsure',
      'Existing meaning',
      'Different meaning',
      'New candidate',
      'Wording correction',
    ])
    const label = field(el, 'Subject or claim')
    const kind = field(el, 'Candidate type', 'concept', ['concept', 'claim'])
    const statement = field(el, 'Complete sentence about the subject')
    const boundary = field(el, 'Boundary · what this excludes')
    const proposal = field(el, 'Draft predicate', '', [
      '',
      'IS',
      'SAYS',
      'STANDS FOR',
      'Other',
    ])
    const other = field(el, 'Other proposal or disagreement')
    const role = field(el, 'Local role', '', ['', ...A.roles])
    const scope = field(el, 'Scope')
    const argument = field(el, 'Argument ID')
    const question = field(el, 'Open question')
    const links = field(
      el,
      'Link targets · one exact ID per line, optional paper#ID',
    )
    const relation = field(el, 'Link type', 'refers', [
      'refers',
      'DEPENDS_ON',
      'CHALLENGES',
      'SUPPORTS',
      'reconcile',
    ])
    const reason = field(el, 'Bridge or correction rationale')
    const support = field(el, 'Exact supporting sentence for bridge')
    const candidates = await candidatesFor(map, quote)
    const matches = candidates.filter((c) => c.hit)
    const filter = el.createEl('label', {
      text: 'Show only possible matches (' + matches.length + ')',
    })
    const only = filter.createEl('input', { type: 'checkbox' })
    only.checked = !!matches.length
    choices.parentElement.before(filter)
    only.onchange = options
    function selected() {
      return candidates[Number(choices.value)]
    }
    function display() {
      preview.empty()
      if (choices.value === '') return
      const { x, s, p } = selected()
      preview.createEl('p', {
        text: [p, x.statement, s.definition, s.boundary].join('\n'),
      })
      const prior = map.observations.filter(
        ({ o }) => o.atom_id === x.atom_id && o.sense_id === s.sense_id,
      )
      const box = fold(preview, prior.length + ' uses')
      box.open = true
      for (const { o, valid } of prior)
        box.createEl('p', {
          text:
            o.paper_id +
            ' · ' +
            o.verbatim_quote +
            (valid ? '' : ' · unresolved'),
        })
      const proposed = {
        'SUF-LOSS': 'IS',
        'SUF-PUR': 'SAYS',
        'SUF-MODEL': 'STANDS FOR',
        'SUF-DAMAGE': 'STANDS FOR',
      }
      proposal.value = s.predicate || proposed[s.sense_id] || ''
    }
    function options() {
      choices.empty()
      choices.createEl('option', { text: 'Choose explicitly', value: '' })
      const q = search.value.toLowerCase()
      const score = (c) => Number(c.hit)
      candidates
        .map((c, i) => ({ c, i }))
        .sort((a, b) => score(b.c) - score(a.c))
        .forEach(({ c: { x, s, p }, i }) => {
          const text = [x.label, s.sense_id, s.label, s.definition, p].join(
            ' · ',
          )
          if (
            (q || !only.checked || candidates[i].hit) &&
            text.toLowerCase().includes(q)
          )
            choices.createEl('option', { text, value: String(i) })
        })
      display()
    }
    search.oninput = options
    choices.onchange = () => {
      display()
      mode.value = choices.value ? 'Existing meaning' : 'Unsure'
    }
    options()
    button(el, 'Confirm atom choice', async () => {
      ensure(
        editor.getSelection() === selection &&
          offset(editor.getCursor('from')) === start,
        'Selection changed',
      )
      const next = copy(r),
        ext = next.atoms
      let x, y
      if (mode.value === 'New candidate') {
        ensure(
          A.text(label.value) &&
            A.text(statement.value) &&
            statement.value.trim() !== label.value.trim(),
          'Write a statement about the subject',
        )
        x = {
          atom_id: A.local(),
          label: label.value,
          record_type: kind.value,
          statement: statement.value,
          senses: [],
          origin_basis: 'reader proposal',
          status: 'proposed',
        }
        ext.subjects.push(x)
      } else if (mode.value !== 'Unsure') {
        ensure(choices.value !== '', 'Choose a meaning')
        const c = selected()
        x = ext.subjects.find((x) => x.atom_id === c.x.atom_id)
        if (!x) {
          x = copy(c.x)
          ext.subjects.push(x)
        }
        ensure(
          x.statement === c.x.statement,
          'Reconcile competing subject snapshots first',
        )
        y = x.senses.find((s) => s.sense_id === c.s.sense_id)
        if (!y) {
          y = copy(c.s)
          x.senses.push(y)
        }
        ensure(A.eq(y, c.s), 'Reconcile competing sense snapshots first')
      }
      if (x && mode.value !== 'Existing meaning') {
        ensure(
          A.text(statement.value) && A.text(boundary.value),
          'Write the full sentence and boundary',
        )
        if (y) ensure(A.text(reason.value), 'Explain this revision')
        const old = y
        y = {
          sense_id: A.local(),
          label: statement.value,
          definition: statement.value,
          boundary: boundary.value,
          status: 'proposed',
          predicate: proposal.value,
        }
        x.senses.push(y)
        if (old)
          A.link(ext, old.sense_id, mode.value, y.sense_id, {
            reason: reason.value,
          })
      }
      if (proposal.value === 'Other')
        ensure(A.text(other.value), 'Describe the alternative proposal')
      const o = A.observe(next, start, end, {
        atom_id: x?.atom_id,
        sense_id: y?.sense_id,
        scope: scope.value,
        argument_id: argument.value,
        role: x ? role.value : '',
        proposal: proposal.value,
        comment: other.value,
      })
      if (x && role.value) {
        const previous = ext.occurrences.find(
          (u) =>
            u !== o &&
            A.anchor(next, u) &&
            u.start === o.start &&
            u.end === o.end &&
            u.sense_id !== o.sense_id,
        )
        if (previous)
          A.link(ext, previous.occurrence_id, 'CHALLENGES', o.occurrence_id, {
            reason: other.value || 'Competing readings',
          })
        const prior = ext.occurrences
          .filter(
            (u) =>
              u !== o &&
              A.anchor(next, u) &&
              u.argument_id === o.argument_id &&
              u.atom_id === o.atom_id &&
              u.start < o.start,
          )
          .sort((u, v) => v.start - u.start)[0]
        if (
          prior &&
          prior.sense_id !== o.sense_id &&
          reason.value &&
          support.value
        ) {
          ensure(
            next.source.includes(support.value),
            'Bridge support must be an exact quotation',
          )
          A.link(ext, prior.occurrence_id, 'bridge', o.occurrence_id, {
            reason: reason.value,
            support: support.value,
          })
        }
      }
      if (question.value && x)
        ext.open_items.push({
          issue_id: 'OI-' + A.local(),
          opened_by: {
            paper_id: r.identity.id,
            atom_id: x.atom_id,
            occurrence_id: o.occurrence_id,
          },
          sense_id: y.sense_id,
          statement: quote,
          scope: o.scope,
          status: 'open',
          question: question.value,
          affects: [o.occurrence_id],
          history: [],
          candidate_resolutions: [],
        })
      else if (question.value) o.question = question.value
      for (const target of links.value.split('\n').filter(Boolean)) {
        const [paper, id] = target.includes('#')
          ? target.split('#')
          : [r.identity.id, target]
        A.link(ext, o.occurrence_id, relation.value, id, {
          target_paper_id: paper,
        })
      }
      await save(ctx, next)
      m.close()
    })
    m.open()
  }
  plugin.addCommand({
    id: 'find-atom',
    name: 'Find or create atom',
    editorCallback: (e) => find(e).catch(report),
  })
  command('atom-index', 'Browse uses and questions', browse)
  command('atom-rebuild', 'Rebuild usage index', () => {
    cached = null
    return browse()
  })
  command(
    'atom-import',
    'Import atom fixture into current record',
    async () => {
      const ctx = await context(),
        r = await draft(ctx)
      const m = modal('Import private fixture'),
        el = m.contentEl
      const picker = el.createEl('input', { type: 'file' })
      picker.accept = '.json'
      picker.onchange = async () => {
        try {
          const raw = JSON.parse(await picker.files[0].text()),
            ext = A.importFixture(raw)
          const card = el.createDiv()
          card.createEl('p', {
            text:
              ext.subjects[0].atom_id +
              ' · ' +
              ext.subjects[0].senses.length +
              ' meanings · ' +
              ext.pending.length +
              ' pending · ' +
              ext.pending.filter((o) =>
                o.intake.reasons.includes('unresolved sense'),
              ).length +
              ' unresolved senses',
          })
          button(card, 'Confirm import', async () => {
            const next = copy(r)
            for (const k of A.tables) next.atoms[k].push(...ext[k])
            await save(ctx, next)
            m.close()
          })
        } catch (e) {
          report(e)
        }
      }
      m.open()
    },
  )
  command('atom-private', 'Download private Markdown and HTML', async () => {
    const ctx = await context()
    ensure(ctx.prior?.source === ctx.body, 'Save a current footer first')
    const data = await privateEdition(ctx.prior)
    const m = modal('Private archive · contains all research')
    for (const ext of ['md', 'html'])
      button(m.contentEl, 'Download private ' + ext, () => {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(
          new Blob([data[ext]], { type: 'application/octet-stream' }),
        )
        link.download = 'private-paper.' + ext
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      })
    m.open()
  })
  command('atom-review', 'Run 03 · independent reader', async () => {
    const ctx = await context(),
      r = await draft(ctx)
    ensure(
      !/PAPER-LAB-DATA|<!-- COUNCIL:1 -->|%%/.test(ctx.body),
      'Use clean prose',
    )
    const m = modal('Run 03 · draft word questions'),
      el = m.contentEl
    el.createEl('pre', { text: r.source })
    const reader = field(el, 'Reader')
    const prompts = [
      'Nearest damaging confusion · answer and quote',
      'Three wrong meanings · meaning, who, covered',
      'One or two kinds · kind and quote',
      'Inside another word? no or inside:@WORD',
      'Multiple meanings? answer and list',
      'Weakest sentence · quote, why, serious',
      'Anything else?',
    ]
    const inputs = A.profile.map((k, i) =>
      field(el, k + ' · ' + prompts[i], "I don't know"),
    )
    el.createEl('p', {
      text: 'Enter JSON for structured answers. Copy quotations exactly.',
    })
    button(el, 'Submit independent answers', async () => {
      const next = copy(r)
      const matches = review(
        next,
        reader.value,
        Object.fromEntries(
          inputs.map((x, i) => [
            A.profile[i],
            /^[\[{]/.test(x.value.trim()) ? JSON.parse(x.value) : x.value,
          ]),
        ),
      )
      await save(ctx, next)
      m.close()
      const result = modal('Reader comparison')
      result.contentEl.createEl('p', {
        text:
          'Matching responses · ' +
          matches.join(', ') +
          '. Agreement is not verification.',
      })
      result.open()
    })
    m.open()
  })
  command('atom-transfer', 'Compare transfer against original', async () => {
    const ctx = await context(),
      r = await draft(ctx),
      a = r.atoms
    const entries = a.occurrences.filter((o) => A.anchor(r, o))
    ensure(entries.length, 'Confirm a role and passage before comparison')
    const m = modal('Compare a transfer'),
      el = m.contentEl
    const choice = field(el, 'Source passage', '', [
      '',
      ...entries.map((o) => o.occurrence_id),
    ])
    const original = el.createEl('pre')
    const input = field(el, 'Input')
    choice.onchange = () => {
      const o = entries.find((x) => x.occurrence_id === choice.value)
      if (!o) return
      original.setText(
        o.verbatim_quote + '\n' + A.sense(a, o.atom_id, o.sense_id).definition,
      )
      input.value = o.verbatim_quote
    }
    const output = field(el, 'Output')
    const status = field(el, 'Reviewer assessment', 'review', [
      'review',
      'kept',
      'missed',
      'added',
      'contradicted',
      'expanded',
    ])
    const reason = field(el, 'Reason for assessment')
    button(el, 'Record comparison', async () => {
      ensure(
        A.text(input.value) && A.text(output.value),
        'Supply input and output',
      )
      const result = transfer(
        r,
        choice.value,
        input.value,
        output.value,
        status.value,
        reason.value,
      )
      if (!A.eq(ctx.prior, r)) await save(ctx, r)
      m.close()
      const feedback = modal('Transfer · ' + result.status)
      feedback.contentEl.createEl('pre', { text: pretty(result) })
      feedback.open()
    })
    m.open()
  })
  command(
    'atom-support',
    'Record a receipt or candidate resolution',
    async () => {
      const ctx = await context(),
        r = await draft(ctx),
        a = r.atoms
      const m = modal('Support paths · private record'),
        el = m.contentEl
      el.createEl('p', {
        text: 'Record existing execution output only. Reviewers must verify the artifact and its assumptions independently. An approval cannot substitute for a run.',
      })
      const occurrences = a.occurrences.filter((o) => A.anchor(r, o))
      const choice = field(el, 'Target occurrence', '', [
        '',
        ...occurrences.map((o) => o.occurrence_id),
      ])
      const owner = el.createEl('pre')
      choice.onchange = () =>
        owner.setText(
          occurrences.find((o) => o.occurrence_id === choice.value)
            ?.verbatim_quote || '',
        )
      const method = field(el, 'Method', '', ['', 'Lean', 'Z3', 'Python'])
      const result = field(el, 'Observed result', '', ['', 'passed', 'failed'])
      const output = field(el, 'Actual execution output')
      const uri = field(el, 'Receipt URI or artifact identifier')
      const dependencies = field(
        el,
        'Prerequisites · JSON array of paper_id, occurrence_id and receipt_id objects',
        '[]',
      )
      button(el, 'Append execution receipt', async () => {
        const o = occurrences.find((o) => o.occurrence_id === choice.value)
        ensure(
          o &&
            method.value &&
            result.value &&
            A.text(output.value) &&
            A.text(uri.value),
          'Complete every execution field',
        )
        const deps = JSON.parse(dependencies.value)
        ensure(
          Array.isArray(deps) &&
            deps.every((x) =>
              [x.paper_id, x.occurrence_id, x.receipt_id].every(A.text),
            ),
          'List each exact dependency',
        )
        const next = copy(r)
        next.atoms.receipts.push({
          receipt_id: A.local(),
          method: method.value,
          statement: o.verbatim_quote,
          occurrence_id: o.occurrence_id,
          revision_sha256: r.sha256,
          scope: o.scope,
          sense_id: o.sense_id,
          execution_status: 'completed',
          result: result.value,
          output: output.value,
          output_sha256: await hash(output.value),
          receipt_uri_or_hash: uri.value,
          dependencies: deps,
          observed_utc: new Date().toISOString(),
        })
        await save(ctx, next)
        m.close()
      })
      const own = field(el, 'Withdraw a prior receipt', '', [
        '',
        ...a.receipts.map((x) => x.receipt_id),
      ])
      const reason = field(el, 'Reason for withdrawal')
      button(el, 'Withdraw support · keep history', async () => {
        ensure(
          own.value && A.text(reason.value),
          'Choose a receipt and supply a reason',
        )
        const next = copy(r)
        next.atoms.events.push({
          kind: 'receipt_withdrawn',
          receipt_id: own.value,
          reason: reason.value,
          observed_utc: new Date().toISOString(),
        })
        await save(ctx, next)
        m.close()
      })
      if (a.open_items.length) {
        const issues = field(el, 'Open question', '', [
          '',
          ...a.open_items.map((i) => i.issue_id),
        ])
        const question = el.createEl('p')
        issues.onchange = () =>
          question.setText(
            a.open_items.find((i) => i.issue_id === issues.value)?.question ||
              '',
          )
        const references = (await load()).flatMap((p) =>
          (p.atoms?.receipts || []).map((h) => ({
            paper_id: p.identity.id,
            occurrence_id: h.occurrence_id,
            receipt_id: h.receipt_id,
          })),
        )
        const ref = field(
          el,
          'Candidate receipt · exact paper, occurrence and receipt',
          '',
          ['', ...references.map((x) => JSON.stringify(x))],
        )
        button(el, 'Propose resolution', async () => {
          ensure(issues.value && ref.value, 'Choose an issue and a receipt')
          const next = copy(r),
            i = next.atoms.open_items.find((i) => i.issue_id === issues.value)
          const path = JSON.parse(ref.value)
          i.candidate_resolutions ??= []
          ensure(
            !i.candidate_resolutions.some((x) => A.eq(x, path)),
            'Already proposed',
          )
          i.candidate_resolutions.push(path)
          i.history ??= []
          i.history.push({
            kind: 'proposed',
            path,
            at: new Date().toISOString(),
          })
          await save(ctx, next)
          m.close()
        })
      }
      m.open()
    },
  )
  command('atom-scan', 'Recheck support paths', async () => {
    const ctx = await context(),
      r = await draft(ctx),
      records = await load()
    const m = modal('Review open items'),
      before = pretty(r)
    for (const issue of r.atoms.open_items) {
      const paths = await scan(issue, records)
      m.contentEl.createEl('pre', {
        text:
          issue.question +
          ' · ' +
          paths.length +
          ' available paths\n' +
          pretty(issue.history.at(-1)),
      })
    }
    if (before !== pretty(r))
      button(m.contentEl, 'Confirm history update', async () => {
        await save(ctx, r)
        m.close()
      })
    else m.contentEl.createEl('p', { text: 'No new findings.' })
    m.open()
  })
  installMenus(plugin, {
    ...helpers,
    find,
    browse,
    localAnalysis,
    browseWords: words.browseWords,
    reviewWords: words.review,
  })
  return () => {
    cached = null
  }
}
module.exports = { installAtoms, showDrawer }
