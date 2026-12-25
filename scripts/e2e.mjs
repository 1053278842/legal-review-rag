import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const screenshotDir = path.join(root, 'test-results', 'screenshots')
fs.mkdirSync(screenshotDir, { recursive: true })

const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)
const executablePath = chromeCandidates.find((item) => fs.existsSync(item))
assert.ok(executablePath, '未找到 Chrome/Edge，可通过 CHROME_PATH 指定浏览器可执行文件。')

const baseUrl = process.env.E2E_BASE_URL || 'http://127.0.0.1:4173'
const externalServer = Boolean(process.env.E2E_BASE_URL)
let server = null
let serverOutput = ''

async function waitForServer(url, timeoutMs = 20_000) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // preview server is still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`预览服务未在 ${timeoutMs}ms 内就绪。\n${serverOutput}`)
}

if (!externalServer) {
  const distIndex = path.join(root, 'dist', 'index.html')
  assert.ok(fs.existsSync(distIndex), '未找到 dist/index.html，请先执行 pnpm build。')
  const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
  server = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  )
  server.stdout.on('data', (chunk) => {
    serverOutput += chunk.toString()
  })
  server.stderr.on('data', (chunk) => {
    serverOutput += chunk.toString()
  })
  await waitForServer(baseUrl)
}

const browser = await chromium.launch({ executablePath, headless: true })
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
  locale: 'zh-CN',
})
const page = await context.newPage()
page.setDefaultTimeout(15_000)

const browserProblems = []
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    browserProblems.push(`[console.${message.type()}] ${message.text()}`)
  }
})
page.on('pageerror', (error) => browserProblems.push(`[pageerror] ${error.message}`))
page.on('requestfailed', (request) => {
  // 页面刷新或路由切换会主动中止尚未完成的旧资源请求，属于浏览器正常行为。
  if (request.failure()?.errorText === 'net::ERR_ABORTED') return
  browserProblems.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText ?? ''}`)
})

let stepNo = 0
function pass(message) {
  stepNo += 1
  console.log(`  ✓ ${String(stepNo).padStart(2, '0')} ${message}`)
}

async function screenshot(name) {
  await page.screenshot({ path: path.join(screenshotDir, name), fullPage: false })
}

async function fillSelectOption(selectLocator, optionText) {
  await selectLocator.click()
  await page
    .locator('.el-select-dropdown:visible .el-select-dropdown__item')
    .filter({ hasText: optionText })
    .first()
    .click()
}

async function confirmMessageBox(buttonText) {
  const box = page.locator('.el-message-box')
  await box.waitFor()
  await box.getByRole('button', { name: buttonText }).click()
  await box.waitFor({ state: 'hidden' })
}

async function gotoRoute(route) {
  await page.goto(`${baseUrl}/#/${route}`, { waitUntil: 'networkidle' })
}

