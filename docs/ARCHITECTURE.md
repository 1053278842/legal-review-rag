# 架构与实现说明

本文档补充 [README](../README.md) 中的设计概览，面向前端维护者与准备接入真实 RAG 内核的开发者。

## 1. 运行结构

这是一个纯静态单页应用，没有服务端、数据库或环境变量。`pnpm build` 后 `dist/` 可直接部署到任意静态资源服务器（需支持 SPA 回退；本项目使用 Hash 路由，普通静态服务器也可直接访问）。

```text
AppShell
 ├─ 左侧红色导航（智能审查 / 法规条文库 / 专家意见库 / 文书模板库）
 ├─ 顶栏（面包屑 / 本地处理提示 / 审核岗）
 └─ RouterView
     ├─ ReviewWorkspace（审查三步）
     │   ├─ UploadPanel → RagProcessing → 匹配结果 + DiffViewer
     │   ├─ ReviewCanvas（原文增强 + 审核意见 + 人工复核 + 依据抽屉 + 手动意见）
     │   └─ ReportPreview（A4 意见书 + DOCX / 打印 / 打印样式）
     ├─ LawsView
     ├─ OpinionsView
     └─ TemplatesView
```

- 路由：`src/router/index.ts`，Hash 模式；`/review` 是默认页面。
- 全局状态：知识库为模块级 `reactive` 单例（`src/stores/knowledge.ts`），审查会话为 `reactive` 单例（`src/stores/session.ts`）。
- 不引入 Pinia：演示数据流简单，模块级单例即可；如扩展为多文档任务列表，可平滑迁移到 Pinia。

## 2. 核心数据模型

所有类型位于 `src/types/index.ts`：

| 类型 | 关键字段 | 说明 |
| --- | --- | --- |
| `DocumentType` | `name`, `keywords`, `origin` | 文书类型索引，模板录入自动创建 |
| `DocumentTemplate` | `docType`, `code`, `version`, `content` | 模板正文每行一个段落，`#` 开头为标题 |
| `ExpertOpinion` | `docType`, `riskLevel`, `summary`, `suggestion`, `basis` | 专家经验，必须引用已有类型索引 |
| `LegalArticle` | `title`, `articleNo`, `content`, `docTypes`, `status` | 法规条文，按类型与关键词检索 |
| `ParagraphBlock` | `id`, `html`, `text`, `kind` | 文档解析后的格式感知段落；`title / heading / paragraph / table / signature` |
| `UploadedDocument` | `name`, `size`, `format`, `blocks` | 浏览器解析出的待审文书 |
| `DiffRow` | `type`, `oldBlock`, `newBlock`, `oldLine`, `newLine` | 模板 ↔ 待审文书的对齐结果 |
| `ReviewFinding` | `blockId`, `ruleId`, `riskLevel`, `analysis`, `suggestion`, `evidence`, `lawIds`, `opinionIds`, `decision`, `humanNote` | 一条可追溯审核意见 |
| `ReportPayload` | `counts`, `conclusion`, `findings`, `reviewRows` | 生成报告时的不可变快照 |

### 知识库修订规则

```ts
upsertTemplate(input)
  → 校验 docType 非空
  → ensureTypeIndex(input.docType) // 不存在则追加 DocumentType，origin = 'template'
  → 上/下架模板并 persist()

upsertOpinion(input)
  → 校验 input.docType 在 knowledge.types 中存在
  → 保存专家意见并 persist()
```

`localStorage` 键为 `zhongyin-legal-knowledge-v1`，仅存储知识库四类数组，不存储上传的原始文件或审查会话。

## 3. 三步状态机

`session` 的主要字段：`step`（0 / 1 / 2）、`phase`、`document`、`templateMatch`、`diffRows`、`findings`、`report`、`processIndex`。

`phase` 与界面：

| phase | 含义 | 界面 |
| --- | --- | --- |
| `idle` | 尚未上传 | `UploadPanel` |
| `matching` | 模板召回中 | `RagProcessing phase="matching"` |
| `ready` | 匹配 + Diff 完成 | 步骤 1（Diff） |
| `reviewing` | 逐段检索与生成审核意见中 | `RagProcessing phase="reviewing"` |
| `review` | 审核意见待 / 已人工复核 | 步骤 2（`ReviewCanvas`） |
| `summarizing` | 凝练结论与组装报告 | `RagProcessing phase="summarizing"` |
| `report` | 报告快照已生成 | 步骤 3（`ReportPreview`） |

动作由 `src/services/workflow.ts` 提供：`startDocumentMatch`、`runReview`、`setFindingDecision`、`toggleFindingDecision`、`updateFindingNote`、`acceptAllPending`、`addManualFinding`、`removeManualFinding`、`runSummary`、`resetWorkspace`。

