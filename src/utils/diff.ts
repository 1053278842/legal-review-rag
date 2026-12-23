import type {
  DiffRow,
  DiffSummary,
  ParagraphBlock,
  TextSegment,
} from '../types'
import { normalizeForCompare, normalizeInline } from './document'

const MAX_DP_CELLS_FOR_INLINE_DIFF = 1_500_000

function mergeSegments(segments: TextSegment[]): TextSegment[] {
  const merged: TextSegment[] = []
  for (const segment of segments) {
    if (!segment.text) continue
    const previous = merged[merged.length - 1]
    if (previous && previous.type === segment.type) previous.text += segment.text
    else merged.push({ ...segment })
  }
  return merged
}

export function tokenizeForInlineDiff(text: string): string[] {
  return text.match(/[\u3400-\u9fff]|[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*%?|\s+|[^\s]/gu) ?? []
}

function lcsOperations(a: string[], b: string[]): Array<{ type: TextSegment['type']; token: string }> {
  const n = a.length
  const m = b.length
  const widths = new Uint32Array((n + 1) * (m + 1))
  const at = (i: number, j: number) => i * (m + 1) + j

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      widths[at(i, j)] =
        a[i] === b[j]
          ? widths[at(i + 1, j + 1)] + 1
          : Math.max(widths[at(i + 1, j)], widths[at(i, j + 1)])
    }
  }

  const operations: Array<{ type: TextSegment['type']; token: string }> = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      operations.push({ type: 'equal', token: a[i] })
      i += 1
      j += 1
    } else if (widths[at(i + 1, j)] >= widths[at(i, j + 1)]) {
      operations.push({ type: 'removed', token: a[i] })
      i += 1
    } else {
      operations.push({ type: 'added', token: b[j] })
      j += 1
    }
  }
  while (i < n) operations.push({ type: 'removed', token: a[i++] })
  while (j < m) operations.push({ type: 'added', token: b[j++] })
  return operations
}

/** 字符 / 词级 LCS，用于“修改”行的行内增删高亮。 */
export function diffTextSegments(
  oldText: string,
  newText: string,
): { old: TextSegment[]; new: TextSegment[] } {
  if (oldText === newText) {
    return { old: [{ type: 'equal', text: oldText }], new: [{ type: 'equal', text: newText }] }
  }

  const a = tokenizeForInlineDiff(oldText)
  const b = tokenizeForInlineDiff(newText)
  if (a.length * b.length > MAX_DP_CELLS_FOR_INLINE_DIFF) {
    return {
      old: [{ type: 'removed', text: oldText }],
      new: [{ type: 'added', text: newText }],
    }
  }

  const operations = lcsOperations(a, b)
  const oldSegments: TextSegment[] = []
  const newSegments: TextSegment[] = []

  for (const operation of operations) {
    if (operation.type === 'equal') {
      oldSegments.push({ type: 'equal', text: operation.token })
      newSegments.push({ type: 'equal', text: operation.token })
    } else if (operation.type === 'removed') {
      oldSegments.push({ type: 'removed', text: operation.token })
    } else {
      newSegments.push({ type: 'added', text: operation.token })
    }
  }

  return { old: mergeSegments(oldSegments), new: mergeSegments(newSegments) }
}

export function textSimilarity(rawA: string, rawB: string): number {
  const a = normalizeForCompare(rawA)
  const b = normalizeForCompare(rawB)
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0

  const counts = new Map<string, number>()
  for (let i = 0; i < a.length - 1; i += 1) {
    const gram = a.slice(i, i + 2)
    counts.set(gram, (counts.get(gram) ?? 0) + 1)
  }
  let overlap = 0
  for (let i = 0; i < b.length - 1; i += 1) {
    const gram = b.slice(i, i + 2)
    const count = counts.get(gram) ?? 0
    if (count > 0) {
      overlap += 1
      counts.set(gram, count - 1)
    }
  }
  return (2 * overlap) / (a.length - 1 + b.length - 1)
}

interface AlignmentOp {
  type: 'equal' | 'modified' | 'removed' | 'added'
  oldIndex?: number
  newIndex?: number
}

function alignBlocks(oldBlocks: ParagraphBlock[], newBlocks: ParagraphBlock[]): AlignmentOp[] {
  const n = oldBlocks.length
  const m = newBlocks.length
  const oldNorm = oldBlocks.map((block) => normalizeInline(block.text))
  const newNorm = newBlocks.map((block) => normalizeInline(block.text))
  const dp: Float64Array[] = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (oldNorm[i] === newNorm[j]) {
        dp[i][j] = dp[i + 1][j + 1]
      } else {
        const replaceCost = 1.12 - textSimilarity(oldNorm[i], newNorm[j])
        dp[i][j] = Math.min(
          replaceCost + dp[i + 1][j + 1],
          1 + dp[i + 1][j],
          1 + dp[i][j + 1],
        )
      }
    }
  }
  for (let i = n - 1; i >= 0; i -= 1) dp[i][m] = n - i
  for (let j = m - 1; j >= 0; j -= 1) dp[n][j] = m - j

  const operations: AlignmentOp[] = []
  let i = 0
  let j = 0
  const EPSILON = 1e-9

  while (i < n && j < m) {
    if (oldNorm[i] === newNorm[j]) {
      operations.push({ type: 'equal', oldIndex: i, newIndex: j })
      i += 1
      j += 1
      continue
    }
    const replaceCost = 1.12 - textSimilarity(oldNorm[i], newNorm[j])
    if (Math.abs(dp[i][j] - (replaceCost + dp[i + 1][j + 1])) < EPSILON) {
      operations.push({ type: 'modified', oldIndex: i, newIndex: j })
      i += 1
      j += 1
    } else if (Math.abs(dp[i][j] - (1 + dp[i + 1][j])) < EPSILON) {
      operations.push({ type: 'removed', oldIndex: i })
      i += 1
    } else {
      operations.push({ type: 'added', newIndex: j })
      j += 1
    }
  }
  while (i < n) operations.push({ type: 'removed', oldIndex: i++ })
  while (j < m) operations.push({ type: 'added', newIndex: j++ })
  return operations
}

/**
 * 段落级对齐 + 相似度替换：比简单行号对照更能容纳一处缺失引起的全文错位。
 * 输出按阅读顺序排列，便于双栏或统一视图渲染。
 */
export function computeDocumentDiff(
  oldBlocks: ParagraphBlock[],
  newBlocks: ParagraphBlock[],
): DiffRow[] {
  return alignBlocks(oldBlocks, newBlocks).map((operation, index) => {
    const oldBlock = operation.oldIndex !== undefined ? oldBlocks[operation.oldIndex] : undefined
    const newBlock = operation.newIndex !== undefined ? newBlocks[operation.newIndex] : undefined
    return {
      id: `diff-${index}`,
      type: operation.type,
      oldBlock,
      newBlock,
      oldLine: operation.oldIndex !== undefined ? operation.oldIndex + 1 : undefined,
      newLine: operation.newIndex !== undefined ? operation.newIndex + 1 : undefined,
    }
  })
}

export function summarizeDiff(rows: DiffRow[]): DiffSummary {
  const summary: DiffSummary = {
    total: rows.length,
    equal: 0,
    modified: 0,
    added: 0,
    removed: 0,
    hasChanges: false,
  }
  for (const row of rows) summary[row.type] += 1
  summary.hasChanges = summary.modified + summary.added + summary.removed > 0
  return summary
}
