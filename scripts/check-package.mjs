import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
  assert.deepEqual(Object.keys(manifest[field] ?? {}), [], `Unexpected ${field}`)
}
const [archive] = JSON.parse(execFileSync(process.execPath, [
  process.env.npm_execpath, 'pack', '--dry-run', '--ignore-scripts', '--json',
], { encoding: 'utf8' }))

assert.deepEqual(archive.files.map(file => file.path).sort(), [
  'LICENSE', 'README.md', 'dist/contract.d.ts', 'dist/index.d.ts', 'dist/index.js', 'package.json',
])
// Resolve through the package's exports map without installing a DOM shim.
const entry = await import('sketchlet')
assert.deepEqual(Object.keys(entry), ['exportDocumentPng', 'registerSketchlet'])
assert.equal(typeof entry.exportDocumentPng, 'function')
assert.equal(typeof entry.registerSketchlet, 'function')
const runtime = readFileSync('dist/index.js')
console.log(`${archive.filename}: ${archive.size} bytes, ${archive.files.length} files, no runtime dependencies`)
console.log(`ESM: ${runtime.length} bytes, ${gzipSync(runtime).length} gzipped`)
