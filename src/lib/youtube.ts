/* eslint-disable @typescript-eslint/no-explicit-any --
 * This file parses YouTube's innertube JSON (youtubei/v1). The response shape
 * is undocumented, deeply nested, and varies by client/context/version. Attempting
 * to statically type it is a losing battle — we navigate via optional chains and
 * validate at access time. `any` is intentional here.
 */
const API_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8'

import { getToken, isInsufficientScopeError, forceReauth } from './oauth'

const CLIENT_CONFIG = {
  clientName: 'WEB',
  clientVersion: '2.20250925.01.00',
  hl: 'en',
  gl: 'US',
} as const

const TV_CLIENT_CONFIG = {
  clientName: 'TVHTML5',
  clientVersion: '7.20250923.13.00',
  deviceMake: 'Samsung',
  deviceModel: 'SmartTV',
  osName: 'Tizen',
  osVersion: '4.0.0.2',
  platform: 'TV',
  hl: 'en',
  gl: 'US',
} as const

const IOS_PLAYER_CONFIG = {
  clientName: 'IOS',
  clientVersion: '20.20.7',
  deviceMake: 'Apple',
  deviceModel: 'iPhone16,2',
  osName: 'iOS',
  osVersion: '18.5.0.22F76',
  platform: 'MOBILE',
  hl: 'en',
  gl: 'US',
} as const

const IOS_USER_AGENT = 'com.google.ios.youtube/20.20.7 (iPhone16,2; U; CPU iOS 18_5_0 like Mac OS X)'

type Context = {
  client: typeof CLIENT_CONFIG | typeof TV_CLIENT_CONFIG
}

interface YouTubeiRequest {
  context: Context
  [key: string]: unknown
}

type RunsText = { runs: Array<{ text: string }> }
type SimpleText = { simpleText: string }
type TextObj = RunsText | SimpleText

function extractText(textObj: TextObj | undefined): string {
  if (!textObj) return ''
  if ('simpleText' in textObj) return textObj.simpleText
  if ('runs' in textObj) return textObj.runs.map(r => r.text).join('')
  return ''
}

type ThumbnailData = { url: string; width: number; height: number }

export interface YouTubeThumbnail {
  url: string
  width: number
  height: number
}

export interface YouTubeVideo {
  videoId: string
  title: string
  thumbnails: YouTubeThumbnail[]
  channelName: string
  channelId: string
  duration?: number
  viewCount?: number
  publishedTimeText?: string
  description?: string
}

export interface YouTubeSearchResult extends YouTubeVideo {
  type: 'video' | 'channel' | 'playlist'
}

interface VideoRenderer {
  videoId: string
  title: TextObj
  thumbnail: { thumbnails: ThumbnailData[] }
  lengthText?: TextObj
  shortBylineText?: { runs: Array<{ text: string; navigationEndpoint?: { browseEndpoint?: { browseId: string } } }> }
  ownerText?: { runs: Array<{ text: string; navigationEndpoint?: { browseEndpoint?: { browseId: string } } }> }
  publishedTimeText?: { simpleText: string }
  viewCountText?: TextObj
  descriptionSnippet?: { runs: Array<{ text: string }> }
  longBylineText?: { runs: Array<{ text: string; navigationEndpoint?: { browseEndpoint?: { browseId: string } } }> }
}

interface CompactVideoRenderer {
  videoId: string
  title: TextObj
  thumbnail: { thumbnails: ThumbnailData[] }
  lengthText?: TextObj
  shortBylineText?: { runs: Array<{ text: string; navigationEndpoint?: { browseEndpoint?: { browseId: string } } }> }
  publishedTimeText?: { simpleText: string }
  viewCountText?: TextObj
}

interface BrowseEndpointHolder {
  browseEndpoint?: { browseId?: string }
}

interface ThumbnailBadge {
  thumbnailBadgeViewModel?: { text?: string }
}

interface ThumbnailViewModel {
  image?: { sources?: Array<{ url?: string; width?: number; height?: number }> }
  overlays?: Array<{
    thumbnailBottomOverlayViewModel?: { badges?: ThumbnailBadge[] }
    thumbnailOverlayBadgeViewModel?: { thumbnailBadges?: ThumbnailBadge[] }
  }>
}

interface LockupViewModel {
  contentType?: string
  contentId?: string
  rendererContext?: { commandContext?: { onTap?: { innertubeCommand?: { watchEndpoint?: { videoId?: string } } } } }
  contentImage?: { thumbnailViewModel?: ThumbnailViewModel }
  thumbnail?: { thumbnailViewModel?: ThumbnailViewModel }
  metadata?: {
    lockupMetadataViewModel?: {
      title?: { content?: string }
      metadata?: {
        contentMetadataViewModel?: {
          metadataRows?: Array<{
            metadataParts?: Array<{
              text?: { content?: string; commandRuns?: Array<{ onTap?: { innertubeCommand?: BrowseEndpointHolder } }> }
            }>
          }>
        }
      }
    }
  }
}

