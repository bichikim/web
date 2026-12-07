const assets = 'assets/'

export function isProjectScript(entry, path) {
  return (
    path === entry ||
    path.startsWith(`${entry.slice(0, -'.luau'.length)}/`) ||
    path.startsWith(`${assets}common/`)
  )
}

async function read(path, signal) {
  const response = await fetch(`./${path}`, {cache: 'no-store', signal})
  if (!response.ok) {
    throw new Error(`${path} · HTTP ${response.status}`)
  }
  return response.text()
}

export async function readProject(entry, signal) {
  const [source, index] = await Promise.all([
    read(entry, signal),
    read(`${assets}luau-modules.json`, signal),
  ])
  const paths = JSON.parse(index).filter(
    (path) => path !== entry.slice(assets.length) && isProjectScript(entry, `${assets}${path}`),
  )
  const modules = await Promise.all(paths.map((path) => read(`${assets}${path}`, signal)))
  const displayedSource = [
    source,
    ...modules.map((moduleSource, index) => `-- ${assets}${paths[index]}\n${moduleSource}`),
  ].join('\n\n')
  return {displayedSource, entry: entry.slice(assets.length), modules, paths, source}
}
