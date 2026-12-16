import * as React from 'react'
import type {App} from '@/services/apps'
import type {RecentUse} from '@/lib/recentUsage'

const FAVORITES_KEY = 'flexmodel-apps.workbench-favorites'

function loadFavoriteIds(apps: App[], recent: RecentUse[]): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY)
    if (raw) {
      const ids = JSON.parse(raw)
      if (Array.isArray(ids)) return apps.filter(app => ids.includes(app.id)).map(app => app.id)
    }
  } catch {
    // 本地存储不可用时收藏退化为本次会话内生效。
  }
  // 首次进入没有收藏记录：以最近使用过的应用作为初始收藏，避免"收藏"与"所有"完全相同。
  return [...new Set(recent.map(item => item.appId))]
    .filter(id => apps.some(app => app.id === id))
    .slice(0, 8)
}

function saveFavoriteIds(ids: string[]): string[] {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids))
  } catch {
    // 同上，忽略存储失败。
  }
  return ids
}

/** 工作台与应用管理共用的应用收藏状态，localStorage 持久化。 */
export function useAppFavorites(apps: App[], recent: RecentUse[] = []) {
  const [favorites, setFavorites] = React.useState<string[]>([])
  const seededRef = React.useRef(false)
  React.useEffect(() => {
    if (!apps.length) return
    // 仅首次按最近使用播种，之后只随应用列表增减过滤，避免本地存储不可用时丢失本次会话内的收藏。
    if (!seededRef.current) {
      seededRef.current = true
      setFavorites(loadFavoriteIds(apps, recent))
    } else {
      setFavorites(ids => ids.filter(id => apps.some(app => app.id === id)))
    }
  }, [apps, recent])
  const toggleFavorite = React.useCallback((id: string) => {
    setFavorites(ids => saveFavoriteIds(ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]))
  }, [])
  const setFavoriteOrder = React.useCallback((ids: string[]) => {
    setFavorites(saveFavoriteIds(ids))
  }, [])
  return {favorites, toggleFavorite, setFavoriteOrder}
}
