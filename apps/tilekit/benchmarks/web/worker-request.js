export function requestWorker(worker, input) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({data}) => {
      worker.onmessage = null
      worker.onerror = null
      if (data.ok) {
        resolve(data.result)
      } else {
        reject(new Error(data.message))
      }
    }
    worker.onerror = (event) => reject(new Error(event.message))
    worker.postMessage(input)
  })
}