interface TileRenderer {
  onSelectCommand?: { reelWatchEndpoint?: unknown; watchEndpoint?: { videoId?: string; playlistId?: string } }
  metadata?: {
    tileMetadataRenderer?: {
      title?: TextObj
      lines?: Array<{ lineRenderer?: { items?: Array<{ lineItemRenderer?: { text?: TextObj } }> } }>
    }
  }
  header?: {
    tileHeaderRenderer?: {
      thumbnail?: { thumbnails?: ThumbnailData[] }
      thumbnailOverlays?: Array<{
        thumbnailOverlayTimeStatusRenderer?: { style?: string; icon?: { iconType?: string }; text?: { simpleText?: string } }
      }>
    }
  }
  onLongPressCommand?: {
    showMenuCommand?: {
      menu?: { menuRenderer?: { items?: Array<{ menuNavigationItemRenderer?: { navigationEndpoint?: BrowseEndpointHolder } }> } }
    }
  }
}

interface ShelfRenderer {
  headerRenderer?: {
    shelfHeaderRenderer?: {
      avatarLockup?: {
        avatarLockupRenderer?: {
          icon?: { iconType?: string }
          title?: { runs?: Array<{ text?: string }>; simpleText?: string }
        }
      }
    }
  }
  content?: unknown
}

interface VideoOwnerHolder {
  videoOwnerRenderer?: { title?: TextObj; navigationEndpoint?: BrowseEndpointHolder }
}

interface ViewCountHolder {
  videoViewCountRenderer?: { viewCount?: TextObj; shortViewCount?: TextObj }
}

interface VideoPrimaryInfoRenderer {
  title?: TextObj
  viewCount?: ViewCountHolder
  relativeDateText?: TextObj
  dateText?: TextObj
}

interface VideoMetadataRenderer {
  title?: TextObj
  dateText?: TextObj
  publishedTimeText?: TextObj
  viewCount?: ViewCountHolder
  owner?: VideoOwnerHolder
  description?: TextObj
}

interface WatchNextResult {
  videoPrimaryInfoRenderer?: VideoPrimaryInfoRenderer
  videoSecondaryInfoRenderer?: { owner?: VideoOwnerHolder; description?: TextObj }
  itemSectionRenderer?: { contents?: Array<{ videoMetadataRenderer?: VideoMetadataRenderer }> }
}

interface WatchNextColumn {
  results?: { results?: { contents?: WatchNextResult[] } }
}

interface WatchNextContents {
  twoColumnWatchNextResults?: WatchNextColumn
  singleColumnWatchNextResults?: WatchNextColumn
}

interface RawFormat {
  itag: number
  url?: string
  mimeType?: string
  bitrate?: number
  width?: number
  height?: number
  qualityLabel?: string
  contentLength?: string
  approxDurationMs?: string
  indexRange?: { start: string; end: string }
  initRange?: { start: string; end: string }
  audioTrack?: { id?: string; displayName?: string; audioIsDefault?: boolean }
}

function parseDuration(durationText: string): number {
  const parts = durationText.split(':').map(Number)
  if (parts.length === 3) {
    const [hours, mins, secs] = parts
    return hours * 3600 + mins * 60 + secs
  }
  if (parts.length === 2) {
    const [mins, secs] = parts
    return mins * 60 + secs
  }
  return 0
}

const AGE_UNIT_SECONDS: Record<string, number> = {
  second: 1,
  minute: 60,
  hour: 3600,
  day: 86400,
  week: 604800,
  month: 2592000,
  year: 31536000,
}

export function parsePublishedAgeSeconds(text: string | undefined): number {
  if (!text) return Number.MAX_SAFE_INTEGER
  const match = text.toLowerCase().match(/(\d+)\s*(second|minute|hour|day|week|month|year)s?\s*ago/)
  if (!match) return Number.MAX_SAFE_INTEGER
  const value = parseInt(match[1], 10)
  const unit = AGE_UNIT_SECONDS[match[2]]
  if (!Number.isFinite(value) || !unit) return Number.MAX_SAFE_INTEGER
  return value * unit
}

function parseViewCount(viewText: string): number {
  const match = viewText.match(/[\d.,]+/g)
  if (!match) return 0

  const num = parseFloat(match[0].replace(/,/g, ''))

  if (viewText.toLowerCase().includes('b')) {
    return Math.round(num * 1000000000)
  }
  if (viewText.toLowerCase().includes('m')) {
    return Math.round(num * 1000000)
  }
  if (viewText.toLowerCase().includes('k')) {
    return Math.round(num * 1000)
  }
  if (viewText.toLowerCase().includes('watching')) {
    return Math.round(num)
  }

  return Math.round(num)
}

function extractChannelId(
  runs: Array<{ navigationEndpoint?: { browseEndpoint?: { browseId: string } } }> | undefined
): string {
  if (!runs) return ''
  for (const run of runs) {
    const browseId = run.navigationEndpoint?.browseEndpoint?.browseId
    if (browseId && browseId.startsWith('UC')) return browseId
  }
  return ''
}

