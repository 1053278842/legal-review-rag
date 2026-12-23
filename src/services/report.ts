import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import type {
  DocumentTemplate,
  KnowledgeState,
  ReportFinding,
  ReportPayload,
  ReviewFinding,
  RiskLevel,
  UploadedDocument,
} from '../types'
import {
  DECISION_LABEL,
  RISK_LABEL,
} from '../utils/labels'
import {
  dateStamp,
  formatDate,
  formatLongDate,
  truncate,
} from '../utils/format'
import { normalizeInline } from '../utils/document'

const RISK_RANK: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 }
const CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']

function cnNumber(value: number): string {
  if (value <= 0) return String(value)
  if (value < 10) return CN_DIGITS[value]
  if (value === 10) return '十'
  if (value < 20) return `十${CN_DIGITS[value - 10]}`
  if (value < 100) {
    const tens = Math.floor(value / 10)
    const ones = value % 10
    return `${CN_DIGITS[tens]}十${ones ? CN_DIGITS[ones] : ''}`
  }
  return String(value)
}

function shortHash(input: string): number {
  let hash = 0
  for (const char of input) hash = (hash * 31 + char.charCodeAt(0)) % 100000
  return hash
}

function conclusionFor(
  counts: Record<RiskLevel, number>,
  acceptedCount: number,
  rejectedCount: number,
  totalFindings: number,
  topIssues: string[],
): { level: ReportPayload['conclusionLevel']; text: string } {
  if (acceptedCount === 0) {
    if (totalFindings > 0 && rejectedCount === totalFindings) {
      return {
        level: 'none',
        text:
          '经人工复核，本次系统提示的审核意见均未予采纳，暂未形成需在签署前修改的事项。请审核人结合交易背景、谈判地位及履约能力独立判断，并保留复核记录。',
      }
    }
    return {
      level: 'none',
      text:
        '基于当前内置示例规则与知识库，本次未发现需提示的风险条款。本结论仅作为演示参考，不构成正式法律意见；实际签署前仍应由具备资质的法律专业人士独立审查。',
    }
  }

  const focus = topIssues.slice(0, 3).join('、')
  if (counts.high > 0) {
    return {
      level: 'high',
      text: `经审查，本文书在${focus}等方面存在较高法律风险，共采纳高风险意见 ${counts.high} 项、中风险 ${counts.medium} 项、低风险 ${counts.low} 项。当前文本不宜直接签署，建议按照本意见书逐项修改，并提交法务复核确认。`,
    }
  }
  if (counts.medium > 0) {
    return {
      level: 'medium',
      text: `经审查，本文书存在一定法律风险，问题主要集中在${focus}等方面，共采纳中风险意见 ${counts.medium} 项、低风险 ${counts.low} 项。建议在签署前完善相关条款，并经法务复核确认。`,
    }
  }
  return {
    level: 'low',
    text: `经审查，本文书未发现高风险或中风险问题，存在 ${counts.low} 项低风险提示。建议结合业务实际按需完善后使用。`,
  }
}

function paragraphLabel(text: string): string {
  const normalized = normalizeInline(text)
  return normalized.length > 32 ? `${normalized.slice(0, 32)}…` : normalized
}

