const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function partsMap(input: string | number | Date) {
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return null
  const map: Record<string, string> = {}
  for (const part of dateTimeFormatter.formatToParts(date)) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  return map
}

export function formatDate(input: string | number | Date): string {
  const parts = partsMap(input)
  if (!parts) return '—'
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function formatDateTime(input: string | number | Date): string {
  const parts = partsMap(input)
  if (!parts) return '—'
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function formatLongDate(input: string | number | Date): string {
  const parts = partsMap(input)
  if (!parts) return '—'
  return `${parts.year}年${Number(parts.month)}月${Number(parts.day)}日`
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function truncate(text: string, max = 84): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

export function dateStamp(input: string | number | Date = new Date()): string {
  return formatDate(input).replaceAll('-', '')
}

export function reportDateLabel(input: string | number | Date): string {
  const parts = partsMap(input)
  if (!parts) return '—'
  return `${parts.year}年${Number(parts.month)}月${Number(parts.day)}日`
}
