import type {
  DocumentTemplate,
  DocumentType,
  KnowledgeState,
  ParagraphBlock,
  ReviewFinding,
  RiskLevel,
  TemplateMatchResult,
  UploadedDocument,
} from '../types'
import { normalizeInline, parseTemplateContent } from '../utils/document'
import { textSimilarity } from '../utils/diff'

interface RuleContext {
  docType: string
  allText: string
}

interface ReviewRule {
  id: string
  title: string
  issueType: string
  riskLevel: RiskLevel
  docTypes?: string[]
  once?: boolean
  test: (text: string, context: RuleContext) => boolean
  evidencePattern: RegExp
  fallbackAnalysis: string
  fallbackSuggestion: string
  lawIds: string[]
  opinionIds: string[]
}

function pickClause(text: string, pattern: RegExp): string {
  const normalized = normalizeInline(text)
  const match = pattern.exec(normalized)
  if (!match || match.index === undefined) return normalized.slice(0, 90)
  const delimiterIndexes = ['。', '；', '\n'].map((delimiter) =>
    normalized.lastIndexOf(delimiter, match.index - 1),
  )
  const start = Math.max(-1, ...delimiterIndexes) + 1
  const ends = ['。', '；', '\n']
    .map((delimiter) => normalized.indexOf(delimiter, match.index + match[0].length - 1))
    .filter((index) => index >= 0)
  const end = ends.length ? Math.min(...ends) : normalized.length
  return normalized.slice(start, end).trim()
}

function warrantyMonths(text: string): number | null {
  const clause = pickClause(text, /质保/)
  const arabic = clause.match(/(\d{1,2})\s*个?月[^。；]{0,14}质保|质保[^。；]{0,16}?(\d{1,2})\s*个?月/)
  if (arabic) return Number(arabic[1] ?? arabic[2])
  if (/(一年|1年)[^。；]{0,12}质保|质保[^。；]{0,12}(一年|1年)/.test(clause)) return 12
  if (/(半年|六个月|6个月)/.test(clause)) return 6
  return null
}

