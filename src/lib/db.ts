import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { ModelRecord, ParentPinRecord } from '../types'

type SettingsRow =
  | { key: 'pin'; value: ParentPinRecord }
  | { key: 'blockedKeywords'; value: string[] }
  /** Built-in keywords at the time the family saved its list; newer built-ins are merged in on load. */
  | { key: 'blockedKeywordsSeenDefaults'; value: string[] }
  | { key: 'hiddenIds'; value: string[] }
  | { key: 'modelOverrides'; value: Record<string, Partial<ModelRecord>> }

interface KosherBambuDB extends DBSchema {
  models: {
    key: string
    value: ModelRecord
    indexes: { 'by-source': string }
  }
  files: {
    key: string
    value: { id: string; blob: Blob; fileName: string; mimeType: string }
  }
  settings: {
    key: string
    value: SettingsRow
  }
}

const DB_NAME = 'kosher-bambu'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<KosherBambuDB>> | null = null

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<KosherBambuDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('models')) {
          const store = db.createObjectStore('models', { keyPath: 'id' })
          store.createIndex('by-source', 'source')
        }
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' })
        }
      },
    })
  }
  return dbPromise
}

export async function getPinRecord(): Promise<ParentPinRecord | null> {
  const db = await getDb()
  const row = await db.get('settings', 'pin')
  if (!row || row.key !== 'pin') return null
  return row.value
}

export async function setPinRecord(pin: ParentPinRecord): Promise<void> {
  const db = await getDb()
  await db.put('settings', { key: 'pin', value: pin })
}

export async function getBlockedKeywords(): Promise<string[] | null> {
  const db = await getDb()
  const row = await db.get('settings', 'blockedKeywords')
  if (!row || row.key !== 'blockedKeywords') return null
  return row.value
}

export async function getSeenDefaultKeywords(): Promise<string[] | null> {
  const db = await getDb()
  const row = await db.get('settings', 'blockedKeywordsSeenDefaults')
  if (!row || row.key !== 'blockedKeywordsSeenDefaults') return null
  return row.value
}

export async function setBlockedKeywords(keywords: string[], defaults: string[]): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('settings', 'readwrite')
  await Promise.all([
    tx.store.put({ key: 'blockedKeywords', value: keywords }),
    tx.store.put({ key: 'blockedKeywordsSeenDefaults', value: defaults }),
    tx.done,
  ])
}

export async function getHiddenIds(): Promise<string[]> {
  const db = await getDb()
  const row = await db.get('settings', 'hiddenIds')
  if (!row || row.key !== 'hiddenIds') return []
  return row.value
}

export async function setHiddenIds(ids: string[]): Promise<void> {
  const db = await getDb()
  await db.put('settings', { key: 'hiddenIds', value: ids })
}

export async function getModelOverrides(): Promise<Record<string, Partial<ModelRecord>>> {
  const db = await getDb()
  const row = await db.get('settings', 'modelOverrides')
  if (!row || row.key !== 'modelOverrides') return {}
  return row.value
}

export async function setModelOverrides(
  overrides: Record<string, Partial<ModelRecord>>,
): Promise<void> {
  const db = await getDb()
  await db.put('settings', { key: 'modelOverrides', value: overrides })
}

export async function listCustomModels(): Promise<ModelRecord[]> {
  const db = await getDb()
  return db.getAllFromIndex('models', 'by-source', 'custom')
}

export async function putCustomModel(model: ModelRecord, file?: Blob, fileName?: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['models', 'files'], 'readwrite')
  await tx.objectStore('models').put(model)
  if (file && fileName) {
    await tx.objectStore('files').put({
      id: model.id,
      blob: file,
      fileName,
      mimeType: file.type || 'application/octet-stream',
    })
  }
  await tx.done
}

export async function deleteCustomModel(id: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction(['models', 'files'], 'readwrite')
  await tx.objectStore('models').delete(id)
  await tx.objectStore('files').delete(id)
  await tx.done
}

export async function getFileBlob(id: string): Promise<{ blob: Blob; fileName: string } | null> {
  const db = await getDb()
  const row = await db.get('files', id)
  if (!row) return null
  return { blob: row.blob, fileName: row.fileName }
}

export async function getCustomModel(id: string): Promise<ModelRecord | undefined> {
  const db = await getDb()
  return db.get('models', id)
}