function parseVideoRenderer(renderer: VideoRenderer | CompactVideoRenderer | undefined): YouTubeVideo | null {
  if (!renderer || !renderer.videoId) return null

  const title = extractText(renderer.title)
  const thumbnails = (renderer.thumbnail?.thumbnails || []).map(t => ({
    url: t.url,
    width: t.width,
    height: t.height,
  }))

  const shortBylineText = 'shortBylineText' in renderer ? renderer.shortBylineText : undefined
  const ownerText = 'ownerText' in renderer ? renderer.ownerText : undefined
  const longBylineText = 'longBylineText' in renderer ? renderer.longBylineText : undefined

  const channelName = extractText(shortBylineText || ownerText || longBylineText || undefined)
  const channelId = extractChannelId(
    shortBylineText?.runs || ownerText?.runs || longBylineText?.runs
  )

  const durationText = extractText(renderer.lengthText || undefined)
  const duration = durationText ? parseDuration(durationText) : undefined

  const viewCountText = extractText(renderer.viewCountText || undefined)
  const viewCount = viewCountText ? parseViewCount(viewCountText) : undefined

  const publishedTimeText =
    'publishedTimeText' in renderer && renderer.publishedTimeText
      ? renderer.publishedTimeText.simpleText
      : undefined

  const description =
    'descriptionSnippet' in renderer && renderer.descriptionSnippet
      ? extractText(renderer.descriptionSnippet)
      : undefined

  if (!title) return null

  return {
    videoId: renderer.videoId,
    title,
    thumbnails,
    channelName,
    channelId,
    duration,
    viewCount,
    publishedTimeText,
    description,
  }
}

function isVerticalThumbnail(thumbnails: YouTubeThumbnail[] | undefined): boolean {
  if (!thumbnails || thumbnails.length === 0) return false
  const t = thumbnails[thumbnails.length - 1]
  if (!t.width || !t.height) return false
  return t.height > t.width
}

function isFilteredOut(renderer: any): boolean {
  if (renderer.badges) {
    for (const badge of renderer.badges) {
      const meta = badge.metadataBadgeRenderer
      if (!meta) continue
      if (meta.style === 'BADGE_STYLE_TYPE_LIVE_NOW') return true
      if (meta.style === 'BADGE_STYLE_TYPE_YT_SHORTS') return true
      if (typeof meta.label === 'string') {
        const upper = meta.label.toUpperCase()
        if (upper.includes('LIVE')) return true
        if (upper === 'SHORTS') return true
      }
    }
  }

  if (renderer.thumbnailOverlays) {
    for (const overlay of renderer.thumbnailOverlays) {
      const status = overlay.thumbnailOverlayTimeStatusRenderer
      const style = status?.style
      if (style === 'LIVE' || style === 'UPCOMING' || style === 'SHORTS') return true
      const iconType: string | undefined = status?.icon?.iconType
      if (typeof iconType === 'string' && iconType.toUpperCase().includes('SHORTS')) return true
    }
  }

  if (renderer.navigationEndpoint?.reelWatchEndpoint) return true

  const navMeta = renderer.navigationEndpoint?.commandMetadata?.webCommandMetadata
  const navUrl: string | undefined = navMeta?.url
  if (typeof navUrl === 'string' && navUrl.includes('/shorts/')) return true
  if (navMeta?.webPageType === 'WEB_PAGE_TYPE_SHORTS') return true

  const playlistId = renderer.navigationEndpoint?.watchEndpoint?.playlistId
  if (typeof playlistId === 'string' && playlistId.startsWith('RD')) return true

  if (isVerticalThumbnail(renderer.thumbnail?.thumbnails)) return true

  return false
}

