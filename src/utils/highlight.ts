import type { ReviewFinding } from '../types'
import { escapeHtml } from './document'

function markTextNode(
  node: Text,
  finding: ReviewFinding,
  activeId: string | null,
): void {
  const evidence = finding.evidence.trim()
  if (!evidence) return
  const index = node.data.indexOf(evidence)
  if (index < 0) return

  const match = node.splitText(index)
  const remainder = match.splitText(evidence.length)
  const mark = document.createElement('mark')
  mark.className = [
    'finding-mark',
    `risk-${finding.riskLevel}`,
    `decision-${finding.decision}`,
    activeId === finding.id ? 'is-active' : '',
  ]
    .filter(Boolean)
    .join(' ')
  mark.dataset.findingId = finding.id
  match.parentNode?.replaceChild(mark, match)
  mark.appendChild(match)
  void remainder
}

/**
 * 在段落 HTML 的文本节点中包裹证据短语，保留原有标题、加粗等格式。
 * 若证据跨多个内联节点，则返回原文，段落级着色仍会生效。
 */
export function decorateHtmlWithFindings(
  html: string,
  findings: ReviewFinding[],
  activeId: string | null,
): string {
  if (!findings.length) return html
  const container = document.createElement('div')
  container.innerHTML = html

  for (const finding of findings) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    let current = walker.nextNode()
    while (current) {
      const parent = current.parentElement
      if (!parent?.closest('mark') && current.textContent?.includes(finding.evidence)) {
        nodes.push(current as Text)
      }
      current = walker.nextNode()
    }
    for (const node of nodes) markTextNode(node, finding, activeId)
  }

  return container.innerHTML
}

export function plainFindingsHtml(findings: ReviewFinding[], activeId: string | null): string {
  return findings
    .map((finding) => {
      const quote = escapeHtml(finding.evidence)
      return `<mark class="finding-mark risk-${finding.riskLevel} decision-${finding.decision}${activeId === finding.id ? ' is-active' : ''}" data-finding-id="${finding.id}">${quote}</mark>`
    })
    .join('')
}
