import subprocess, tempfile
from playwright.sync_api import sync_playwright
import json,pathlib
file=pathlib.Path('demo/two-lamps.html').resolve()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',chromium_sandbox=True)
 ctx=browser.new_context(offline=True)
 p=ctx.new_page()
 p.set_content(file.read_text())
 for width,scheme in [(375,'dark'),(1200,'light')]:
  p.set_viewport_size({'width':width,'height':800})
  p.emulate_media(color_scheme=scheme)
  assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
  assert p.locator('footer > details').count()==17
  print(width,scheme,'fits')
 p.locator('footer > details').nth(4).locator('summary').first.click()
 p.locator('#CLS-002 summary').click()
 assert p.get_by_text('someone answered',exact=True).is_visible()
 with p.expect_download(timeout=4000) as d:
  p.get_by_text("Download JSON").click()
 assert json.loads(d.value.path().read_text())==json.loads(file.with_suffix('.json').read_text())
 assert p.pdf().startswith(b"%PDF")
 p.set_default_timeout(4000)
 with tempfile.TemporaryDirectory() as example:
  subprocess.run(["node", "test/atoms-demo.cjs", example], check=True)
  p.set_content((pathlib.Path(example)/"private.html").read_text())
 p.locator(".atoms > summary").click()
 p.locator(".atoms details > summary").first.click()
 p.locator(".atoms details details > summary").first.click()
 p.locator("#use-2").click()
 p.locator("#passage-2").wait_for(timeout=3000)
 p.locator("#passage-2").click()
 assert p.evaluate("location.hash")=="#use-2"
 print("Private atom jumps and return passed")
 browser.close()
 print('Panels, JSON download, PDF passed')