function extractVideosFromRenderers(data: unknown): YouTubeVideo[] {
  const videos: YouTubeVideo[] = []

  function walk(current: unknown) {
    if (Array.isArray(current)) {
      for (const item of current) {
        walk(item)
      }
      return
    }

    if (typeof current !== 'object' || current === null) {
      return
    }

    const item = current as Record<string, unknown>

    if ('videoRenderer' in item) {
      if (!isFilteredOut(item.videoRenderer)) {
        const video = parseVideoRenderer(item.videoRenderer as VideoRenderer)
        if (video) videos.push(video)
      }
    } else if ('compactVideoRenderer' in item) {
      if (!isFilteredOut(item.compactVideoRenderer)) {
        const video = parseVideoRenderer(item.compactVideoRenderer as CompactVideoRenderer)
        if (video) videos.push(video)
      }
    } else if ('gridVideoRenderer' in item) {
      if (!isFilteredOut(item.gridVideoRenderer)) {
        const video = parseVideoRenderer(item.gridVideoRenderer as VideoRenderer)
        if (video) videos.push(video)
      }
    } else if ('lockupViewModel' in item) {
      const lockup = item.lockupViewModel as LockupViewModel
      // Only videos. Channels/playlists/shorts carry their own contentType and are skipped.
      if (lockup.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO') return

      const videoId: string = lockup.contentId
        || lockup.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId
        || ''
      if (!videoId) return

      const tvm = (lockup.contentImage ?? lockup.thumbnail)?.thumbnailViewModel
      const sources = (tvm?.image?.sources ?? []) as Array<{ url?: string; width?: number; height?: number }>
      const thumbnails: YouTubeThumbnail[] = sources
        .filter(s => s.url)
        .map(s => ({ url: s.url as string, width: s.width ?? 0, height: s.height ?? 0 }))
      if (isVerticalThumbnail(thumbnails)) return

      const lmvm = lockup.metadata?.lockupMetadataViewModel
      const title: string = lmvm?.title?.content || ''

      // Duration lives in the thumbnail overlay badge, e.g. "1:11:57".
      let duration: number | undefined
      for (const overlay of (tvm?.overlays ?? [])) {
        const badges = overlay?.thumbnailBottomOverlayViewModel?.badges
          ?? overlay?.thumbnailOverlayBadgeViewModel?.thumbnailBadges
          ?? []
        for (const badge of badges) {
          const text = badge?.thumbnailBadgeViewModel?.text
          if (typeof text === 'string') {
            const m = text.match(/(\d+:\d{2}(?::\d{2})?)/)
            if (m) duration = parseDuration(m[1])
          }
        }
      }

      // Channel / views / published time come from the metadata rows.
      let channelName = ''
      let channelId = ''
      let viewCount: number | undefined
      let publishedTimeText = ''
      let isLive = false
      for (const row of (lmvm?.metadata?.contentMetadataViewModel?.metadataRows ?? [])) {
        for (const part of (row?.metadataParts ?? [])) {
          const text: string = part?.text?.content?.trim() || ''
          if (!text || text === '•') continue
          const browseId = part?.text?.commandRuns?.[0]?.onTap?.innertubeCommand?.browseEndpoint?.browseId
          if (typeof browseId === 'string' && browseId.startsWith('UC')) {
            channelId = browseId
            channelName = text
            continue
          }
          if (text.includes('watching')) { isLive = true; viewCount = parseViewCount(text); continue }
          if (text.includes('views')) { viewCount = parseViewCount(text); continue }
          if (!channelName) { channelName = text; continue }
          if (!publishedTimeText && text.length > 1) { publishedTimeText = text }
        }
      }
      if (isLive) return

      if (videoId && title) {
        videos.push({
          videoId,
          title,
          thumbnails,
          channelName,
          channelId,
          duration,
          viewCount,
          publishedTimeText: publishedTimeText || undefined,
        })
      }
    } else if ('tileRenderer' in item) {
      const tile = item.tileRenderer as TileRenderer
      if (tile.onSelectCommand?.reelWatchEndpoint) return
      const videoId = tile.onSelectCommand?.watchEndpoint?.videoId

      if (videoId) {
        const tilePlaylistId = tile.onSelectCommand?.watchEndpoint?.playlistId
        if (typeof tilePlaylistId === 'string' && tilePlaylistId.startsWith('RD')) {
          return
        }

        const titleText = extractText(tile.metadata?.tileMetadataRenderer?.title)
        let thumbnails: YouTubeThumbnail[] = []
        if (tile.header?.tileHeaderRenderer?.thumbnail?.thumbnails) {
          thumbnails = tile.header.tileHeaderRenderer.thumbnail.thumbnails.map((t: any) => ({
             url: t.url, width: t.width, height: t.height
          }))
        }

        if (isVerticalThumbnail(thumbnails)) return

        let duration: number | undefined
        let isExcluded = false
        const overlays = tile.header?.tileHeaderRenderer?.thumbnailOverlays || []
        for (const overlay of overlays) {
          const timeStatus = overlay.thumbnailOverlayTimeStatusRenderer
          if (timeStatus?.style === 'LIVE' || timeStatus?.style === 'SHORTS') {
            isExcluded = true
            break
          }
          const iconType: string | undefined = timeStatus?.icon?.iconType
          if (typeof iconType === 'string' && iconType.toUpperCase().includes('SHORTS')) {
            isExcluded = true
            break
          }
          const durationText = timeStatus?.text?.simpleText
          if (durationText) {
            duration = parseDuration(durationText)
          }
        }
        if (isExcluded) return

        const lines = tile.metadata?.tileMetadataRenderer?.lines || []
        let channelName = ''
        let viewCountText = ''
        let publishedTimeText = ''

        for (const line of lines) {
          const items = line.lineRenderer?.items || []
          for (const lineItem of items) {
            const text = extractText(lineItem.lineItemRenderer?.text)
            if (!channelName) { channelName = text }
            else if (text.includes('views') || text.includes('watching')) { viewCountText = text }
            else if (!publishedTimeText && text.length > 1) { publishedTimeText = text }
          }
        }
        let channelId = ''
        const menuItems = tile.onLongPressCommand?.showMenuCommand?.menu?.menuRenderer?.items || []
        for (const menuItem of menuItems) {
          const navItem = menuItem.menuNavigationItemRenderer
          const browseId = navItem?.navigationEndpoint?.browseEndpoint?.browseId
          if (browseId && browseId.startsWith('UC')) {
            channelId = browseId
            break
          }
        }

        videos.push({
          videoId,
          title: titleText,
          thumbnails,
          channelName,
          channelId,
          duration,
          viewCount: viewCountText ? parseViewCount(viewCountText) : undefined,
          publishedTimeText: publishedTimeText || undefined,
        })
      }
    } else if ('shelfRenderer' in item) {
      const shelf = item.shelfRenderer as ShelfRenderer
      const al = shelf?.headerRenderer?.shelfHeaderRenderer?.avatarLockup?.avatarLockupRenderer
      const iconType: string | undefined = al?.icon?.iconType
      const headerTitle: string | undefined = al?.title?.runs?.[0]?.text || al?.title?.simpleText
      if (typeof iconType === 'string' && iconType.toUpperCase().includes('SHORTS')) return
      if (typeof headerTitle === 'string' && headerTitle.toLowerCase() === 'shorts') return
      walk(shelf.content)
    } else if ('reelShelfRenderer' in item || 'reelItemRenderer' in item || 'shortsLockupViewModel' in item) {
      return
    } else {
      for (const key in item) {
        if (typeof item[key] === 'object' && item[key] !== null) {
          walk(item[key])
        }
      }
    }
  }

  walk(data)

  const seen = new Set<string>()
  return videos
    .filter(v => {
      if (seen.has(v.videoId)) return false
      seen.add(v.videoId)
      return true
    })
    .filter(v => v.duration !== undefined && v.duration > 0)
    .filter(v => !isVerticalThumbnail(v.thumbnails))
}

function extractContinuationToken(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null

  const tokens: string[] = []

  function walk(current: unknown) {
    if (Array.isArray(current)) {
      for (const item of current) walk(item)
      return
    }
    if (typeof current !== 'object' || current === null) return
    const obj = current as Record<string, unknown>

    if ('continuationItemRenderer' in obj) {
      const renderer = obj.continuationItemRenderer as Record<string, unknown>
      const endpoint = renderer.continuationEndpoint as Record<string, unknown> | undefined
      if (endpoint) {
        const cmd = endpoint.continuationCommand as { token?: string } | undefined
        if (cmd?.token) {
          tokens.push(cmd.token)
          return
        }
      }
      if (typeof renderer.token === 'string') {
        tokens.push(renderer.token)
        return
      }
    }

    if ('nextContinuationData' in obj) {
      const nextCont = obj.nextContinuationData as Record<string, unknown>
      if (typeof nextCont.continuation === 'string') {
        tokens.push(nextCont.continuation)
        return
      }
    }

    for (const key of Object.keys(obj)) {
      if (typeof obj[key] === 'object' && obj[key] !== null) {
        walk(obj[key])
      }
    }
  }

  walk(data)
  return tokens.length > 0 ? tokens[tokens.length - 1] : null
}

async function youtubeiRequest<T>(endpoint: string, body: YouTubeiRequest, useTvClient = false, skipAuth = false, signal?: AbortSignal): Promise<T> {
  const token = skipAuth ? null : await getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  const response = await fetch(`/youtubei/v1/${endpoint}?key=${API_KEY}`, {
    signal,
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...body,
      context: {
        ...body.context,
        client: useTvClient ? TV_CLIENT_CONFIG : CLIENT_CONFIG,
      },
    }),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error')
    if (response.status === 401 || (response.status === 403 && isInsufficientScopeError(text))) {
      if (forceReauth()) {
        throw new Error('Session expired - please sign in again')
      }
      throw new Error(`YouTube rejected the granted scopes. Try signing out and in again. Details: ${text}`)
    }
    throw new Error(`YouTube API error: ${response.status} ${response.statusText} - ${text}`)
  }

  return response.json()
}

