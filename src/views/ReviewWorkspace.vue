<script setup lang="ts">
import { computed, nextTick, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ArrowRight,
  CircleCheck,
  Document,
  Lock,
  RefreshLeft,
  Stamp,
} from '@element-plus/icons-vue'
import DiffViewer from '../components/review/DiffViewer.vue'
import RagProcessing from '../components/review/RagProcessing.vue'
import ReportPreview from '../components/review/ReportPreview.vue'
import ReviewCanvas from '../components/review/ReviewCanvas.vue'
import UploadPanel from '../components/review/UploadPanel.vue'
import { buildSampleDocument } from '../data/sample'
import {
  allFindingsDecided,
  resetWorkspace,
  runReview,
  runSummary,
  startDocumentMatch,
} from '../services/workflow'
import { session } from '../stores/session'
import { parseUploadedDocument } from '../utils/document'
import { summarizeDiff } from '../utils/diff'
import { formatFileSize } from '../utils/format'
import { SESSION_STEPS } from '../utils/labels'


watch(
  () => session.step,
  async () => {
    await nextTick()
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.app-content')?.scrollTo({ top: 0 }))
  },
)

const diffSummary = computed(() => summarizeDiff(session.diffRows))
const isProcessing = computed(() =>
  ['matching', 'reviewing', 'summarizing'].includes(session.phase),
)
const processingPhase = computed<'matching' | 'reviewing' | 'summarizing'>(() => {
  if (session.phase === 'matching') return 'matching'
  if (session.phase === 'reviewing') return 'reviewing'
  return 'summarizing'
})
const templateLabel = computed(() =>
  session.templateMatch
    ? `${session.templateMatch.template.name} ${session.templateMatch.template.version}`
    : '',
)
const currentTitle = computed(() => {
  if (!session.document || !session.templateMatch) return '合同智能审查'
  return SESSION_STEPS[session.step]?.title ?? 'AI 审核'
})

async function handleSample(): Promise<void> {
  if (isProcessing.value) return
  try {
    await startDocumentMatch(buildSampleDocument())
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '示例载入失败，请重试。')
  }
}

async function handleFile(file: File): Promise<void> {
  if (isProcessing.value) return
  try {
    const document = await parseUploadedDocument(file)
    await startDocumentMatch(document)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '文书解析失败，请检查文件格式后重试。')
  }
}

async function beginReview(): Promise<void> {
  if (isProcessing.value) return
  try {
    await runReview()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : 'AI 审核启动失败，请重试。')
  }
}

async function beginSummary(): Promise<void> {
  if (isProcessing.value) return
  try {
    await runSummary()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '审核总结生成失败，请重试。')
  }
}

async function confirmRestart(): Promise<void> {
  if (isProcessing.value || !session.document) return
  try {
    await ElMessageBox.confirm(
      '重置将清空本次模板比对、审核复核及已生成的审核意见书，确认继续吗？',
      '重置本次审查',
      {
        type: 'warning',
        confirmButtonText: '清空并重置',
        cancelButtonText: '继续查看当前文书',
      },
    )
    resetWorkspace()
  } catch {
    // 用户取消
  }
}

function goToStep(target: number): void {
  if (isProcessing.value) return

  if (target === 0) {
    if (session.document && session.templateMatch) session.step = 0
    return
  }

  if (target === 1) {
    if (!session.document || !session.templateMatch) return
    const reviewHasRun =
      session.findings.length > 0 || session.phase === 'review' || session.phase === 'report'
    if (reviewHasRun) {
      session.step = 1
    } else {
      void beginReview()
    }
    return
  }

  if (target === 2) {
    if (!session.document || !session.templateMatch) return
    if (session.report) {
      session.step = 2
      session.phase = 'report'
      return
    }
    if (!allFindingsDecided()) {
      ElMessage.warning('请先完成全部审核意见的人工复核，再生成审核总结。')
      return
    }
    void beginSummary()
  }
}
</script>

