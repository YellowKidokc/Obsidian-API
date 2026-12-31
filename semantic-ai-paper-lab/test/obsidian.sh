#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../.."
run=$(mktemp -d)
echo "$run"
node semantic-ai-paper-lab/test/atoms-demo.cjs "$run/example"
export HOME=$run XDG_CONFIG_HOME=$run/config
vault=$run/vault
mkdir -p "$XDG_CONFIG_HOME/obsidian" "$vault/.obsidian/plugins"
printf '{"vaults":{"abcd1234abcd1234":{"path":"%s","ts":1700000000000,"open":true}},"updateDisabled":true}' "$vault" > "$XDG_CONFIG_HOME/obsidian/obsidian.json"
for id in semantic-ai semantic-ai-paper-lab; do
  mkdir "$vault/.obsidian/plugins/$id"
  cp "$id"/{main.js,manifest.json,styles.css} "$vault/.obsidian/plugins/$id/"
done
if [ -n "${ATOM_CATALOG:-}" ]; then cp "$ATOM_CATALOG" "$vault/.obsidian/plugins/semantic-ai-paper-lab/atom-catalog.json"; fi
echo '["semantic-ai","semantic-ai-paper-lab"]' > "$vault/.obsidian/community-plugins.json"
echo '# Scratch note' > "$vault/Test.md"
"${OBSIDIAN_BIN:-/workspace/.obsidian-host/opt/Obsidian/obsidian}" --ozone-platform=headless --disable-gpu --remote-debugging-port=0 >"$run/obsidian.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
python -u - "$run" <<'PY'
import sys,time
from pathlib import Path
root=Path(sys.argv[1])
portfile=root/'config/obsidian/DevToolsActivePort'
for _ in range(150):
 if portfile.exists() and portfile.read_text().strip(): break
 time.sleep(.1)
