<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import {
  ArrowRight,
  Check,
  Close,
  Collection,
  Document,
  EditPen,
  Link,
  Plus,
  Reading,
  View,
} from '@element-plus/icons-vue'
import type { ReviewFinding, RiskLevel } from '../../types'
import {
  acceptAllPending,
  addManualFinding,
  removeManualFinding,
  runSummary,
  setFindingDecision,
  toggleFindingDecision,
  updateFindingNote,
} from '../../services/workflow'
import { session } from '../../stores/session'
import { findLaw, findOpinion } from '../../stores/knowledge'
import { decorateHtmlWithFindings } from '../../utils/highlight'
import { truncate } from '../../utils/format'
import {
  DECISION_LABEL,
  RISK_LABEL,
  RISK_ORDER,
} from '../../utils/labels'

type RiskFilter = 'all' | RiskLevel

const riskFilter = ref<RiskFilter>('all')
const onlyFlagged = ref(false)
const activeFindingId = ref<string | null>(null)
const docScroller = ref<HTMLElement | null>(null)

const findingsByBlock = computed(() => {
  const map = new Map<string, ReviewFinding[]>()
  for (const finding of session.findings) {
    const list = map.get(finding.blockId) ?? []
    list.push(finding)
    map.set(finding.blockId, list)
  }
  return map
})

function topRisk(findings: ReviewFinding[]): RiskLevel {
  return RISK_ORDER.find((level) => findings.some((item) => item.riskLevel === level)) ?? 'low'
}

const blockViews = computed(() => {
  const blocks = session.document?.blocks ?? []
  return blocks.map((block) => {
    const findings = findingsByBlock.value.get(block.id) ?? []
    return {
      block,
      findings,
      tone: findings.length ? topRisk(findings) : null,
      allRejected: findings.length > 0 && findings.every((item) => item.decision === 'rejected'),
      html: decorateHtmlWithFindings(block.html, findings, activeFindingId.value),
    }
  })
})

const visibleBlocks = computed(() =>
  onlyFlagged.value ? blockViews.value.filter((view) => view.findings.length > 0) : blockViews.value,
)
const flaggedBlockCount = computed(
  () => blockViews.value.filter((view) => view.findings.length > 0).length,
)

const riskCounts = computed(() => {
  const counts: Record<RiskFilter, number> = {
    all: session.findings.length,
    high: 0,
    medium: 0,
    low: 0,
  }
  for (const finding of session.findings) counts[finding.riskLevel] += 1
  return counts
})

const filterTabs = computed(() => [
  { value: 'all' as RiskFilter, label: '全部' },
  ...RISK_ORDER.map((level) => ({ value: level as RiskFilter, label: RISK_LABEL[level] })),
])

const filteredFindings = computed(() =>
  riskFilter.value === 'all'
    ? session.findings
    : session.findings.filter((finding) => finding.riskLevel === riskFilter.value),
)
const currentFinding = computed(
  () =>
    filteredFindings.value.find((finding) => finding.id === activeFindingId.value) ??
    filteredFindings.value[0] ??
    null,
)

const decidedCount = computed(
  () => session.findings.filter((finding) => finding.decision !== 'pending').length,
)
const pendingCount = computed(() => session.findings.length - decidedCount.value)
const allDecided = computed(() => pendingCount.value === 0)
const reviewPercent = computed(() =>
  session.findings.length ? Math.round((decidedCount.value / session.findings.length) * 100) : 100,
)
const acceptedCount = computed(
  () => session.findings.filter((finding) => finding.decision === 'accepted').length,
)

function blockClasses(view: (typeof blockViews.value)[number]): string[] {
  const active = view.findings.some((finding) => finding.id === activeFindingId.value)
  return [
    `is-${view.block.kind}`,
    view.tone ? `has-findings risk-${view.tone}` : '',
    view.allRejected ? 'is-all-rejected' : '',
    active ? 'is-active' : '',
  ].filter(Boolean)
}

function scrollDocTo(blockId: string, behavior: ScrollBehavior = 'smooth'): void {
  const scroller = docScroller.value
  const target = document.getElementById(`paragraph-${blockId}`)
  if (!scroller || !target) return
  const scrollerRect = scroller.getBoundingClientRect()
  const targetRect = target.getBoundingClientRect()
  const top = scroller.scrollTop + targetRect.top - scrollerRect.top - Math.max(24, (scroller.clientHeight - targetRect.height) / 2)
  scroller.scrollTo({ top: Math.max(0, top), behavior })
}

async function activateFinding(finding: ReviewFinding, _scrollCard = false): Promise<void> {
  activeFindingId.value = finding.id
  await nextTick()
  scrollDocTo(finding.blockId)
}

function handleBlockClick(blockId: string): void {
  const list = findingsByBlock.value.get(blockId)
  if (!list?.length) return
  const preferred =
    list.find((finding) => finding.decision === 'pending') ?? list[0]
  void activateFinding(preferred, true)
}

function resetDocScroll(): void {
  if (docScroller.value) docScroller.value.scrollTop = 0
}

function handleAcceptAll(): void {
  if (!pendingCount.value) return
  const count = pendingCount.value
  acceptAllPending()
  ElMessage.success(`已采纳 ${count} 条待复核意见，可继续生成审核总结。`)
}

function handleNoteUpdate(finding: ReviewFinding, value: string): void {
  updateFindingNote(finding.id, value)
}

function moveFinding(direction: -1 | 1): void {
  const list = filteredFindings.value
  const index = list.findIndex((finding) => finding.id === currentFinding.value?.id)
  const next = list[index + direction]
  if (!next) return
  void activateFinding(next)
}

function handleGlobalKeydown(event: KeyboardEvent): void {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  if (evidenceOpen.value || manualOpen.value) return
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select, [contenteditable="true"], .el-dialog, .el-drawer')) return
  event.preventDefault()
  moveFinding(event.key === 'ArrowLeft' ? -1 : 1)
}

async function handleGenerateSummary(): Promise<void> {
  if (!allDecided.value) {
    ElMessage.warning(`还有 ${pendingCount.value} 条审核意见待复核。`)
    return
  }
  try {
    await runSummary()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '生成审核总结失败，请重试。')
  }
}

/* ---------- 审核依据抽屉 ---------- */
const evidenceFindingId = ref<string | null>(null)
const evidenceOpen = computed({
  get: () => evidenceFindingId.value !== null,
  set: (value: boolean) => {
    if (!value) evidenceFindingId.value = null
  },
})
const evidenceFinding = computed(
  () => session.findings.find((finding) => finding.id === evidenceFindingId.value) ?? null,
)
const evidenceLaws = computed(() =>
  (evidenceFinding.value?.lawIds ?? [])
    .map((id) => findLaw(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item)),
)
const evidenceOpinions = computed(() =>
  (evidenceFinding.value?.opinionIds ?? [])
    .map((id) => findOpinion(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item)),
)

