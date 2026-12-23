import { describe, expect, it } from 'vitest'
import {
  normalizePlainText,
  parseHtmlToBlocks,
  parsePlainText,
} from '../src/utils/document'

describe('文书解析与格式保留', () => {
  it('纯文本按非空行拆段，并识别标题与条款标题', () => {
    const blocks = parsePlainText('# 采购合同\n第一条 采购标的\n1.1 采购办公设备。\n（以下无正文）', 't')
    expect(blocks).toHaveLength(4)
    expect(blocks.map((block) => block.kind)).toEqual(['title', 'heading', 'paragraph', 'signature'])
    expect(blocks[1].text).toBe('第一条 采购标的')
  })

  it('HTML 块级内容拆段并保留加粗、列表和表格语义', () => {
    const blocks = parseHtmlToBlocks(
      '<h1>技术服务合同</h1><p>甲方<strong>重点</strong>义务</p><table><tr><td>项目</td><td>金额</td></tr></table>',
      'h',
    )
    expect(blocks).toHaveLength(3)
    expect(blocks[0].kind).toBe('title')
    expect(blocks[1].html).toContain('<strong>重点</strong>')
    expect(blocks[2].kind).toBe('table')
    expect(blocks[2].html).toContain('<table>')
  })

  it('净化上传内容中的脚本和事件处理器', () => {
    const blocks = parseHtmlToBlocks(
      '<p onclick="steal()">安全正文<script>alert("xss")</script></p><img src=x onerror="steal()">',
      'safe',
    )
    expect(blocks).toHaveLength(1)
    expect(blocks[0].html).not.toContain('script')
    expect(blocks[0].html).not.toContain('onclick')
    expect(blocks[0].html).not.toContain('<img')
    expect(blocks[0].text).toBe('安全正文')
  })

  it('统一换行和不可见空白字符', () => {
    expect(normalizePlainText('甲\r\n乙\u00a0丙\u200b')).toBe('甲\n乙 丙')
  })
})