/** 将人工复核结果、关联法规与专家意见固化为一审一档的最终报告数据。 */
export function buildReportPayload(
  document: UploadedDocument,
  template: DocumentTemplate,
  findings: ReviewFinding[],
  state: KnowledgeState,
): ReportPayload {
  const now = new Date().toISOString()
  const accepted = findings
    .filter((finding) => finding.decision === 'accepted')
    .sort(
      (a, b) =>
        RISK_RANK[a.riskLevel] - RISK_RANK[b.riskLevel] ||
        document.blocks.findIndex((block) => block.id === a.blockId) -
          document.blocks.findIndex((block) => block.id === b.blockId),
    )
  const rejectedCount = findings.filter((finding) => finding.decision === 'rejected').length
  const counts: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 }
  const issueCounts = new Map<string, number>()

  for (const finding of accepted) {
    counts[finding.riskLevel] += 1
    issueCounts.set(finding.issueType, (issueCounts.get(finding.issueType) ?? 0) + 1)
  }
  const topIssues = [...issueCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([issue]) => issue)

  const reportFindings: ReportFinding[] = accepted.map((finding, index) => {
    const block = document.blocks.find((item) => item.id === finding.blockId)
    return {
      id: finding.id,
      ordinal: index + 1,
      title: finding.title,
      riskLevel: finding.riskLevel,
      issueType: finding.issueType,
      analysis: finding.analysis,
      suggestion: finding.suggestion,
      evidence: finding.evidence || block?.text || '',
      humanNote: finding.humanNote.trim(),
      paragraphLabel: paragraphLabel(block?.text ?? finding.evidence),
      laws: finding.lawIds
        .map((id) => state.laws.find((law) => law.id === id))
        .filter((law): law is NonNullable<typeof law> => Boolean(law))
        .map((law) => ({
          id: law.id,
          title: law.title,
          articleNo: law.articleNo,
          content: law.content,
        })),
      opinions: finding.opinionIds
        .map((id) => state.opinions.find((opinion) => opinion.id === id))
        .filter((opinion): opinion is NonNullable<typeof opinion> => Boolean(opinion))
        .map((opinion) => ({
          id: opinion.id,
          title: opinion.title,
          summary: opinion.summary,
          suggestion: opinion.suggestion,
          basis: opinion.basis,
        })),
    }
  })

  const conclusion = conclusionFor(
    counts,
    accepted.length,
    rejectedCount,
    findings.length,
    topIssues,
  )

  const hash = shortHash(`${document.name}|${template.id}|${now.slice(0, 10)}`)
  return {
    id: `report-${now}`,
    reportNo: `ZYFL-${dateStamp(now)}-${String(hash % 900 + 100)}`,
    generatedAt: now,
    reviewer: '法务审核岗',
    documentName: document.name,
    documentType: template.docType,
    templateName: template.name,
    templateVersion: template.version,
    conclusionLevel: conclusion.level,
    conclusion: conclusion.text,
    topIssues,
    counts,
    totalFindings: findings.length,
    acceptedCount: accepted.length,
    rejectedCount,
    findings: reportFindings,
    reviewRows: findings.map((finding, index) => ({
      ordinal: index + 1,
      title: finding.title,
      riskLevel: finding.riskLevel,
      issueType: finding.issueType,
      decision: finding.decision,
    })),
  }
}

const BRAND = 'A71926'
const BRAND_DARK = '7D111C'
const INK = '2A201E'
const MUTED = '746762'
const LINE = 'E8DDD7'
const SOFT_BG = 'FBF4F2'
const FONT = 'Microsoft YaHei'

const RISK_COLOR: Record<RiskLevel, string> = {
  high: 'B4232F',
  medium: 'A65A12',
  low: '496477',
}

type RunOptions = Exclude<ConstructorParameters<typeof TextRun>[0], string | undefined>

function run(text: string, options: RunOptions = {}): TextRun {
  return new TextRun({ text, font: FONT, ...options })
}

function thinBorder(color = LINE) {
  return { style: BorderStyle.SINGLE, size: 4, color }
}

function heading(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 320, after: 150 },
    keepNext: true,
    children: [run(text, { bold: true, size: 28, color: BRAND_DARK })],
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 8,
        color: BRAND,
        space: 5,
      },
    },
  })
}

function labeledParagraph(label: string, text: string, danger = false): Paragraph {
  return new Paragraph({
    spacing: { after: 80, line: 340 },
    alignment: AlignmentType.JUSTIFIED,
    children: [
      run(`${label}：`, { bold: true, size: 21, color: danger ? BRAND : INK }),
      run(text, { size: 21, color: INK }),
    ],
  })
}

function infoCell(
  text: string,
  options: { width: number; label?: boolean; bold?: boolean; color?: string },
): TableCell {
  return new TableCell({
    width: { size: options.width, type: WidthType.PERCENTAGE },
    shading: options.label
      ? { type: ShadingType.CLEAR, fill: 'F7EFED', color: 'auto' }
      : undefined,
    margins: { top: 110, bottom: 110, left: 140, right: 140 },
    children: [
      new Paragraph({
        spacing: { after: 0 },
        children: [
          run(text, {
            size: 18,
            bold: options.bold ?? options.label,
            color: options.color ?? (options.label ? MUTED : INK),
          }),
        ],
      }),
    ],
  })
}

function reportInfoTable(payload: ReportPayload): Table {
  const row = (a: string, b: string, c: string, d: string): TableRow =>
    new TableRow({
      children: [
        infoCell(a, { width: 15, label: true }),
        infoCell(b, { width: 35 }),
        infoCell(c, { width: 15, label: true }),
        infoCell(d, { width: 35 }),
      ],
    })
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: thinBorder(),
      bottom: thinBorder(),
      left: thinBorder(),
      right: thinBorder(),
      insideHorizontal: thinBorder(),
      insideVertical: thinBorder(),
    },
    rows: [
      row('文书名称', payload.documentName, '文书类型', payload.documentType),
      row(
        '匹配模板',
        `${payload.templateName} ${payload.templateVersion}`,
        '审核日期',
        formatDate(payload.generatedAt),
      ),
      row('报告编号', payload.reportNo, '审核人', payload.reviewer),
    ],
  })
}

