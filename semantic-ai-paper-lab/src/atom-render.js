const { drawer, check, uses, anchor, sense, cp } = require('./atoms')
function lines(d) {
  return [
    d.title,
    ...d.alerts,
    ...d.questions,
    ...d.subjects.flatMap((x) => [
      x.title,
      x.statement,
      ...x.meanings.flatMap((s) => [
        s.sense_id,
        s.definition,
        s.boundary,
        ...s.uses.map((u) => u.caption),
      ]),
    ]),
  ].filter(Boolean)
}
function atomBlock(r, esc) {
  const d = drawer(r)
  if (!d) return { md: '', html: '' }
  const md =
    '> [!info]- ' +
    d.title +
    '\n>\n' +
    lines(d)
      .slice(1)
      .join('\n')
      .split(/\r\n?|\n/)
      .map((s) => '>     ' + esc(s).replaceAll('%', '&#37;'))
      .join('\n')
  const exact = [],
    starts = new Map()
  const subjects = d.subjects
    .map(
      (x) =>
        '<details><summary>' +
        esc(x.title) +
        '</summary><p>' +
        esc(x.statement || '') +
        '</p>' +
        x.meanings
          .map(
            (s) =>
              '<details><summary>' +
              esc(s.sense_id || 'Unsure') +
              ' · ' +
              esc(s.label || '') +
              '</summary><p>' +
              esc(s.definition || '') +
              '</p><p>' +
              esc(s.boundary || '') +
              '</p>' +
              s.uses
                .map(({ o, valid, caption }) => {
                  if (!valid) return '<p>' + esc(caption) + '</p>'
                  const n = exact.length + 1
                  exact.push(o)
                  const marks = starts.get(o.start) || []
                  marks.push(
                    '<a id="passage-' +
                      n +
                      '" href="#use-' +
                      n +
                      '">↩ ' +
                      n +
                      '</a>',
                  )
                  starts.set(o.start, marks)
                  return (
                    '<p><a id="use-' +
                    n +
                    '" href="#passage-' +
                    n +
                    '">' +
                    esc(caption) +
                    '</a></p>'
                  )
                })
                .join('') +
              '</details>',
          )
          .join('') +
        '</details>',
    )
    .join('')
  let source = '',
    last = 0
  for (const start of [...starts.keys()].sort((a, b) => a - b)) {
    source += esc(cp(r.source, last, start)) + starts.get(start).join(' ')
    last = start
  }
  const html =
    '<details class="atoms"><summary>' +
    d.title +
    '</summary>' +
    [...d.alerts, ...d.questions].map((x) => '<p>' + esc(x) + '</p>').join('') +
    subjects +
    (exact.length
      ? '<details><summary>Exact source · ↩ returns to the use</summary><pre>' +
        source +
        esc(cp(r.source, last)) +
        '</pre></details>'
      : '') +
    '</details>'
  return { md, html }
}
// Rebuild the public edition from approved prose and individually selected passages.
// No serialized private object, provider output, inferred labels or internal anchors.
function publicEdition(r, selection, esc, md) {
  const ids = [
    r.identity.id,
    ...r.atoms.subjects.flatMap((x) => [
      x.atom_id,
      ...x.senses.map((y) => y.sense_id),
    ]),
    ...uses(r.atoms).map((o) => o.occurrence_id),
  ]
  const safe = (s) => {
    check(
      !/<!--|%%|^---\s*$|(?:file:|[A-Z]:[\\/]|(?:^|\s)\/(?:home|Users|workspace|tmp|var|mnt|private)\/)|\[\[|\.obsidian|sk-[\w-]{16,}|(?:api[_ -]?key|password|authorization|token)\s*["']?\s*[:=]|\b(?:CLS|ATM|REV|DEF|EVD|SPN|OI|local)-[\w.-]+/im.test(
        s,
      ) && !ids.some((id) => id && s.includes(id)),
      'Private marker, address or path in public text. Prepare clean prose.',
    )
    return s
  }
  const source = safe(r.source)
  const approved = r.atoms.occurrences.filter(
    (o) => selection.has('use/' + o.occurrence_id) && anchor(r, o),
  )
  const passages = approved.map((o, i) => ({
    anchor: 'reading-' + (i + 1),
    quote: safe(o.verbatim_quote),
    definition: safe(sense(r.atoms, o.atom_id, o.sense_id).definition),
  }))
  const data = { schema: 'paper-lab/public/1', source, passages }
  const clean = new (require('markdown-it'))({ html: false })
  clean.disable(['link', 'image', 'autolink'])
  const article = clean.render(source)
  const panels = passages
    .map(
      (x, i) =>
        '<details id="' +
        x.anchor +
        '"><summary>Use ' +
        (i + 1) +
        '</summary><blockquote>' +
        esc(x.quote) +
        '</blockquote><p>' +
        esc(x.definition) +
        '</p><a href="#reading">Return to paper</a></details>',
    )
    .join('')
  const json = JSON.stringify(data, null, 2)
  return {
    json,
    md:
      source +
      '\n\n' +
      passages
        .map(
          (x) =>
            '>     ' +
            [x.quote, x.definition]
              .map((t) => esc(t).replace(/\r\n?|\n/g, '\n>     '))
              .join('\n>     '),
        )
        .join('\n\n'),
    html:
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Reading edition</title><style>' +
      md +
      '</style><article id="reading">' +
      article +
      '</article><footer><details><summary>Atoms · ' +
      passages.length +
      ' uses</summary>' +
      passages
        .map((x, i) => '<a href="#' + x.anchor + '">Use ' + (i + 1) + '</a> ')
        .join('') +
      panels +
      '</details></footer><script id="fpData" type="application/json">' +
      json.replaceAll('<', '\\u003c') +
      '</script></html>',
  }
}
module.exports = { atomBlock, publicEdition }
