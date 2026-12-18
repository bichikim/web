export interface CharacterFile {
  readonly id: string
  readonly name: string
  readonly source: Blob
  readonly silhouette?: Blob
}

const DIRECTORY = 'characters'

const openLibrary = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('poffo-companion', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(DIRECTORY, {keyPath: 'id'})
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const accessLibrary = async <Value>(
  mode: IDBTransactionMode,
  operation: (directory: IDBObjectStore) => IDBRequest<Value>,
): Promise<Value> => {
  const database = await openLibrary()
  try {
    return await new Promise<Value>((resolve, reject) => {
      const transaction = database.transaction(DIRECTORY, mode)
      const request = operation(transaction.objectStore(DIRECTORY))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error ?? request.error)
    })
  } finally {
    database.close()
  }
}

export const listCharacters = (): Promise<readonly CharacterFile[]> =>
  accessLibrary('readonly', (directory) => directory.getAll())

export const saveCharacter = async (character: CharacterFile): Promise<void> => {
  await accessLibrary('readwrite', (directory) => directory.add(character))
}

export const saveCharacterSilhouette = async (id: string, silhouette: Blob): Promise<void> => {
  await accessLibrary('readwrite', (directory) => {
    const request: IDBRequest<CharacterFile | undefined> = directory.get(id)
    request.onsuccess = () => {
      const current = request.result
      if (current !== undefined && current.silhouette === undefined) {
        directory.put({...current, silhouette})
      }
    }
    return request
  })
}

export const removeCharacter = async (id: string): Promise<void> => {
  await accessLibrary('readwrite', (directory) => directory.delete(id))
}
