# Paper Lab 2.2.1 · local word matching

Back up your Paper Lab folder and disable the plugin. Copy main.js, manifest.json and styles.css into .obsidian/plugins/semantic-ai-paper-lab. Keep existing settings and records. Re-enable Paper Lab.

The repository excludes the private ATOMS catalog. To enable automatic matching, place your own atom-catalog.json alongside main.js and reload Paper Lab. Keep it and the records folder private. No API credentials are required.

## What gets recorded

- After an active Markdown note is saved, Paper Lab waits about two seconds and checks the saved text locally. It does not walk through the vault on startup. Existing pages can be scanned with **ATOMS → Review word matches on this page**.
- Each match stores the literal text, line, zero-based Unicode range and candidate count in a cache for that note. The cache also includes the vault-relative path, document digest and catalog digest. Longer phrases take precedence. Case is ignored. Some common metadata, code, comments and URLs are skipped. This is a literal matcher, not a full Markdown parser or a semantic classifier.
- **ATOMS → Browse recorded word matches** searches saved results across notes. Open a page from the list to recheck it. Select a passage to see possible readings. The search box can also find candidates outside the suggestions.
- **Confirm atom choice** copies the chosen snapshot into the private paper record. An unknown role leaves a pending observation. Supply a role, argument ID and scope to record a classified occurrence. The scanner itself cannot alter the manuscript, confirm a meaning or advance a claim.
- The records/sightings cache is replaceable and holds the latest scan for a path. It does not serve as revision history. Confirmed records remain independent. Old path caches can remain after a rename. Disable the plugin and remove only records/sightings to clear them. Remove atom-catalog.json and reload to stop automatic catalog matching.

## Source and scope

The catalog uses paper-lab/catalog/1 with a subjects array. Each subject has an atom_id, label, statement, optional aliases and a senses array. Each sense needs a distinct sense_id and definition. See src/word-index.js and src/atoms.js for matching and validation.

The automatic scanner reads the catalog file. New subjects created in a paper remain searchable in Paper Lab, but do not add aliases to the automatic scanner. Words absent from the catalog and unlisted inflections can be missed. Multiple possible meanings produce one match per passage.
