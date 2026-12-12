import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

async function filesUnder(folder) {
  const entries = await readdir(folder, { withFileTypes: true })
  return (await Promise.all(entries.map(entry => {
    const path = join(folder, entry.name)
    return entry.isDirectory() ? filesUnder(path) : path
  }))).flat()
}

export function offlineBuild() {
  return {
    name: 'dema-production-offline',
    apply: 'build',
    async writeBundle({ dir }) {
      const output = join(dir, 'sw.js')
      const files = (await filesUnder(dir)).filter(path => path !== output).sort()
      const worker = await readFile(new URL('./offlineWorker.js', import.meta.url), 'utf8')
      const hash = createHash('sha256').update(worker)
      const paths = []
      const lazyPaths = []
      for (const file of files) {
        const path = relative(dir, file).split(/[\\/]/).map(encodeURIComponent).join('/')
        // The optional on-device model's code is cached when first used, not installed for everyone.
        ;(/^assets\/(local-model|modelWorker)-/.test(path) ? lazyPaths : paths).push(path)
        hash.update(path).update(await readFile(file))
      }
      const version = hash.digest('hex').slice(0, 20)
      const prefix = 'const cachePrefix = "dema-shell:" + self.registration.scope + ":";\n'
      await writeFile(output, prefix + 'const buildFingerprint = ' + JSON.stringify(version) +
        ';\nconst buildAssets = ' + JSON.stringify(paths) +
        ';\nconst lazyAssets = ' + JSON.stringify(lazyPaths) + ';\n' + worker)
    },
  }
}
