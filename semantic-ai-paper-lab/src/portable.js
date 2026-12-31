const { atomBlock, publicEdition } = require('./atom-render')
const MarkdownIt = require('markdown-it')
const { parse } = require('parse5')
const { sections, validate, ensure, publish } = require('./record')
const { specs } = require('./schema')
const md = new MarkdownIt({ html: false })
md.renderer.rules.image = (tokens, i) => md.utils.escapeHtml(tokens[i].content)
const esc = (s) => md.utils.escapeHtml(String(s))
const label = (s) =>
  s === 'id'
    ? 'ID'
    : s
        .replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase())
        .replace(/^./, (c) => c.toUpperCase())
const entries = (x) =>
  Object.entries(x).filter(
    ([, v]) => v !== '' && (!Array.isArray(v) || v.length),
  )
function panels(r) {
  return sections.map((key, i) => {
    const part = r[key],
      rows = Array.isArray(part) ? part : [part]
    const count = Array.isArray(part)
      ? rows.length
      : entries(part).filter(([k]) =>
          key === 'orbits'
            ? [
                'operator',
                'readout',
                'boundary',
                'invariant',
                'transition',
                'state',
              ].includes(k)
            : k !== 'status',
        ).length
    return {
      key,
      rows,
      count,
      title: String(i + 1).padStart(2, '0') + ' · ' + specs[key][0],
    }
  })
}
function fields(row) {
  return entries(row).map(([key, value]) => {
    const shown =
      key === 'questions'
        ? value
            .map((q) =>
              fields(q)
                .map((x) => x.text)
                .join('\n'),
            )
            .join('\n\n')
        : Array.isArray(value)
          ? value.join(', ')
          : String(value)
    return { key, shown, text: label(key) + ' — ' + shown }
  })
}
function encode(r) {
  const bytes = new TextEncoder().encode(JSON.stringify(r))
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
function markdown(r) {
  const blocks = panels(r).map(({ title, rows, count }) => {
    const content =
      rows
        .map((row) =>
          fields(row)
            .map((x) => x.text)
            .join('\n'),
        )
        .join('\n\n') || 'Unassessed'
    // Indent all user material as literal code inside a collapsed callout.
    return (
      '> [!info]- ' +
      title +
      ' (' +
      count +
      ')\n>\n' +
      content
        .split(/\r\n?|\n/)
        .map((s) => '>     ' + esc(s).replaceAll('%', '&#37;'))
        .join('\n')
    )
  })
  if (r.atoms) blocks.push(atomBlock(r, esc).md)
  return (
    r.source +
    '\n\n---\n\n## Explore the research\n\n' +
    blocks.join('\n\n') +
    '\n\n> [!info]- 17 · Machine-readable record\n> The complete UTF-8 JSON follows in Base64.\n\n<!-- PAPER-LAB-DATA v2 ' +
    encode(r) +
    ' -->\n'
  )
}
const css = `
:root{color-scheme:light dark;--paper:#faf8f1;--ink:#202e30;--accent:#126258;--line:#bcc7c0}
@media(prefers-color-scheme:dark){:root{--paper:#141d22;--ink:#eeeae1;--line:#405057;--accent:#86d8c1}}
body{background:var(--paper);color:var(--ink);margin:0 auto;max-width:44rem;padding:6vh 5vw;font:clamp(17px,2.2vw,21px)/1.7 Georgia,serif;overflow-wrap:anywhere}
h1,h2,h3{line-height:1.2;margin:1.5em 0 .6em}blockquote{margin:2em 0;padding-left:1.4em;border-left:3px solid var(--accent)}
a,summary{color:var(--accent)}pre,dd{white-space:pre-wrap}table{display:block;overflow:auto}th,td{padding:.5em;border-bottom:1px solid var(--line)}
footer{margin:5rem 0;font:1rem/1.6 system-ui}footer h2{text-align:center;text-transform:uppercase;letter-spacing:.18em;font-size:.88rem;margin:3em 0}
details{border-top:1px solid var(--line)}summary{padding:1em 0;cursor:pointer;font-weight:600}summary span{float:right;font-variant-numeric:tabular-nums}
details details{margin-left:1em}dt{font-size:.86rem;font-weight:bold}dd{margin:0 0 1em}
[data-state]{--dot:#888}[data-state]::before{content:"";display:inline-block;background:var(--dot);border-radius:50%;width:.7em;height:.7em;margin-right:.5em}
[data-state=examining]{--dot:#408fec}[data-state=partial],[data-state=conditional]{--dot:#e8c036}[data-state=satisfied]{--dot:#32a166}
[data-state=failed],[data-state=contradicted]{--dot:#db5151}[data-state=premise]{--dot:#a37de2}[data-state=canonical]{--dot:#ba8c26}
@media print{body{background:white;color:black;font-size:11pt}summary{color:black}details::details-content{display:block;content-visibility:visible}footer a[download]{display:none}}
`
function html(r) {
  function renderRow(row) {
    const body = fields({ ...row, status: row.status || 'unassessed' })
      .map(
        ({ key, shown }) =>
          '<dt>' +
          label(key) +
          '</dt><dd' +
          (key === 'status' ? ' data-state="' + esc(shown) + '"' : '') +
          '>' +
          esc(shown) +
          '</dd>',
      )
      .join('')
    const dl = '<dl>' + body + '</dl>'
    return row.id && row !== r.identity
      ? '<details id="' +
          esc(row.id) +
          '"><summary>' +
          esc(
            row.id + ' ' + (row.term || row.formulation || row.reviewer || ''),
          ) +
          '</summary>' +
          dl +
          '</details>'
      : dl
  }
  const research = panels(r)
    .map(
      ({ title, rows, count }) =>
        '<details><summary>' +
        title +
        '<span>' +
        count +
        '</span></summary>' +
        (rows.map(renderRow).join('') ||
          '<p data-state="unassessed">Unassessed</p>') +
        '</details>',
    )
    .join('')
  const json = JSON.stringify(r, null, 2).replaceAll('<', '\\u003c')
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'\">" +
    '<title>' +
    esc(r.identity.title) +
    '</title><style>' +
    css +
    '</style></head><body><article>' +
    md.render(r.source) +
    '</article>' +
    '<footer><h2>Explore the research</h2>' +
    research +
    atomBlock(r, esc).html +
    '<details><summary>17 · View machine record</summary><pre>' +
    esc(JSON.stringify(r, null, 2)) +
    '</pre></details>' +
    '<a download="paper.json" href="data:application/json;base64,' +
    encode(r) +
    '">Download JSON</a></footer>' +
    '<script type="application/json" id="fpData">' +
    json +
    '</script></body></html>'
  )
}
async function extract(input) {
  const match = input.match(
    /\n<!-- PAPER-LAB-DATA v2 ([A-Za-z0-9+/=]+) -->\s*$/,
  )
  if (match) {
    const bytes = Uint8Array.from(atob(match[1]), (c) => c.charCodeAt(0))
    const r = await validate(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    )
    ensure(
      input.startsWith(r.source + '\n\n---\n\n## Explore the research\n'),
      'Prose differs from embedded source',
    )
    return r
  }
  if (input.trimStart().startsWith('{')) return validate(JSON.parse(input))
  const found = [],
    stack = [parse(input)]
  while (stack.length) {
    const n = stack.pop()
    if (
      n.tagName === 'script' &&
      n.attrs.some((a) => a.name === 'id' && a.value === 'fpData')
    )
      found.push(n)
    stack.push(...(n.childNodes || []))
  }
  ensure(
    found.length === 1 &&
      found[0].attrs.some(
        (a) => a.name === 'type' && a.value === 'application/json',
      ),
    'Expected one fpData JSON block',
  )
  return validate(JSON.parse(found[0].childNodes[0]?.value))
}
async function render(r, selection) {
  if (r.atoms) return publicEdition(await validate(r), selection, esc, css)
  const record = await publish(r, selection)
  return privateEdition(record)
}
async function privateEdition(record) {
  await validate(record)
  return {
    md: markdown(record),
    html: html(record),
    json: JSON.stringify(record, null, 2),
  }
}
module.exports = { privateEdition, render, extract, panels, fields, label }
