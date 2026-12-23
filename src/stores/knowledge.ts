import { reactive } from 'vue'
import { buildSeedState } from '../data/seed'
import type {
  DocumentType,
  ExpertOpinion,
  ExpertOpinionInput,
  KnowledgeState,
  LegalArticle,
  LegalArticleInput,
  TemplateInput,
  DocumentTemplate,
} from '../types'

export const KNOWLEDGE_STORAGE_KEY = 'zhongyin-legal-knowledge-v1'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function looksLikeKnowledge(value: unknown): value is KnowledgeState {
  if (!value || typeof value !== 'object') return false
  const state = value as Partial<KnowledgeState>
  return (
    state.version === 1 &&
    Array.isArray(state.types) &&
    Array.isArray(state.laws) &&
    Array.isArray(state.opinions) &&
    Array.isArray(state.templates)
  )
}

function loadKnowledge(): KnowledgeState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(KNOWLEDGE_STORAGE_KEY)
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (looksLikeKnowledge(parsed)) return parsed
      }
    }
  } catch {
    // 本地数据损坏或浏览器禁用存储时，回退到可用的演示种子。
  }
  return buildSeedState()
}

export const knowledge = reactive<KnowledgeState>(loadKnowledge())

function persist(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KNOWLEDGE_STORAGE_KEY, JSON.stringify(knowledge))
    }
  } catch {
    // 存储不可用时仍保持当前会话内的内存状态，不打断用户操作。
  }
}

function createId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36)
  return `${prefix}-${random}`
}

function ensureTypeIndex(rawName: string): DocumentType {
  const name = rawName.trim()
  const existing = knowledge.types.find((item) => item.name === name)
  if (existing) return existing
  const created: DocumentType = {
    id: createId('dt'),
    name,
    description: '由文书模板录入自动建立的类型索引',
    keywords: [name.replace(/(合同|协议)$/, '') || name],
    origin: 'template',
    createdAt: new Date().toISOString(),
  }
  knowledge.types.push(created)
  return created
}

export function templatesForType(typeName: string): DocumentTemplate[] {
  return knowledge.templates.filter((item) => item.docType === typeName)
}

export function opinionsForType(typeName: string): ExpertOpinion[] {
  return knowledge.opinions.filter((item) => item.docType === typeName)
}

export function typeCounts(typeName: string): { templates: number; opinions: number } {
  return {
    templates: knowledge.templates.filter((item) => item.docType === typeName).length,
    opinions: knowledge.opinions.filter((item) => item.docType === typeName).length,
  }
}

/**
 * 保存模板时若录入了新文书类型，自动写入类型索引，供专家意见库等模块引用。
 */
export function upsertTemplate(input: TemplateInput): DocumentTemplate {
  const docType = input.docType.trim()
  if (!docType) throw new Error('文书类型不能为空')
  ensureTypeIndex(docType)

  const now = new Date().toISOString()
  const { id, ...rest } = input
  const saved: DocumentTemplate = {
    ...rest,
    id: id ?? createId('tpl'),
    docType,
    name: rest.name.trim(),
    description: rest.description.trim(),
    tags: rest.tags.map((tag) => tag.trim()).filter(Boolean),
    updatedAt: now,
  }
  const index = knowledge.templates.findIndex((item) => item.id === id)
  if (index >= 0) knowledge.templates.splice(index, 1, saved)
  else knowledge.templates.unshift(saved)
  persist()
  return saved
}

export function deleteTemplate(id: string): void {
  const index = knowledge.templates.findIndex((item) => item.id === id)
  if (index >= 0) knowledge.templates.splice(index, 1)
  persist()
}

export function upsertOpinion(input: ExpertOpinionInput): ExpertOpinion {
  const docType = input.docType.trim()
  if (!knowledge.types.some((item) => item.name === docType)) {
    throw new Error(`文书类型“${docType}”尚未建立索引，请先在文书模板库中录入该类型模板。`)
  }

  const now = new Date().toISOString()
  const { id, ...rest } = input
  const saved: ExpertOpinion = {
    ...rest,
    id: id ?? createId('op'),
    docType,
    title: rest.title.trim(),
    issueType: rest.issueType.trim(),
    summary: rest.summary.trim(),
    suggestion: rest.suggestion.trim(),
    basis: rest.basis.trim(),
    source: rest.source.trim(),
    tags: rest.tags.map((tag) => tag.trim()).filter(Boolean),
    updatedAt: now,
  }
  const index = knowledge.opinions.findIndex((item) => item.id === id)
  if (index >= 0) knowledge.opinions.splice(index, 1, saved)
  else knowledge.opinions.unshift(saved)
  persist()
  return saved
}

export function deleteOpinion(id: string): void {
  const index = knowledge.opinions.findIndex((item) => item.id === id)
  if (index >= 0) knowledge.opinions.splice(index, 1)
  persist()
}

export function upsertLaw(input: LegalArticleInput): LegalArticle {
  const now = new Date().toISOString()
  const { id, ...rest } = input
  const saved: LegalArticle = {
    ...rest,
    id: id ?? createId('law'),
    title: rest.title.trim(),
    articleNo: rest.articleNo.trim(),
    issuingAuthority: rest.issuingAuthority.trim(),
    content: rest.content.trim(),
    docTypes: [...new Set(rest.docTypes.map((item) => item.trim()).filter(Boolean))],
    keywords: [...new Set(rest.keywords.map((item) => item.trim()).filter(Boolean))],
    updatedAt: now,
  }
  const index = knowledge.laws.findIndex((item) => item.id === id)
  if (index >= 0) knowledge.laws.splice(index, 1, saved)
  else knowledge.laws.unshift(saved)
  persist()
  return saved
}

export function deleteLaw(id: string): void {
  const index = knowledge.laws.findIndex((item) => item.id === id)
  if (index >= 0) knowledge.laws.splice(index, 1)
  persist()
}

export function resetKnowledge(): void {
  Object.assign(knowledge, clone(buildSeedState()))
  persist()
}

export function findLaw(id: string): LegalArticle | undefined {
  return knowledge.laws.find((item) => item.id === id)
}

export function findOpinion(id: string): ExpertOpinion | undefined {
  return knowledge.opinions.find((item) => item.id === id)
}
