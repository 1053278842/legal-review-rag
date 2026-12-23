import type {
  LegalCategory,
  LegalStatus,
  ReviewDecision,
  RiskLevel,
} from '../types'

export const RISK_LABEL: Record<RiskLevel, string> = {
  high: '高风险',
  medium: '中风险',
  low: '低风险',
}

export const RISK_ORDER: RiskLevel[] = ['high', 'medium', 'low']

export const DECISION_LABEL: Record<ReviewDecision, string> = {
  pending: '待复核',
  accepted: '已采纳',
  rejected: '不采纳',
}

export const LEGAL_STATUS_LABEL: Record<LegalStatus, string> = {
  effective: '现行有效',
  amended: '已修订',
  repealed: '已废止',
}

export const LEGAL_CATEGORIES: LegalCategory[] = [
  '法律',
  '行政法规',
  '部门规章',
  '司法解释',
  '行业规范',
]

export const SESSION_STEPS = [
  {
    title: '模板比对',
    description: '上传文书 · 匹配模板 · 识别差异',
  },
  {
    title: 'AI 审核',
    description: '逐段检索 · 法规与专家意见 · 人工复核',
  },
  {
    title: '总结出文',
    description: '凝练结论 · 生成意见书 · 导出与打印',
  },
]
