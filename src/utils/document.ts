import DOMPurify from 'dompurify'
import type {
  DocumentFormat,
  ParagraphBlock,
  ParagraphKind,
  UploadedDocument,
} from '../types'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

const BLOCK_SELECTOR = 'p,h1,h2,h3,h4,h5,h6,table,ul,ol,blockquote,pre,div,section,article'

export function normalizePlainText(input: string): string {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
}

export function normalizeInline(input: string): string {
  return normalizePlainText(input).replace(/\s+/g, ' ').trim()
}

export function normalizeForCompare(input: string): string {
  return normalizeInline(input)
    .toLowerCase()
    .replace(/[\s，。；：、！？""''（）()《》【】〔〕—…,.!?;:'"\-_/\\]/g, '')
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function inferKind(text: string, prefix = ''): ParagraphKind {
  const trimmed = normalizeInline(text)
  if (!trimmed) return 'paragraph'
  if (/^（以下无正文）|^\(以下无正文\)/.test(trimmed)) return 'signature'
  if (
    /^(第[一二三四五六七八九十百千零〇\d]+[条章节编])/.test(trimmed) ||
    /^([一二三四五六七八九十]+)、/.test(trimmed)
  ) {
    return 'heading'
  }
  if (
    (!prefix || prefix === 'doc' || prefix === 'html') &&
    trimmed.length <= 40 &&
    /(合同|协议|意见书|委托书|授权书|确认书|通知书)$/.test(trimmed)
  ) {
    return 'title'
  }
  return 'paragraph'
}

function makeBlock(
  prefix: string,
  index: number,
  html: string,
  text: string,
  kind: ParagraphKind,
): ParagraphBlock {
  return {
    id: `${prefix}-${index}`,
    html,
    text: normalizeInline(text),
    kind,
  }
}

/** 将纯文本 / Markdown 风格文本拆为段落。支持 `# 标题`，其余每一非空行作为一个段落。 */
export function parsePlainText(content: string, prefix = 'txt'): ParagraphBlock[] {
  const blocks: ParagraphBlock[] = []
  const lines = normalizePlainText(content).split('\n')

  for (const rawLine of lines) {
    let line = rawLine.trim()
    if (!line) continue

    let isMarkdownHeading = false
    const hashMatch = line.match(/^#{1,3}\s+(.+)$/)
    if (hashMatch) {
      isMarkdownHeading = true
      line = hashMatch[1].trim()
    }

    let kind: ParagraphKind
    if (isMarkdownHeading) {
      kind = blocks.length === 0 ? 'title' : 'heading'
    } else if (
      blocks.length === 0 &&
      line.length <= 40 &&
      /(合同|协议|意见书|委托书|授权书|确认书|通知书)$/.test(line)
    ) {
      kind = 'title'
    } else {
      kind = inferKind(line, prefix)
    }

    const html = escapeHtml(line)
    blocks.push(makeBlock(prefix, blocks.length, html, line, kind))
  }

  return blocks
}

export function parseTemplateContent(content: string, prefix = 'tpl'): ParagraphBlock[] {
  return parsePlainText(content, prefix)
}

export function sanitizeHtml(rawHtml: string): string {
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      'style',
      'script',
      'iframe',
      'object',
      'embed',
      'form',
      'input',
      'button',
      'link',
      'meta',
      'svg',
      'math',
      'img',
    ],
    FORBID_ATTR: ['style', 'id', 'class', 'onerror', 'onclick', 'onload', 'onmouseover'],
  })
}

function isElement(node: Node): node is Element {
  return node.nodeType === 1
}

function hasBlockChildren(element: Element): boolean {
  return Array.from(element.children).some((child) =>
    ['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE', 'UL', 'OL', 'DIV', 'SECTION', 'ARTICLE'].includes(
      child.tagName,
    ),
  )
}

/** 将（已净化的）HTML 拆成可单独标注的顶层块，尽量保留粗体、标题、列表与表格语义。 */
export function parseHtmlToBlocks(rawHtml: string, prefix = 'html'): ParagraphBlock[] {
  const clean = sanitizeHtml(rawHtml)
  const parsed = new DOMParser().parseFromString(`<!doctype html><html><body>${clean}</body></html>`, 'text/html')
  const blocks: ParagraphBlock[] = []

  const pushElement = (element: Element) => {
    const tag = element.tagName.toLowerCase()
    const text = normalizeInline(element.textContent ?? '')
    if (!text) return

    if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'blockquote') {
      if (hasBlockChildren(element)) {
        for (const child of Array.from(element.childNodes)) collect(child)
        return
      }
    }

    if (tag === 'table' || tag === 'ul' || tag === 'ol') {
      blocks.push(makeBlock(prefix, blocks.length, element.outerHTML, text, 'table'))
      return
    }

    if (tag === 'pre') {
      blocks.push(makeBlock(prefix, blocks.length, escapeHtml(element.textContent ?? ''), text, 'paragraph'))
      return
    }

    let kind: ParagraphKind = inferKind(text, prefix)
    if (tag === 'h1') kind = 'title'
    else if (['h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) kind = 'heading'
    else if (tag === 'p' && blocks.length === 0 && kind !== 'title') {
      kind =
        text.length <= 40 && /(合同|协议|意见书|委托书|授权书|确认书|通知书)$/.test(text)
          ? 'title'
          : kind
    }

    blocks.push(makeBlock(prefix, blocks.length, element.innerHTML.trim(), text, kind))
  }

  const collect = (node: Node) => {
    if (node.nodeType === 3) {
      const text = normalizeInline(node.textContent ?? '')
      if (text) {
        blocks.push(makeBlock(prefix, blocks.length, escapeHtml(text), text, inferKind(text, prefix)))
      }
      return
    }
    if (!isElement(node)) return

    const tag = node.tagName.toLowerCase()
    if (['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'ul', 'ol', 'pre', 'blockquote'].includes(tag)) {
      pushElement(node)
      return
    }
    if (
      ['div', 'section', 'article', 'main'].includes(tag) &&
      Array.from(node.children).some((child) => BLOCK_SELECTOR.split(',').includes(child.tagName.toLowerCase()))
    ) {
      for (const child of Array.from(node.childNodes)) collect(child)
      return
    }
    if (normalizeInline(node.textContent ?? '')) {
      pushElement(node)
    }
  }

  for (const child of Array.from(parsed.body.childNodes)) collect(child)
  return blocks
}

function resolveFormat(file: File): DocumentFormat {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'docx') return 'docx'
  if (ext === 'txt') return 'txt'
  if (ext === 'md' || ext === 'markdown') return 'md'
  if (ext === 'html' || ext === 'htm') return 'html'

  if (file.type === 'text/plain') return 'txt'
  if (file.type === 'text/markdown') return 'md'
  if (file.type === 'text/html') return 'html'
  if (file.type.includes('wordprocessingml')) return 'docx'

  throw new Error('暂不支持该文件格式，请上传 DOCX、TXT、MD 或 HTML 格式的文书。')
}

/** 读取用户上传的文书并解析为段落。文件全程在浏览器本地解析，不会上传服务器。 */
export async function parseUploadedDocument(file: File): Promise<UploadedDocument> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('文件超过 10 MB，请压缩或拆分后再上传。')
  }
  if (file.size === 0) {
    throw new Error('文件内容为空，请重新选择。')
  }

  const format = resolveFormat(file)
  let blocks: ParagraphBlock[] = []

  if (format === 'docx') {
    const mammothModule = await import('mammoth')
    const mammoth = mammothModule.default ?? mammothModule
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
    blocks = parseHtmlToBlocks(result.value, 'doc')
  } else {
    const text = await file.text()
    blocks = format === 'html' ? parseHtmlToBlocks(text, 'doc') : parsePlainText(text, 'doc')
  }

  if (!blocks.length) {
    throw new Error('未能从文件中解析出有效文字，请确认文书内容后重试。')
  }

  return {
    name: file.name,
    size: file.size,
    format,
    uploadedAt: new Date().toISOString(),
    blocks,
  }
}

export function extractFileTitle(document: UploadedDocument): string {
  return document.blocks.find((block) => block.kind === 'title')?.text ?? document.name.replace(/\.[^.]+$/, '')
}
