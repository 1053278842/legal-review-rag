import { knowledge } from '../stores/knowledge'
import { resetSession, session } from '../stores/session'
import type {
  ReviewDecision,
  ReviewFinding,
  RiskLevel,
  UploadedDocument,
} from '../types'
import { computeDocumentDiff } from '../utils/diff'
import { matchTemplate, runAiReview } from './rag'
import { buildReportPayload } from './report'

export interface ProcessStage {
  label: string
  detail: string
}

export interface ProcessCopy {
  eyebrow: string
  title: string
  subtitle: string
  stages: ProcessStage[]
}

export const PROCESS_COPY: Record<'matching' | 'reviewing' | 'summarizing', ProcessCopy> = {
  matching: {
    eyebrow: 'RAG · TEMPLATE MATCHING',
    title: '正在匹配合同模板',
    subtitle: '解析文书结构，识别文书类型，召回最相近的标准模板',
    stages: [
      { label: '解析文书结构与段落', detail: '识别标题、条款及段落层级' },
      { label: '识别文书类型', detail: '按类型索引进行内容特征分类' },
      { label: '召回候选模板', detail: '比对模板语义、关键词及条款结构' },
      { label: '对齐条款并生成差异', detail: '回填主体信息，生成逐段代码式 Diff' },
    ],
  },
  reviewing: {
    eyebrow: 'RAG · LEGAL REVIEW',
    title: 'AI 正在逐条审核',
    subtitle: '按段落检索法律法规与专家意见，形成可追溯的审核建议',
    stages: [
      { label: '切分文书段落', detail: '按原文结构定位风险承载条款' },
      { label: '匹配法律法规条文', detail: '按类型、关键词与争议焦点召回' },
      { label: '召回专家意见', detail: '关联同文书类型的审查经验与修改建议' },
      { label: '生成审核意见', detail: '汇总风险等级、依据与原文证据' },
    ],
  },
  summarizing: {
    eyebrow: 'RAG · FINAL OPINION',
    title: '正在凝练最终审核意见',
    subtitle: '汇总人工复核结论，评估风险等级，准备标准法律文书',
    stages: [
      { label: '汇总人工复核结论', detail: '仅将已采纳意见纳入重点修改事项' },
      { label: '评估风险等级与重点问题', detail: '按风险分布与问题类型凝练总体结论' },
      { label: '生成法律文书总结', detail: '组装审核结论、依据与复核记录' },
      { label: '准备 Word 出文', detail: '排版标准 A4 意见书并准备导出与打印' },
    ],
  },
}

let runToken = 0

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function advanceProcess(totalStages: number, token: number): Promise<boolean> {
  const pauses = [420, 520, 560, 460]
  for (let index = 0; index < totalStages; index += 1) {
    if (token !== runToken) return false
    session.processIndex = index
    await wait(pauses[index] ?? 420)
  }
  return token === runToken
}

export function cancelWorkflow(): void {
  runToken += 1
}

export function resetWorkspace(): void {
  cancelWorkflow()
  resetSession()
}

/** 上传 / 示例文书后启动：模板召回 → 主体回填 → 段落 Diff。 */
export async function startDocumentMatch(document: UploadedDocument): Promise<void> {
  const token = ++runToken
  session.step = 0
  session.phase = 'matching'
  session.document = document
  session.templateMatch = null
  session.diffRows = []
  session.findings = []
  session.report = null
  session.processIndex = 0

  if (!(await advanceProcess(PROCESS_COPY.matching.stages.length, token))) return
  if (!knowledge.templates.length) {
    session.document = null
    session.phase = 'idle'
    throw new Error('文书模板库为空，请先到“文书模板库”录入模板后再上传。')
  }

  const match = matchTemplate(document, knowledge.templates, knowledge.types)
  if (!match) {
    session.document = null
    session.phase = 'idle'
    throw new Error('未能匹配到合适模板，请检查模板库配置。')
  }
  if (token !== runToken) return

  session.templateMatch = match
  session.diffRows = computeDocumentDiff(match.filledBlocks, document.blocks)
  session.phase = 'ready'
  session.step = 0
}

