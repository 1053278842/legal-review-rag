<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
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

async function activateFinding(finding: ReviewFinding, scrollCard = false): Promise<void> {
  activeFindingId.value = finding.id
  await nextTick()
  document.getElementById(`paragraph-${finding.blockId}`)?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  })
  if (scrollCard) {
    document.getElementById(`finding-${finding.id}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    })
  }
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
  if (!session.findings.length) return
  const first = session.findings.find((item) => item.decision === 'pending') ?? session.findings[0]
  activeFindingId.value = first.id
  await nextTick()
  document.getElementById(`paragraph-${first.blockId}`)?.scrollIntoView({
    behavior: 'auto',
    block: 'center',
  })
})
</script>

<template>
  <div class="review-canvas" data-testid="review-canvas">
    <section class="document-pane">
      <header class="pane-head">
        <div class="pane-head__title">
          <span class="pane-index">02</span>
          <div>
            <h3>原文增强视图</h3>
            <p>
              {{ session.document?.blocks.length }} 个段落 · {{ flaggedBlockCount }} 段命中审核规则 ·
              点击段落可联动定位右侧意见
            </p>
          </div>
        </div>
        <div class="pane-head__tools">
          <el-checkbox v-model="onlyFlagged">仅看命中段落</el-checkbox>
          <el-button text size="small" :icon="View" @click="resetDocScroll">回到顶部</el-button>
        </div>
      </header>

      <div ref="docScroller" class="document-scroll">
        <div class="paper-shadow">
          <article class="document-paper" aria-label="待审文书原文增强视图">
            <div class="paper-topline">
              <span>待审文书 · 原文增强</span>
              <span>{{ session.document?.name }}</span>
            </div>

            <div
              v-for="view in visibleBlocks"
              :id="`paragraph-${view.block.id}`"
              :key="view.block.id"
              class="doc-block"
              :class="blockClasses(view)"
              :data-block-id="view.block.id"
              @click="handleBlockClick(view.block.id)"
            >
              <span v-if="view.findings.length" class="block-flag">
                {{ RISK_LABEL[topRisk(view.findings)] }} · {{ view.findings.length }} 条
              </span>

              <template v-if="view.block.kind === 'table'">
                <div class="doc-table" v-html="view.html" />
              </template>
              <h2
                v-else-if="view.block.kind === 'title'"
                class="doc-title"
                v-html="view.html"
              />
              <h3
                v-else-if="view.block.kind === 'heading'"
                class="doc-heading"
                v-html="view.html"
              />
              <p
                v-else
                :class="view.block.kind === 'signature' ? 'doc-signature' : 'doc-para'"
                v-html="view.html"
              />
            </div>

            <div class="paper-bottom">
              <span>中银法审 · AI 辅助审核不替代人工专业判断</span>
              <span class="paper-page">— 1 —</span>
            </div>
          </article>
        </div>
      </div>
    </section>

    <aside class="findings-panel">
      <header class="findings-head">
        <div>
          <div class="findings-eyebrow">
            <span />
            EXPERT REVIEW
          </div>
          <h3>审核意见</h3>
          <p>AI 提供可追溯建议，由你逐项确认是否采纳。</p>
        </div>
        <div class="findings-progress" :class="{ 'is-complete': allDecided && session.findings.length > 0 }">
          <strong class="tabular">{{ decidedCount }}<small>/{{ session.findings.length }}</small></strong>
          <span>已复核</span>
        </div>
      </header>

      <div class="progress-line" aria-hidden="true">
        <span :style="{ width: `${reviewPercent}%` }" />
      </div>

      <div class="findings-toolbar">
        <div class="risk-tabs" aria-label="风险等级筛选">
          <button
            v-for="tab in filterTabs"
            :key="tab.value"
            type="button"
            class="risk-tab"
            :class="{ 'is-active': riskFilter === tab.value }"
            @click="riskFilter = tab.value"
          >
            {{ tab.label }}
            <span>{{ riskCounts[tab.value] }}</span>
          </button>
        </div>
        <el-button text type="primary" size="small" :icon="Plus" @click="openManualDialog">
          人工意见
        </el-button>
      </div>

      <div v-if="!session.findings.length" class="findings-empty">
        <span class="findings-empty__icon"><Document /></span>
        <strong>未触发内置风险提示</strong>
        <p>
          基于当前演示规则与知识库，没有发现需要提示的条款。你仍可添加人工审核意见，或直接生成审核总结。
        </p>
      </div>
      <div v-else-if="!filteredFindings.length" class="findings-empty findings-empty--compact">
        <strong>该风险等级下暂无意见</strong>
        <p>切换到“全部”即可查看本份文书的全部审核意见。</p>
        <el-button text type="primary" size="small" @click="riskFilter = 'all'">查看全部</el-button>
      </div>

      <div v-else class="findings-list">
        <article
          v-for="finding in filteredFindings"
          :id="`finding-${finding.id}`"
          :key="finding.id"
          class="finding-card"
          :class="[
            `risk-${finding.riskLevel}`,
            `is-${finding.decision}`,
            { 'is-active': activeFindingId === finding.id },
          ]"
          tabindex="0"
          @click="activateFinding(finding)"
          @keydown.enter="activateFinding(finding)"
        >
          <div class="finding-card__top">
            <span class="zy-risk" :class="`zy-risk--${finding.riskLevel}`">
              {{ RISK_LABEL[finding.riskLevel] }}
            </span>
            <span class="finding-issue">{{ finding.issueType }}</span>
            <span v-if="finding.ruleId === 'manual'" class="finding-manual">
              <EditPen /> 人工
            </span>
            <span class="finding-decision" :class="`decision-${finding.decision}`">
              {{ DECISION_LABEL[finding.decision] }}
            </span>
          </div>

          <h4>{{ finding.title }}</h4>
          <p class="finding-analysis">{{ finding.analysis }}</p>

          <div class="finding-suggestion">
            <span>修改建议</span>
            <p>{{ finding.suggestion }}</p>
          </div>

          <div class="finding-citations">
            <button
              type="button"
              class="citation-chip"
              :disabled="!evidenceLaws.length"
              @click.stop="openEvidence(finding)"
            >
              <Reading />
              法规依据
              <b>{{ evidenceLawsFor(finding).length }}</b>
            </button>
            <button
              type="button"
              class="citation-chip"
              :disabled="!evidenceOpinionsFor(finding).length"
              @click.stop="openEvidence(finding)"
            >
              <Collection />
              专家意见
              <b>{{ evidenceOpinionsFor(finding).length }}</b>
            </button>
            <button type="button" class="citation-chip citation-chip--view" @click.stop="openEvidence(finding)">
              查看依据
              <ArrowRight />
            </button>
          </div>

          <el-input
            :model-value="finding.humanNote"
            class="finding-note"
            type="textarea"
            :autosize="{ minRows: 1, maxRows: 3 }"
            placeholder="补充人工复核批注（可选）"
            @focus="activateFinding(finding)"
            @update:model-value="handleNoteUpdate(finding, $event)"
          />

          <div class="finding-actions">
            <el-button
              size="small"
              :type="finding.decision === 'accepted' ? 'success' : 'default'"
              :plain="finding.decision !== 'accepted'"
              :class="{ 'is-picked': finding.decision === 'accepted' }"
              @click.stop="toggleFindingDecision(finding.id, 'accepted')"
            >
              <Check />
              {{ finding.decision === 'accepted' ? '已采纳' : '采纳' }}
            </el-button>
            <el-button
              size="small"
              :type="finding.decision === 'rejected' ? 'danger' : 'default'"
              :plain="finding.decision !== 'rejected'"
              :class="{ 'is-picked': finding.decision === 'rejected' }"
              @click.stop="toggleFindingDecision(finding.id, 'rejected')"
            >
              <Close />
              {{ finding.decision === 'rejected' ? '不采纳' : '驳回' }}
            </el-button>
            <el-button
              v-if="finding.decision !== 'pending'"
              text
              size="small"
              @click.stop="setFindingDecision(finding.id, 'pending')"
            >
              撤销复核
            </el-button>
            <button
              v-if="finding.ruleId === 'manual'"
              type="button"
              class="manual-remove"
              @click.stop="handleRemoveManual(finding)"
            >
              移除
            </button>
          </div>
        </article>
      </div>

      <footer class="findings-footer">
        <div class="footer-progress">
          <span v-if="pendingCount > 0" class="footer-progress__pending">
            <i />
            还需复核 <strong>{{ pendingCount }}</strong> 条意见
          </span>
          <span v-else class="footer-progress__done">
            <Check />
            {{
              session.findings.length
                ? `全部意见已复核 · 采纳 ${acceptedCount} 条`
                : '本次未发现需提示的风险条款'
            }}
          </span>
          <button
            v-if="pendingCount > 0"
            type="button"
            class="accept-all-link"
            @click="handleAcceptAll"
          >
            一键采纳待复核意见
          </button>
        </div>
        <el-button
          class="summary-btn"
          type="primary"
          size="large"
          :disabled="!allDecided"
          data-testid="generate-summary"
          @click="handleGenerateSummary"
        >
          生成审核总结
          <ArrowRight />
        </el-button>
      </footer>
    </aside>

    <el-drawer
      v-model="evidenceOpen"
      size="530px"
      title="审核依据与原文证据"
      append-to-body
      class="evidence-drawer"
    >
      <template v-if="evidenceFinding">
        <div class="detail-kicker">
          <Link />
          TRACEABLE INTELLIGENCE
        </div>
        <h3 class="evidence-title">{{ evidenceFinding.title }}</h3>
        <div class="detail-meta">
          <span class="zy-risk" :class="`zy-risk--${evidenceFinding.riskLevel}`">
            {{ RISK_LABEL[evidenceFinding.riskLevel] }}
          </span>
          <span class="zy-chip">{{ evidenceFinding.issueType }}</span>
          <span class="zy-chip">{{ DECISION_LABEL[evidenceFinding.decision] }}</span>
        </div>

        <section class="detail-section">
          <div class="detail-section__label">原文证据</div>
          <blockquote class="evidence-quote">{{ evidenceFinding.evidence }}</blockquote>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">审查分析</div>
          <p class="detail-text detail-text--soft">{{ evidenceFinding.analysis }}</p>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">修改建议</div>
          <p class="detail-text">{{ evidenceFinding.suggestion }}</p>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">
            <Reading />
            匹配的法律法规条文
            <span class="detail-count">{{ evidenceLaws.length }}</span>
          </div>
          <div v-if="evidenceLaws.length" class="citation-stack">
            <article v-for="law in evidenceLaws" :key="law.id" class="law-citation">
              <div class="law-citation__head">
                <span class="law-seal">法</span>
                <div>
                  <strong>《{{ law.title }}》{{ law.articleNo }}</strong>
                  <small>{{ law.category }} · {{ law.issuingAuthority }} · {{ law.effectiveDate }} 施行</small>
                </div>
              </div>
              <p>{{ law.content }}</p>
            </article>
          </div>
          <p v-else class="evidence-empty-note">该意见未关联法规条文，可结合以下专家意见判断。</p>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">
            <Collection />
            匹配的专家意见
            <span class="detail-count">{{ evidenceOpinions.length }}</span>
          </div>
          <div v-if="evidenceOpinions.length" class="citation-stack">
            <article v-for="opinion in evidenceOpinions" :key="opinion.id" class="expert-citation">
              <span class="zy-chip zy-chip--brand">{{ opinion.issueType }}</span>
              <strong>{{ opinion.title }}</strong>
              <p>{{ opinion.summary }}</p>
              <div class="expert-citation__suggest">建议：{{ opinion.suggestion }}</div>
              <small>{{ opinion.basis }} · {{ opinion.source }}</small>
            </article>
          </div>
          <p v-else class="evidence-empty-note">该意见由人工补充，暂无关联的专家意见条目。</p>
        </section>

        <div class="detail-disclaimer">
          以上匹配结果为纯前端演示规则输出，仅用于展示可追溯的审核交互；法规条文请以官方发布的最新文本为准，专家经验不构成正式法律意见。
        </div>

        <div class="drawer-actions">
          <el-button type="primary" @click="evidenceOpen = false">返回审核</el-button>
        </div>
      </template>
    </el-drawer>

    <el-dialog
      v-model="manualOpen"
      title="添加人工审核意见"
      width="660px"
      align-center
      destroy-on-close
      append-to-body
    >
      <el-form
        ref="manualFormRef"
        :model="manualForm"
        :rules="manualRules"
        label-position="top"
        @submit.prevent
      >
        <el-form-item label="对应原文段落" prop="blockId">
          <el-select v-model="manualForm.blockId" filterable placeholder="选择需要补充意见的段落" style="width: 100%">
            <el-option
              v-for="option in paragraphOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="意见标题" prop="title">
            <el-input v-model="manualForm.title" maxlength="42" show-word-limit placeholder="概括本条风险点" />
          </el-form-item>
          <el-form-item label="风险等级" prop="riskLevel">
            <el-select v-model="manualForm.riskLevel" style="width: 100%">
              <el-option v-for="level in RISK_ORDER" :key="level" :label="RISK_LABEL[level]" :value="level" />
            </el-select>
          </el-form-item>
          <el-form-item label="问题类型" prop="issueType" class="span-2">
            <el-input v-model="manualForm.issueType" maxlength="20" placeholder="例如：价款支付、交付验收、违约责任" />
          </el-form-item>
          <el-form-item label="风险分析" prop="analysis" class="span-2">
            <el-input
              v-model="manualForm.analysis"
              type="textarea"
              :rows="3"
              placeholder="说明该条款可能带来的法律或商业风险"
            />
          </el-form-item>
          <el-form-item label="修改建议" prop="suggestion" class="span-2">
            <el-input
              v-model="manualForm.suggestion"
              type="textarea"
              :rows="3"
              placeholder="给出可执行的条款修改或谈判建议"
            />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="manualOpen = false">取消</el-button>
          <el-button type="primary" @click="submitManualFinding">
            <Plus />
            添加到审核意见
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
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
  background: #fff;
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
