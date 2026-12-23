export function splitTokens(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(/[，,、；;\s]+/g)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
}

export function joinTokens(items: string[]): string {
  return items.join('、')
}