export interface HomeFeedResult {
  videos: YouTubeVideo[]
  continuation: string | null
}

export async function getHomeFeed(): Promise<HomeFeedResult> {
  const token = await getToken()
  if (!token) return { videos: [], continuation: null }

  try {
    const response = await youtubeiRequest('browse', {
      context: { client: TV_CLIENT_CONFIG },
      browseId: 'FEwhat_to_watch',
    }, true)

    const videos = extractVideosFromRenderers(response).map(v => ({ ...v, type: 'video' as const }))
    const continuation = extractContinuationToken(response)
    return { videos, continuation }
  } catch (error) {
    console.error('Error fetching home feed:', error)
    return { videos: [], continuation: null }
  }
}

export async function getHomeFeedContinuation(continuationToken: string): Promise<HomeFeedResult> {
  const token = await getToken()
  if (!token) return { videos: [], continuation: null }

  try {
    const response = await youtubeiRequest('browse', {
      context: { client: TV_CLIENT_CONFIG },
      continuation: continuationToken,
    }, true)

    const videos = extractVideosFromRenderers(response).map(v => ({ ...v, type: 'video' as const }))
    const continuation = extractContinuationToken(response)
    return { videos, continuation }
  } catch (error) {
    console.error('Error fetching home feed continuation:', error)
    return { videos: [], continuation: null }
  }
}