function conclusionBox(payload: ReportPayload): Table {
  const riskLabel =
    payload.acceptedCount > 0
      ? `已采纳高风险 ${payload.counts.high} 项 · 中风险 ${payload.counts.medium} 项 · 低风险 ${payload.counts.low} 项`
      : '本次无可采纳的风险项'
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.SINGLE, size: 24, color: BRAND },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: SOFT_BG, color: 'auto' },
            margins: { top: 180, bottom: 180, left: 240, right: 240 },
            children: [
              new Paragraph({
                spacing: { after: 100 },
                children: [
                  run('审核结论', { bold: true, size: 22, color: BRAND }),
                  run(`　${riskLabel}`, { size: 18, color: MUTED }),
                ],
              }),
              new Paragraph({
                spacing: { after: 0, line: 360 },
                alignment: AlignmentType.JUSTIFIED,
                children: [run(payload.conclusion, { size: 21, color: INK })],
              }),
            ],
          }),
        ],
      }),
    ],
  })
}

function findingSection(finding: ReportFinding): Array<Paragraph | Table> {
  const blocks: Array<Paragraph | Table> = []
  blocks.push(
    new Paragraph({
      spacing: { before: 240, after: 50 },
      keepNext: true,
      children: [
        run(`（${cnNumber(finding.ordinal)}）${finding.title}`, {
          bold: true,
          size: 24,
          color: INK,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 90 },
      keepNext: true,
      children: [
        run(RISK_LABEL[finding.riskLevel], {
          bold: true,
          size: 18,
          color: RISK_COLOR[finding.riskLevel],
        }),
        run(`　${finding.issueType}　｜　对应段落：${finding.paragraphLabel}`, {
          size: 17,
          color: MUTED,
        }),
      ],
    }),
    labeledParagraph('原文摘录', finding.evidence),
    labeledParagraph('风险分析', finding.analysis, true),
    labeledParagraph('修改建议', finding.suggestion),
  )

  if (finding.humanNote) blocks.push(labeledParagraph('复核批注', finding.humanNote))

  blocks.push(
    new Paragraph({
      spacing: { before: 70, after: 45 },
      children: [
        run('法律依据：', { bold: true, size: 20, color: INK }),
        run(
          finding.laws.length
            ? finding.laws.map((law) => `《${law.title}》${law.articleNo}`).join('；')
            : '暂无关联法规条文',
          { size: 19, color: MUTED },
        ),
      ],
    }),
  )
  for (const law of finding.laws) {
    blocks.push(
      new Paragraph({
        indent: { left: 340 },
        spacing: { after: 45, line: 300 },
        children: [
          run(`《${law.title}》${law.articleNo}　`, {
            bold: true,
            size: 17,
            color: MUTED,
          }),
          run(truncate(law.content.replace(/\n/g, ' '), 148), {
            size: 18,
            color: MUTED,
          }),
        ],
      }),
    )
  }
  blocks.push(
    new Paragraph({
      spacing: { before: 45, after: 90 },
      children: [
        run('专家意见：', { bold: true, size: 20, color: INK }),
        run(
          finding.opinions.length
            ? finding.opinions.map((opinion) => `《${opinion.title}》`).join('；')
            : '基于规则化审核意见',
          { size: 19, color: MUTED },
        ),
      ],
    }),
  )
  return blocks
}

function reviewRecordTable(payload: ReportPayload): Table {
  const header = new TableRow({
    tableHeader: true,
    children: ['序号', '审核意见', '风险等级', '复核结论'].map(
      (text, index) =>
        new TableCell({
          width: { size: [8, 56, 16, 20][index], type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: 'F5ECEA', color: 'auto' },
          margins: { top: 95, bottom: 95, left: 100, right: 100 },
          children: [
            new Paragraph({
              spacing: { after: 0 },
              children: [run(text, { bold: true, size: 18, color: BRAND_DARK })],
            }),
          ],
        }),
    ),
  })
  const rows = payload.reviewRows.map(
    (item) =>
      new TableRow({
        children: [
          infoCell(String(item.ordinal), { width: 8, bold: true }),
          infoCell(item.title, { width: 56 }),
          infoCell(RISK_LABEL[item.riskLevel], {
            width: 16,
            color: RISK_COLOR[item.riskLevel],
            bold: true,
          }),
          infoCell(DECISION_LABEL[item.decision], {
            width: 20,
            bold: true,
            color: item.decision === 'accepted' ? '2D6A54' : MUTED,
          }),
        ],
      }),
  )
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: thinBorder(),
      bottom: thinBorder(),
      left: thinBorder(),
      right: thinBorder(),
      insideHorizontal: thinBorder(),
      insideVertical: thinBorder(),
    },
    rows: [header, ...rows],
  })
}