<template>
  <div class="review-page" :class="{ 'is-upload': !session.document || !session.templateMatch, 'is-diff': session.document && session.templateMatch && session.step === 0, 'is-review': session.document && session.templateMatch && session.step === 1 }">
    <header class="review-heading">
      <h1>{{ currentTitle }}</h1>
    </header>

    <nav class="flow-steps" aria-label="审查流程">
      <template v-for="(item, index) in SESSION_STEPS" :key="item.title">
        <button
          type="button"
          class="flow-step"
          :class="{ 'is-done': index < session.step, 'is-current': index === session.step, 'is-future': index > session.step }"
          @click="goToStep(index)"
        >
          <span class="flow-step__circle"><template v-if="index < session.step">✓</template><span v-else class="flow-step__number">{{ index + 1 }}</span></span>
          <span class="flow-step__label">{{ item.title }}</span>
        </button>
        <span v-if="index < SESSION_STEPS.length - 1" class="flow-step__sep" aria-hidden="true">›</span>
      </template>
    </nav>

    <section class="review-stage" aria-live="polite">
      <Transition name="stage-swap" mode="out-in">
        <RagProcessing v-if="session.phase === 'matching'" key="matching" phase="matching" :active-index="session.processIndex" :document-name="session.document?.name" />
        <RagProcessing v-else-if="session.phase === 'reviewing'" key="reviewing" phase="reviewing" :active-index="session.processIndex" :document-name="session.document?.name" />
        <RagProcessing v-else-if="session.phase === 'summarizing'" key="summarizing" phase="summarizing" :active-index="session.processIndex" :document-name="session.document?.name" />

        <UploadPanel v-else-if="!session.document || !session.templateMatch" key="upload" @file="handleFile" @sample="handleSample" />

        <div v-else-if="session.step === 0" key="diff-stage" class="diff-stage">
          <section class="match-summary" data-testid="match-banner">
            <div class="match-summary__main">
              <div class="match-summary__title">
                <h2>{{ session.templateMatch.template.name }} <span>{{ session.templateMatch.template.version }}</span></h2>
              </div>
              <p>{{ session.templateMatch.template.docType }} · 匹配信号：{{ session.templateMatch.signals.join(' / ') }} · 条款结构 {{ session.document.blocks.length }} 段</p>
            </div>
            <div class="match-summary__doc">
              <small>待审文书</small><strong :title="session.document.name">{{ session.document.name }}</strong><span>{{ session.document.blocks.length }} 段 · {{ formatFileSize(session.document.size) }}</span>
            </div>
            <div class="match-summary__score"><small>匹配度</small><strong class="tabular">{{ session.templateMatch.confidence }}%</strong></div>
          </section>

          <div class="diff-stage__viewer">
            <DiffViewer :rows="session.diffRows" :template-label="templateLabel" :document-name="session.document.name">
              <template #toolbar-actions>
                <span class="diff-toolbar__actions">
                  <el-button :icon="RefreshLeft" data-testid="reset-review" @click="confirmRestart">重置</el-button>
                  <el-button type="primary" data-testid="start-review" @click="beginReview">开始 AI 审核 <ArrowRight /></el-button>
                </span>
              </template>
            </DiffViewer>
          </div>
        </div>

        <ReviewCanvas v-else-if="session.step === 1" key="review-canvas-stage" />
        <ReportPreview v-else-if="session.step === 2 && session.report" key="report-stage" />
        <div v-else key="fallback-stage" class="stage-fallback"><Document /><strong>当前步骤暂不可用</strong><p>请从第一步重新上传文书，或点击上方已完成步骤返回查看。</p></div>
      </Transition>
    </section>
  </div>
</template>

