import { describe, expect, it } from 'vitest'
import { buildSeedState } from '../src/data/seed'
import { buildSampleDocument } from '../src/data/sample'
import { matchTemplate } from '../src/services/rag'
import {
  computeDocumentDiff,
  diffTextSegments,
  summarizeDiff,
} from '../src/utils/diff'

describe('代码式文书 Diff', () => {
  const state = buildSeedState()
  const sample = buildSampleDocument()
  const match = matchTemplate(sample, state.templates, state.types)
  if (!match) throw new Error('演示合同应能匹配到模板')
  // Diff 的基线为回填主体信息后的匹配模板，与界面实际处理一致。
  const baseline = match.filledBlocks
  const rows = computeDocumentDiff(baseline, sample.blocks)
  const summary = summarizeDiff(rows)

  it('演示合同与模板的差异统计准确', () => {
    expect(summary).toMatchObject({
      modified: 9,
      added: 1,
      removed: 2,
      equal: 21,
      total: 33,
      hasChanges: true,
    })
  })

  it('缺失、新增和修改行均被正确对齐', () => {
    const removed = rows.filter((row) => row.type === 'removed')
    const added = rows.filter((row) => row.type === 'added')
    const modified = rows.filter((row) => row.type === 'modified')

    expect(removed.map((row) => row.oldBlock?.text.slice(0, 3))).toEqual(['3.2', '8.2'])
    expect(added).toHaveLength(1)
    expect(added[0].newBlock?.text).toContain('6.3 乙方交付的货物配套软件')
    expect(modified.map((row) => row.newBlock?.text.slice(0, 3))).toEqual([
      '2.2',
      '3.1',
      '3.3',
      '4.1',
      '4.2',
      '5.1',
      '5.2',
      '6.1',
      '7.1',
    ])
  })

  it('行号连续且每个旧 / 新段落只出现一次', () => {
    const oldLines = rows.filter((row) => row.oldLine).map((row) => row.oldLine)
    const newLines = rows.filter((row) => row.newLine).map((row) => row.newLine)
    expect(oldLines).toEqual(Array.from({ length: baseline.length }, (_, index) => index + 1))
    expect(newLines).toEqual(Array.from({ length: sample.blocks.length }, (_, index) => index + 1))
  })

  it('行内差异可还原完整的旧文本与新文本', () => {
    const oldText = '甲方应在5个工作日内完成验收，逾期未提异议视为验收合格。'
    const newText = '甲方应在10个工作日内完成验收，逾期未提出书面异议的，视为验收合格。'
    const segments = diffTextSegments(oldText, newText)

    expect(segments.old.map((segment) => segment.text).join('')).toBe(oldText)
    expect(segments.new.map((segment) => segment.text).join('')).toBe(newText)
    expect(segments.old.some((segment) => segment.type === 'removed' && segment.text.includes('5'))).toBe(true)
    expect(segments.new.some((segment) => segment.type === 'added' && segment.text.includes('10'))).toBe(true)
  })
})