/** 本地可解释的审核规则；每条规则与示例法规条文、专家意见条目相连可追溯。 */
export const REVIEW_RULES: ReviewRule[] = [
  {
    id: 'prepay-ratio-high',
    title: '预付款比例偏高且未与验收挂钩',
    issueType: '价款支付',
    riskLevel: 'high',
    docTypes: ['采购合同'],
    test: (text) => {
      if (!/预付/.test(text)) return false
      const clause = pickClause(text, /预付/)
      const ratios = [...clause.matchAll(/(\d{1,3})%/g)].map((match) => Number(match[1]))
      return ratios.some((ratio) => ratio >= 40)
    },
    evidencePattern: /预付/,
    fallbackAnalysis:
      '合同将大部分价款提前支付，且未与到货验收、履约担保挂钩，采购方面临资金占用及供应商履约不能风险。',
    fallbackSuggestion:
      '预付比例建议不超过30%；确需提高的，应要求提供等额预付款保函，并将剩余款项与到货验收、质保期满等节点挂钩。',
    lawIds: ['law-509', 'law-577', 'law-584'],
    opinionIds: ['op-001'],
  },
  {
    id: 'delivery-exemption-broad',
    title: '逾期交付免责范围过宽',
    issueType: '交付验收',
    riskLevel: 'high',
    docTypes: ['采购合同'],
    test: (text) =>
      /不视为[^。；]{0,8}违约|不承担[^。；]{0,12}违约责任/.test(text) &&
      /物流|供货|任何原因|任何情形/.test(text),
    evidencePattern: /不视为|不承担[^。；]{0,8}违约责任/,
    fallbackAnalysis:
      '将物流、厂商供货等供应商可以控制或应当预见的原因一概排除在违约之外，交付期限将失去约束力。',
    fallbackSuggestion:
      '仅保留不可抗力等法定免责情形，并要求供应商及时通知、提供证明及采取减损措施。',
    lawIds: ['law-509', 'law-577', 'law-496'],
    opinionIds: ['op-002'],
  },
  {
    id: 'delivery-documents-missing',
    title: '交付资料清单缺失',
    issueType: '交付验收',
    riskLevel: 'medium',
    docTypes: ['采购合同'],
    once: true,
    test: (text, context) =>
      /(?:应于|应在|应自)[^。；]{0,48}(?:交付|送达|交货|到货)/.test(text) &&
      /(货物|设备|标的物)/.test(text) &&
      !/合格证|保修凭证|操作手册|技术资料|随附单证|产品合格证/.test(context.allText),
    evidencePattern: /送达|交付|到货/,
    fallbackAnalysis:
      '文书未约定装箱单、产品合格证、保修凭证、操作手册等随附资料，可能影响验收、使用、维保及权利主张。',
    fallbackSuggestion:
      '恢复完整交付清单并明确随货交付；未提供完整资料的，采购方有权拒绝验收并顺延付款。',
    lawIds: ['law-599', 'law-509'],
    opinionIds: ['op-012'],
  },
  {
    id: 'acceptance-deemed-passed',
    title: '验收期限过短且“逾期视为验收合格”',
    issueType: '交付验收',
    riskLevel: 'high',
    docTypes: ['采购合同'],
    test: (text) => /视为[^。；]{0,6}验收[^。；]{0,4}合格|逾期未[^。；]{0,10}异议[^。；]{0,10}视为/.test(text),
    evidencePattern: /视为[^。；]{0,6}验收[^。；]{0,4}合格|逾期未[^。；]{0,10}异议/,
    fallbackAnalysis:
      '设备采购需要安装、试运行和性能验证，过短的验收期叠加“逾期未异议即视为验收合格”，可能使采购方丧失质量抗辩权。',
    fallbackSuggestion:
      '将验收期调整为不少于15个工作日，明确验收标准与整改复验流程，删除或严格限缩“视为验收合格”的适用。',
    lawIds: ['law-621', 'law-509', 'law-496'],
    opinionIds: ['op-003'],
  },
  {
    id: 'warranty-period-short',
    title: '质保期被缩短并限缩保障范围',
    issueType: '质量保证',
    riskLevel: 'medium',
    docTypes: ['采购合同'],
    test: (text) => {
      if (!/质保/.test(text)) return false
      const months = warrantyMonths(text)
      return months !== null && months < 24
    },
    evidencePattern: /质保/,
    fallbackAnalysis:
      '质保期短于24个月并与主机硬件、耗材及配套软件切割，可能无法覆盖设备的主要质量风险。',
    fallbackSuggestion:
      '恢复不少于24至36个月的整机质保，明确质保范围、起算点及更换件、配套软件的质保安排。',
    lawIds: ['law-509', 'law-577'],
    opinionIds: ['op-004'],
  },
  {
    id: 'after-sales-response-weak',
    title: '售后服务响应时限被弱化',
    issueType: '质量保证',
    riskLevel: 'medium',
    docTypes: ['采购合同'],
    test: (text) => {
      if (!/响应/.test(text)) return false
      const response = text.match(/(\d{1,3})\s*小时内响应/)
      return (response ? Number(response[1]) >= 24 : false) || /另行协商|另行确定/.test(text)
    },
    evidencePattern: /响应/,
    fallbackAnalysis:
      '响应时间明显延长且维修期限另行协商，售后标准缺乏可执行性，设备故障时难以有效约束供应商。',
    fallbackSuggestion:
      '明确2小时响应、24小时到场、48小时修复或更换；逾期未修复的，采购方可委托第三方维修并由供应商承担费用。',
    lawIds: ['law-509', 'law-577'],
    opinionIds: ['op-005'],
  },
  {
    id: 'liquidated-damages-cap-low',
    title: '逾期违约金过低且设有过低上限',
    issueType: '违约责任',
    riskLevel: 'high',
    docTypes: ['采购合同'],
    test: (text) =>
      /逾期/.test(text) &&
      /违约金总额[^。；]{0,12}(不超过|上限)|违约金[^。；]{0,16}上限|日[^。；]{0,8}0\.0[0-5]%/.test(text),
    evidencePattern: /违约金总额|0\.0[0-5]%|违约金/,
    fallbackAnalysis:
      '日违约金比例与总额上限均明显偏低，难以形成履约约束，供应商可能选择承担较低违约成本而迟延交付。',
    fallbackSuggestion:
      '日违约金可设为合同总价的0.3%至0.5%，取消过低上限，并保留逾期超过15日的解除权及损失赔偿请求权。',
    lawIds: ['law-577', 'law-584', 'law-585'],
    opinionIds: ['op-006'],
  },
  {
    id: 'liability-imbalance',
    title: '违约责任明显不对等',
    issueType: '违约责任',
    riskLevel: 'high',
    docTypes: ['采购合同'],
    test: (text) =>
      /甲方逾期付款/.test(text) &&
      !/逾期付款金额/.test(text) &&
      (/合同总价的[1-9]\d*(?:\.\d+)?%/.test(text) || /停止供货|停止履行|立即解除/.test(text)),
    evidencePattern: /甲方逾期付款/,
    fallbackAnalysis:
      '采购方逾期付款按合同总价1%/日计罚且5日即可停供解除，而供应商逾期交付仅按0.01%/日计罚，权利义务明显失衡；过高违约金也可能被司法调整。',
    fallbackSuggestion:
      '双方逾期违约金均应以逾期金额或对应价款为基数，设置合理费率与上限；停供、解除应以书面催告和合理宽限期为前提。',
    lawIds: ['law-497', 'law-585', 'law-563', 'law-577'],
    opinionIds: ['op-007'],
  },
  {
    id: 'confidentiality-limited',
    title: '保密信息范围与保密期限被不当限缩',
    issueType: '保密与知识产权',
    riskLevel: 'medium',
    docTypes: ['采购合同'],
    test: (text) =>
      /保密/.test(text) &&
      (/(仅对|只对)[^。；]{0,24}标注/.test(text) ||
        /(保密期限|保密义务)[^。；]{0,24}(六个月|6个月|三个月|3个月|一年)/.test(text)),
    evidencePattern: /保密义务|保密期限/,
    fallbackAnalysis:
      '仅保护书面标注“机密”的信息且保密期限过短，可能遗漏履约中知悉的经营信息并弱化后合同义务。',
    fallbackSuggestion:
      '将保密信息扩展至因签约、履约知悉的全部非公开信息，保密期限建议为合同终止后3至5年；构成商业秘密的持续至公开之日。',
    lawIds: ['law-509', 'law-501'],
    opinionIds: ['op-008'],
  },
  {
    id: 'software-license-risk',
    title: '配套软件许可续费风险转由采购方承担',
    issueType: '知识产权',
    riskLevel: 'low',
    docTypes: ['采购合同'],
    test: (text) =>
      /软件许可|配套软件|原厂许可/.test(text) &&
      /续费|到期|风险由甲方|风险[^。；]{0,10}甲方自行承担/.test(text),
    evidencePattern: /软件许可|配套软件|原厂许可/,
    fallbackAnalysis:
      '软件许可期限、续费费用及到期后的使用安排未明确，可能导致设备在许可到期后无法正常使用。',
    fallbackSuggestion:
      '明确软件许可为永久、不可撤销且已含在合同价款内；如为订阅制，应披露期限、续费价格上限及到期后的替代方案。',
    lawIds: ['law-509', 'law-599'],
    opinionIds: ['op-009'],
  },
  {
    id: 'arbitration-supplier-seat',
    title: '争议解决被改为供应商所在地仲裁',
    issueType: '争议解决',
    riskLevel: 'high',
    docTypes: ['采购合同'],
    test: (text) =>
      /仲裁委员会|仲裁委/.test(text) &&
      /乙方所在地|供应商所在地|对方所在地/.test(text) &&
      !/甲方所在地/.test(text),
    evidencePattern: /仲裁委员会|仲裁委/,
    fallbackAnalysis:
      '仲裁实行一裁终局且成本通常高于诉讼；约定供应商所在地机构，可能显著增加采购方的维权成本与不确定性。',
    fallbackSuggestion:
      '优先约定采购方所在地有管辖权的人民法院；如选择仲裁，应明确唯一的仲裁委员会名称、仲裁地和仲裁规则，并评估一裁终局风险。',
    lawIds: ['law-470', 'law-496', 'law-497'],
    opinionIds: ['op-010'],
  },
  {
    id: 'copies-clause-missing',
    title: '合同份数与持有约定缺失',
    issueType: '合同管理',
    riskLevel: 'low',
    docTypes: ['采购合同'],
    test: (text, context) =>
      /(签字|盖章)[^。；]{0,36}生效/.test(text) &&
      !/一式|份数|各执|同等法律效力/.test(context.allText),
    evidencePattern: /生效/,
    fallbackAnalysis: '未约定合同份数或双方持有情况，不利于合同归档、履约管理及争议举证。',
    fallbackSuggestion:
      '明确合同份数、各方持有份数及具有同等法律效力，并确保签署页、附件和骑缝章的完整性。',
    lawIds: ['law-470'],
    opinionIds: ['op-011'],
  },
  {
    id: 'tech-ip-ownership-unclear',
    title: '技术成果知识产权归属不明确',
    issueType: '知识产权',
    riskLevel: 'high',
    docTypes: ['技术服务合同'],
    test: (text, context) =>
      /技术成果|开发成果|源代码|软件著作权|知识产权/.test(text) &&
      !/归甲方|归乙方|归双方|归委托方|归受托方|属于甲方|属于乙方|归属/.test(context.allText),
    evidencePattern: /技术成果|开发成果|源代码|软件著作权|知识产权/,
    fallbackAnalysis:
      '未明确委托开发形成的软件著作权、专利申请权及其他技术成果归属，也未区分背景知识产权与后续改进成果，易引发权属争议。',
    fallbackSuggestion:
      '明确约定委托开发成果的权属、背景知识产权许可范围与后续改进成果归属，并要求受托方承诺权利无瑕疵。',
    lawIds: ['law-859', 'law-470'],
    opinionIds: ['op-013'],
  },
  {
    id: 'lease-deposit-unclear',
    title: '押金返还条件与期限不明确',
    issueType: '价款支付',
    riskLevel: 'medium',
    docTypes: ['房屋租赁合同'],
    test: (text) => /押金|履约保证金/.test(text) && !/返还|退还/.test(text),
    evidencePattern: /押金|履约保证金/,
    fallbackAnalysis: '文书仅约定支付押金，未明确返还期限、计息方式与可扣除范围，存在押金被拖延或任意扣减的风险。',
    fallbackSuggestion: '明确租赁届满或解除后10个工作日内返还押金，扣除欠租及实际损失应有合同依据并出具结算明细。',
    lawIds: ['law-470', 'law-509'],
    opinionIds: ['op-014'],
  },
  {
    id: 'labor-noncompete-boundary',
    title: '竞业限制边界或补偿安排不明确',
    issueType: '保密与竞业限制',
    riskLevel: 'medium',
    docTypes: ['劳动合同'],
    test: (text, context) =>
      /竞业限制/.test(text) &&
      (/超过二年|三\s*年|五\s*年|无需[^。；]{0,12}补偿|不支付[^。；]{0,12}补偿/.test(text) ||
        !/经济补偿/.test(context.allText)),
    evidencePattern: /竞业限制/,
    fallbackAnalysis: '竞业限制未同时明确适用人员范围、期限上限及按月经济补偿，可能导致约定无法执行或产生额外用工争议。',
    fallbackSuggestion: '将适用人员限于高级管理人员、高级技术人员和其他负有保密义务的人员，期限不超过二年，并按月支付经济补偿。',
    lawIds: ['law-labor-24'],
    opinionIds: ['op-015'],
  },
]

