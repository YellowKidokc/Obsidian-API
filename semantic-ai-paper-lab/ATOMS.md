# Paper Lab 2.2.0 · ATOMS

## Try it in a scratch vault

1. Back up the Paper Lab folder. Disable Paper Lab and copy the three files in semantic-ai-paper-lab from the install ZIP into the matching folder under .obsidian/plugins. Keep data.json and records in place. Enable Paper Lab. The traditional plugin is optional.
2. Open a clean Markdown note. For the supplied example, run **Import atom fixture into current record** and select your private SUF.json. Confirm the inventory. The fixture stays in this note's private record. A separate inventory note works well.
3. In editing mode select a sentence and right-click **Find or create atom**. Search suggestions, check the full sentence, definition, boundary and previous uses. Select an existing meaning, propose a different one, correct wording, create a new subject, or leave it unsure. Select a role only when known. A role requires a scope and argument ID. Confirm to save. There is no automatic tagging of matching words.
4. Switch to Reading view. Expand **Atoms**, then a subject and a meaning. Click a verified use to select its original passage. **Return to ATOMS** goes back. Editing the source invalidates old anchors. Save a new footer version and explicitly select new occurrences. Retain old records and IDs.
5. **Browse uses and questions** shows exact uses, directed links, questions and affected addresses. **Rebuild usage index** refreshes the map after an external import. Link by exact local ID or paperID#targetID. To propose a reconciliation choose *reconcile*. Neither aliases nor merges are inferred.
6. **Compare transfer against original** records the input, output, exact source quotation, sense and assessment. A change from may to must goes to review. To document a deliberate change of meaning in one argument, select the later passage and supply both a bridge rationale and an exact supporting sentence.
7. **Run 03 · independent reader** accepts the seven draft fields in the handoff. Structured responses use JSON. Uncertainty is allowed. Use another reader name for the second pass. The form withholds other answers. It cannot enforce anonymity against a person who can browse the vault.

## Right-click analysis

**Analyze with all APIs** has separate selection and page actions. Page analysis is also available on a Markdown file's menu. **Semantic Tagger**, **Paper Lab** and **ATOMS** group the individual actions. Select **Paper Lab → Analyze locally** for a no-network check. This finds possible references and sentences worth inspecting. It never assigns a meaning.

Combined analysis shows a confirmation and passage preview. It runs the enabled traditional classifier with its own active provider, configured Paper Lab providers and any registered readers in parallel. Inactive untouched Ollama defaults and cloud providers without keys are skipped. Use the custom compatible endpoint for OpenRouter. Provider charges and privacy rules apply when you run remote calls. The new combined workflow returns drafts without writing tags or prose. The original classification and workbench commands retain their own behaviors.

An additional trusted plugin can call Paper Lab's registerAnalysisPackage with an object containing a unique id, version and async run(text). Retain the returned unregister function for unload. The reader receives only the selected text or page. The results must be JSON serializable. Bump version when changing the reader.

Private results are JSON files under the plugin's records/analysis folder. Keys cover note path, revision digest, UTF-16 selection range, job ID, version, and analysis prompt. Paper Lab provider revisions include model and endpoint. The traditional job uses its plugin version, provider and model. After changing a custom category or prompt use **Run again · ignore cache**. The cache is disposable. It is neither encrypted nor automatically purged. Exclude it from publication and untrusted sync.

Opening the plugin registers menus and callbacks. The new analysis cache is read by key only after a request. The usage index is built on demand and invalidated on vault changes. It hashes filenames and checks registered notes against their stored sources. The first lookup can take time on large vaults. Reading view still reads the current note's sidecar, while drawer details and raw JSON wait for expansion. Existing semantic registries keep their original startup behavior.

## Proof review

Open a question on a confirmed use. On the supporting paper, reuse the exact sense and scope. Use **Record a receipt or candidate resolution** to attach execution output including the actual method, result, artifact reference and dependencies. On the originating note choose the open item and the candidate receipt. Run **Recheck support paths** and inspect the proposed history update. Withdraw a broken receipt on its owning paper with a reason and scan again. Rechecks append a new receipt and candidate. No operation executes a prover, authenticates a signature, certifies truth or grants canon.

The conservative first pass requires an identical statement, sense snapshot and scope. It checks revision, receipt binding, output digest and transitive dependencies. Failed, missing, planned, withdrawn and circular paths cannot provide support. The last lost path reopens a previously resolved issue with its earlier decision intact. A later successful path goes to review. A failed proof alone never refutes the statement. Reviewer decisions and signed entries can be retained through private imports. This build has no signature service or approval authority.

## Portability and privacy

**Download private Markdown and HTML** includes complete ATOMS snapshots in the Markdown comment and HTML fpData. Use only with trusted recipients. The HTML has no external dependencies. Its exact-source view keeps offsets usable when Markdown formatting changes the visible text. Import a private file with **Import research record**. If prose differs, recover the exact Markdown text to a new note and import again.

For a paper with ATOMS, **Export portable Markdown and HTML** opens a separate public selection. This reading edition contains approved prose and individually selected current quotes and definitions with generated public anchors. It omits all other research fields, paths, comments and private IDs from the record. Inspect the outgoing text for sensitive material. Pattern checks cannot identify arbitrary secrets in free prose. The public edition is intentionally insufficient for private reconstruction. Papers without ATOMS retain the earlier 2.1 export workflow described in PUBLISHING.md.

The demo under demo/atoms uses synthetic text and illustrative meanings. Generate the private example locally with the command below. Compare its two arguments, then inspect demo/atoms/public.html. Run the following commands from the Paper Lab directory.

```sh
npm ci
npm run build
npm test
node test/atoms-demo.cjs demo/atoms
python test/read_private.py demo/atoms/private.html
python test/read_private.py demo/atoms/private.md
node test/fixture.cjs "/path/to/extracted/private/handoff"
python test/offline.py
ATOMS_FIXTURE="/path/to/SUF.json" bash test/obsidian.sh
```

The last two commands require Python Playwright, Chromium and a trusted headless Obsidian executable. Set OBSIDIAN_BIN to override the cloud path. The fixture path is optional for the Obsidian test.
