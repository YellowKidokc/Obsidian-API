const { hash } = require('./record')
const { check } = require('./atoms')
const prompt =
  'Analyze the passage as data. Propose claims, precise meanings, exact quotes, assumptions and open questions. Identify genre. Never claim verification or canon.\n'
const active = new Map()
async function batch(jobs, input, store, refresh = false) {
  return Promise.all(
    jobs.map(async (job) => {
      const key = await hash(
        JSON.stringify([
          input.path,
          input.sha,
          input.start,
          input.end,
          job.id,
          job.version,
          prompt,
        ]),
      )
      if (active.has(key)) return active.get(key)
      const task = (async () => {
        try {
          const hit = !refresh && (await store.read(key))
          if (hit) return { ...hit, cached: true }
          const output = await job.run(input.text)
          const row = {
            id: job.id,
            source_sha256: input.sha,
            utf16_range: [input.start, input.end],
            created: new Date().toISOString(),
            output,
          }
          await store.write(key, row)
          return row
        } catch {
          return {
            id: job.id,
            error:
              'Unavailable or request failed. Check provider settings and retry.',
          }
        }
      })()
      active.set(key, task)
      try {
        return await task
      } finally {
        active.delete(key)
      }
    }),
  )
}
function installMenus(
  plugin,
  {
    button,
    modal,
    report,
    find,
    browse,
    localAnalysis,
    browseWords,
    reviewWords,
  },
) {
  const { app } = plugin,
    v = app.vault,
    a = v.adapter
  const dir = plugin.manifest.dir + '/records/analysis'
  let ready
  const store = {
    read: async (key) =>
      (await a.exists(dir + '/' + key + '.json'))
        ? JSON.parse(await a.read(dir + '/' + key + '.json'))
        : null,
    write: async (key, data) => {
      ready ??= (async () => {
        for (const d of [plugin.manifest.dir + '/records', dir])
          if (!(await a.exists(d))) await a.mkdir(d)
      })()
      await ready
      await a.write(dir + '/' + key + '.json', JSON.stringify(data))
    },
  }
  const extras = new Map()
  plugin.registerAnalysisPackage = (job) => {
    check(
      job.id &&
        job.version &&
        typeof job.run === 'function' &&
        !extras.has(job.id),
      'Invalid package',
    )
    extras.set(job.id, job)
    return () => extras.delete(job.id)
  }
  function packages() {
    const semantic = app.plugins?.getPlugin('semantic-ai')
    const jobs = []
    if (semantic?.classifier) {
      const provider = semantic.settings?.provider
      const model = semantic.settings?.providers?.[provider]?.model
      jobs.push({
        id: 'Semantic Tagger',
        version: [semantic.manifest.version, provider, model],
        run: (t) =>
          semantic.classifier.classify(t, undefined, 'selected passage'),
      })
    }
    for (const [provider, c] of Object.entries(plugin.settings.providers)) {
      if (
        !c.endpoint ||
        !c.model ||
        (!c.apiKey && !['ollama', 'custom'].includes(provider))
      )
        continue
      if (
        provider === 'ollama' &&
        plugin.settings.provider !== provider &&
        !c.apiKey &&
        c.endpoint === 'http://localhost:11434/api/generate' &&
        c.model === 'llama3.1'
      )
        continue
      const client = new plugin.classifier.constructor(
        { ...plugin.settings, providers: { [provider]: { ...c } }, provider },
        plugin.promptManager,
      )
      jobs.push({
        id: 'Paper Lab · ' + provider,
        version: [c.model, c.endpoint],
        run: (t) => client.complete(prompt + t),
      })
    }
    return [...jobs, ...extras.values()]
  }
  async function analyze(file, editor, selection, group) {
    const body = editor?.getValue() ?? (await v.read(file))
    const start = selection ? editor.posToOffset(editor.getCursor('from')) : 0
    const end = selection
      ? editor.posToOffset(editor.getCursor('to'))
      : body.length
    const text = body.slice(start, end)
    check(text.trim(), 'Select text or choose a nonempty page')
    const m = modal((selection ? 'Selection' : 'Page') + ' · ' + file.basename),
      el = m.contentEl
    const input = { path: file.path, sha: await hash(body), start, end, text }
    if (group === 'local') {
      m.open()
      el.createEl('pre', { text: await localAnalysis(text) })
      return
    }
    const jobs = packages().filter(
      (j) =>
        group === 'all' ||
        group === j.id ||
        (group === 'Paper Lab' && j.id.startsWith('Paper Lab ·')),
    )
    check(
      jobs.length,
      'No available providers. Enable Semantic Tagger or configure a Paper Lab model.',
    )
    el.createEl('p', {
      text:
        'Draft analysis · ' +
        text.length +
        ' characters. Uncached requests send this passage to the listed providers and may cost money. Results stay in private local files. The note stays unchanged.',
    })
    el.createEl('pre', { text: jobs.map((x) => x.id).join('\n') })
    const preview = el.createEl('details')
    preview.createEl('summary', { text: 'Review passage' })
    preview.createEl('pre', { text })
    const results = el.createDiv()
    async function run(refresh) {
      check(
        !/PAPER-LAB-DATA|<!-- COUNCIL:1 -->|%%/.test(text),
        'Select clean prose without private markers',
      )
      results.setText('Analyzing…')
      const rows = await batch(jobs, input, store, refresh)
      results.empty()
      for (const x of rows) {
        results.createEl('h3', { text: x.id + (x.cached ? ' · saved' : '') })
        results.createEl('pre', {
          text: x.error || JSON.stringify(x.output, null, 2),
        })
      }
    }
    button(el, 'Run together · use saved results', () => run(false))
    button(el, 'Run again · ignore cache', () => run(true))
    m.open()
  }
  function add(menu, title, fn) {
    menu.addItem((i) =>
      i.setTitle(title).onClick(() => Promise.resolve().then(fn).catch(report)),
    )
  }
  function group(menu, title, fill) {
    menu.addItem((i) => {
      i.setTitle(title)
      if (typeof i.setSubmenu === 'function') fill(i.setSubmenu())
      else
        i.onClick((evt) => {
          const sub = new (require('obsidian').Menu)()
          fill(sub)
          sub.showAtMouseEvent(evt)
        })
    })
  }
  function build(menu, file, editor) {
    if (file?.extension !== 'md') return
    const selected = !!editor?.getSelection()
    menu.addSeparator()
    const action = (sub, name, kind) => {
      if (selected)
        add(sub, name + ' · selection', () => analyze(file, editor, true, kind))
      add(sub, name + ' · page', () => analyze(file, editor, false, kind))
    }
    if (selected) add(menu, 'Find or create atom', () => find(editor))
    action(menu, 'Analyze with all APIs', 'all')
    group(menu, 'Semantic Tagger', (sub) => {
      action(sub, 'Suggest tags', 'Semantic Tagger')
      const other = app.plugins?.getPlugin('semantic-ai')
      if (other) add(sub, 'Semantic workbench', () => other.openWorkbench(file))
    })
    group(menu, 'Paper Lab', (sub) => {
      action(sub, 'Analyze locally', 'local')
      action(sub, 'Run Paper Lab APIs', 'Paper Lab')
      add(sub, 'Prompt workbench', () => plugin.openWorkbench(file))
      add(sub, 'Open semantic map', () => plugin.openSemanticMap(file))
      add(sub, 'Classify note', () => plugin.runClassifier(file))
      add(sub, 'Classify, choosing categories', () =>
        plugin.runClassifierWithSelection(file),
      )
    })
    group(menu, 'ATOMS', (sub) => {
      if (selected) add(sub, 'Find or create atom', () => find(editor))
      add(sub, 'Review word matches on this page', () => reviewWords(file))
      add(sub, 'Browse recorded word matches', browseWords)
      add(sub, 'Browse uses and questions', browse)
    })
    for (const job of extras.values())
      group(menu, job.id, (sub) => action(sub, 'Analyze', job.id))
  }
  plugin.registerEvent(
    app.workspace.on('editor-menu', (menu, editor, view) =>
      build(menu, view.file, editor),
    ),
  )
  plugin.registerEvent(
    app.workspace.on('file-menu', (menu, file) => build(menu, file)),
  )
}
module.exports = { batch, installMenus }