function cleanTitle(rawTitle: string): string {
  return rawTitle.replace(/^#\s*/, '').trim()
}

function blockLabel(text: string): string {
  const normalized = normalizeInline(text)
  const labeled = normalized.match(/^([^：:]{1,20})[：:]/)
  return labeled ? labeled[1].trim() : ''
}

/**
 * 模板召回后，用待审文书中相同标签的主体信息填充模板占位内容，
 * 让 Diff 更聚焦于实质条款变化而非当事人名称等模板变量。
 */
function fillTemplateVariables(
  templateBlocks: ParagraphBlock[],
  uploadedBlocks: ParagraphBlock[],
  templateId: string,
): ParagraphBlock[] {
  const labelledUploaded = new Map<string, ParagraphBlock>()
  for (const block of uploadedBlocks) {
    const label = blockLabel(block.text)
    const value = normalizeInline(block.text).replace(/^[^：:]{1,20}[：:]\s*/, '')
    if (label && value && !/^[_—\-\s]+$/.test(value)) labelledUploaded.set(label, block)
  }

  return templateBlocks.map((block, index) => {
    const label = blockLabel(block.text)
    const filled = label && /^(合同编号|协议编号|甲方（|乙方（|委托方（|受托方（|出租方（|承租方（|披露方（|接收方（|用人单位（|劳动者（)/.test(label)
      ? labelledUploaded.get(label)
      : undefined
    return {
      ...block,
      id: `tpl-${templateId}-${index}`,
      ...(filled ? { html: filled.html, text: filled.text, kind: filled.kind } : {}),
    }
  })
}

/** 基于内容关键词与标题语义的本地模板召回，输出最相近模板及匹配信号。 */
export function matchTemplate(
  document: UploadedDocument,
  templates: DocumentTemplate[],
  types: DocumentType[],
): TemplateMatchResult | null {
  if (!templates.length) return null
  const allText = document.blocks.map((block) => block.text).join('\n')
  const docTitle =
    document.blocks.find((block) => block.kind === 'title')?.text ??
    document.name.replace(/\.[^.]+$/, '')

  const scored = templates.map((template) => {
    const type = types.find((item) => item.name === template.docType)
    const signals: string[] = []
    let score = 0

    if (allText.includes(template.docType)) {
      score += 6
      signals.push(template.docType)
    }
    for (const keyword of type?.keywords ?? []) {
      if (keyword && allText.includes(keyword)) {
        score += 1.5
        if (!signals.includes(keyword)) signals.push(keyword)
      }
    }
    for (const tag of template.tags) {
      if (tag && allText.includes(tag)) score += 1.5
    }
    const templateTitle = cleanTitle(parseTemplateContent(template.content, 'match')[0]?.text ?? template.name)
    const titleSimilarity = textSimilarity(docTitle, templateTitle)
    score += titleSimilarity * 10
    if (titleSimilarity >= 0.55 && !signals.includes('标题语义相近')) {
      signals.splice(Math.min(1, signals.length), 0, '标题语义相近')
    }

    return { template, score, signals }
  })

  scored.sort(
    (a, b) => b.score - a.score || b.template.updatedAt.localeCompare(a.template.updatedAt),
  )
  const best = scored[0]
  const gap = Math.max(0, best.score - (scored[1]?.score ?? 0))
  let confidence =
    best.score <= 0
      ? 0.55
      : 0.72 + Math.min(0.18, best.score / 60) + Math.min(0.06, gap / 80)
  confidence = Math.min(0.97, confidence)

  const signals = [...new Set(best.signals)].slice(0, 5)
  if (!signals.length) signals.push('按模板库最近更新顺序推荐')

  const templateBlocks = parseTemplateContent(best.template.content, 'tpl').map((block, index) => ({
    ...block,
    id: `tpl-${best.template.id}-${index}`,
  }))

  return {
    template: best.template,
    filledBlocks: fillTemplateVariables(templateBlocks, document.blocks, best.template.id),
    confidence: Math.round(confidence * 100),
    signals,
    candidates: scored.slice(0, 3).map((item) => ({
      templateId: item.template.id,
      name: item.template.name,
      score: Math.round(item.score * 10) / 10,
    })),
  }
}

function topUpLawIds(
  blockText: string,
  docType: string,
  baseIds: string[],
  state: KnowledgeState,
): string[] {
  const ids = new Set(baseIds)
  const extras = state.laws
    .filter(
      (law) =>
        law.status !== 'repealed' &&
        law.docTypes.includes(docType) &&
        !ids.has(law.id) &&
        law.keywords.some((keyword) => keyword && blockText.includes(keyword)),
    )
    .slice(0, 2)
    .map((law) => law.id)
  for (const id of extras) ids.add(id)
  return [...ids]
}

/**
 * 本地 RAG 模拟：逐段触发审核规则，读取专家意见库与法规库，产出可人工复核的意见。
 * 这是纯前端演示实现，不调用外部 AI 内核、向量数据库或网络接口。
 */
export function runAiReview(
  document: UploadedDocument,
  match: TemplateMatchResult,
  state: KnowledgeState,
): ReviewFinding[] {
  const context: RuleContext = {
    docType: match.template.docType,
    allText: document.blocks.map((block) => block.text).join('\n'),
  }
  const findings: ReviewFinding[] = []
  const firedOnce = new Set<string>()

  for (const block of document.blocks) {
    for (const rule of REVIEW_RULES) {
      if (rule.docTypes && !rule.docTypes.includes(context.docType)) continue
      if (rule.once && firedOnce.has(rule.id)) continue
      if (!rule.test(block.text, context)) continue
      if (rule.once) firedOnce.add(rule.id)

      const opinions = rule.opinionIds
        .map((id) => state.opinions.find((item) => item.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
      const primaryOpinion = opinions[0]
      const laws = state.laws.filter((law) => rule.lawIds.includes(law.id) && law.status !== 'repealed')

      findings.push({
        id: `finding-${block.id}-${rule.id}`,
        blockId: block.id,
        ruleId: rule.id,
        title: rule.title,
        riskLevel: primaryOpinion?.riskLevel ?? rule.riskLevel,
        issueType: primaryOpinion?.issueType ?? rule.issueType,
        analysis: primaryOpinion?.summary ?? rule.fallbackAnalysis,
        suggestion: primaryOpinion?.suggestion ?? rule.fallbackSuggestion,
        evidence: pickClause(block.text, rule.evidencePattern) || normalizeInline(block.text).slice(0, 90),
        lawIds: topUpLawIds(
          block.text,
          context.docType,
          laws.map((law) => law.id),
          state,
        ),
        opinionIds: opinions.map((opinion) => opinion.id),
        decision: 'pending',
        humanNote: '',
      })
    }
  }

  const riskRank: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 }
  return findings.sort((a, b) => {
    const blockOrder = document.blocks.findIndex((block) => block.id === a.blockId)
    const otherOrder = document.blocks.findIndex((block) => block.id === b.blockId)
    return blockOrder - otherOrder || riskRank[a.riskLevel] - riskRank[b.riskLevel]
  })
}
