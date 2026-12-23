export type RiskLevel = 'high' | 'medium' | 'low'

export type ReviewDecision = 'pending' | 'accepted' | 'rejected'

export type DocumentFormat = 'docx' | 'txt' | 'md' | 'html' | 'sample'

export type ParagraphKind =
  | 'title'
  | 'heading'
  | 'paragraph'
  | 'table'
  | 'signature'

export interface DocumentType {
  id: string
  name: string
  description: string
  keywords: string[]
  origin: 'builtin' | 'template'
  createdAt: string
}

export interface ParagraphBlock {
  id: string
  html: string
  text: string
  kind: ParagraphKind
}

export type LegalCategory =
  | '法律'
  | '行政法规'
  | '部门规章'
  | '司法解释'
  | '行业规范'

export type LegalStatus = 'effective' | 'amended' | 'repealed'

export interface LegalArticle {
  id: string
  title: string
  articleNo: string
  issuingAuthority: string
  effectiveDate: string
  category: LegalCategory
  status: LegalStatus
  content: string
  docTypes: string[]
  keywords: string[]
  updatedAt: string
}

export interface ExpertOpinion {
  id: string
  title: string
  docType: string
  issueType: string
  riskLevel: RiskLevel
  summary: string
  suggestion: string
  basis: string
  tags: string[]
  source: string
  updatedAt: string
}

export interface DocumentTemplate {
  id: string
  code: string
  name: string
  docType: string
  version: string
  description: string
  tags: string[]
  owner: string
  updatedAt: string
  content: string
}

export type TemplateInput = Omit<DocumentTemplate, 'id' | 'updatedAt'> & {
  id?: string
}

export type LegalArticleInput = Omit<LegalArticle, 'id' | 'updatedAt'> & {
  id?: string
}

export type ExpertOpinionInput = Omit<ExpertOpinion, 'id' | 'updatedAt'> & {
  id?: string
}

export interface KnowledgeState {
  version: number
  types: DocumentType[]
  laws: LegalArticle[]
  opinions: ExpertOpinion[]
  templates: DocumentTemplate[]
}

export interface UploadedDocument {
  name: string
  size: number
  format: DocumentFormat
  uploadedAt: string
  blocks: ParagraphBlock[]
}

export interface TemplateCandidate {
  templateId: string
  name: string
  score: number
}

export interface TemplateMatchResult {
  template: DocumentTemplate
  filledBlocks: ParagraphBlock[]
  confidence: number
  signals: string[]
  candidates: TemplateCandidate[]
}

export type DiffRowType = 'equal' | 'modified' | 'added' | 'removed'

export interface DiffRow {
  id: string
  type: DiffRowType
  oldBlock?: ParagraphBlock
  newBlock?: ParagraphBlock
  oldLine?: number
  newLine?: number
}

export interface DiffSummary {
  total: number
  equal: number
  modified: number
  added: number
  removed: number
  hasChanges: boolean
}

export interface TextSegment {
  type: 'equal' | 'added' | 'removed'
  text: string
}

export interface ReviewFinding {
  id: string
  blockId: string
  ruleId: string
  title: string
  riskLevel: RiskLevel
  issueType: string
  analysis: string
  suggestion: string
  evidence: string
  lawIds: string[]
  opinionIds: string[]
  decision: ReviewDecision
  humanNote: string
}

export interface CitedLaw {
  id: string
  title: string
  articleNo: string
  content: string
}

export interface CitedOpinion {
  id: string
  title: string
  summary: string
  suggestion: string
  basis: string
}

export interface ReportFinding {
  id: string
  ordinal: number
  title: string
  riskLevel: RiskLevel
  issueType: string
  analysis: string
  suggestion: string
  evidence: string
  humanNote: string
  paragraphLabel: string
  laws: CitedLaw[]
  opinions: CitedOpinion[]
}

export interface ReportReviewRow {
  ordinal: number
  title: string
  riskLevel: RiskLevel
  issueType: string
  decision: ReviewDecision
}

export interface ReportPayload {
  id: string
  reportNo: string
  generatedAt: string
  reviewer: string
  documentName: string
  documentType: string
  templateName: string
  templateVersion: string
  conclusionLevel: 'high' | 'medium' | 'low' | 'none'
  conclusion: string
  topIssues: string[]
  counts: Record<RiskLevel, number>
  totalFindings: number
  acceptedCount: number
  rejectedCount: number
  findings: ReportFinding[]
  reviewRows: ReportReviewRow[]
}

export type SessionPhase =
  | 'idle'
  | 'matching'
  | 'ready'
  | 'reviewing'
  | 'review'
  | 'summarizing'
  | 'report'

export interface ReviewSessionState {
  step: number
  phase: SessionPhase
  document: UploadedDocument | null
  templateMatch: TemplateMatchResult | null
  diffRows: DiffRow[]
  findings: ReviewFinding[]
  report: ReportPayload | null
  processIndex: number
}