守卫与快照：

- `runToken` 防止旧异步任务覆盖新流程；
- 步骤框点击 `goToStep()`：未复核时禁止进入总结步骤并提示；有历史 `report` 时可直接回看；
- 任何复核决定、批注或手动意见修改都会让已生成的 `report` 失效；
- `buildReportPayload()` 生成包含采纳意见 / 法规快照 / 复核记录的 `ReportPayload`，后续知识库编辑不会改变既有报告。

## 4. 文档解析

`src/utils/document.ts`：

- 纯文本 / Markdown：`parsePlainText()` 按非空行拆段；`#` 标题、首行合同名、`第X条` / `一、` 条款标题、`（以下无正文）` 签章行有独立 `kind`。
- HTML / DOCX 结果：`parseHtmlToBlocks()` 用 `DOMParser` 按块级元素拆段，保留 `p / h1-h6 / strong / table / ul / ol` 等语义；`DOMPurify.sanitize()` 禁止 `script / iframe / form / img` 等与事件处理器。
- DOCX：动态 `import('mammoth')` → `convertToHtml({ arrayBuffer })` → 净化 → 拆段；仅在用户上传 DOCX 时按需加载。
- 上传校验：单文件 ≤ 10 MB，空文件 / 不支持扩展名 / 无有效文字会通过 `ElMessage` 反馈；不发起上传网络请求。

## 5. 模板召回与 Diff

### matchTemplate()

对每一份模板计算：

```text
score = 文书类型全称命中 * 6
      + 类型索引关键词命中数 * 1.5
      + 模板标签命中数 * 1.5
      + 标题 bigram 相似度 * 10
```

分数最高者被召回，`confidence` 为 0~97 的整数，`signals` 去重后取前 5 个并附召回依据；无任何命中的极端场景会以最近更新的模板以 55% 置信度兜底，并在界面保持可见的匹配度以便审核人判断。

`fillTemplateVariables()` 会用待审文书中相同标签的主体信息（合同编号、甲方、乙方、受托方等）替换模板占位行，再由 `computeDocumentDiff()` 进入 Diff。这样示例合同的差异仅为实质条款变化，不会出现当事人名称噪声。

### DiffViewer

- 对齐：`alignBlocks()` 以“匹配代价 0 / 替换代价 `1.12 - bigramSimilarity` / 增删代价 1”做 DP；动态规划从末尾向前求解，回溯输出 `equal / modified / added / removed`。
- 行内：`diffTextSegments()` 对中英文混排做 tokens 化（单个汉字、英文 / 数字词组、空白、其他符号），用 LCS 输出 `old` 的删除片段与 `new` 的新增片段。超长段（token 乘积 > 150 万）会退化为整段替换，避免卡顿。
- 渲染：默认双栏、仅显示差异；工具栏切换统一视图与显示全部。颜色采用红色系删除、青绿色新增、中和色上下文，并保留行号与符号。

## 6. RAG 审核规则

`src/services/rag.ts` 中 `REVIEW_RULES` 是唯一规则来源。每条规则包含：`id / title / riskLevel / docTypes`、判定函数 `test(text, context)`、证据定位 `evidencePattern`、兜底分析 / 建议、`lawIds`、`opinionIds`。如果专家意见条目被编辑，`runAiReview()` 会读取其最新 `summary / suggestion / riskLevel / issueType`；法规会过滤已废止条目，并补充同类型关键词命中且尚未在规则中的现行法规（最多 2 条）。

| # | 规则 ID | 风险 | 适用类型 |
| --- | --- | --- | --- |
| 1 | `prepay-ratio-high` | 高 | 采购合同 |
| 2 | `delivery-exemption-broad` | 高 | 采购合同 |
| 3 | `delivery-documents-missing`（全篇仅触发一次） | 中 | 采购合同 |
| 4 | `acceptance-deemed-passed` | 高 | 采购合同 |
| 5 | `warranty-period-short` | 中 | 采购合同 |
| 6 | `after-sales-response-weak` | 中 | 采购合同 |
| 7 | `liquidated-damages-cap-low` | 高 | 采购合同 |
| 8 | `liability-imbalance` | 高 | 采购合同 |
| 9 | `confidentiality-limited` | 中 | 采购合同 |
| 10 | `software-license-risk` | 低 | 采购合同 |
| 11 | `arbitration-supplier-seat` | 高 | 采购合同 |
| 12 | `copies-clause-missing` | 低 | 采购合同 |
| 13 | `tech-ip-ownership-unclear` | 高 | 技术服务合同 |
| 14 | `lease-deposit-unclear` | 中 | 房屋租赁合同 |
| 15 | `labor-noncompete-boundary` | 中 | 劳动合同 |

