const { check, verify, blank } = require('./atoms')
const { hash } = require('./record')

const pattern = /[\p{L}\p{M}\p{N}_]+/gu
const words = (s) => Array.from(s.matchAll(pattern), (m) => m[0].toLowerCase())
// Prefix tree for literal words and phrases. Keep all competing candidates.
function compile(subjects) {
  const root = new Map()
  for (const x of subjects) {
    for (const alias of new Set([x.label, ...(x.aliases || [])])) {
      if (!alias || !/^[-\p{L}\p{M}\p{N}_\s]+$/u.test(alias)) continue
      const parts = words(alias)
      if (!parts.length || parts.length > 12) continue
      let node = root
      for (const word of parts) {
        if (!node.has(word)) node.set(word, new Map())
        node = node.get(word)
      }
      node.matches ??= new Set()
      node.matches.add(x.atom_id)
    }
  }
  return root
}
function scan(source, root) {
  if (/<!--\s*PAPER-LAB-DATA/.test(source)) return []
  // Mask non-prose without changing UTF-16 positions, including across CRLF.
  const masked = source.replace(
    /^(?:---\r?\n[\s\S]*?\n---[ \t]*(?=\r?\n|$))|^`{3,}[^\n]*\n[\s\S]*?^`{3,}.*$|^~{3,}[^\n]*\n[\s\S]*?^~{3,}.*$|%%[\s\S]*?(?:%%|$)|<!--[\s\S]*?(?:-->|$)|`[^`\n]*`|https?:\/\/\S+/gm,
    (s, i) => (s.startsWith('---') && i !== 0 ? s : s.replace(/[^\n]/g, '#')),
  )
  const tokens = Array.from(masked.matchAll(pattern))
  const hits = []
  let cursor = 0,
    point = 0,
    line = 1
  for (let i = 0; i < tokens.length; i++) {
    const start = tokens[i].index
    const gap = source.slice(cursor, start)
    point += Array.from(gap).length
    line += gap.split('\n').length - 1
    cursor = start
    let node = root,
      match,
      end = start
    for (let j = i; j < tokens.length; j++) {
      const t = tokens[j]
      if (j > i && !/^[ \t-]+$/.test(masked.slice(end, t.index))) break
      node = node.get(t[0].toLowerCase())
      if (!node) break
      end = t.index + t[0].length
      if (node.matches) match = { end, ids: [...node.matches] }
    }
    if (match) {
      const word = source.slice(start, match.end)
      hits.push({
        word,
        line,
        start: point,
        end: point + Array.from(word).length,
        ids: match.ids,
      })
      i++
      while (i < tokens.length && tokens[i].index < match.end) i++
      i--
    }
  }
  return hits
}
function watch(plugin, { button, modal, report, command, find, root }) {
  const v = plugin.app.vault,
    a = v.adapter,
    dir = root + '/sightings'
  let loaded,
    ready,
    closed = false
  const timers = new Map(),
    writes = new Map()
  async function load() {
    const path = plugin.manifest.dir + '/atom-catalog.json'
    const raw = (await a.exists(path))
      ? await a.read(path)
      : '{"schema":"paper-lab/catalog/1","subjects":[]}'
    const data = JSON.parse(raw)
    check(
      data.schema === 'paper-lab/catalog/1' && Array.isArray(data.subjects),
      'Unknown catalog',
    )
    verify({ atoms: { ...blank(), subjects: data.subjects } })
    const subjects = data.subjects
    return { subjects, tree: compile(subjects), version: await hash(raw) }
  }
  function library() {
    return (loaded ??= load().catch((e) => {
      loaded = null
      throw e
    }))
  }
  const pathFor = async (path) => dir + '/' + (await hash(path)) + '.json'
  async function collect(file) {
    const path = file.path
    const lib = await library()
    if (!lib.subjects.length) return { hits: [], source: '', subjects: [] }
    const source = await v.read(file),
      revision = await hash(source),
      dest = await pathFor(path)
    if (await a.exists(dest)) {
      let row
      try {
        row = JSON.parse(await a.read(dest))
      } catch {}
      if (
        row?.revision === revision &&
        row.version === lib.version &&
        Array.isArray(row.hits)
      )
        return { source, hits: row.hits, subjects: lib.subjects }
    }
    const hits = scan(source, lib.tree).map(({ ids, ...location }) => ({
      ...location,
      candidates: ids.length,
    }))
    if (
      !closed &&
      file.path === path &&
      (hits.length || (await a.exists(dest)))
    ) {
      ready ??= (async () => {
        for (const d of [root, dir]) if (!(await a.exists(d))) await a.mkdir(d)
      })()
      await ready
      if (
        !closed &&
        file.path === path &&
        (await v.cachedRead(file)) === source
      )
        await a.write(
          dest,
          JSON.stringify({
            schema: 'paper-lab/sightings/1',
            path,
            revision,
            version: lib.version,
            hits,
          }),
        )
    }
    return { source, hits, subjects: lib.subjects }
  }
  function run(file) {
    const last = writes.get(file) || Promise.resolve()
    const current = last.catch(() => {}).then(() => collect(file))
    writes.set(file, current)
    return current.finally(() => {
      if (writes.get(file) === current) writes.delete(file)
    })
  }
  plugin.registerEvent(
    v.on('modify', (f) => {
      if (f?.extension !== 'md' || f !== plugin.app.workspace.getActiveFile())
        return
      clearTimeout(timers.get(f))
      timers.set(
        f,
        setTimeout(() => {
          timers.delete(f)
          if (!closed) run(f).catch(report)
        }, 2200),
      )
    }),
  )
  plugin.register(() => {
    closed = true
    for (const t of timers.values()) clearTimeout(t)
  })
  async function review(file) {
    check(file?.extension === 'md', 'Open a Markdown note')
    const { source, hits, subjects } = await run(file)
    const m = modal('Word matches · ' + file.basename),
      el = m.contentEl
    el.createEl('p', {
      text: subjects.length
        ? hits.length +
          ' matches · ' +
          subjects.length +
          ' catalog entries. Choose a passage to review its meaning.'
        : 'Install atom-catalog.json in the Paper Lab plugin folder and reload.',
    })
    let count = 0
    const lineText = source.split('\n')
    const list = el.createDiv()
    const more = button(el, 'More matches', draw)
    function draw() {
      for (const h of hits.slice(count, count + 40)) {
        count++
        const box = list.createDiv()
        button(
          box,
          h.word + ' · line ' + h.line + ' · ' + h.candidates + ' candidates',
          async () => {
            check((await v.read(file)) === source, 'Note changed. Scan again.')
            const leaf = plugin.app.workspace.getLeaf(false)
            await leaf.setViewState({
              type: 'markdown',
              state: { file: file.path, mode: 'source' },
            })
            const editor = leaf.view.editor
            const pos = (n) => {
              const lines = Array.from(source).slice(0, n).join('').split('\n')
              return { line: lines.length - 1, ch: lines.at(-1).length }
            }
            const from = pos(h.start),
              to = pos(h.end)
            check(
              editor.getRange(from, to) === h.word,
              'Passage changed. Scan again.',
            )
            m.close()
            editor.setSelection(from, to)
            editor.scrollIntoView({ from, to }, true)
            await find(editor)
          },
        )
        box.createEl('p', { text: lineText[h.line - 1] })
      }
      more.hidden = count >= hits.length
    }
    draw()
    m.open()
  }
  async function browseWords() {
    const lib = await library(),
      m = modal('Word matches across saved notes'),
      el = m.contentEl
    const search = el.createEl('input', {
      type: 'search',
      placeholder: 'Filter by word or note',
    })
    const list = el.createDiv(),
      rows = []
    m.open()
    if (await a.exists(dir))
      for (const path of (await a.list(dir)).files.filter((x) =>
        x.endsWith('.json'),
      )) {
        let row
        try {
          row = JSON.parse(await a.read(path))
        } catch {
          continue
        }
        if (row.version !== lib.version || !row.path || !row.hits?.length)
          continue
        const file = v.getAbstractFileByPath(row.path)
        if (file?.extension !== 'md') continue
        rows.push({ file, hits: row.hits })
      }
    function show() {
      list.empty()
      const q = search.value.trim().toLowerCase()
      for (const { file, hits } of rows) {
        const choices = hits.filter(
          (h) =>
            !q ||
            h.word.toLowerCase().includes(q) ||
            file.path.toLowerCase().includes(q),
        )
        if (!choices.length) continue
        const terms = [...new Set(choices.map((h) => h.word.toLowerCase()))]
        button(
          list,
          file.path +
            ' · ' +
            choices.length +
            ' recorded · ' +
            terms.slice(0, 6).join(', '),
          async () => {
            m.close()
            await review(file)
          },
        )
      }
      if (!list.childElementCount)
        list.createEl('p', {
          text: 'No recorded matches. Edit a note or scan it from the ATOMS menu.',
        })
    }
    search.oninput = show
    show()
  }
  command('atom-word-history', 'Browse recorded word matches', browseWords)
  command('atom-words', 'Review word matches on this page', () =>
    review(plugin.app.workspace.getActiveFile()),
  )
  return { review, library, browseWords }
}
module.exports = { compile, scan, watch }
