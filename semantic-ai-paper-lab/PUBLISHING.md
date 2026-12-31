# Paper Lab 2.1.0 publishing guide

## What changed

The 2.0.2 bundle attached twelve free-text sections to a hash of the note path. It trimmed prose, cut the note at certain metadata markers and exported generic HTML as escaped text. Its special template route depended on an identical existing JSON block. It had no general reverse reader or reference validator.

The new publishing module keeps path-based private storage and the Reading view hook. A saved paper now has its own stable ID, the exact Markdown string read from Obsidian, its SHA-256 digest, sixteen research groups and an inspectable machine layer. The [JSON Schema](paper-lab-2.schema.json) documents the fields. The demo uses an original fictional vignette, **The two lamps**. Its example review is synthetic. No reference edition or authoritative SPINE registry was supplied.

## Use the plugin

1. Disable Paper Lab, back up its directory and copy only main.js, manifest.json and styles.css into the existing semantic-ai-paper-lab plugin directory. Enable it. Leave the traditional plugin and its storage alone.
2. Open an original note and choose **Edit formal paper footer**. Expand a section to add an entry. Required fields have an asterisk. Use one address per line in lists. Use a zero-based JavaScript string offset to disambiguate a repeated exact quote. Include Markdown punctuation when it occurs inside the quotation. The optional questions array accepts entries such as `[{"level":"term","location":"paragraph 2","distinction":"Signal or coincidence?"}]`.
3. **Validate record** checks structure, digest, IDs, quotations, and local references. Use **Save footer** and switch to Reading view. When prose changes, recheck quotes and enter a new document version. Earlier records stay under the plugin's records directory as backups. A legacy v1 record is copied into Position notes on migration and its original is backed up on save. Review these notes before selecting Position for release.
4. **Add blind review** opens prose and a blank review form. Prior answers are absent from that form. Anyone with vault access can still see earlier answers elsewhere. Saved reviews are immutable. **Compare document versions** compares the saved record with current prose, the latest backup or an imported v2 edition.
5. **Export portable Markdown and HTML** starts with all optional material excluded. Select entries, then **Review public JSON**. Full prose, ID, title, version and canon field always travel with the public edition. Each selected entry includes all its fields. Include targets of published links. Save either format, both, or JSON to Paper Lab Exports. **Download private archive** in the editor keeps the full current record including restricted entries. Backups stay local. Protect the archive like the original vault.
6. **Import research record** accepts v2 JSON, HTML or portable Markdown. Open a note with exactly matching source first. If it differs, recover the embedded prose to a new file and import again there. Importing into a saved record requires the same document ID and preserves existing IDs and reviews. Save to apply. Reassociate renamed notes by importing a private archive. Never edit the original via a portable copy.

### Trust and boundaries

- Inspect every public field and the prose. Settings and provider credentials are never read by the exporter. It blocks common key patterns, front matter and private markers, but cannot recognize every secret typed into prose or notes. Use a separate clean source for publication if needed.
- The JSON block is authoritative. Extraction does not execute HTML. The digest detects changes to the embedded source. It provides no signature or authenticity guarantee. Re-render from extracted JSON to discard edits to visible HTML panels.
- Standard Markdown renders offline with raw HTML disabled. Images display their alternative text. Obsidian transclusions, custom wiki links, math typesetting and vault-dependent extensions are outside this renderer. Markdown research panels use Obsidian callouts. The machine comment carries Base64 UTF-8 JSON. Keep it intact.
- Addresses on new entries use permanent prefixes. Local claim references use CLS-001. External related claims use paperID#CLS-001. A connection with a different paper field targets that paper. Single-document validation cannot verify external targets. Use validateCorpus with all referenced papers for that check. Free text, registry names, citations, theorem scope and evidence quality require human review.
- Only draft, proposed and unassessed canon values are accepted. Canonical promotion is disabled pending David's authorization mechanism. Status labels are recorded assessments. Paper Lab does not execute proofs or certify evidence. SPINE roles require a registry citation but membership remains unchecked. ORBITS and comparison fields are manual. AI draft requests use the existing Paper Lab provider only on explicit request. The modular AI pipeline, blind model runs, prompt caching and external provider tests remain future work.

## Development and verification

Work inside semantic-ai-paper-lab with Node 24. Run `npm ci`, `npm run build`, `node --check main.js`, `npm test` and `node test/example.cjs`. The build keeps the existing JavaScript core before the publishing boundary and bundles src/plugin.js and its dependencies into main.js. It also writes the schema. The demo generator writes all three files under demo. No npm packages are required in the installed vault.

For UI tests use `python test/offline.py` with Playwright and Chromium, and `bash test/obsidian.sh` with Playwright and Obsidian 1.8.10. Set OBSIDIAN_BIN for a different executable path. Run only with trusted bundles. The latter enables both local plugins in a new temporary vault. It supersedes the 2.0.2 cloud smoke script because export now requires an explicit publication selection.

To reconstruct the public Markdown from the standalone HTML, run this from the plugin directory after installing dependencies.

```js
const fs = require('node:fs')
const {extract, render} = require('./src/portable')
const {sections} = require('./src/record')
async function reconstruct() {
  const r = await extract(fs.readFileSync('demo/two-lamps.html', 'utf8'))
  const selected = new Set(sections.flatMap(k => Array.isArray(r[k])
    ? r[k].map(row => k + '/' + row.id) : [k]))
  const {md} = await render(r, selected)
  require('node:assert/strict').equal(md, fs.readFileSync('demo/two-lamps.md', 'utf8'))
}
reconstruct().catch(error => { console.error(error); process.exitCode = 1 })
```
