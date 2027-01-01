import { useCallback, useEffect, useMemo, useState } from 'react'
import starterCatalog from '../data/starterCatalog.json'
import { DEFAULT_BLOCKED_KEYWORDS, isBlockedContent, mergeSavedKeywords } from '../lib/keywordFilter'
import * as db from '../lib/db'
import type { ModelRecord } from '../types'

const starter = starterCatalog as ModelRecord[]

export function useLibrary() {
  const [custom, setCustom] = useState<ModelRecord[]>([])
  const [hiddenIds, setHiddenIdsState] = useState<string[]>([])
  const [overrides, setOverridesState] = useState<Record<string, Partial<ModelRecord>>>({})
  const [keywords, setKeywordsState] = useState<string[]>(DEFAULT_BLOCKED_KEYWORDS)
  const [ready, setReady] = useState(false)

  const reload = useCallback(async () => {
    const [c, h, o, kw, seenDefaults] = await Promise.all([
      db.listCustomModels(),
      db.getHiddenIds(),
      db.getModelOverrides(),
      db.getBlockedKeywords(),
      db.getSeenDefaultKeywords(),
    ])
    setCustom(c)
    setHiddenIdsState(h)
    setOverridesState(o)
    setKeywordsState(mergeSavedKeywords(kw, seenDefaults))
    setReady(true)
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const allModels: ModelRecord[] = useMemo(() => {
    const mergedStarter = starter.map((m) => {
      const ov = overrides[m.id] ?? {}
      return {
        ...m,
        ...ov,
        tags: ov.tags ?? m.tags,
        dimensions: ov.dimensions ?? m.dimensions,
        hidden: hiddenIds.includes(m.id),
      }
    })
    const customs = custom.map((m) => ({
      ...m,
      ...(overrides[m.id] ?? {}),
      hidden: hiddenIds.includes(m.id),
    }))
    return [...mergedStarter, ...customs]
  }, [custom, hiddenIds, overrides])

  const kidVisibleModels = useMemo(() => {
    return allModels.filter((m) => {
      if (m.hidden) return false
      if (
        isBlockedContent(
          {
            title: m.title,
            description: m.description,
            tags: m.tags,
            category: m.category,
            filename: m.filename,
          },
          keywords,
        )
      ) {
        return false
      }
      return true
    })
  }, [allModels, keywords])

  const setHidden = useCallback(async (id: string, hidden: boolean) => {
    const next = hidden
      ? Array.from(new Set([...hiddenIds, id]))
      : hiddenIds.filter((x) => x !== id)
    setHiddenIdsState(next)
    await db.setHiddenIds(next)
  }, [hiddenIds])

  const updateModelMeta = useCallback(
    async (id: string, patch: Partial<ModelRecord>) => {
      const model = allModels.find((m) => m.id === id)
      if (!model) return

      if (model.source === 'custom') {
        const updated = { ...model, ...patch, id, source: 'custom' as const }
        await db.putCustomModel(updated)
      } else {
        const next = { ...overrides, [id]: { ...(overrides[id] ?? {}), ...patch } }
        setOverridesState(next)
        await db.setModelOverrides(next)
      }
      await reload()
    },
    [allModels, overrides, reload],
  )

  const addCustomModel = useCallback(
    async (model: ModelRecord, file: Blob, fileName: string) => {
      await db.putCustomModel(model, file, fileName)
      await reload()
    },
    [reload],
  )

  const removeCustomModel = useCallback(
    async (id: string) => {
      await db.deleteCustomModel(id)
      const nextHidden = hiddenIds.filter((x) => x !== id)
      setHiddenIdsState(nextHidden)
      await db.setHiddenIds(nextHidden)
      await reload()
    },
    [hiddenIds, reload],
  )

  const saveKeywords = useCallback(async (next: string[]) => {
    setKeywordsState(next)
    await db.setBlockedKeywords(next, DEFAULT_BLOCKED_KEYWORDS)
  }, [])

  const resetKeywords = useCallback(async () => {
    setKeywordsState(DEFAULT_BLOCKED_KEYWORDS)
    await db.setBlockedKeywords(DEFAULT_BLOCKED_KEYWORDS, DEFAULT_BLOCKED_KEYWORDS)
  }, [])

  return {
    ready,
    allModels,
    kidVisibleModels,
    keywords,
    hiddenIds,
    reload,
    setHidden,
    updateModelMeta,
    addCustomModel,
    removeCustomModel,
    saveKeywords,
    resetKeywords,
  }
}