示例采购合同触发前 12 条：高风险 6、中风险 4、低风险 2。每条意见的 `evidence` 均从原文 `pickClause()` 截取，因此既是审阅依据也是可高亮定位的精确文本。`runAiReview()` 不产生直接结论——所有意见初始 `decision = 'pending'`，必须经人工决定。

## 7. 原文增强与人工复核

`ReviewCanvas.vue`：

- 左侧 `.document-paper` 按块渲染原文，标题 / 条款标题 / 段落使用合同文书排版。
- 对每段调用 `decorateHtmlWithFindings(block.html, findings, activeId)`，在已净化的文本节点内插入 `<mark class="finding-mark ...">`，保留粗体与标题；`mark` 的样式通过 scoped 的 `:deep()` 应用。
- 右侧卡片支持风险筛选、采纳 / 驳回切换、撤销、批注输入、人工新增 / 移除、一键采纳待复核；页脚进度条与「生成审核总结」按钮由 `pendingCount` 守卫。
- 点击卡片或段落会滚动并激活对应的原文 / 卡片；证据抽屉用共享知识库读取法规与专家意见完整内容。
- 人工添加意见字段：对应段落、标题、风险等级、问题类型、风险分析、修改建议；与 AI 意见共用后续复核与总结管线。

## 8. 总结、Word 与打印

`ReportPreview.vue` 渲染 `ReportPayload` 快照，屏幕内为 A4 比例文书预览。

`src/services/report.ts`：

- `conclusionFor()` 依据已采纳风险数与最主要问题类型生成高 / 中 / 低 / 无风险结论；全部驳回与零命中也有中性结论；
- `buildReportPayload()` 计算分布、排序已采纳意见（先风险等级，再原文顺序）、关联法规 / 专家意见并记录所有复核行；
- `buildReportDocx()` 使用 `docx` 的 `Document / Paragraph / TextRun / Table / Footer / PageNumber` 生成可编辑文档：标题、信息表、结论框、重点意见（引用、分析、建议、批注、法律依据摘录、专家意见）、复核记录、声明、签章与页码；
- 打印：`src/styles/main.css` 中 `@media print` + `@page { size: A4 }` 隐藏外框只保留 `.print-report`，页面不拆断单条意见与结论框。

## 9. 接入真实内核的建议

1. **模板召回**：将 `matchTemplate()` 替换为调用 `/api/rag/template-match`，响应映射为 `TemplateMatchResult`（`template`, `filledBlocks`, `confidence`, `signals`）。可保留 `localFallback`。
2. **逐段审核**：将 `runAiReview()` 替换为流式接口（SSE / fetch stream）；每到达一条意见就追加到 `session.findings` 并更新 `processIndex`，保留人工复核字段默认 `pending`、`humanNote = ''`。
3. **法规 / 专家意见检索结果**：真实接口返回引用 ID 时，可直接映射 `lawIds / opinionIds`；若内核返回文本快照，可将 `ReportFinding.laws / opinions` 改为包含完整快照的适配器，以保持报告独立于本地知识库。
4. **文件解析**：大文件 / PDF / OCR 可后端化，但建议沿用 `ParagraphBlock` 接口；只需要返回 `html`（已净化）或结构化块，原文增强、Diff 与高亮仍可沿用。
5. **Word 出文**：当前 `docx` 在浏览器生成足够演示；若需红头、印章图片、复杂域或准确分页，可改由服务端模板引擎生成，前端保持 `ReportPayload` 不变。
6. **持久化**：将 `knowledge.ts` 的 CRUD 函数改为 API，并将 `localStorage` 仅保留为离线演示适配器。

## 10. 测试与工程化

- 单元测试：`tests/*.test.ts`，Vitest + jsdom，5 个文件 20 个用例，覆盖纯函数、规则映射、类型索引、Word Blob 生成。
- 端到端：`scripts/e2e.mjs`，`playwright-core` 启动系统 Chrome headless，对生产构建的预览服务执行 19 项检查；生成 `test-results/e2e-report.docx`、`test-results/e2e-report-print.pdf` 与截图。
- 类型检查：`vue-tsc --noEmit`（TypeScript 6.0.3，与 vue-tsc 3.4.4 兼容）。
- 构建：Vite 8，Element Plus 全量注册（演示优先；若关注首屏体积可改为按需自动导入）。
- VS Code：`.vscode/settings.json` 指定工作区 TypeScript，`extensions.json` 推荐 Volar，`tasks.json` 提供 dev/build/test，`launch.json` 提供 Chrome 调试配置。