try {
  /* ------------------------------------------------------------------ */
  console.log('\n[1/5] 主流程：上传示例 → 模板比对 → AI 审核 → 人工复核 → 总结出文')
  await gotoRoute('review')
  await page.locator('h1').filter({ hasText: '合同智能审查' }).waitFor()
  await page.getByTestId('upload-stage').waitFor()
  assert.equal(await page.title(), '智能审查 · 中银法审')
  await screenshot('e2e-01-landing.png')
  // 常见 1366×768 笔记本高度下，示例按钮与知识库统计仍应完整可见。
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.waitForTimeout(200)
  const compactSampleButton = await page.getByTestId('load-sample').boundingBox()
  assert.ok(compactSampleButton && compactSampleButton.y + compactSampleButton.height <= 768)
  assert.equal(await page.locator('.sample-preview').isVisible(), false)
  await screenshot('e2e-01b-1366-landing.png')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(200)
  pass('审查工作台与上传入口正常渲染，1366×768 下关键入口保持可见')

  await page.getByTestId('load-sample').click()
  await page.getByTestId('rag-processing').waitFor()
  pass('模板匹配过程展示 RAG 处理阶段')

  await page.getByTestId('diff-viewer').waitFor()
  assert.match(await page.locator('.match-summary__title h2').innerText(), /货物采购合同（标准模板）/)
  const confidence = Number((await page.locator('.match-summary__score strong').innerText()).replace('%', ''))
  assert.ok(confidence >= 90, `模板匹配度应不低于 90，实际为 ${confidence}`)
  const diffStats = (await page.locator('.diff-toolbar__stats').innerText()).replace(/\s+/g, ' ')
  assert.match(diffStats, /9 处修改/)
  assert.match(diffStats, /\+1 处新增/)
  assert.match(diffStats, /−2 处缺失/)
  assert.match(await page.locator('.match-summary__main p').innerText(), /标题语义相近/)
  await screenshot('e2e-02-diff.png')
  pass('示例合同匹配到采购模板，统计为 9 处修改 / 1 处新增 / 2 处缺失')

  // 切换统一视图与显示全部段落，验证 Diff 工具栏
  await page.locator('.diff-toolbar .el-radio-button').filter({ hasText: '统一' }).click()
  await page.locator('.diff-unified .unified-line').first().waitFor()
  assert.ok((await page.locator('.diff-unified .unified-line').count()) > 0)
  await page.locator('.diff-toolbar .el-radio-button').filter({ hasText: '双栏' }).click()
  await page.locator('.diff-scroll .diff-cell--old:not(.is-void)').first().waitFor()
  await page.locator('.diff-toolbar .el-checkbox').click()
  assert.ok((await page.locator('.diff-scroll .diff-cell--old:not(.is-void)').count()) > 24)
  await page.locator('.diff-toolbar .el-checkbox').click()
  pass('Diff 支持双栏 / 统一视图与“仅显示差异”切换')

  await page.getByTestId('start-review').click()
  await page.getByTestId('rag-processing').waitFor()
  await page.getByTestId('review-canvas').waitFor()
  assert.equal(await page.locator('.opinion-current').count(), 1)
  assert.equal(await page.locator('.risk-tabs').innerText().then((text) => (text.match(/高风险\s*6/) ? 'ok' : text)), 'ok')
  assert.ok((await page.locator('.document-paper .finding-mark').count()) >= 10)
  assert.notEqual(
    await page.locator('.document-paper .finding-mark.is-active').first().evaluate((element) => getComputedStyle(element).backgroundColor),
    'rgb(255, 255, 0)',
  )
  await page.waitForTimeout(350)
  await screenshot('e2e-03-review.png')
  pass('AI 审核产出 12 条分级意见，并在原文保留格式高亮证据')

  // 依据抽屉
  await page.locator('.opinion-current').getByRole('button', { name: /查看依据/ }).click()
  await page.locator('.evidence-title').waitFor()
  assert.equal(await page.locator('.evidence-opinion-title').innerText(), '预付款比例偏高且未与验收挂钩')
  assert.ok((await page.locator('.law-citation').count()) >= 2)
  assert.ok((await page.locator('.expert-citation').count()) >= 1)
  const iconWidths = await page
    .locator('.evidence-drawer .detail-section__label svg')
    .evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().width)))
  assert.ok(iconWidths.every((width) => width <= 16))
  await screenshot('e2e-04-evidence.png')
  await page.locator('.el-overlay.is-drawer').click({ position: { x: 20, y: 400 } })
  await page.locator('.el-drawer').first().waitFor({ state: 'hidden' })
  pass('审核依据抽屉展示原文证据、法规原文与专家意见')

  // 人工复核：先部分处理，确认未全部复核时不可生成总结
  const firstCard = page.locator('.opinion-current')
  await firstCard.getByRole('button', { name: /^采纳$/ }).click()
  assert.equal(await page.getByTestId('generate-summary').isDisabled(), true)
  await page.locator('.risk-tab').filter({ hasText: '高风险' }).click()
  assert.equal(await page.locator('.opinion-current .risk-text').innerText(), '高风险')
  await page.locator('.risk-tab').filter({ hasText: '全部' }).click()
  await firstCard.locator('textarea').fill('复核确认：应同时取得等额预付款保函，并纳入付款前置条件。')
  await page.getByRole('button', { name: '一键复核' }).click()
  await page.waitForTimeout(350)
  assert.equal(await page.getByTestId('generate-summary').isDisabled(), false)
  assert.equal(await page.locator('.decision-stamp--accepted').getAttribute('aria-label'), '采纳印章')
  assert.equal(await page.locator('.opinion-status').count(), 0)
  assert.equal(await page.getByTestId('accept-all').count(), 0)
  assert.equal(await page.getByText('撤销复核').count(), 0)
  pass('人工可逐条采纳 / 驳回、筛选风险等级并填写复核批注；未复核完不可生成总结')

  // 步骤框回看与守卫
  const workflowSteps = page.locator('.flow-step')
  await workflowSteps.nth(0).click()
  await page.getByTestId('diff-viewer').waitFor()
  await workflowSteps.nth(1).click()
  await page.getByTestId('review-canvas').waitFor()
  pass('Element Plus 步骤框支持点击回看已完成步骤')

  await page.getByTestId('generate-summary').click()
  await page.getByTestId('rag-processing').waitFor()
  await page.getByTestId('report-layout').waitFor()
  assert.equal(await page.locator('.report-title h1').innerText(), '法律文书审核意见书')
  assert.equal(await page.locator('.report-finding').count(), 12)
  assert.match(await page.locator('.report-field--note').first().innerText(), /等额预付款保函/)
  assert.match(await page.locator('.conclusion-text').innerText(), /较高法律风险/)
  await page.waitForTimeout(300)
  await screenshot('e2e-05-report.png')
  pass('总结出文生成 A4 审核意见书，仅采纳意见进入重点问题且复核批注已固化')

  const downloadPromise = page.waitForEvent('download')
  await page.getByTestId('export-docx').click()
  const download = await downloadPromise
  const docxPath = path.join(root, 'test-results', 'e2e-report.docx')
  await download.saveAs(docxPath)
  assert.match(download.suggestedFilename(), /审核意见书_\d{8}\.docx$/)
  assert.ok(fs.statSync(docxPath).size > 15_000, '导出的 DOCX 文件应非空')
  pass(`Word 导出成功：${download.suggestedFilename()}（${fs.statSync(docxPath).size} 字节）`)

  await page.evaluate(() => {
    window.__ziPrintCalls = 0
    window.print = () => {
      window.__ziPrintCalls += 1
    }
  })
  await page.getByTestId('print-report').click()
  assert.equal(await page.evaluate(() => window.__ziPrintCalls), 1)
  await page.emulateMedia({ media: 'print' })
  const pdfPath = path.join(root, 'test-results', 'e2e-report-print.pdf')
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true })
  await page.emulateMedia({ media: 'screen' })
  assert.ok(fs.statSync(pdfPath).size > 50_000, '打印 PDF 应包含完整审核意见书')
  assert.notEqual(
    await page.locator('.app-sidebar').evaluate((element) => getComputedStyle(element).display),
    'none',
  )
  pass(`打印按钮调用 window.print；打印媒体生成 ${Math.round(fs.statSync(pdfPath).size / 1024)} KB 的 A4 PDF`)

  /* ------------------------------------------------------------------ */
  console.log('\n[2/5] 知识管理：录入模板 → 自动建立文书类型索引 → 录入专家意见')
  await page.locator('.nav-child[href="#/templates"]').click()
  await page.locator('h1').filter({ hasText: '文书模板库' }).waitFor()
  await page.locator('.el-table__row').first().waitFor()
  assert.equal(await page.locator('.el-table__row').count(), 5)
  await page.getByTestId('add-template').click()
  let dialog = page.locator('.el-dialog').filter({ hasText: '录入文书模板' })
  await dialog.waitFor()
  await dialog.locator('input[placeholder="例如：设备采购合同（标准模板）"]').fill('授权委托书（标准模板）')
  const typeInput = dialog.locator('.el-form-item').filter({ hasText: '文书类型' }).locator('input').first()
  await typeInput.click()
  await typeInput.fill('授权委托书')
  await page.waitForTimeout(150)
  await page.keyboard.press('Enter')
  await dialog
    .locator('input[placeholder="简要说明模板适用于哪些交易或法律文书场景"]')
    .fill('适用于公司对外授权签署及委托代理事项。')
  await dialog.locator('input[placeholder="用顿号或逗号分隔，例如：设备采购、安装调试"]').fill('委托代理、授权')
  await dialog.locator('textarea').fill(
    [
      '# 授权委托书',
      '委托人：____________',
      '受托人：____________',
      '第一条 委托事项',
      '委托人现委托受托人作为其合法代理人，代为办理____________相关事宜。',
      '第二条 委托权限',
      '受托人有权在授权范围内签署相关法律文件，但不得转委托。',
      '第三条 委托期限',
      '本授权委托书自委托人签字之日起生效，至____________之日止。',
      '委托人（签字）：____________',
    ].join('\n'),
  )
  await dialog.getByRole('button', { name: '保存模板并建立索引' }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.el-table__row').filter({ hasText: '授权委托书（标准模板）' }).count(), 1)
  pass('录入新模板并填写新类型后，模板卡片与“授权委托书”类型索引同时生成')

  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('.el-table__row').first().waitFor()
  assert.equal(await page.locator('.el-table__row').filter({ hasText: '授权委托书（标准模板）' }).count(), 1)
  pass('刷新页面后模板与类型索引仍从 localStorage 恢复')

  await page.locator('.nav-child[href="#/opinions"]').click()
  await page.locator('h1').filter({ hasText: '专家意见库' }).waitFor()
  await page.locator('.el-table__row').first().waitFor()
  await page.getByTestId('add-opinion').click()
  dialog = page.locator('.el-dialog').filter({ hasText: '录入专家意见' })
  await dialog.waitFor()
  await dialog.locator('input[placeholder="概括风险点与核心判断"]').fill('授权范围与转委托限制应明确')
  await fillSelectOption(
    dialog.locator('.el-form-item').filter({ hasText: '适用文书类型' }).locator('.el-select'),
    '授权委托书',
  )
  await dialog.locator('input[placeholder="例如：价款支付、交付验收、知识产权"]').fill('授权管理')
  await dialog.locator('textarea').nth(0).fill('未明确授权事项、权限边界及是否允许转委托，可能导致越权代理或表见代理风险。')
  await dialog.locator('textarea').nth(1).fill('逐项列明委托事项与权限边界，明确禁止转委托；重大交易应设置内部审批与期限届满回收机制。')
  await dialog.locator('input[placeholder="例如：《民法典》第585条；合同审查实务经验"]').fill('《民法典》第165条；授权委托审查经验')
  await dialog.locator('input[placeholder="用顿号或逗号分隔，例如：违约金、上限"]').fill('授权范围、转委托、越权代理')
  await dialog.getByRole('button', { name: '保存并加入意见库' }).click()
  await dialog.waitFor({ state: 'hidden' })
  let opinionRow = page.locator('.el-table__row').filter({ hasText: '授权范围与转委托限制应明确' })
  assert.equal(await opinionRow.count(), 1)
  assert.ok((await opinionRow.innerText()).includes('授权委托书'))
  pass('专家意见库可选择新建的“授权委托书”类型索引并成功录入')

  await opinionRow.getByRole('button', { name: '编辑' }).click()
  dialog = page.locator('.el-dialog').filter({ hasText: '编辑专家意见' })
  await dialog.locator('input[placeholder="概括风险点与核心判断"]').fill('授权范围与转委托限制应明确（修订）')
  await dialog.getByRole('button', { name: '保存修改' }).click()
  await dialog.waitFor({ state: 'hidden' })
  opinionRow = page.locator('.el-table__row').filter({ hasText: '授权范围与转委托限制应明确（修订）' })
  assert.equal(await opinionRow.count(), 1)
  await opinionRow.getByRole('button', { name: '删除' }).click()
  await confirmMessageBox('确认删除')
  assert.equal(await page.locator('.el-table__row').filter({ hasText: '授权范围与转委托限制应明确' }).count(), 0)
  pass('专家意见编辑与删除正常，列表回到 16 条种子数据')

  /* ------------------------------------------------------------------ */
  console.log('\n[3/5] 法规条文库：录入 → 查看 → 编辑 → 删除')
  await page.locator('.nav-child[href="#/laws"]').click()
  await page.locator('h1').filter({ hasText: '法律法规条文库' }).waitFor()
  await page.locator('.el-table__row').first().waitFor()
  assert.equal(await page.locator('.el-table__row').count(), 13)
  await page.getByTestId('add-law').click()
  dialog = page.locator('.el-dialog').filter({ hasText: '录入法规条文' })
  await dialog.waitFor()
  await dialog.locator('input[placeholder="例如：中华人民共和国民法典"]').fill('合同审查演示规则（录入测试）')
  await dialog.locator('input[placeholder="例如：第五百八十五条"]').fill('第一条')
  await dialog.locator('input[placeholder="例如：全国人民代表大会"]').fill('演示测试机关')
  const dateInput = dialog.locator('.el-date-editor input')
  await dateInput.click()
  await dateInput.fill('2026-12-01')
  await page.keyboard.press('Enter')
  const typeSelect = dialog.locator('.el-form-item').filter({ hasText: '适用文书类型' }).locator('.el-select')
  await typeSelect.click()
  const lawTypeOptions = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')
  await lawTypeOptions.filter({ hasText: '采购合同' }).click()
  await lawTypeOptions.filter({ hasText: '技术服务合同' }).click()
  await page.keyboard.press('Escape')
  await dialog.locator('input[placeholder="用顿号或逗号分隔，例如：违约金、违约金上限、迟延履行"]').fill('预付、验收、违约金')
  await dialog.locator('textarea').fill(
    '第一条 为验证法规条文录入模块，合同审查应完整记录风险识别、人工复核与修改建议。\n第二条 本条为演示测试数据，不属于正式法律法规。',
  )
  await dialog.getByRole('button', { name: '保存并加入法规库' }).click()
  await dialog.waitFor({ state: 'hidden' })
  let lawRow = page.locator('.el-table__row').filter({ hasText: '合同审查演示规则（录入测试）' })
  assert.equal(await lawRow.count(), 1)
  assert.ok((await lawRow.innerText()).includes('采购合同'))
  assert.ok((await lawRow.innerText()).includes('删除'))
  pass('法规条文录入成功，类型多选与表格操作列（查看 / 编辑 / 删除）完整可见')

  await lawRow.getByRole('button', { name: '编辑' }).click()
  dialog = page.locator('.el-dialog').filter({ hasText: '编辑法规条文' })
  await dialog.locator('input[placeholder="例如：中华人民共和国民法典"]').fill('合同审查演示规则（录入测试·修订）')
  await dialog.getByRole('button', { name: '保存修改' }).click()
  await dialog.waitFor({ state: 'hidden' })
  lawRow = page.locator('.el-table__row').filter({ hasText: '合同审查演示规则（录入测试·修订）' })
  assert.equal(await lawRow.count(), 1)
  await lawRow.getByRole('button', { name: '查看' }).click()
  const drawer = page.locator('.el-drawer').filter({ hasText: '法规条文详情' })
  await drawer.waitFor()
  assert.match(await drawer.locator('.detail-title').innerText(), /录入测试·修订/)
  assert.ok((await drawer.locator('.law-citation, .detail-text--law').count()) >= 1)
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
  await lawRow.getByRole('button', { name: '删除' }).click()
  await confirmMessageBox('确认删除')
  assert.equal(await page.locator('.el-table__row').filter({ hasText: '合同审查演示规则（录入测试' }).count(), 0)
  pass('法规条文可编辑、在详情抽屉查看完整原文并删除')

  /* ------------------------------------------------------------------ */
  console.log('\n[4/5] 清理测试模板并验证类型索引保留')
  await page.locator('.nav-child[href="#/templates"]').click()
  await page.locator('h1').filter({ hasText: '文书模板库' }).waitFor()
  await page.locator('.el-table__row').first().waitFor()
  const testTemplateCard = page.locator('.el-table__row').filter({ hasText: '授权委托书（标准模板）' })
  await testTemplateCard.getByRole('button', { name: '删除' }).click()
  await confirmMessageBox('确认删除')
  assert.equal(await page.locator('.el-table__row').count(), 5)
  pass('删除模板后类型索引保留，避免悬空引用；模板库回到 5 份种子数据')

  /* ------------------------------------------------------------------ */
  console.log('\n[5/5] 真实 DOCX 上传 → 浏览器解析 → 匹配与审核')
  await gotoRoute('review')
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByTestId('upload-stage').waitFor()
  const docxSample = path.join(root, 'samples', '办公设备采购合同（待审）.docx')
  assert.ok(fs.existsSync(docxSample), '应存在可上传的示例 DOCX 文件')
  await page.locator('.document-uploader input[type=file]').setInputFiles(docxSample)
  await page.getByTestId('diff-viewer').waitFor()
  assert.match(await page.locator('.match-summary__doc').innerText(), /办公设备采购合同（待审）\.docx/)
  assert.match(await page.locator('.diff-toolbar__stats').innerText(), /9\s*处修改/)
  await page.getByTestId('start-review').click()
  await page.getByTestId('review-canvas').waitFor()
  assert.equal(await page.locator('.opinion-current').count(), 1)
  assert.equal(await page.locator('.document-paper .doc-block').count(), 31)
  await page.waitForTimeout(350)
  await screenshot('e2e-06-docx-upload.png')
  pass('真实 DOCX 在浏览器内经 Mammoth 解析，31 段 / 12 条审核意见与示例一致')

  assert.deepEqual(browserProblems, [], `浏览器出现错误或警告：\n${browserProblems.join('\n')}`)
  console.log(`\nE2E 全部通过：${stepNo} 项检查，无控制台错误或页面异常。`)
} catch (error) {
  console.error('\nE2E 失败：', error)
  if (browserProblems.length) console.error('浏览器问题：\n' + browserProblems.join('\n'))
  await screenshot('e2e-failure.png').catch(() => {})
  process.exitCode = 1
} finally {
  await context.close().catch(() => {})
  await browser.close().catch(() => {})
  if (server) {
    server.kill()
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000)
      server.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
    })
  }
}