export async function getVideoDetails(videoId: string): Promise<YouTubeVideo | null> {
  try {
    const response = (await youtubeiRequest('next', {
      context: { client: TV_CLIENT_CONFIG },
      videoId,
    }, true)) as Record<string, unknown>

    const webResults = (response.contents as WatchNextContents | undefined)?.twoColumnWatchNextResults?.results?.results?.contents || []
    const tvResults = (response.contents as WatchNextContents | undefined)?.singleColumnWatchNextResults?.results?.results?.contents || []
    const results = [...webResults, ...tvResults]

    let title = ''
    let channelName = ''
    let channelId = ''
    let description = ''
    let viewCount: number | undefined
    let publishedTimeText = ''

    for (const result of results) {
      if ('videoPrimaryInfoRenderer' in result) {
        const primary = result.videoPrimaryInfoRenderer as VideoPrimaryInfoRenderer
        title = extractText(primary.title)
        
        const viewCountStr = extractText(primary.viewCount?.videoViewCountRenderer?.viewCount) 
                          || extractText(primary.viewCount?.videoViewCountRenderer?.shortViewCount)
        if (viewCountStr) {
          viewCount = parseViewCount(viewCountStr)
        }
        
        publishedTimeText = extractText(primary.relativeDateText) || extractText(primary.dateText)
      }
      if ('videoSecondaryInfoRenderer' in result) {
        const owner = result.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer
        channelName = extractText(owner?.title)
        channelId = owner?.navigationEndpoint?.browseEndpoint?.browseId || ''
        description = extractText(result.videoSecondaryInfoRenderer?.description)
      }
      if ('itemSectionRenderer' in result) {
         const items = result.itemSectionRenderer?.contents || []
         for (const item of items) {
           if ('videoMetadataRenderer' in item) {
             const meta = item.videoMetadataRenderer as VideoMetadataRenderer
             if (meta.title) title = extractText(meta.title)
             const pDate = extractText(meta.dateText) || extractText(meta.publishedTimeText)
             if (pDate) publishedTimeText = pDate
             
             const vCount = extractText(meta.viewCount?.videoViewCountRenderer?.viewCount) 
                         || extractText(meta.viewCount?.videoViewCountRenderer?.shortViewCount)
                         
             if (vCount) viewCount = parseViewCount(vCount)
             
             const owner = meta.owner?.videoOwnerRenderer
             if (owner) {
                channelName = extractText(owner?.title)
                channelId = owner?.navigationEndpoint?.browseEndpoint?.browseId || ''
             }
             if (meta.description) description = extractText(meta.description)
           }
         }
      }
    }

    return {
      videoId,
      title,
      thumbnails: [],
      channelName,
      channelId,
      description,
      viewCount,
      publishedTimeText,
    }
  } catch (error) {
    console.error('Error fetching video details:', error)
    return null
  }
}

// When anonymous, the request omits the OAuth token so YouTube returns related videos anchored to
// the source video's topic/co-visitation rather than the account-personalized "up next" rail (which
// mirrors the home feed). History-based recommendations use the anonymous path for topical results.
export async function getRelatedVideos(videoId: string, anonymous = false, signal?: AbortSignal): Promise<YouTubeVideo[]> {
  try {
    const response = (await youtubeiRequest('next', {
      context: { client: TV_CLIENT_CONFIG },
      videoId,
    }, true, anonymous, signal)) as Record<string, unknown>

    const videos = extractVideosFromRenderers(response)
    return videos.filter(v => v.videoId !== videoId)
  } catch (error) {
    if ((error as { name?: string })?.name !== 'AbortError') {
      console.error('Error fetching related videos:', error)
    }
    return []
  }
}

export interface SearchResult {
  videos: YouTubeSearchResult[]
  continuation: string | null
}

export async function search(query: string): Promise<SearchResult> {
  const response = (await youtubeiRequest('search', {
    context: { client: TV_CLIENT_CONFIG },
    query,
  }, true)) as Record<string, unknown>

  const videos = extractVideosFromRenderers(response).map(v => ({ ...v, type: 'video' as const }))
  const continuation = extractContinuationToken(response)
  return { videos, continuation }
}

export async function searchContinuation(continuationToken: string): Promise<SearchResult> {
  const response = (await youtubeiRequest('search', {
    context: { client: TV_CLIENT_CONFIG },
    continuation: continuationToken,
  }, true)) as Record<string, unknown>

  const videos = extractVideosFromRenderers(response).map(v => ({ ...v, type: 'video' as const }))
  const continuation = extractContinuationToken(response)
  return { videos, continuation }
}

export interface AdaptiveFormat {
  itag: number
  url: string
  mimeType: string
  bitrate: number
  width?: number
  height?: number
  qualityLabel?: string
  contentLength?: string
  approxDurationMs?: string
  indexRange?: { start: string; end: string }
  initRange?: { start: string; end: string }
}

