import { describe, expect, it } from 'vitest'
import { buildSeedState } from '../src/data/seed'
import { buildSampleDocument } from '../src/data/sample'
import { matchTemplate, runAiReview } from '../src/services/rag'
import { parseTemplateContent } from '../src/utils/document'
import type { RiskLevel, UploadedDocument } from '../src/types'

const state = buildSeedState()
const sample = buildSampleDocument()
const match = matchTemplate(sample, state.templates, state.types)

describe('本地 RAG 匹配与审核', () => {
  it('演示合同召回正确的采购合同模板', () => {
    expect(match).not.toBeNull()
    expect(match?.template.id).toBe('tpl-procurement-v3')
    expect(match?.confidence).toBeGreaterThanOrEqual(90)
    expect(match?.signals).toContain('采购合同')
    expect(match?.signals).toContain('标题语义相近')
  })

  it('回填模板主体信息后，差异集中体现条款变化', () => {
    expect(sample.blocks[1].text).toBe('合同编号：HY-CG-2026-017')
    expect(match?.filledBlocks[1].text).toBe('合同编号：HY-CG-2026-017')
    expect(match?.filledBlocks[2].text).toBe('甲方（采购方）：华东城市建设发展有限公司')
    expect(match?.filledBlocks[3].text).toBe('乙方（供应商）：恒远办公科技有限公司')
  })

  it('演示合同的审核意见数量、风险分布和证据可追溯', () => {
    if (!match) throw new Error('match missing')
    const findings = runAiReview(sample, match, state)
    const counts: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 }
    for (const finding of findings) counts[finding.riskLevel] += 1

    expect(findings).toHaveLength(12)
    expect(counts).toEqual({ high: 6, medium: 4, low: 2 })
    expect(new Set(findings.map((finding) => finding.ruleId)).size).toBe(findings.length)
    expect(findings.every((finding) => finding.decision === 'pending')).toBe(true)

    for (const finding of findings) {
      const block = sample.blocks.find((item) => item.id === finding.blockId)
      expect(block, finding.title).toBeDefined()
      expect(block?.text).toContain(finding.evidence)
      expect(finding.lawIds.length).toBeGreaterThan(0)
      expect(finding.opinionIds.length).toBeGreaterThan(0)
      expect(finding.analysis.length).toBeGreaterThan(10)
      expect(finding.suggestion.length).toBeGreaterThan(10)
      for (const lawId of finding.lawIds) expect(state.laws.some((law) => law.id === lawId)).toBe(true)
      for (const opinionId of finding.opinionIds) {
        const opinion = state.opinions.find((item) => item.id === opinionId)
        expect(opinion?.docType).toBe('采购合同')
      }
    }

    expect(findings.map((finding) => finding.title)).toEqual(
      expect.arrayContaining([
        '预付款比例偏高且未与验收挂钩',
        '交付资料清单缺失',
        '逾期交付免责范围过宽',
        '验收期限过短且“逾期视为验收合格”',
        '逾期违约金过低且设有过低上限',
        '违约责任明显不对等',
        '争议解决被改为供应商所在地仲裁',
        '合同份数与持有约定缺失',
      ]),
    )
  })

  it('五种模板均可被自身内容正确召回', () => {
    for (const template of state.templates) {
      const document: UploadedDocument = {
        name: `${template.name}.txt`,
        size: template.content.length,
        format: 'txt',
        uploadedAt: new Date().toISOString(),
        blocks: parseTemplateContent(template.content, 'doc'),
      }
      const result = matchTemplate(document, state.templates, state.types)
      expect(result?.template.id, template.name).toBe(template.id)
    }
  })

  it('标准技术服务模板不触发采购合同规则，且零风险路径可正常工作', () => {
    const template = state.templates.find((item) => item.id === 'tpl-tech-service-v2')
    if (!template) throw new Error('template missing')
    const document: UploadedDocument = {
      name: '技术服务合同（标准模板）.txt',
      size: template.content.length,
      format: 'txt',
      uploadedAt: new Date().toISOString(),
      blocks: parseTemplateContent(template.content, 'doc'),
    }
    const result = matchTemplate(document, state.templates, state.types)
    if (!result) throw new Error('match missing')
    const findings = runAiReview(document, result, state)
    expect(findings).toHaveLength(0)
  })
})
