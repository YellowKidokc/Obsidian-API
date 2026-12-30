# Obsidian-API

## Two independent Obsidian plugins

| Directory and permanent plugin ID | Display name | Baseline |
| --- | --- | --- |
| semantic-ai | Obsidian API | 2.0.0 |
| semantic-ai-paper-lab | Paper Lab | 2.0.2 |

Each directory contains its own installable bundle. The first is the traditional plugin. Start experimental formal-paper work in Paper Lab. Neither plugin needs the other installed. Preserve the separate IDs, view names, tag markers and storage. Configure providers separately.

### Development and installation

These are the installed JavaScript bundles. The original TypeScript project was not present in the installation. No build is required to load them. Run node --check on each main.js after edits. Test in a scratch vault with each plugin alone and both enabled together.

Disable the plugin before updating. Copy only main.js, manifest.json and styles.css from its directory into the matching .obsidian/plugins directory, then enable it. Keep private settings, records, registries and credentials local.

### Paper Lab

Run Edit formal paper footer, enter fields, save, and switch to Reading view. Use Export portable Markdown and HTML to include the record in exported copies. The working footer is stored separately by note path. Renaming a note needs record reassociation. The generic HTML exporter currently displays escaped source text. A future improvement is full Markdown rendering with the formal paper layout. Preserve stable claim and definition IDs, distinguish reported evidence from rerun checks, and keep human rulings separate from AI drafts.
