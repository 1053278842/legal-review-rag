import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteOpinion,
  deleteTemplate,
  knowledge,
  resetKnowledge,
  typeCounts,
  upsertOpinion,
  upsertTemplate,
} from '../src/stores/knowledge'

describe('知识库与类型索引', () => {
  beforeEach(() => {
    localStorage.clear()
    resetKnowledge()
  })

  it('录入模板时自动建立新文书类型索引', () => {
    const before = knowledge.types.length
    const saved = upsertTemplate({
      name: '授权委托书（标准模板）',
      docType: '授权委托书',
      code: 'TPL-NEW-901',
      version: 'V1.0',
      description: '测试模板',
      tags: ['委托代理'],
      owner: '法律合规部',
      content: '# 授权委托书\n第一条 委托事项',
    })
    expect(saved.docType).toBe('授权委托书')
    expect(knowledge.types.length).toBe(before + 1)
    expect(knowledge.types.some((type) => type.name === '授权委托书')).toBe(true)
    expect(typeCounts('授权委托书')).toEqual({ templates: 1, opinions: 0 })
  })

  it('专家意见只能引用已有类型索引', () => {
    const payload = {
      title: '测试专家意见',
      docType: '未索引类型',
      issueType: '授权管理',
      riskLevel: 'high' as const,
      summary: '风险分析',
      suggestion: '修改建议',
      basis: '测试依据',
      tags: ['测试'],
      source: '测试来源',
    }
    expect(() => upsertOpinion(payload)).toThrow(/尚未建立索引/)
    upsertTemplate({
      name: '测试模板',
      docType: '未索引类型',
      code: 'TPL-NEW-902',
      version: 'V1.0',
      description: '自动索引',
      tags: [],
      owner: '法律合规部',
      content: '# 测试模板\n第一条 测试条款',
    })
    const opinion = upsertOpinion(payload)
    expect(opinion.docType).toBe('未索引类型')
    expect(typeCounts('未索引类型')).toEqual({ templates: 1, opinions: 1 })
  })

  it('编辑、删除与本地持久化保持有效', () => {
    const created = upsertTemplate({
      name: '临时模板',
      docType: '临时文书',
      code: 'TPL-NEW-903',
      version: 'V1.0',
      description: '临时模板',
      tags: [],
      owner: '法律合规部',
      content: '# 临时文书\n第一条 临时条款',
    })
    upsertTemplate({ ...created, name: '临时模板（修订）' })
    expect(knowledge.templates.find((item) => item.id === created.id)?.name).toBe('临时模板（修订）')
    const stored = JSON.parse(localStorage.getItem('zhongyin-legal-knowledge-v1') ?? '{}')
    expect(stored.templates.some((item: { name: string }) => item.name === '临时模板（修订）')).toBe(true)
    deleteTemplate(created.id)
    expect(knowledge.templates.some((item) => item.id === created.id)).toBe(false)
    const opinion = knowledge.opinions[0]
    deleteOpinion(opinion.id)
    expect(knowledge.opinions.some((item) => item.id === opinion.id)).toBe(false)
  })
})
