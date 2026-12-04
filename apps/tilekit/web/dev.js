import {isProjectScript, readProject} from './script-project'

function openUpdates() {
  const url = new URL('./__tilekit_events', document.baseURI)
  url.searchParams.set('since', document.querySelector('meta[name="tilekit-dev"]').content)
  return new EventSource(url)
}

export function bindDevUpdates({
  scriptPath,
  replaceScript,
  reloadAsset,
  reloadAudio,
  restart,
  onError,
  onSuccess,
}) {
  const events = openUpdates()
  const session = new AbortController()
  const {signal} = session
  const errors = new Map()
  let queue = Promise.resolve()
  const showError = (key, error) => {
    if (signal.aborted) {
      return
    }
    const removed = errors.delete(key)
    if (error) {
      errors.set(key, error)
    }
    if (removed || error) {
      const latest = [...errors.values()].at(-1)
      if (latest) {
        onError(latest)
      } else {
        onSuccess()
      }
    }
  }
  const close = () => {
    session.abort()
    events.close()
  }
  events.addEventListener(
    'message',
    (event) => {
      queue = queue
        .then(async () => {
          if (signal.aborted) {
            return
          }
          const update = JSON.parse(event.data)
          if (update.kind === 'error') {
            showError(update.key, update.message)
          } else if (update.kind === 'bake-recovered') {
            showError('bake')
          } else if (update.kind === 'restart') {
            close()
            await restart()
          } else if (
            (update.kind === 'script' && isProjectScript(scriptPath, update.path)) ||
            (update.kind === 'scripts' &&
              update.paths.some((path) => isProjectScript(scriptPath, path)))
          ) {
            try {
              const project = await readProject(scriptPath, signal)
              if (!signal.aborted) {
                await replaceScript(project)
                showError(scriptPath)
              }
            } catch (error) {
              showError(scriptPath, error)
            }
          } else if (
            update.kind === 'model' ||
            update.kind === 'texture' ||
            update.kind === 'sound'
          ) {
            const path = update.path.slice('assets/'.length)
            try {
              await (update.kind === 'sound' ? reloadAudio(path) : reloadAsset(path))
              showError(update.path)
            } catch (error) {
              showError(update.path, error)
            }
          }
        })
        .catch((error) => showError('server', error))
    },
    {signal},
  )
  return close
}
