import type { UploadedDocument } from '../types'
import { parsePlainText } from '../utils/document'
import { PROCUREMENT_TEMPLATE_CONTENT } from './seed'

/**
 * 演示合同由标准模板改写而来，保留主体信息自动回填，集中展示 9 处条款修改、
 * 1 处新增与 2 处缺失，便于完整体验代码式 Diff 与逐段审核。
 */
const REPLACEMENTS: Record<string, string | null> = {
  '合同编号：': '合同编号：HY-CG-2026-017',
  '甲方（采购方）：': '甲方（采购方）：华东城市建设发展有限公司',
  '乙方（供应商）：': '乙方（供应商）：恒远办公科技有限公司',
  '2.2 ': '2.2 合同签订后3个工作日内，甲方向乙方支付合同总价的80%作为预付款；货物送达后10个工作日内，甲方支付剩余20%的尾款。',
  '3.1 ': '3.1 乙方应于合同生效后45个日历日内，将全部货物送达甲方指定地点并完成安装调试；因物流、厂商供货等任何原因导致的延迟，均不视为乙方违约。',
  '3.2 ': null,
  '3.3 ': '3.3 甲方应在收到全部货物后5个工作日内组织验收；逾期未提出书面异议的，视为验收合格。',
  '4.1 ': '4.1 乙方对全部货物提供自验收合格之日起12个月的免费质保服务；质保期内仅对主机硬件故障承担免费维修责任，不含耗材及配套软件。',
  '4.2 ': '4.2 质保期内出现故障，乙方应在接到甲方通知后48小时内响应，具体维修期限及费用由双方另行协商。',
  '5.1 ': '5.1 乙方逾期交付的，每逾期一日应按合同总价的0.01%向甲方支付违约金，违约金总额不超过合同总价的1%。',
  '5.2 ': '5.2 甲方逾期付款的，每逾期一日应按合同总价的1%向乙方支付违约金；逾期超过5日的，乙方有权停止供货并解除合同。',
  '6.1 ': '6.1 乙方仅对甲方在合同中书面标注为“机密”的信息承担保密义务，保密期限至本合同履行完毕后六个月止。',
  '7.1 ': '7.1 因本合同引起的或与本合同有关的任何争议，双方应友好协商解决；协商不成的，应提交乙方所在地仲裁委员会按其届时有效的仲裁规则进行仲裁，仲裁裁决为终局裁决。',
  '8.2 ': null,
}

const ADDED_63 =
  '6.3 乙方交付的货物配套软件按原厂许可协议提供，甲方应在安装前确认许可条款；软件许可到期后的续费及使用风险由甲方自行承担。'

export function buildSampleContractText(): string {
  const output: string[] = []
  for (const rawLine of PROCUREMENT_TEMPLATE_CONTENT.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const prefix = Object.keys(REPLACEMENTS).find((key) => line.startsWith(key))
    if (prefix) {
      const replacement = REPLACEMENTS[prefix]
      if (replacement === null) continue
      output.push(replacement)
      if (prefix === '6.2 ') output.push(ADDED_63)
      continue
    }
    output.push(line)
  }

  // 防止模板改写后 6.2 前缀变化导致漏插。
  if (!output.includes(ADDED_63)) {
    const index = output.findIndex((line) => line.startsWith('第七条'))
    if (index >= 0) output.splice(index, 0, ADDED_63)
  }
  return output.join('\n')
}

export function buildSampleDocument(): UploadedDocument {
  const text = buildSampleContractText()
  return {
    name: '办公设备采购合同（待审）.docx',
    size: 18432,
    format: 'sample',
    uploadedAt: new Date().toISOString(),
    blocks: parsePlainText(text, 'sample'),
  }
}