port=int(portfile.read_text().splitlines()[0])
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
 for _ in range(100):
  if b.contexts[0].pages: break
  time.sleep(.1)
 p=b.contexts[0].pages[0]
 e=p.evaluate
 p.set_viewport_size({"width":1280,"height":900})
 p.on("console",lambda msg: print(msg.type,msg.text[:650]) if msg.type=="error" else None)
 p.on("pageerror",lambda err: print(str(err)[:500]))
 p.get_by_text("Trust author and enable plugins",exact=True).wait_for(timeout=20000)
 assert e("app.vault.adapter.getBasePath()") == str(root/'vault')
 p.get_by_text("Trust author and enable plugins",exact=True).click(timeout=4000)
 p.wait_for_function("Object.keys(app.plugins.plugins).length===2",timeout=6000)
 p.wait_for_timeout(1200)
 print(p.locator("body").inner_text()[-300:])
 assert "Failed to load plugin" not in p.locator("body").inner_text()
 p.keyboard.press('Escape')
 p.set_default_timeout(5000)
 a,bid='semantic-ai','semantic-ai-paper-lab'
 for ids in [[a],[bid],[a,bid]]:
  counts=e("""async ids=>{
  const m=app.plugins
  for (const id of Object.keys(m.plugins)) await m.disablePlugin(id)
  for (const id of ids) await m.enablePlugin(id)
  return Object.fromEntries(Object.keys(m.plugins).map(id=>[id,Object.keys(app.commands.commands).filter(x=>x.startsWith(id+':')).length]))
 }""",ids)
  print(counts)
  assert set(counts)==set(ids) and min(counts.values())>0
  if ids==[a]:
   assert e("app.commands.executeCommandById('semantic-ai:open-prompt-workbench')")
   p.wait_for_timeout(400)
   p.wait_for_function("document.body.innerText.includes('Prompt workbench')",timeout=5000)
   p.keyboard.press('Escape')
 # empty-import
 # Import a portable paper before any other footer exists.
 import json
 portable=root/'example/private.html'
 private=json.loads(portable.with_suffix('.json').read_text())
 e("""async body=>{const f=await app.vault.create('Offline.md',body);await app.workspace.getLeaf(true).openFile(f)}""",private['source'])
 assert e("app.commands.executeCommandById('semantic-ai-paper-lab:import-portable')")
 p.locator('.modal input[type=file]').set_input_files(portable)
 p.get_by_text('Save footer',exact=True).click()
 p.locator('.modal').wait_for(state='hidden')
 empty_records=root/'vault/.obsidian/plugins/semantic-ai-paper-lab/records'
 assert json.loads(next(empty_records.glob('*.json')).read_text())==private
 assert not (empty_records/'analysis').exists()
 print('Fresh vault offline paper restored all references without analysis cache')
 e("app.workspace.getLeaf(true).openFile(app.vault.getAbstractFileByPath('Test.md'))")
 assert e("app.commands.executeCommandById('semantic-ai-paper-lab:formal-footer')")
 p.locator('.modal textarea').first.fill('Scratch verification')
 p.get_by_text('Save footer',exact=True).click()
 p.locator('.modal').wait_for(state='hidden')
 e("app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:'Test.md',mode:'preview'}})")
 p.wait_for_function("document.body.textContent.includes('Scratch verification')",timeout=5000)
 assert e("app.commands.executeCommandById('semantic-ai-paper-lab:export-portable')")
 p.get_by_text('01 · Identity',exact=True).last.click()
 p.get_by_text('Review public JSON',exact=True).click()
 p.get_by_text('Export both',exact=True).click()
 p.wait_for_timeout(800)
 print(p.locator('body').inner_text()[-300:])
 for ext in ['md','html']:
  files=list((root/'vault/Paper Lab Exports').glob('*.'+ext))
  assert len(files)==1
  data=files[0].read_text()
  assert 'Scratch verification' in data and 'Scratch note' in data
 print('Both export checks passed')
 import json
 example=Path.cwd()/'semantic-ai-paper-lab/demo/two-lamps.html'
 original=json.loads(example.with_suffix('.json').read_text())
 e("""async body=>{const f=await app.vault.create('Demo.md',body);await app.workspace.getLeaf(true).openFile(f)}""",original['source'])
 assert e("app.commands.executeCommandById('semantic-ai-paper-lab:import-portable')")
 p.locator('.modal input[type=file]').set_input_files(example)
 p.get_by_text('Save footer',exact=True).click()
 p.locator('.modal').wait_for(state='hidden')
 records=root/'vault/.obsidian/plugins/semantic-ai-paper-lab/records'
 record=next(f for f in records.glob('*.json') if 'FP.LAMPS.01' in f.read_text())
 assert json.loads(record.read_text())==original
 print("Identical HTML import")
 assert e("app.commands.executeCommandById('semantic-ai-paper-lab:blind-review')")
 p.locator('.modal textarea').first.wait_for()
 assert "Synthetic example" not in p.locator('.modal').inner_text()
 p.locator('.modal label').filter(has_text="Reviewer").locator("textarea").fill('Test reviewer')
 p.get_by_text('Save footer',exact=True).click()
 p.locator('.modal').wait_for(state='hidden')
 assert json.loads(record.read_text())['reviews'][0]==original['reviews'][0]
 assert json.loads(record.read_text())['reviews'][1]['blind']
 assert json.loads(next(records.glob('*.bak')).read_text())==original
 assert (root/'vault/Demo.md').read_text()==original['source']
 print("Blind review, backup and unchanged prose passed")
 import os
 fixture=os.environ.get("ATOMS_FIXTURE")
 if fixture:
  assert e("app.commands.executeCommandById('semantic-ai-paper-lab:atom-import')")
  p.locator('.modal input[type=file]').set_input_files(fixture)
  p.get_by_text('Confirm import',exact=True).click()
  p.locator('.modal').wait_for(state='hidden')
  intake=json.loads(record.read_text())['atoms']
  assert len(intake['pending'])==14 and len(intake['subjects'][0]['senses'])==13
  print('Private fixture intake passed')
 e("""async()=>{const f=await app.vault.create('Meaning.md','Grief and loss. Grief and loss.');await app.workspace.getLeaf(true).openFile(f)}""")
 e("app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:'Meaning.md',mode:'source'}})")
 p.wait_for_timeout(400)
 e("""()=>{const view=app.workspace.activeLeaf.view;view.editor.setSelection({line:0,ch:16},{line:0,ch:30})}""")
 p.locator('.workspace-leaf.mod-active .cm-content .cm-line').evaluate("el=>el.dispatchEvent(new MouseEvent('contextmenu',{button:2,view:window,bubbles:true,cancelable:true,clientX:300,clientY:200}))")
 p.wait_for_timeout(250)
 assert all(t in p.locator('.menu').first.inner_text() for t in ['Find or create atom','Analyze with all APIs · page','Analyze with all APIs · selection','Semantic Tagger','Paper Lab','ATOMS'])
 # This isolated renderer uses only in-memory stubs. No settings saved.
 e("""()=>{
 const lab=app.plugins.getPlugin('semantic-ai-paper-lab')
 const sem=app.plugins.getPlugin('semantic-ai')
 window.testCalls=[]
 sem.classifier.classify=async t=>{testCalls.push(['semantic',t]);return {tags:['fixture']}}
 lab.settings.providers={custom:{model:'mock',endpoint:'http://localhost:1'}}
 lab.classifier={constructor:class {async complete(t){testCalls.push(['lab',t]);return 'fixture draft'}}}
 lab.registerAnalysisPackage({id:'Test third reader',version:1,run:async t=>{testCalls.push(['third',t]);return 'fixture response'}})
 }""")
 p.get_by_text('Analyze with all APIs · selection',exact=True).click()
 p.get_by_text('Run together · use saved results',exact=True).click()
 p.get_by_text('Test third reader',exact=True).last.wait_for()
 p.wait_for_function("document.body.innerText.includes('fixture response')")
 assert e("testCalls.length===3 && testCalls.every(x=>x[1].endsWith('Grief and loss'))")
 p.get_by_text('Run together · use saved results',exact=True).click()
 p.wait_for_function("document.body.innerText.includes('Test third reader · saved')")
 assert e("testCalls.length")==3
 p.keyboard.press('Escape')
 p.wait_for_timeout(300)
 e("""()=>document.querySelector('.workspace-leaf.mod-active .cm-line').dispatchEvent(new MouseEvent('contextmenu',{view:window,bubbles:true,button:2,clientX:300,clientY:200}))""")
 p.get_by_text('Analyze with all APIs · page',exact=True).click()
 p.get_by_text('Run together · use saved results',exact=True).click()
 p.wait_for_function("document.body.innerText.includes('fixture response')")
 assert e("testCalls.length===6 && testCalls.slice(3).every(x=>x[1].endsWith('Grief and loss. Grief and loss.'))")
 print('Selection and page parallel runs with three simulated packages and cache hit passed')
 p.keyboard.press('Escape')
 p.wait_for_timeout(250)
 e("app.workspace.activeLeaf.view.editor.setSelection({line:0,ch:16},{line:0,ch:30})")
 assert e("app.commands.executeCommandById('semantic-ai-paper-lab:find-atom')")
 p.locator('.modal textarea').first.wait_for()
 import re
 def control(label,tag='textarea'):
  return p.locator('.modal label').filter(has_text=re.compile('^'+re.escape(label))).locator(tag).first
 control('Decision','select').select_option(label='New candidate')
 control('Subject or claim').fill('Loss')
 control('Complete sentence').fill('Grief can follow a loss.')
 control('Boundary').fill('Felt experience.')
 control('Local role','select').select_option(label='PRO')
 control('Scope').fill('example')
 control('Argument ID').fill('A')
 p.get_by_text('Confirm atom choice',exact=True).click()
 p.locator('.modal').wait_for(state='hidden')
 saved=next(json.loads(f.read_text()) for f in records.glob('*.json') if 'Grief and loss.' in f.read_text())
 assert saved['atoms']['occurrences'][0]['start']==16
 assert saved['source']=='Grief and loss. Grief and loss.'
 e("app.workspace.activeLeaf.setViewState({type:'markdown',state:{file:'Meaning.md',mode:'preview'}})")
 p.wait_for_timeout(1100)
 p.locator('.workspace-leaf.mod-active .paper-lab-record summary').filter(has_text='Atoms ·').first.click()
 p.locator('.workspace-leaf.mod-active .paper-lab-record summary').filter(has_text='Loss ·').first.click()
 p.locator('.workspace-leaf.mod-active .paper-lab-record summary').filter(has_text='Grief can follow').first.click()
 p.locator('.paper-lab-record button').filter(has_text='Grief and loss').click()
 p.get_by_text('Return to ATOMS',exact=True).wait_for()
 assert e("app.workspace.activeLeaf.view.editor.getCursor('from').ch")==16
 p.get_by_text('Return to ATOMS',exact=True).click()
 p.locator('.workspace-leaf.mod-active .paper-lab-record summary').filter(has_text='Atoms ·').first.wait_for()
 print('Selection, confirmed save, exact second occurrence and return passed')
 if os.environ.get("ATOM_CATALOG"):
  e("""async()=>{const f=await app.vault.create('Grace.md','Start');await app.workspace.getLeaf(true).openFile(f);await app.vault.modify(f,'Grace is graceful. GRACE.')}""")
  p.wait_for_timeout(3300)
  sightings=list((records/'sightings').glob('*.json'))
  path=next(f for f in sightings if json.loads(f.read_text())['path']=='Grace.md')
  data=json.loads(path.read_text())
  assert [h['word'] for h in data['hits']]==['Grace','GRACE']
  assert data['hits'][0]['candidates']==data['hits'][1]['candidates']>0
  assert e("app.commands.executeCommandById('semantic-ai-paper-lab:atom-word-history')")
  p.get_by_text('Grace.md · 2 recorded',exact=False).click()
  p.get_by_text('GRACE · line 1',exact=False).last.click()
  p.get_by_text('Confirm atom choice').wait_for()
  assert e("app.workspace.activeLeaf.view.editor.getSelection()")=='GRACE'
  assert control('Decision','select').input_value()=='Unsure'
  assert json.loads(path.read_text())==data
  control('Existing subject and meaning','select').select_option(index=1)
  p.get_by_text('Confirm atom choice').click()
  p.locator('.modal').wait_for(state='hidden')
  rec=next(json.loads(f.read_text()) for f in records.glob('*.json') if 'Grace is graceful.' in f.read_text())
  assert len(rec['atoms']['pending'])==1 and rec['atoms']['pending'][0]['start']==19
  assert not rec['atoms']['occurrences']
  assert (root/'vault/Grace.md').read_text()=='Grace is graceful. GRACE.'
  print("Catalog scan, saved matches, second hit, explicit pending confirmation and unchanged prose passed")
PY