function evidenceLawsFor(finding: ReviewFinding) {
  return finding.lawIds
    .map((id) => findLaw(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function evidenceOpinionsFor(finding: ReviewFinding) {
  return finding.opinionIds
    .map((id) => findOpinion(id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function openEvidence(finding: ReviewFinding): void {
  evidenceFindingId.value = finding.id
}

/* ---------- 人工添加意见 ---------- */
const manualOpen = ref(false)
const manualFormRef = ref<FormInstance>()
const manualForm = reactive({
  blockId: '',
  title: '',
  riskLevel: 'medium' as RiskLevel,
  issueType: '人工复核',
  analysis: '',
  suggestion: '',
})
const manualRules: FormRules = {
  blockId: [{ required: true, message: '请选择意见对应的原文段落', trigger: 'change' }],
  title: [{ required: true, message: '请填写意见标题', trigger: 'blur' }],
  riskLevel: [{ required: true, message: '请选择风险等级', trigger: 'change' }],
  issueType: [{ required: true, message: '请填写问题类型', trigger: 'blur' }],
  analysis: [{ required: true, message: '请填写风险分析', trigger: 'blur' }],
  suggestion: [{ required: true, message: '请填写修改建议', trigger: 'blur' }],
}

const paragraphOptions = computed(() =>
  (session.document?.blocks ?? []).map((block, index) => ({
    value: block.id,
    label: `第 ${index + 1} 段 · ${truncate(block.text, 39)}`,
  })),
)

function openManualDialog(): void {
  manualForm.blockId =
    session.findings.find((finding) => finding.id === activeFindingId.value)?.blockId ??
    session.document?.blocks[0]?.id ??
    ''
  manualForm.title = ''
  manualForm.riskLevel = 'medium'
  manualForm.issueType = '人工复核'
  manualForm.analysis = ''
  manualForm.suggestion = ''
  manualOpen.value = true
}

async function submitManualFinding(): Promise<void> {
  const valid = await manualFormRef.value?.validate().catch(() => false)
  if (!valid) return
  const added = addManualFinding({ ...manualForm })
  if (!added) {
    ElMessage.error('无法添加人工审核意见，请确认已上传文书且段落仍然存在。')
    return
  }
  riskFilter.value = 'all'
  manualOpen.value = false
  ElMessage.success('人工审核意见已添加。')
  await nextTick()
  void activateFinding(added, true)
}

async function handleRemoveManual(finding: ReviewFinding): Promise<void> {
  try {
    await ElMessageBox.confirm('确认移除这条人工审核意见吗？该操作不可撤销。', '移除人工意见', {
      type: 'warning',
      confirmButtonText: '确认移除',
      cancelButtonText: '取消',
    })
    removeManualFinding(finding.id)
    if (activeFindingId.value === finding.id) activeFindingId.value = null
    if (evidenceFindingId.value === finding.id) evidenceFindingId.value = null
    ElMessage.success('人工意见已移除。')
  } catch {
    // 取消操作
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleGlobalKeydown)
  if (session.findings.length) {
    const first = session.findings.find((item) => item.decision === 'pending') ?? session.findings[0]
    activeFindingId.value = first.id
    await nextTick()
    scrollDocTo(first.blockId, 'auto')
  }
})

onBeforeUnmount(() => window.removeEventListener('keydown', handleGlobalKeydown))

watch(riskFilter, () => {
  const list = filteredFindings.value
  if (!list.some((finding) => finding.id === activeFindingId.value)) {
    activeFindingId.value = list[0]?.id ?? null
  }
})
</script>

<template>
  <div class="review-canvas final-canvas" data-testid="review-canvas">
    <section class="document-pane">
      <header class="doc-header">
        <div class="doc-header__file">
          <strong>{{ session.document?.name }}</strong>
        </div>
        <el-checkbox v-model="onlyFlagged">仅查看命中段落</el-checkbox>
      </header>
      <div ref="docScroller" class="document-scroll">
        <div class="paper-shadow">
          <article class="document-paper" aria-label="待审文书原文增强视图">
            <div class="paper-topline"><span>办公设备采购合同 · 原文</span><span>第 2 页 / 共 5 页</span></div>
            <div v-for="view in visibleBlocks" :id="`paragraph-${view.block.id}`" :key="view.block.id" class="doc-block" :class="blockClasses(view)" :data-block-id="view.block.id" @click="handleBlockClick(view.block.id)">
              <span v-if="view.findings.length" class="block-flag">{{ RISK_LABEL[topRisk(view.findings)] }} · {{ view.findings.length }} 条</span>
              <div v-if="view.block.kind === 'table'" class="doc-table" v-html="view.html" />
              <h2 v-else-if="view.block.kind === 'title'" class="doc-title" v-html="view.html" />
              <h3 v-else-if="view.block.kind === 'heading'" class="doc-heading" v-html="view.html" />
              <p v-else :class="view.block.kind === 'signature' ? 'doc-signature' : 'doc-para'" v-html="view.html" />
            </div>
            <div class="paper-bottom"><span>中银法审 · AI 辅助审核不替代人工专业判断</span><span class="paper-page">— 2 —</span></div>
          </article>
        </div>
      </div>
    </section>

    <aside class="findings-panel">
      <header class="review-head">
        <h3>审核意见</h3>
        <span class="review-progress tabular">已复核 {{ decidedCount }} / {{ session.findings.length }}</span>
      </header>
      <div class="progress-line" aria-hidden="true"><span :style="{ width: `${reviewPercent}%` }" /></div>
      <div class="risk-toolbar">
        <div class="risk-tabs" aria-label="风险等级筛选">
          <button v-for="tab in filterTabs" :key="tab.value" type="button" class="risk-tab" :class="{ 'is-active': riskFilter === tab.value }" @click="riskFilter = tab.value">{{ tab.label }} {{ riskCounts[tab.value] }}</button>
        </div>
        <button type="button" class="manual-link" @click="openManualDialog">＋ 人工意见</button>
      </div>

      <div v-if="!session.findings.length" class="findings-empty">
        <strong>未触发内置风险提示</strong>
        <p>你仍可添加人工审核意见，或直接生成审核总结。</p>
      </div>
      <div v-else-if="!filteredFindings.length" class="findings-empty">
        <strong>该风险等级下暂无意见</strong>
        <p>切换到“全部”查看全部审核意见。</p>
        <el-button text type="primary" size="small" @click="riskFilter = 'all'">查看全部</el-button>
      </div>
      <div v-else class="opinion-scroll">
        <article v-if="currentFinding" :id="`finding-${currentFinding.id}`" class="opinion-current" :class="[`risk-${currentFinding.riskLevel}`, `is-${currentFinding.decision}`]">
          <img v-if="currentFinding.decision === 'accepted'" class="decision-stamp decision-stamp--accepted" src="/brand/stamp-approved.png" alt="审核通过" aria-label="采纳印章" />
          <img v-else-if="currentFinding.decision === 'rejected'" class="decision-stamp decision-stamp--rejected" src="/brand/stamp-rejected.png" alt="审核未通过" aria-label="驳回印章" />
          <div class="opinion-top">
            <span class="risk-text" :class="`risk-text--${currentFinding.riskLevel}`">{{ RISK_LABEL[currentFinding.riskLevel] }}</span>
            <span class="opinion-issue">{{ currentFinding.issueType }}</span>
            <span v-if="currentFinding.ruleId === 'manual'" class="manual-flag">人工</span>
          </div>
          <h4>{{ currentFinding.title }}</h4>
          <section class="opinion-section"><div class="opinion-label">风险分析</div><p>{{ currentFinding.analysis }}</p></section>
          <section class="opinion-section"><div class="opinion-label">修改建议</div><p>{{ currentFinding.suggestion }}</p></section>
          <div class="opinion-references">
            <span>原文 {{ currentFinding.evidence?.slice(0, 6) || '相关条款' }} · 法规依据 {{ evidenceLawsFor(currentFinding).length }} · 专家意见 {{ evidenceOpinionsFor(currentFinding).length }}</span>
            <button type="button" class="evidence-link" @click="openEvidence(currentFinding)">查看依据 →</button>
          </div>
          <el-input :model-value="currentFinding.humanNote" class="finding-note" type="textarea" :autosize="{ minRows: 1, maxRows: 3 }" placeholder="填写复核批注（选填）" @focus="activateFinding(currentFinding)" @update:model-value="handleNoteUpdate(currentFinding, $event)" />
          <div class="opinion-actions">
            <el-button class="reject-action" :type="currentFinding.decision === 'rejected' ? 'danger' : 'default'" :plain="currentFinding.decision !== 'rejected'" @click.stop="toggleFindingDecision(currentFinding.id, 'rejected')">驳回</el-button>
            <el-button class="accept-action" type="primary" @click.stop="toggleFindingDecision(currentFinding.id, 'accepted')">采纳</el-button>
          </div>
          <div v-if="currentFinding.ruleId === 'manual'" class="opinion-subactions">
            <button type="button" class="manual-remove" @click.stop="handleRemoveManual(currentFinding)">移除人工意见</button>
          </div>
        </article>
      </div>

      <footer class="findings-footer">
        <div class="footer-actions">
          <el-button v-if="pendingCount > 0" class="secondary-accept" data-testid="accept-all" @click="handleAcceptAll">一键复核</el-button>
          <el-button class="summary-btn" type="primary" :disabled="!allDecided" data-testid="generate-summary" @click="handleGenerateSummary">生成审核总结</el-button>
        </div>
      </footer>
    </aside>

    <el-drawer v-model="evidenceOpen" size="552px" :with-header="false" :show-close="false" :close-on-press-escape="false" :close-on-click-modal="true" append-to-body class="evidence-drawer">
      <template v-if="evidenceFinding">
        <h2 class="evidence-title">审核依据</h2>
        <div class="evidence-meta"><span>意见 01 / 12</span><span class="risk-text" :class="`risk-text--${evidenceFinding.riskLevel}`">{{ RISK_LABEL[evidenceFinding.riskLevel] }}</span><span>{{ evidenceFinding.issueType }}</span></div>
        <h3 class="evidence-opinion-title">{{ evidenceFinding.title }}</h3>
        <section class="detail-section"><div class="detail-section__label">原文证据</div><blockquote class="evidence-quote">{{ evidenceFinding.evidence }}</blockquote></section>
        <section class="detail-section"><div class="detail-section__label">风险分析</div><p class="detail-text">{{ evidenceFinding.analysis }}</p></section>
        <section class="detail-section"><div class="detail-section__label">修改建议</div><p class="detail-text">{{ evidenceFinding.suggestion }}</p></section>
        <section class="detail-section"><div class="detail-section__label">匹配的法律法规条文（{{ evidenceLaws.length }}）</div>
          <div v-if="evidenceLaws.length" class="citation-stack"><article v-for="law in evidenceLaws" :key="law.id" class="law-citation"><div class="law-citation__head"><strong>《{{ law.title }}》{{ law.articleNo }}</strong><small>{{ law.category }} · 现行有效</small></div><p>“{{ law.content }}”</p></article></div>
          <p v-else class="evidence-empty-note">该意见未关联法规条文。</p>
        </section>
        <section class="detail-section"><div class="detail-section__label">专家意见（{{ evidenceOpinions.length }}）</div>
          <div v-if="evidenceOpinions.length" class="citation-stack"><article v-for="opinion in evidenceOpinions" :key="opinion.id" class="expert-citation"><strong>{{ opinion.title }}</strong><span>{{ opinion.docType }} · {{ opinion.issueType }}</span><p>{{ opinion.summary }}</p></article></div>
          <p v-else class="evidence-empty-note">该意见由人工补充，暂无关联的专家意见条目。</p>
        </section>
        <div class="detail-disclaimer">审核辅助参考，不构成正式法律意见</div>
      </template>
    </el-drawer>

    <el-dialog v-model="manualOpen" title="添加人工审核意见" width="660px" align-center destroy-on-close append-to-body>
      <el-form ref="manualFormRef" :model="manualForm" :rules="manualRules" label-position="top" @submit.prevent>
        <el-form-item label="对应原文段落" prop="blockId"><el-select v-model="manualForm.blockId" filterable placeholder="选择需要补充意见的段落" style="width: 100%"><el-option v-for="option in paragraphOptions" :key="option.value" :label="option.label" :value="option.value" /></el-select></el-form-item>
        <div class="form-grid">
          <el-form-item label="意见标题" prop="title"><el-input v-model="manualForm.title" maxlength="42" show-word-limit placeholder="概括本条风险点" /></el-form-item>
          <el-form-item label="风险等级" prop="riskLevel"><el-select v-model="manualForm.riskLevel" style="width: 100%"><el-option v-for="level in RISK_ORDER" :key="level" :label="RISK_LABEL[level]" :value="level" /></el-select></el-form-item>
          <el-form-item label="问题类型" prop="issueType" class="span-2"><el-input v-model="manualForm.issueType" maxlength="20" placeholder="例如：价款支付、交付验收、违约责任" /></el-form-item>
          <el-form-item label="风险分析" prop="analysis" class="span-2"><el-input v-model="manualForm.analysis" type="textarea" :rows="3" placeholder="说明该条款可能带来的法律或商业风险" /></el-form-item>
          <el-form-item label="修改建议" prop="suggestion" class="span-2"><el-input v-model="manualForm.suggestion" type="textarea" :rows="3" placeholder="给出可执行的条款修改或谈判建议" /></el-form-item>
        </div>
      </el-form>
      <template #footer><div class="dialog-footer"><el-button @click="manualOpen = false">取消</el-button><el-button type="primary" @click="submitManualFinding">添加到审核意见</el-button></div></template>
    </el-dialog>
  </div>
</template><style scoped>
.review-canvas {
  display: grid;
  height: 100%;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr) 390px;
  gap: 16px;
}

.document-pane,
.findings-panel {
  display: flex;
  min-height: 0;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  border-radius: 16px;
  background: var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.pane-head {
  display: flex;
  min-height: 56px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 15px 9px 17px;
  border-bottom: 1px solid var(--line-soft);
  background: linear-gradient(180deg, #fffaf6, #fffdfa);
}

.pane-head__title {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.pane-index {
  display: inline-flex;
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #efd8da;
  border-radius: 9px;
  color: var(--brand-700);
  background: #fcf1ef;
  font-family: Georgia, serif;
  font-size: 13px;
  font-weight: 700;
}

.pane-head__title h3 {
  color: var(--ink-800);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
}

.pane-head__title p {
  margin-top: 2px;
  overflow: hidden;
  color: var(--ink-400);
  font-size: 10px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pane-head__tools {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.pane-head__tools .el-button {
  padding-right: 5px;
  padding-left: 5px;
}

.document-scroll {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  background:
    radial-gradient(circle at 1px 1px, rgba(119, 85, 70, 0.085) 1px, transparent 0) 0 0 / 16px 16px,
    #f1ebe4;
  scroll-behavior: smooth;
}

.paper-shadow {
  padding: 19px 21px 28px;
}

.document-paper {
  position: relative;
  max-width: 760px;
  padding: 27px 44px 25px;
  margin: 0 auto;
  border: 1px solid #e6d9cb;
  border-radius: 2px;
  color: #2e2725;
  background: #fffdf8;
  box-shadow:
    0 16px 36px rgba(65, 40, 28, 0.11),
    0 2px 5px rgba(65, 40, 28, 0.06);
}

.document-paper::before {
  position: absolute;
  top: 0;
  right: 44px;
  left: 44px;
  height: 2px;
  content: '';
  background: linear-gradient(90deg, transparent, rgba(157, 23, 37, 0.45), transparent);
}

.paper-topline {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 12px;
  margin-bottom: 12px;
  border-bottom: 1px solid #eee2d8;
  color: #ae9b8f;
  font-family: var(--font-sans);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.paper-topline span:last-child {
  overflow: hidden;
  max-width: 58%;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doc-block {
  position: relative;
  padding: 2px 11px 2px 15px;
  margin: 1px -11px 1px -15px;
  border-radius: 5px;
  transition:
    background 0.2s ease,
    box-shadow 0.2s ease,
    opacity 0.2s ease;
}

.doc-block.has-findings {
  cursor: pointer;
  background: linear-gradient(90deg, var(--block-bg), rgba(255, 255, 255, 0) 92%);
  box-shadow: inset 3px 0 var(--block-risk);
}

.doc-block.has-findings.risk-high {
  --block-risk: #b62734;
  --block-bg: rgba(188, 47, 58, 0.065);
}

.doc-block.has-findings.risk-medium {
  --block-risk: #b16b23;
  --block-bg: rgba(190, 119, 39, 0.065);
}

.doc-block.has-findings.risk-low {
  --block-risk: #54758a;
  --block-bg: rgba(86, 122, 142, 0.065);
}

.doc-block.has-findings:hover {
  background: linear-gradient(90deg, var(--block-bg), rgba(255, 255, 255, 0.15) 98%);
}

.doc-block.has-findings.is-active {
  background: linear-gradient(90deg, var(--block-bg), rgba(255, 255, 255, 0.12));
  box-shadow:
    inset 3px 0 var(--block-risk),
    0 0 0 1px rgba(157, 23, 37, 0.07);
}

.doc-block.is-all-rejected {
  background: rgba(246, 241, 236, 0.6);
  box-shadow: inset 3px 0 #d2c5bd;
}

.block-flag {
  position: absolute;
  top: -8px;
  right: 4px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border: 1px solid rgba(255, 255, 255, 0.52);
  border-radius: 5px;
  color: #fff;
  background: var(--block-risk, var(--brand-700));
  box-shadow: 0 3px 8px rgba(78, 20, 22, 0.16);
  font-family: var(--font-sans);
  font-size: 8.5px;
  font-weight: 650;
  letter-spacing: 0.02em;
  line-height: 1;
  pointer-events: none;
  user-select: none;
}

.doc-title {
  margin: 5px 0 19px;
  color: #2c211e;
  font-family: var(--font-serif);
  font-size: 23px;
  font-weight: 700;
  letter-spacing: 0.09em;
  line-height: 1.5;
  text-align: center;
}

.doc-heading {
  margin: 15px 0 3px;
  color: #382c28;
  font-family: var(--font-serif);
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: 0.025em;
  line-height: 1.8;
}

.doc-para {
  margin: 0;
  color: #352d2a;
  font-family: var(--font-serif);
  font-size: 13.5px;
  line-height: 1.95;
  text-align: justify;
  word-break: break-word;
}

.doc-signature {
  margin: 19px 0 2px;
  color: #7b6e66;
  font-family: var(--font-serif);
  font-size: 12px;
  line-height: 1.8;
  text-align: right;
}

.doc-table :deep(table) {
  width: 100%;
  margin: 8px 0;
  border-collapse: collapse;
  font-family: var(--font-serif);
  font-size: 12px;
}

.doc-table :deep(td),
.doc-table :deep(th) {
  padding: 6px 8px;
  border: 1px solid #d9ccc1;
  text-align: left;
}

.doc-block :deep(.finding-mark) {
  padding: 0 1px;
  border-radius: 2px;
  color: inherit;
  transition:
    background 0.2s ease,
    box-shadow 0.2s ease;
}

.doc-block :deep(.finding-mark.risk-high) {
  background: rgba(198, 48, 61, 0.145);
  box-shadow: inset 0 -1.5px 0 rgba(183, 40, 51, 0.78);
}

.doc-block :deep(.finding-mark.risk-medium) {
  background: rgba(204, 131, 46, 0.16);
  box-shadow: inset 0 -1.5px 0 rgba(173, 100, 25, 0.76);
}

.doc-block :deep(.finding-mark.risk-low) {
  background: rgba(93, 133, 156, 0.15);
  box-shadow: inset 0 -1.5px 0 rgba(74, 108, 130, 0.76);
}

.doc-block :deep(.finding-mark.is-active) {
  color: #54151a;
  background: rgba(215, 72, 84, 0.25);
  box-shadow:
    inset 0 -2px 0 rgba(172, 31, 44, 0.9),
    0 0 0 2px rgba(172, 31, 44, 0.08);
}

.doc-block :deep(.finding-mark.risk-medium.is-active) {
  color: #5f3a14;
  background: rgba(223, 158, 76, 0.28);
  box-shadow:
    inset 0 -2px 0 rgba(168, 94, 23, 0.9),
    0 0 0 2px rgba(168, 94, 23, 0.08);
}

.doc-block :deep(.finding-mark.risk-low.is-active) {
  background: rgba(107, 151, 175, 0.27);
  box-shadow:
    inset 0 -2px 0 rgba(74, 108, 130, 0.9),
    0 0 0 2px rgba(74, 108, 130, 0.08);
}

.doc-block :deep(.finding-mark.decision-rejected) {
  opacity: 0.5;
  background: rgba(150, 135, 126, 0.13);
  box-shadow: inset 0 -1px 0 rgba(130, 116, 107, 0.45);
  text-decoration: line-through;
}

.doc-block :deep(.finding-mark.decision-accepted.risk-high) {
  box-shadow: inset 0 -2px 0 rgba(183, 40, 51, 0.96);
}

.paper-bottom {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding-top: 13px;
  margin-top: 23px;
  border-top: 1px solid #eee3da;
  color: #b2a299;
  font-family: var(--font-sans);
  font-size: 8.5px;
  letter-spacing: 0.03em;
}

.paper-page {
  flex: 0 0 auto;
  font-family: Georgia, serif;
  font-size: 10px;
}

.findings-head {
  display: flex;
  min-height: 75px;
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 15px 17px 9px;
  background:
    radial-gradient(circle at 100% 0, rgba(222, 175, 109, 0.15), transparent 32%),
    linear-gradient(180deg, #fffaf5, #fffdfa);
}

.findings-eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
  color: var(--brand-700);
  font-size: 8.5px;
  font-weight: 750;
  letter-spacing: 0.15em;
}

.findings-eyebrow span {
  width: 11px;
  height: 2px;
  background: var(--brand-600);
}

.findings-head h3 {
  color: var(--ink-900);
  font-size: 19px;
  font-weight: 750;
  letter-spacing: -0.015em;
  line-height: 1.35;
}

.findings-head p {
  margin-top: 3px;
  color: var(--ink-500);
  font-size: 10.5px;
  line-height: 1.5;
}

.findings-progress {
  display: flex;
  min-width: 58px;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: center;
  padding: 7px 8px 6px;
  border: 1px solid #f0dddd;
  border-radius: 11px;
  background: #fcf3f1;
}

.findings-progress strong {
  color: var(--brand-700);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 19px;
  font-weight: 700;
  line-height: 1.15;
}

.findings-progress strong small {
  color: var(--ink-400);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 500;
}

.findings-progress span {
  color: var(--ink-500);
  font-size: 9px;
}

.findings-progress.is-complete {
  border-color: #cce5da;
  background: var(--green-50);
}

.findings-progress.is-complete strong {
  color: var(--green-700);
}

.progress-line {
  height: 3px;
  flex: 0 0 auto;
  margin: 0 17px;
  overflow: hidden;
  border-radius: 99px;
  background: #efe6df;
}

.progress-line span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #a11a29, #cf4b56);
  transition: width 0.35s ease;
}

.findings-toolbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
  padding: 10px 13px 9px 16px;
  border-bottom: 1px solid var(--line-soft);
}

.risk-tabs {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: #f7f1ed;
}

.risk-tab {
  padding: 4px 7px;
  border: none;
  border-radius: 6px;
  color: var(--ink-500);
  background: transparent;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background 0.18s ease,
    color 0.18s ease,
    box-shadow 0.18s ease;
}

.risk-tab span {
  margin-left: 2px;
  color: var(--ink-400);
  font-family: Georgia, serif;
  font-size: 11px;
}

.risk-tab:hover {
  color: var(--ink-800);
}

.risk-tab.is-active {
  color: var(--brand-700);
  background: #fffdfb;
  box-shadow: 0 2px 6px rgba(78, 38, 30, 0.08);
}

.risk-tab.is-active span {
  color: var(--brand-600);
}

.findings-toolbar .el-button {
  padding: 4px 3px;
  font-size: 11px;
  white-space: nowrap;
}

.findings-list {
  min-height: 0;
  flex: 1;
  padding: 11px 11px 12px;
  overflow-y: auto;
  background: #f7f3ef;
  scroll-behavior: smooth;
}

.finding-card {
  position: relative;
  padding: 13px 13px 11px;
  margin-bottom: 10px;
  border: 1px solid #ece1da;
  border-left: 3px solid var(--card-risk, #c55b63);
  border-radius: 11px;
  outline: none;
  background: #fffdfa;
  box-shadow: 0 4px 12px rgba(61, 32, 24, 0.04);
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease,
    opacity 0.2s ease,
    transform 0.2s ease;
  cursor: pointer;
}

.finding-card:hover {
  border-color: #dbb6b7;
  border-left-color: var(--card-risk, var(--brand-600));
  box-shadow: 0 8px 20px rgba(75, 30, 28, 0.08);
}

.finding-card:focus-visible {
  box-shadow: 0 0 0 2px rgba(157, 23, 37, 0.24);
}

.finding-card.is-active {
  border-color: #dca8ac;
  border-left-color: var(--card-risk, var(--brand-600));
  background: #fffaf6;
  box-shadow:
    0 10px 24px rgba(83, 27, 29, 0.1),
    inset 0 0 0 1px rgba(157, 23, 37, 0.035);
}

.finding-card.risk-high {
  --card-risk: #b62734;
}

.finding-card.risk-medium {
  --card-risk: #b16b23;
}

.finding-card.risk-low {
  --card-risk: #54758a;
}

.finding-card.is-accepted {
  border-left-color: #3e8b70;
  background: #fcfefa;
}

.finding-card.is-rejected {
  border-left-color: #b9aca5;
  background: #fbf8f5;
}

.finding-card.is-rejected h4,
.finding-card.is-rejected .finding-analysis,
.finding-card.is-rejected .finding-suggestion {
  opacity: 0.68;
}

.finding-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.finding-issue {
  color: var(--ink-500);
  font-size: 10.5px;
  font-weight: 600;
}

.finding-manual {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--brand-600);
  font-size: 9.5px;
}

.finding-manual :deep(svg) {
  width: 10px;
  height: 10px;
}

.finding-decision {
  margin-left: auto;
  color: var(--ink-400);
  font-size: 9.5px;
  font-weight: 650;
  white-space: nowrap;
}

.finding-decision.decision-accepted {
  color: var(--green-700);
}

.finding-decision.decision-rejected {
  color: var(--ink-400);
}

.finding-decision.decision-pending {
  color: var(--brand-600);
}

.finding-card h4 {
  margin: 8px 0 4px;
  color: var(--ink-900);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: -0.005em;
}

.finding-analysis {
  margin: 0;
  color: var(--ink-600);
  font-size: 11px;
  line-height: 1.72;
}

.finding-suggestion {
  padding: 8px 9px;
  margin-top: 9px;
  border-radius: 7px;
  background: #f8f3ee;
}

.finding-suggestion > span {
  display: block;
  margin-bottom: 3px;
  color: var(--brand-700);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.finding-suggestion p {
  margin: 0;
  color: var(--ink-600);
  font-size: 10.5px;
  line-height: 1.68;
}

.finding-citations {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 9px;
}

.citation-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 23px;
  padding: 0 7px;
  border: 1px solid #eee2db;
  border-radius: 6px;
  color: var(--ink-500);
  background: #fffaf7;
  font-family: inherit;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition:
    color 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease;
}

.citation-chip:hover:not(:disabled) {
  border-color: #dcb6b8;
  color: var(--brand-700);
  background: #fdf1f0;
}

.citation-chip:disabled {
  cursor: default;
  opacity: 0.48;
}

.citation-chip :deep(svg) {
  width: 10px;
  height: 10px;
}

.citation-chip b {
  color: var(--brand-700);
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 700;
}

.citation-chip--view {
  margin-left: auto;
  border-color: transparent;
  color: var(--brand-700);
  background: transparent;
}

.finding-note {
  display: block;
  margin-top: 9px;
}

.finding-note :deep(.el-textarea__inner) {
  min-height: 29px !important;
  padding: 5px 8px;
  border-radius: 7px;
  background: #fcf8f4;
  box-shadow: 0 0 0 1px #efe4dc inset;
  font-size: 10.5px;
  line-height: 1.65;
}

.finding-note :deep(.el-textarea__inner:focus) {
  background: var(--surface);
  box-shadow:
    0 0 0 1px #bd7a81 inset,
    0 0 0 3px rgba(157, 23, 37, 0.055);
}

.finding-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 9px;
}

.finding-actions .el-button {
  min-height: 27px;
  padding: 4px 9px;
  font-size: 10.5px;
}

.finding-actions .el-button.is-picked[type='button'] {
  box-shadow: none;
}

.finding-actions .el-button--small:first-child.is-picked {
  --el-button-bg-color: #e7f4ed;
  --el-button-border-color: #c6e0d3;
  --el-button-text-color: var(--green-700);
  --el-button-hover-bg-color: #d8eee3;
  --el-button-hover-border-color: #add3c0;
  --el-button-hover-text-color: var(--green-700);
}

.manual-remove {
  padding: 3px 5px;
  margin-left: auto;
  border: none;
  color: var(--ink-400);
  background: transparent;
  font-family: inherit;
  font-size: 10px;
  cursor: pointer;
}

.manual-remove:hover {
  color: #b32633;
}

.findings-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 34px 34px 42px;
  text-align: center;
  background: #f8f4f0;
}

.findings-empty__icon {
  display: inline-flex;
  width: 46px;
  height: 46px;
  align-items: center;
  justify-content: center;
  margin-bottom: 13px;
  border: 1px solid #d1e5db;
  border-radius: 14px;
  color: var(--green-700);
  background: var(--green-50);
}

.findings-empty__icon :deep(svg) {
  width: 22px;
  height: 22px;
}

.findings-empty strong {
  color: var(--ink-800);
  font-size: 13px;
}

.findings-empty p {
  max-width: 260px;
  margin-top: 6px;
  color: var(--ink-500);
  font-size: 11px;
  line-height: 1.75;
}

.findings-empty--compact {
  padding: 42px 24px;
}

.findings-footer {
  flex: 0 0 auto;
  padding: 11px 14px 13px;
  border-top: 1px solid var(--line-soft);
  background: #fffdfa;
}

.footer-progress {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 9px;
}

.footer-progress__pending,
.footer-progress__done {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ink-500);
  font-size: 10.5px;
  line-height: 1.4;
}

.footer-progress__pending i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--gold-500);
  box-shadow: 0 0 0 3px rgba(201, 155, 87, 0.16);
}

.footer-progress__pending strong {
  color: var(--brand-700);
  font-family: Georgia, serif;
  font-size: 13px;
}

.footer-progress__done {
  color: var(--green-700);
  font-weight: 600;
}

.footer-progress__done :deep(svg) {
  width: 13px;
  height: 13px;
}

.accept-all-link {
  padding: 0;
  border: none;
  color: var(--brand-700);
  background: transparent;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
}

.accept-all-link:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.summary-btn {
  width: 100%;
  min-height: 39px !important;
}

.summary-btn :deep(svg) {
  width: 14px;
  height: 14px;
  margin-left: 6px;
}

/* ---------- Evidence drawer ---------- */
.evidence-title {
  margin: 0;
  color: var(--ink-900);
  font-size: 20px;
  font-weight: 700;
  line-height: 1.48;
}

.evidence-quote {
  padding: 14px 16px 14px 18px;
  margin: 0;
  border-left: 3px solid var(--brand-600);
  border-radius: 0 10px 10px 0;
  color: var(--ink-700);
  background: #fbf3ef;
  font-family: var(--font-serif);
  font-size: 14px;
  line-height: 1.95;
}

.detail-count {
  display: inline-flex;
  min-width: 19px;
  height: 19px;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  border-radius: 99px;
  color: var(--brand-700);
  background: var(--brand-50);
  font-family: Georgia, serif;
  font-size: 11px;
  font-weight: 700;
}

.citation-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.law-citation,
.expert-citation {
  padding: 14px 15px;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: #fffaf7;
}

.law-citation__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.law-seal {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #e9c5c7;
  border-radius: 8px;
  color: var(--brand-700);
  background: #fbeeed;
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 700;
}

.law-citation__head div {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
}

.law-citation__head strong {
  color: var(--ink-800);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.55;
}

.law-citation__head small {
  color: var(--ink-400);
  font-size: 9.5px;
  line-height: 1.5;
}

.law-citation p {
  margin: 10px 0 0;
  color: var(--ink-600);
  font-family: var(--font-serif);
  font-size: 12.5px;
  line-height: 1.95;
  white-space: pre-wrap;
}

.expert-citation {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}

.expert-citation strong {
  color: var(--ink-800);
  font-size: 12.5px;
  font-weight: 650;
  line-height: 1.55;
}

.expert-citation p {
  margin: 0;
  color: var(--ink-600);
  font-size: 11.5px;
  line-height: 1.75;
}

.expert-citation__suggest {
  width: 100%;
  padding: 8px 10px;
  border-radius: 7px;
  color: var(--ink-600);
  background: #f8f3ee;
  font-size: 11px;
  line-height: 1.7;
}

.expert-citation small {
  color: var(--ink-400);
  font-size: 9.5px;
  line-height: 1.6;
}

.evidence-empty-note {
  padding: 12px 14px;
  border: 1px dashed var(--line);
  border-radius: 10px;
  color: var(--ink-400);
  font-size: 11.5px;
  line-height: 1.65;
}

@media (max-width: 1160px) {
  .review-canvas {
    grid-template-columns: minmax(0, 1fr) 360px;
    gap: 12px;
  }

  .document-paper {
    padding-right: 30px;
    padding-left: 30px;
  }

  .pane-head__title p {
    max-width: 360px;
  }
}

@media (max-width: 980px) {
  .review-canvas {
    grid-template-columns: 1fr;
    height: auto;
    overflow: visible;
  }

  .document-pane {
    min-height: 530px;
    max-height: 66vh;
  }

  .findings-panel {
    min-height: 520px;
    max-height: 72vh;
  }
}

@media (max-width: 720px) {
  .pane-head {
    align-items: flex-start;
    flex-direction: column;
  }

  .pane-head__tools {
    width: 100%;
    justify-content: space-between;
  }

  .paper-shadow {
    padding: 13px 10px 20px;
  }

  .document-paper {
    padding: 22px 20px;
  }

  .doc-title {
    font-size: 20px;
  }

  .findings-head p {
    display: none;
  }
}
</style>

<style scoped>
.final-canvas { grid-template-columns: minmax(0, 1fr) 422px; gap: 20px; }
.final-canvas .document-pane, .final-canvas .findings-panel { border: 1px solid var(--line); border-radius: 8px; background: var(--surface); box-shadow: var(--shadow-card); }
.doc-header { display: flex; min-height: 74px; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: 16px; padding: 14px 24px; border-bottom: 1px solid var(--line); }
.doc-header__file { display: flex; min-width: 0; flex-direction: column; gap: 3px; }
.doc-header__file strong { color: var(--ink-900); font-size: 16px; font-weight: 700; line-height: 1.4; }
.doc-header__file small { color: var(--ink-500); font-size: 12px; }
.doc-header .el-checkbox__label { color: var(--ink-700); font-size: 13px; }
.final-canvas .document-scroll { background: var(--palette-card-subtle); }
.final-canvas .paper-shadow { padding: 16px 32px 30px; }
.final-canvas .document-paper { max-width: 678px; padding: 22px 32px 24px; border: 1px solid #e5e7e1; border-radius: 4px; background: var(--surface-warm); box-shadow: none; }
.final-canvas .document-paper::before { display: none; }
.final-canvas .paper-topline { padding-bottom: 10px; margin-bottom: 18px; border-color: #e9e7df; color: var(--ink-500); font-size: 12px; }
.final-canvas .doc-para { color: #2a2d2b; font-family: var(--font-serif); font-size: 15px; line-height: 1.9; }
.final-canvas .doc-heading { margin-top: 20px; color: var(--ink-900); font-family: var(--font-serif); font-size: 19px; line-height: 1.6; }
.final-canvas .doc-title { margin: 8px 0 18px; color: var(--ink-900); font-family: var(--font-serif); font-size: 22px; letter-spacing: .04em; }
.final-canvas .doc-block { padding-top: 3px; padding-bottom: 3px; margin-top: 2px; margin-bottom: 2px; }
.final-canvas .doc-block.has-findings.risk-high { --block-risk: #b24824; --block-bg: #fbedeb; }
.final-canvas .block-flag { top: 2px; height: 18px; border: 0; border-radius: 3px; box-shadow: none; background: transparent; color: #b24824; font-size: 11px; }
.final-canvas .doc-block :deep(.finding-mark) { padding: 0 1px; border-radius: 2px; background: #fbedeb; color: #7d2d2d; text-decoration: none; }
.final-canvas .paper-bottom { display: flex; justify-content: space-between; padding-top: 18px; margin-top: 24px; border-top: 1px solid #ece8e0; color: var(--ink-500); font-size: 12px; }
.review-head { display: flex; flex: 0 0 auto; align-items: baseline; justify-content: space-between; padding: 16px 24px 10px; }
.review-head h3 { margin: 0; color: var(--ink-900); font-size: 19px; font-weight: 700; }
.review-progress { color: var(--brand-700); font-size: 13px; font-weight: 500; }
.final-canvas .progress-line { height: 2px; margin: 0 24px 0; background: #f4f6f3; }
.final-canvas .progress-line > span { display: block; height: 100%; background: var(--brand-700); transition: width .2s ease; }
.risk-toolbar { display: flex; align-items: center; padding: 10px 24px 0; }
.final-canvas .risk-tabs { display: flex; flex: 1; gap: 18px; }
.risk-tab { padding: 4px 0 8px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--ink-700); cursor: pointer; font: inherit; font-size: 13px; white-space: nowrap; }
.risk-tab.is-active { border-bottom-color: var(--brand-700); color: var(--brand-700); font-weight: 600; }
.manual-link { border: 0; background: transparent; color: var(--brand-700); cursor: pointer; font: inherit; font-size: 13px; white-space: nowrap; }
.opinion-scroll { min-height: 0; flex: 1; overflow-y: auto; }
.opinion-current { padding: 16px 24px 0; }
.opinion-top { display: flex; align-items: center; gap: 10px; }
.risk-text { color: var(--risk-high); font-size: 12px; font-weight: 600; }
.risk-text--medium { color: var(--risk-medium); }
.risk-text--low { color: var(--risk-low); }
.opinion-issue { color: var(--ink-700); font-size: 12px; }
.opinion-status { margin-left: auto; color: var(--risk-medium); font-size: 12px; }
.opinion-status.decision-accepted { color: var(--green-700); }
.opinion-status.decision-rejected { color: var(--ink-500); }
.opinion-current h4 { margin: 9px 0 10px; color: var(--ink-900); font-size: 18px; font-weight: 700; line-height: 1.5; }
.opinion-current h4 + .opinion-section { padding-top: 14px; border-top: 1px solid var(--line-soft); }
.opinion-section { margin-top: 15px; }
.opinion-label { margin-bottom: 5px; color: var(--ink-700); font-size: 12px; font-weight: 600; }
.opinion-section p { margin: 0; color: var(--ink-800); font-size: 14px; line-height: 1.85; }
.opinion-references { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 22px; color: var(--ink-500); font-size: 12px; }
.opinion-references > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.evidence-link { border: 0; background: transparent; color: var(--brand-700); cursor: pointer; font: inherit; font-size: 13px; font-weight: 500; white-space: nowrap; }
.finding-note { margin-top: 22px; }
.finding-note :deep(.el-textarea__inner) { min-height: 40px !important; padding: 10px 14px; border-radius: 6px; background: var(--surface-soft); box-shadow: inset 0 0 0 1px var(--line) !important; color: var(--ink-800); font-size: 13px; line-height: 1.6; }
.opinion-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 22px; }
.opinion-actions .el-button { width: 100%; min-height: 40px; margin-left: 0; border-radius: 6px; }
.opinion-actions .accept-action { border-color: var(--brand-700); background: var(--brand-700); }
.opinion-subactions { display: flex; justify-content: space-between; margin-top: 8px; color: var(--ink-500); font-size: 12px; }
.opinion-subactions button { padding: 0; border: 0; background: none; color: var(--ink-500); cursor: pointer; font: inherit; }
.final-canvas .findings-footer { flex: 0 0 auto; padding: 0 24px 24px; border-top: 1px solid var(--line); background: var(--surface); }
.footer-progress { display: flex; align-items: center; justify-content: space-between; padding: 12px 0 10px; color: var(--ink-500); font-size: 12px; }
.footer-progress strong { color: var(--ink-900); font-weight: 600; }
.accept-all-link { border: 0; background: transparent; color: var(--brand-700); cursor: pointer; font: inherit; font-size: 12px; }
.summary-btn { width: 100%; height: 40px; }
.summary-btn.is-disabled { background: #e8f1f6 !important; border-color: #e8f1f6 !important; color: #66706c !important; }
.findings-empty { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; color: var(--ink-500); text-align: center; font-size: 13px; }
.findings-empty strong { color: var(--ink-800); font-size: 15px; }
.evidence-drawer { background: var(--surface); }
.evidence-title { margin: 24px 32px 0; color: var(--ink-900); font-size: 22px; font-weight: 700; }
.evidence-meta { display: flex; align-items: center; gap: 12px; margin: 12px 32px 0; color: var(--ink-500); font-size: 12px; }
.evidence-opinion-title { margin: 6px 32px 0; color: var(--ink-900); font-size: 14px; font-weight: 600; line-height: 1.6; }
.detail-section { margin: 22px 32px 0; }
.detail-section__label { margin-bottom: 8px; color: var(--ink-900); font-size: 13px; font-weight: 700; }
.evidence-quote { margin: 0; padding: 14px 18px; border-left: 3px solid var(--brand-700); border-radius: 4px; background: var(--brand-50); color: var(--brand-900); font-family: var(--font-serif); font-size: 14px; line-height: 1.8; }
.detail-text { margin: 0; color: var(--ink-800); font-size: 14px; line-height: 1.8; }
.citation-stack { display: flex; flex-direction: column; gap: 8px; }
.law-citation, .expert-citation { padding: 12px 14px; border-radius: 6px; background: var(--surface-soft); }
.law-citation__head { display: flex; justify-content: space-between; gap: 12px; }
.law-citation__head strong, .expert-citation strong { color: var(--ink-900); font-size: 13px; font-weight: 700; }
.law-citation__head small, .expert-citation span { color: var(--green-700); font-size: 12px; }
.law-citation p, .expert-citation p { margin: 8px 0 0; color: var(--ink-700); font-size: 13px; line-height: 1.8; }
.detail-disclaimer { position: absolute; bottom: 28px; left: 32px; color: var(--ink-500); font-size: 12px; }
.evidence-empty-note { margin: 0; color: var(--ink-500); font-size: 13px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
.form-grid .span-2 { grid-column: 1 / -1; }
.dialog-footer { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 1180px) { .final-canvas { grid-template-columns: minmax(0, 1fr) 390px; gap: 14px; } .opinion-current, .review-head, .risk-toolbar { padding-right: 18px; padding-left: 18px; } .findings-footer { padding-right: 18px; padding-left: 18px; } }


/* single opinion final pass */
.final-canvas .doc-header { min-height: 54px; padding: 10px 24px; }
.final-canvas .opinion-current { position: relative; padding-bottom: 18px; }
.final-canvas .opinion-scroll { overflow: visible; flex: none; }
.final-canvas .findings-panel { overflow: visible; }
.final-canvas .opinion-current h4 { padding-right: 112px; }
.decision-stamp { position: absolute; z-index: 2; height: auto; opacity: .58; pointer-events: none; user-select: none; mix-blend-mode: multiply; }
.decision-stamp--accepted { top: 62px; right: 16px; width: 144px; transform: rotate(-6deg); }
.decision-stamp--rejected { top: 70px; right: 8px; width: 154px; transform: rotate(-4deg); }
.final-canvas .findings-footer { padding: 12px 24px 20px; }
.footer-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.footer-actions .el-button { margin-left: 0; }
.footer-actions .secondary-accept { width: auto; min-height: 36px; padding: 7px 16px; border-color: var(--line-strong); color: var(--ink-700); background: var(--surface); font-size: 13px; }
.footer-actions .summary-btn { width: auto; min-width: 160px; height: 40px; padding: 8px 24px; flex: 1; }
</style>