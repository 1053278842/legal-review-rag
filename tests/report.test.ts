import { describe, expect, it } from 'vitest'
import { buildSeedState } from '../src/data/seed'
import { buildSampleDocument } from '../src/data/sample'
import {
  buildReportDocx,
  buildReportPayload,
  reportFileName,
} from '../src/services/report'
import { matchTemplate, runAiReview } from '../src/services/rag'
import type { ReviewFinding } from '../src/types'

function prepareFindings(): {
  state: ReturnType<typeof buildSeedState>
  document: ReturnType<typeof buildSampleDocument>
  template: NonNullable<ReturnType<typeof matchTemplate>>['template']
  findings: ReviewFinding[]
} {
  const state = buildSeedState()
  const document = buildSampleDocument()
  const match = matchTemplate(document, state.templates, state.types)
  if (!match) throw new Error('match missing')
  return {
    state,
    document,
    template: match.template,
    findings: runAiReview(document, match, state),
  }
}

describe('审核总结与 Word 出文', () => {
  it('仅采纳的意见进入重点问题，风险分布和结论正确', () => {
    const { state, document, template, findings } = prepareFindings()
    for (const finding of findings) {
      finding.decision = finding.riskLevel === 'low' ? 'rejected' : 'accepted'
    }
    const report = buildReportPayload(document, template, findings, state)

    expect(report.totalFindings).toBe(12)
    expect(report.acceptedCount).toBe(10)
    expect(report.rejectedCount).toBe(2)
    expect(report.counts).toEqual({ high: 6, medium: 4, low: 0 })
    expect(report.conclusionLevel).toBe('high')
    expect(report.conclusion).toContain('较高法律风险')
    expect(report.findings).toHaveLength(10)
    expect(report.findings.every((finding) => finding.riskLevel !== 'low')).toBe(true)
    expect(report.reviewRows).toHaveLength(12)
    expect(report.findings[0].laws.length).toBeGreaterThan(0)
    expect(report.findings[0].opinions.length).toBeGreaterThan(0)
    expect(report.reportNo).toMatch(/^ZYFL-\d{8}-\d{3}$/)
  })

  it('全部驳回时给出无采纳风险项的中性结论', () => {
    const { state, document, template, findings } = prepareFindings()
    for (const finding of findings) finding.decision = 'rejected'
    const report = buildReportPayload(document, template, findings, state)
    expect(report.acceptedCount).toBe(0)
    expect(report.rejectedCount).toBe(12)
    expect(report.conclusionLevel).toBe('none')
    expect(report.findings).toEqual([])
    expect(report.conclusion).toContain('未予采纳')
  })

  it('人工批注与受访意见随报告固化', () => {
    const { state, document, template, findings } = prepareFindings()
    for (const finding of findings) finding.decision = 'accepted'
    findings[0].humanNote = '需同时提供等额预付款保函。'
    const report = buildReportPayload(document, template, findings, state)
    expect(report.findings[0].humanNote).toBe('需同时提供等额预付款保函。')
    expect(report.findings[0].opinions[0].summary).toBe(findings[0].analysis)
    expect(report.findings.every((finding) => finding.laws.length > 0)).toBe(true)
  })

  it('浏览器内生成非空的 Office Open XML 文档', async () => {
    const { state, document, template, findings } = prepareFindings()
    for (const finding of findings) finding.decision = 'accepted'
    const report = buildReportPayload(document, template, findings, state)
    const blob = await buildReportDocx(report)
    expect(blob.size).toBeGreaterThan(15000)
    expect(blob.type).toContain('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    expect(reportFileName(report)).toMatch(/^办公设备采购合同（待审）_审核意见书_\d{8}\.docx$/)
  })
})