export interface MuxedFormat {
  itag: number
  url: string
  mimeType: string
  bitrate: number
  width?: number
  height?: number
  qualityLabel?: string
}

export interface PlayerData {
  adaptiveFormats: AdaptiveFormat[]
  muxedFormats: MuxedFormat[]
}

export async function getPlayerData(videoId: string, timeoutMs = 15000): Promise<PlayerData> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-YouTube-Client-Name': '5',
    'X-YouTube-Client-Version': IOS_PLAYER_CONFIG.clientVersion,
    'X-YouTube-Player-User-Agent': IOS_USER_AGENT,
  }

  const body = {
    context: { client: IOS_PLAYER_CONFIG },
    videoId,
    contentCheckOk: true,
    racyCheckOk: true,
    params: '2AMB',
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response: Response
  try {
    response = await fetch('/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (err) {
    if (controller.signal.aborted) throw new Error('Player request timed out')
    throw err
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error')
    throw new Error(`YouTube API error: ${response.status} ${response.statusText} - ${text}`)
  }

  const data = (await response.json()) as Record<string, unknown>

  const playability = data.playabilityStatus as { status?: string; reason?: string } | undefined
  if (playability?.status && playability.status !== 'OK') {
    throw new Error(playability.reason || `Video is ${playability.status.toLowerCase()}`)
  }

  const streamingData = data.streamingData as Record<string, unknown> | undefined
  const rawFormats = (streamingData?.adaptiveFormats as RawFormat[] | undefined) || []

  // hl=en makes YouTube flag the locale-matching track as audioIsDefault, so
  // prefer the track whose displayName marks it "original" over the dub.
  const audioTracks = rawFormats.filter((f: any) => f.url && f.audioTrack)
  const originalTrackId: string | undefined =
    audioTracks.find((f: any) => /original/i.test(f.audioTrack?.displayName || ''))?.audioTrack?.id ??
    audioTracks.find((f: any) => f.audioTrack?.audioIsDefault === true)?.audioTrack?.id ??
    audioTracks[0]?.audioTrack?.id

  const adaptiveFormats: AdaptiveFormat[] = rawFormats
    .filter((f: any) => f.url)
    .filter((f: any) => !f.audioTrack || f.audioTrack.id === originalTrackId)
    .map((f: any) => ({
      itag: f.itag,
      url: f.url,
      mimeType: f.mimeType || '',
      bitrate: f.bitrate || 0,
      width: f.width,
      height: f.height,
      qualityLabel: f.qualityLabel,
      contentLength: f.contentLength,
      approxDurationMs: f.approxDurationMs,
      indexRange: f.indexRange,
      initRange: f.initRange,
    }))

  const rawMuxed = (streamingData?.formats as RawFormat[] | undefined) || []
  const muxedFormats: MuxedFormat[] = rawMuxed
    .filter((f: any) => f.url)
    .map((f: any) => ({
      itag: f.itag,
      url: f.url,
      mimeType: f.mimeType || '',
      bitrate: f.bitrate || 0,
      width: f.width,
      height: f.height,
      qualityLabel: f.qualityLabel,
    }))

  return { adaptiveFormats, muxedFormats }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function formatIsoDuration(ms: number): string {
  const totalSeconds = ms / 1000
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = (totalSeconds % 60).toFixed(3)
  let dur = 'PT'
  if (h > 0) dur += `${h}H`
  if (m > 0) dur += `${m}M`
  dur += `${s}S`
  return dur
}

export function generateMpd(formats: AdaptiveFormat[]): { mpd: string; representationCount: number } {
  const groups = new Map<string, AdaptiveFormat[]>()
  let representationCount = 0
  for (const f of formats) {
    if (!f.url) continue
    if (!f.indexRange || !f.initRange) continue
    const baseMime = f.mimeType.split(';')[0].trim()
    if (!groups.has(baseMime)) groups.set(baseMime, [])
    groups.get(baseMime)!.push(f)
    representationCount++
  }

  let maxDurationMs = 0
  for (const f of formats) {
    if (f.approxDurationMs) {
      const d = parseInt(f.approxDurationMs, 10)
      if (d > maxDurationMs) maxDurationMs = d
    }
  }
  const durationAttr = maxDurationMs > 0 ? ` mediaPresentationDuration="${formatIsoDuration(maxDurationMs)}"` : ''

  let adaptationSets = ''
  for (const [mime, fmts] of groups) {
    const isVideo = mime.startsWith('video/')
    let representations = ''
    for (const f of fmts) {
      const codecMatch = f.mimeType.match(/codecs="([^"]+)"/)
      const codecs = codecMatch ? codecMatch[1] : ''
      let segmentBase = ''
      if (f.indexRange && f.initRange) {
        segmentBase = `<SegmentBase indexRange="${f.indexRange.start}-${f.indexRange.end}">` +
          `<Initialization range="${f.initRange.start}-${f.initRange.end}"/>` +
          `</SegmentBase>`
      }
      representations += `<Representation id="${f.itag}" bandwidth="${f.bitrate}"` +
        `${isVideo ? ` width="${f.width || 0}" height="${f.height || 0}"` : ''}` +
        ` codecs="${codecs}">` +
        `<BaseURL>${escapeXml(f.url)}</BaseURL>` +
        `${segmentBase}</Representation>`
    }
    adaptationSets += `<AdaptationSet mimeType="${mime}" subsegmentAlignment="true">` +
      `${representations}</AdaptationSet>`
  }

  const mpd = `<?xml version="1.0" encoding="UTF-8"?>` +
    `<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" minBufferTime="PT1.5S"` +
    `${durationAttr}` +
    ` profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">` +
    `<Period>${adaptationSets}</Period></MPD>`

  return { mpd, representationCount }
}

export async function getSubscriptionsFeed(): Promise<HomeFeedResult> {
  const token = await getToken()
  if (!token) return { videos: [], continuation: null }

  const response = await youtubeiRequest('browse', {
    context: { client: TV_CLIENT_CONFIG },
    browseId: 'FEsubscriptions',
  }, true)

  const videos = extractVideosFromRenderers(response)
    .map(v => ({ ...v, type: 'video' as const }))
    .sort((a, b) => parsePublishedAgeSeconds(a.publishedTimeText) - parsePublishedAgeSeconds(b.publishedTimeText))
  const continuation = extractContinuationToken(response)
  return { videos, continuation }
}

export async function getSubscriptionsFeedContinuation(continuationToken: string): Promise<HomeFeedResult> {
  const token = await getToken()
  if (!token) return { videos: [], continuation: null }

  const response = await youtubeiRequest('browse', {
    context: { client: TV_CLIENT_CONFIG },
    continuation: continuationToken,
  }, true)

  const videos = extractVideosFromRenderers(response)
    .map(v => ({ ...v, type: 'video' as const }))
    .sort((a, b) => parsePublishedAgeSeconds(a.publishedTimeText) - parsePublishedAgeSeconds(b.publishedTimeText))
  const continuation = extractContinuationToken(response)
  return { videos, continuation }
}

export async function getChannelVideos(channelId: string): Promise<YouTubeVideo[]> {
  try {
    const response = (await youtubeiRequest('browse', {
      context: { client: TV_CLIENT_CONFIG },
      browseId: channelId,
    }, true)) as Record<string, unknown>

    const videos = extractVideosFromRenderers(response)
    return videos
      .map(v => ({ ...v, type: 'video' as const }))
      .sort((a, b) => parsePublishedAgeSeconds(a.publishedTimeText) - parsePublishedAgeSeconds(b.publishedTimeText))
  } catch (error) {
    console.error('Error fetching channel videos:', error)
    return []
  }
}

const CPN_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

export function generateCpn(): string {
  let cpn = ''
  for (let i = 0; i < 16; i++) {
    cpn += CPN_CHARS.charAt(Math.floor(Math.random() * CPN_CHARS.length))
  }
  return cpn
}

export interface WatchSegment {
  st: number
  et: number
}

async function statsRequest(endpoint: string, params: Record<string, string | number>): Promise<void> {
  const token = await getToken()
  const urlParams = new URLSearchParams(
    Object.entries(params).map(([k, v]) => [k, String(v)])
  )

  const headers: Record<string, string> = {}
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  try {
    const response = await fetch(`/api/stats/${endpoint}?${urlParams}`, {
      method: 'GET',
      headers,
    })
    if (!response.ok) {
      console.warn(`Stats request failed: ${response.status}`)
    }
  } catch (error) {
    console.warn('Stats request error:', error)
  }
}

export async function reportPlaybackStart(
  videoId: string,
  cpn: string,
  duration: number
): Promise<void> {
  await statsRequest('playback', {
    ns: 'yt',
    el: 'detailpage',
    cpn,
    docid: videoId,
    ver: 2,
    cmt: 0,
    len: Math.floor(duration),
    c: 'TVHTML5',
    cver: TV_CLIENT_CONFIG.clientVersion,
    cplayer: 'UNIPLAYER',
    hl: 'en_US',
  })
}

export async function reportWatchtime(
  videoId: string,
  cpn: string,
  currentTime: number,
  duration: number,
  segments: WatchSegment[],
  state: 'playing' | 'paused' = 'playing'
): Promise<void> {
  const st = segments.map(s => s.st.toFixed(3)).join(',')
  const et = segments.map(s => s.et.toFixed(3)).join(',')

  await statsRequest('watchtime', {
    ns: 'yt',
    el: 'detailpage',
    cpn,
    docid: videoId,
    ver: 2,
    cmt: currentTime.toFixed(3),
    len: Math.floor(duration),
    st,
    et,
    state,
    c: 'TVHTML5',
    cver: TV_CLIENT_CONFIG.clientVersion,
    cplayer: 'UNIPLAYER',
    hl: 'en_US',
  })
}