/** 进入第二步：逐段召回法规 / 专家意见，产出待人工复核的意见列表。 */
export async function runReview(): Promise<void> {
  if (!session.document || !session.templateMatch) return
  const token = ++runToken
  session.step = 1
  session.phase = 'reviewing'
  session.findings = []
  session.report = null
  session.processIndex = 0

  if (!(await advanceProcess(PROCESS_COPY.reviewing.stages.length, token))) return
  session.findings = runAiReview(session.document, session.templateMatch, knowledge)
  session.phase = 'review'
  session.step = 1
}

function invalidateGeneratedReport(): void {
  if (session.report) {
    session.report = null
    if (session.phase === 'report') session.phase = 'review'
  }
}

export function setFindingDecision(id: string, decision: ReviewDecision): void {
  const finding = session.findings.find((item) => item.id === id)
  if (!finding) return
  finding.decision = decision
  invalidateGeneratedReport()
}

export function toggleFindingDecision(id: string, decision: Exclude<ReviewDecision, 'pending'>): void {
  const finding = session.findings.find((item) => item.id === id)
  if (!finding) return
  finding.decision = finding.decision === decision ? 'pending' : decision
  invalidateGeneratedReport()
}

export function updateFindingNote(id: string, note: string): void {
  const finding = session.findings.find((item) => item.id === id)
  if (!finding) return
  finding.humanNote = note
  invalidateGeneratedReport()
}

export function acceptAllPending(): void {
  for (const finding of session.findings) {
    if (finding.decision === 'pending') finding.decision = 'accepted'
  }
  invalidateGeneratedReport()
}

export function allFindingsDecided(findings: ReviewFinding[] = session.findings): boolean {
  return findings.every((finding) => finding.decision !== 'pending')
}

export interface ManualFindingInput {
  blockId: string
  title: string
  riskLevel: RiskLevel
  issueType: string
  analysis: string
  suggestion: string
}

export function addManualFinding(input: ManualFindingInput): ReviewFinding | null {
  if (!session.document) return null
  const block = session.document.blocks.find((item) => item.id === input.blockId)
  if (!block) return null
  const finding: ReviewFinding = {
    id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    blockId: block.id,
    ruleId: 'manual',
    title: input.title.trim(),
    riskLevel: input.riskLevel,
    issueType: input.issueType.trim() || '人工复核',
    analysis: input.analysis.trim(),
    suggestion: input.suggestion.trim(),
    evidence: block.text.length > 72 ? `${block.text.slice(0, 72)}…` : block.text,
    lawIds: [],
    opinionIds: [],
    decision: 'pending',
    humanNote: '',
  }
  session.findings.push(finding)
  invalidateGeneratedReport()
  return finding
}

export function removeManualFinding(id: string): void {
  const index = session.findings.findIndex((item) => item.id === id && item.ruleId === 'manual')
  if (index >= 0) session.findings.splice(index, 1)
  invalidateGeneratedReport()
}

/** 进入第三步：仅当所有意见均已复核，生成可导出 / 打印的最终报告快照。 */
export async function runSummary(): Promise<void> {
  if (!session.document || !session.templateMatch) return
  if (!allFindingsDecided()) {
    throw new Error('仍有待复核的审核意见，请完成全部人工复核后再生成总结。')
  }
  const token = ++runToken
  session.step = 2
  session.phase = 'summarizing'
  session.report = null
  session.processIndex = 0

  if (!(await advanceProcess(PROCESS_COPY.summarizing.stages.length, token))) return
  if (!session.document || !session.templateMatch) return
  session.report = buildReportPayload(
    session.document,
    session.templateMatch.template,
    session.findings,
    knowledge,
  )
  session.phase = 'report'
  session.step = 2
}