<style scoped>
.review-page { display: flex; height: 100%; min-height: 0; flex-direction: column; padding: 5px 24px 24px; background: var(--canvas); color: var(--ink-900); }
.review-page.is-diff, .review-page.is-review { height: auto; min-height: calc(100vh - 96px); }
.review-page.is-diff .review-stage, .review-page.is-review .review-stage { flex: none; min-height: auto; }
.review-page.is-diff .diff-stage { min-height: calc(100vh - 312px); }
.review-page.is-review .final-canvas { height: auto; align-items: start; }
.review-heading { flex: 0 0 auto; }
.review-heading h1 { margin: 3px 0 0; color: var(--ink-900); font-size: 26px; font-weight: 700; line-height: 1.25; letter-spacing: 0; }
.flow-steps { display: grid; height: 48px; flex: 0 0 48px; align-items: center; grid-template-columns: 1fr auto 1fr auto 1fr; margin-top: 14px; padding: 0 50px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.flow-step { display: flex; align-items: center; gap: 10px; justify-self: center; padding: 0; border: 0; background: transparent; color: var(--ink-500); cursor: pointer; font: inherit; font-size: 14px; }
.flow-step:first-of-type { justify-self: start; }
.flow-step:last-of-type { justify-self: end; }
.flow-step__circle { display: inline-grid; width: 24px; height: 24px; flex: 0 0 24px; place-items: center; border: 1px solid var(--risk-future); border-radius: 50%; background: var(--surface); color: var(--ink-500); font-size: 12px; line-height: 1; }
.flow-step__number { display: block; line-height: 1; transform: translate(0.5px, -0.75px); font-variant-numeric: tabular-nums; }
.flow-step__label { white-space: nowrap; }
.flow-step.is-done .flow-step__circle { border-color: transparent; background: var(--brand-50); color: var(--brand-700); font-weight: 700; }
.flow-step.is-done .flow-step__label { color: #47514d; font-weight: 500; }
.flow-step.is-current .flow-step__circle { border-color: var(--brand-700); background: var(--brand-700); color: #fff; font-weight: 600; }
.flow-step.is-current .flow-step__label { color: var(--brand-700); font-weight: 700; }
.flow-step__sep { color: #7d8d86; font-size: 18px; line-height: 1; }
.flow-step:focus-visible { border-radius: 5px; outline: 2px solid rgba(165,29,43,.45); outline-offset: 4px; }
.review-stage { display: flex; min-height: 0; flex: 1; padding-top: 12px; }
.review-stage > :deep(*) { min-height: 0; flex: 1; }
.diff-stage { display: flex; min-height: 0; flex-direction: column; gap: 8px; }
.match-summary { display: flex; min-height: 74px; align-items: center; gap: 24px; padding: 12px 24px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.match-summary__main { min-width: 0; flex: 1; }
.match-summary__title h2 { margin: 0; font-size: 16px; font-weight: 700; line-height: 1.45; }
.match-summary__title h2 span { margin-left: 4px; color: var(--ink-700); font-size: 13px; font-weight: 600; }
.match-summary__main p { margin-top: 4px; overflow: hidden; color: var(--ink-500); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.match-summary__doc { display: flex; max-width: 260px; flex-direction: column; align-items: flex-end; color: var(--ink-700); font-size: 12px; line-height: 1.55; }
.match-summary__doc small { color: var(--ink-500); font-size: 11px; }
.match-summary__doc strong { max-width: 100%; overflow: hidden; font-size: 13px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.match-summary__score { display: flex; align-items: baseline; gap: 10px; padding-left: 20px; border-left: 1px solid var(--line-soft); }
.match-summary__score small { color: var(--ink-500); font-size: 12px; }
.match-summary__score strong { color: var(--brand-700); font-size: 30px; line-height: 1; letter-spacing: -.02em; }
.diff-stage__viewer { min-height: 0; flex: 1; overflow: hidden; }
.stage-actionbar { display: flex; min-height: 48px; flex: 0 0 48px; align-items: center; justify-content: space-between; padding: 0 8px 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.actionbar-info { display: flex; align-items: center; gap: 8px; color: var(--ink-700); font-size: 13px; }
.actionbar-info svg { width: 16px; color: var(--green-700); }
.actionbar-buttons { display: flex; gap: 8px; }
.stage-fallback { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: var(--ink-500); }
.stage-fallback svg { width: 24px; }
.stage-swap-enter-active, .stage-swap-leave-active { transition: opacity .12s ease; }
.stage-swap-enter-from, .stage-swap-leave-to { opacity: 0; }
@media (max-width: 1180px) { .flow-steps { padding: 0 28px; } .match-summary__doc { display: none; } }

.diff-toolbar__actions { display: inline-flex; align-items: center; gap: 8px; margin-left: 4px; padding-left: 12px; border-left: 1px solid var(--line-soft); }
.diff-toolbar__actions .el-button { min-height: 32px; padding: 5px 13px; }
.diff-toolbar__actions .el-button + .el-button { margin-left: 0; }
</style>