/** 在浏览器内生成标准的 .docx（Office Open XML）Buffer / Blob。 */
export async function buildReportDocx(payload: ReportPayload): Promise<Blob> {
  const children: Array<Paragraph | Table> = []

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { after: 100 },
      children: [run(`报告编号：${payload.reportNo}`, { size: 17, color: MUTED })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 180, after: 40 },
      children: [
        run('中银法审', { bold: true, size: 18, color: BRAND, characterSpacing: 80 }),
        run('  /  LEGAL INTELLIGENCE', {
          bold: true,
          size: 16,
          color: MUTED,
          characterSpacing: 20,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 70 },
      children: [run('法律文书审核意见书', { bold: true, size: 44, color: INK })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 220 },
      children: [
        run(`—— ${payload.documentType}专项审核 ——`, {
          size: 21,
          color: BRAND,
          characterSpacing: 50,
        }),
      ],
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 10, color: BRAND, space: 14 },
      },
    }),
    reportInfoTable(payload),
    new Paragraph({ spacing: { after: 160 }, children: [] }),
    conclusionBox(payload),
  )

  children.push(heading('一、重点审核意见'))
  if (!payload.findings.length) {
    children.push(
      new Paragraph({
        spacing: { after: 120, line: 360 },
        children: [
          run('经人工复核，本次未采纳需列示的风险意见，无重点修改事项。', {
            size: 21,
            color: MUTED,
          }),
        ],
      }),
    )
  } else {
    for (const finding of payload.findings) {
      children.push(...findingSection(finding))
    }
  }

  children.push(heading('二、人工复核记录'))
  if (payload.reviewRows.length) {
    children.push(reviewRecordTable(payload))
  } else {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [run('本次审核未触发风险提示，无人工复核记录。', { size: 21, color: MUTED })],
      }),
    )
  }

  children.push(
    heading('三、审查声明'),
    new Paragraph({
      spacing: { after: 180, line: 360 },
      alignment: AlignmentType.JUSTIFIED,
      children: [
        run(
          '本审核意见书由“中银法审”纯前端演示系统，依据内置示例规则、示例专家意见及法律法规条文自动生成，仅供产品演示、合同审查教学与内部讨论参考，不构成正式法律意见，亦不替代执业律师或企业法务的专业判断。实际签署前，请结合交易背景、证据材料及最新有效的法律法规独立审查。',
          { size: 20, color: MUTED },
        ),
      ],
    }),
    new Paragraph({ spacing: { before: 380, after: 20 }, alignment: AlignmentType.RIGHT, children: [run(`审核人：${payload.reviewer}`, { size: 21, color: INK })] }),
    new Paragraph({ alignment: AlignmentType.RIGHT, children: [run(`出具日期：${formatLongDate(payload.generatedAt)}`, { size: 21, color: INK })] }),
  )

  const doc = new Document({
    creator: '中银法审',
    lastModifiedBy: '中银法审',
    title: `法律文书审核意见书 · ${payload.documentName}`,
    subject: `${payload.documentType}审核意见`,
    description: '由中银法审纯前端演示系统生成。',
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: INK },
          paragraph: { spacing: { after: 80, line: 340 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1180, bottom: 1180, left: 1250, right: 1250, header: 600, footer: 600 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 60 },
                children: [
                  run('中银法审 · 法律文书审核意见书　　', {
                    size: 16,
                    color: MUTED,
                  }),
                  run('第 ', { size: 16, color: MUTED }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: MUTED, font: FONT }),
                  run(' 页 / 共 ', { size: 16, color: MUTED }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: MUTED, font: FONT }),
                  run(' 页', { size: 16, color: MUTED }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  })

  return Packer.toBlob(doc)
}

export function reportFileName(payload: ReportPayload): string {
  const base = payload.documentName.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_')
  return `${base}_审核意见书_${dateStamp(payload.generatedAt)}.docx`
}
