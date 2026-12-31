const fs = require('node:fs')
const { buildSync } = require('esbuild')
fs.writeFileSync(
  'paper-lab-2.schema.json',
  JSON.stringify(require('./src/schema').schema, null, 2) + '\n',
)
const marker = '// Paper Lab publishing module'
const main = fs.readFileSync('main.js', 'utf8')
const index = main.indexOf(marker)
if (index < 0) throw Error('Missing publishing boundary')
const bundle = buildSync({
  entryPoints: ['src/plugin.js'],
  bundle: true,
  globalName: 'paperPublishing',
  platform: 'browser',
  target: 'es2020',
  external: ['obsidian'],
  write: false,
  minify: true,
  legalComments: 'eof',
}).outputFiles[0].text
fs.writeFileSync(
  'main.js',
  main.slice(0, index) +
    marker +
    '\n' +
    bundle +
    '\nfunction installLab(plugin) { paperPublishing.install(plugin) }\n',
)
