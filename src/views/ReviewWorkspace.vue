<script setup lang="ts">
import { computed } from 'vue'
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
      '更换文书将清空本次模板比对、审核复核及已生成的审核意见书，确认继续吗？',
      '更换待审文书',
      {
        type: 'warning',
        confirmButtonText: '清空并重新上传',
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
  <div class="review-page">
    <header class="review-heading">
      <div class="review-heading__copy">
        <div class="review-eyebrow">
          <span />
          SMART LEGAL REVIEW · 法规智能审查
        </div>
        <h1>合同智能审查</h1>
        <p>上传一份文书，自动匹配标准模板，逐段检索法规与专家意见，由人工复核后生成正式审核意见书。</p>
      </div>
      <div class="review-heading__meta">
        <span class="engine-pill">
          <i />
          本地规则化 RAG · 演示运行
        </span>
        <span class="local-pill">
          <Lock />
          数据不出浏览器
        </span>
      </div>
    </header>

    <section class="workflow-card" aria-label="审查流程">
      <div class="workflow-label">
        <span>REVIEW WORKFLOW</span>
        <strong>审查流程</strong>
        <small>点击已完成步骤可回看</small>
      </div>
      <el-steps
        class="workflow-steps"
        :active="session.step"
        finish-status="success"
        align-center
      >
        <el-step
          v-for="(item, index) in SESSION_STEPS"
          :key="item.title"
          :title="item.title"
          :description="item.description"
          @click="goToStep(index)"
        />
      </el-steps>
    </section>

    <section class="review-stage" aria-live="polite">
      <Transition name="stage-swap" mode="out-in">
        <RagProcessing
          v-if="session.phase === 'matching'"
          key="processing-matching"
          phase="matching"
          :active-index="session.processIndex"
          :document-name="session.document?.name"
        />

        <RagProcessing
          v-else-if="session.phase === 'reviewing'"
          key="processing-reviewing"
          phase="reviewing"
          :active-index="session.processIndex"
          :document-name="session.document?.name"
        />

        <RagProcessing
          v-else-if="session.phase === 'summarizing'"
          key="processing-summarizing"
          phase="summarizing"
          :active-index="session.processIndex"
          :document-name="session.document?.name"
        />

        <UploadPanel
          v-else-if="!session.document || !session.templateMatch"
          key="upload"
          @file="handleFile"
          @sample="handleSample"
        />

        <div
          v-else-if="session.step === 0"
          key="diff-stage"
          class="diff-stage"
        >
          <section class="match-banner" data-testid="match-banner">
            <div class="match-banner__icon">
              <Stamp />
            </div>
            <div class="match-banner__main">
              <div class="match-banner__eyebrow">
                <span>RAG TEMPLATE MATCH</span>
                <em><CircleCheck /> 模板比对完成</em>
              </div>
              <div class="match-banner__title">
                <h2>{{ session.templateMatch.template.name }}</h2>
                <span class="zy-chip zy-chip--brand">{{ session.templateMatch.template.docType }}</span>
                <span class="zy-chip">{{ session.templateMatch.template.version }}</span>
                <span class="zy-chip zy-chip--gold">{{ session.templateMatch.template.owner }}</span>
              </div>
              <div class="match-banner__signals">
                <span class="signal-label">召回信号</span>
                <span
                  v-for="signal in session.templateMatch.signals"
                  :key="signal"
                  class="signal-tag"
                >
                  {{ signal }}
                </span>
                <span class="signal-note">基于标题语义、类型关键词及文书结构综合判定</span>
              </div>
            </div>

            <div class="match-banner__score">
              <div
                class="score-ring"
                :style="{
                  background: `conic-gradient(var(--brand-600) 0 ${session.templateMatch.confidence}%, #efdfd8 ${session.templateMatch.confidence}% 100%)`,
                }"
              >
                <span>
                  <strong class="tabular">{{ session.templateMatch.confidence }}</strong>
                  <small>%</small>
                </span>
              </div>
              <small>模板匹配度</small>
            </div>

            <div class="match-banner__doc">
              <span>待审文书</span>
              <strong :title="session.document.name">{{ session.document.name }}</strong>
              <small>
                {{ session.document.blocks.length }} 个段落 ·
                {{ formatFileSize(session.document.size) }}
              </small>
            </div>
          </section>

          <div class="diff-stage__viewer">
            <DiffViewer
              :rows="session.diffRows"
              :template-label="templateLabel"
              :document-name="session.document.name"
            />
          </div>

          <footer class="stage-actionbar">
            <div class="actionbar-info">
              <span class="actionbar-ready"><CircleCheck /></span>
              <div>
                <strong>已完成条款级对齐</strong>
                <p>
                  识别出 {{ diffSummary.modified }} 处修改、{{ diffSummary.added }} 处新增、{{
                    diffSummary.removed
                  }}
                  处缺失，下一步将按段落匹配法规与专家意见。
                </p>
              </div>
            </div>
            <div class="actionbar-buttons">
              <el-button :icon="RefreshLeft" @click="confirmRestart">更换文书</el-button>
              <el-button
                type="primary"
                size="large"
                data-testid="start-review"
                @click="beginReview"
              >
                开始 AI 审核
                <ArrowRight />
              </el-button>
            </div>
          </footer>
        </div>

        <ReviewCanvas
          v-else-if="session.step === 1"
          key="review-canvas-stage"
        />

        <ReportPreview
          v-else-if="session.step === 2 && session.report"
          key="report-stage"
        />

        <div v-else key="fallback-stage" class="stage-fallback">
          <Document />
          <strong>当前步骤暂不可用</strong>
          <p>请从第一步重新上传文书，或点击上方已完成步骤返回查看。</p>
        </div>
      </Transition>
    </section>
  </div>
</template>

<style scoped>
.review-page {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 11px;
}

.review-heading {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
}

.review-heading__copy {
  min-width: 0;
}

.review-eyebrow {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 5px;
  color: var(--brand-700);
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.14em;
}

.review-eyebrow > span {
  width: 17px;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--brand-700), var(--gold-500));
}

.review-heading h1 {
  color: var(--ink-900);
  font-size: 25px;
  font-weight: 750;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.review-heading p {
  margin-top: 4px;
  color: var(--ink-500);
  font-size: 11.5px;
  line-height: 1.65;
}

.review-heading__meta {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  padding-bottom: 2px;
}

.engine-pill,
.local-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 27px;
  padding: 0 10px;
  border: 1px solid var(--line-soft);
  border-radius: 999px;
  color: var(--ink-500);
  background: rgba(255, 253, 249, 0.75);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.engine-pill i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green-500);
  box-shadow: 0 0 0 3px rgba(76, 150, 123, 0.13);
}

.local-pill :deep(svg) {
  width: 11px;
  height: 11px;
  color: var(--brand-600);
}

.workflow-card {
  display: flex;
  min-height: 68px;
  flex: 0 0 auto;
  align-items: center;
  gap: 20px;
  padding: 10px 22px 9px 19px;
  border: 1px solid var(--line-soft);
  border-radius: 15px;
  background:
    radial-gradient(circle at 99% 0, rgba(224, 174, 108, 0.14), transparent 24%),
    var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.workflow-label {
  display: flex;
  width: 134px;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 1px;
  padding-right: 18px;
  border-right: 1px solid var(--line-soft);
}

.workflow-label span {
  color: var(--brand-700);
  font-size: 8px;
  font-weight: 750;
  letter-spacing: 0.14em;
}

.workflow-label strong {
  color: var(--ink-800);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.45;
}

.workflow-label small {
  color: var(--ink-400);
  font-size: 8.5px;
  white-space: nowrap;
}

.workflow-steps {
  min-width: 0;
  flex: 1;
}

.workflow-steps :deep(.el-step) {
  cursor: pointer;
}

.workflow-steps :deep(.el-step__head) {
  color: var(--ink-300);
}

.workflow-steps :deep(.el-step__icon) {
  width: 27px;
  height: 27px;
  border-width: 1.5px;
  background: #fffdfa;
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 12px;
  font-weight: 700;
  transition:
    color 0.2s ease,
    background 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.workflow-steps :deep(.el-step__head.is-process) {
  color: #fff;
  border-color: var(--brand-700);
}

.workflow-steps :deep(.el-step__head.is-process .el-step__icon) {
  border-color: var(--brand-700);
  color: #fff;
  background: linear-gradient(145deg, #b62636, #861321);
  box-shadow: 0 5px 12px rgba(136, 19, 31, 0.25);
}

.workflow-steps :deep(.el-step__head.is-success),
.workflow-steps :deep(.el-step__head.is-finish) {
  color: var(--brand-700);
  border-color: var(--brand-700);
}

.workflow-steps :deep(.el-step__head.is-success .el-step__icon),
.workflow-steps :deep(.el-step__head.is-finish .el-step__icon) {
  border-color: #d49a9d;
  color: var(--brand-700);
  background: #fbefed;
}

.workflow-steps :deep(.el-step__head.is-wait .el-step__icon) {
  color: var(--ink-400);
  border-color: #dfd3cb;
  background: #fffdfa;
}

.workflow-steps :deep(.el-step__head.is-success .el-step__line),
.workflow-steps :deep(.el-step__head.is-finish .el-step__line) {
  background: linear-gradient(90deg, #d7a0a4, #e9d4d0);
}

.workflow-steps :deep(.el-step__head.is-wait .el-step__line) {
  background: #eee5de;
}

.workflow-steps :deep(.el-step__line) {
  top: 13px;
  height: 1px;
}

.workflow-steps :deep(.el-step__main) {
  padding-top: 2px;
}

.workflow-steps :deep(.el-step__title) {
  margin-bottom: 1px;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.5;
}

.workflow-steps :deep(.el-step__title.is-process) {
  color: var(--ink-900);
  font-weight: 750;
}

.workflow-steps :deep(.el-step__title.is-success),
.workflow-steps :deep(.el-step__title.is-finish) {
  color: var(--brand-700);
}

.workflow-steps :deep(.el-step__title.is-wait) {
  color: var(--ink-400);
}

.workflow-steps :deep(.el-step__description) {
  padding: 0 8px;
  font-size: 9px;
  line-height: 1.5;
}

.workflow-steps :deep(.el-step__description.is-process) {
  color: var(--ink-500);
}

.workflow-steps :deep(.el-step__description.is-success),
.workflow-steps :deep(.el-step__description.is-finish) {
  color: var(--ink-500);
}

.workflow-steps :deep(.el-step__description.is-wait) {
  color: var(--ink-400);
}

.review-stage {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.review-stage > * {
  width: 100%;
  min-height: 0;
  flex: 1;
}

.diff-stage {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
}

.match-banner {
  display: flex;
  min-height: 74px;
  flex: 0 0 auto;
  align-items: center;
  gap: 13px;
  padding: 11px 16px 11px 14px;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  border-radius: 15px;
  background:
    radial-gradient(circle at 97% 0, rgba(220, 169, 102, 0.17), transparent 24%),
    linear-gradient(100deg, #fff9f3, #fffdfa 64%);
  box-shadow: var(--shadow-card);
}

.match-banner__icon {
  display: inline-flex;
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #edcfd1;
  border-radius: 12px;
  color: var(--brand-700);
  background: linear-gradient(145deg, #fff8f4, #f9e5e4);
  box-shadow: inset 0 1px rgba(255, 255, 255, 0.8);
}

.match-banner__icon :deep(svg) {
  width: 21px;
  height: 21px;
}

.match-banner__main {
  min-width: 0;
  flex: 1;
}

.match-banner__eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 2px;
  color: var(--brand-700);
  font-size: 8px;
  font-weight: 750;
  letter-spacing: 0.14em;
}

.match-banner__eyebrow em {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--green-700);
  font-style: normal;
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0;
}

.match-banner__eyebrow em :deep(svg) {
  width: 11px;
  height: 11px;
}

.match-banner__title {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
}

.match-banner__title h2 {
  overflow: hidden;
  max-width: 100%;
  color: var(--ink-900);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.match-banner__signals {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 4px;
  color: var(--ink-400);
  font-size: 9.5px;
}

.signal-label {
  color: var(--ink-500);
  font-weight: 600;
}

.signal-tag {
  padding: 2px 6px;
  border: 1px solid #ebded5;
  border-radius: 5px;
  color: #7b655d;
  background: rgba(255, 252, 247, 0.8);
  font-size: 9px;
  line-height: 1.35;
}

.signal-note {
  padding-left: 4px;
  color: var(--ink-400);
  font-size: 9px;
  white-space: nowrap;
}

.match-banner__score {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 0 14px;
  border-right: 1px solid var(--line-soft);
  border-left: 1px solid var(--line-soft);
}

.score-ring {
  display: flex;
  width: 43px;
  height: 43px;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}

.score-ring > span {
  display: flex;
  width: 35px;
  height: 35px;
  align-items: baseline;
  justify-content: center;
  border-radius: 50%;
  background: #fffdf9;
  color: var(--brand-800);
  line-height: 35px;
}

.score-ring strong {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 14px;
  font-weight: 700;
}

.score-ring small {
  font-size: 8px;
}

.match-banner__score > small {
  color: var(--ink-400);
  font-size: 8.5px;
  white-space: nowrap;
}

.match-banner__doc {
  display: flex;
  width: 162px;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 2px;
  padding-left: 2px;
}

.match-banner__doc span {
  color: var(--ink-400);
  font-size: 8.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.match-banner__doc strong {
  overflow: hidden;
  color: var(--ink-700);
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.match-banner__doc small {
  color: var(--ink-400);
  font-size: 9px;
}

.diff-stage__viewer {
  min-height: 0;
  flex: 1;
}

.stage-actionbar {
  display: flex;
  min-height: 54px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 8px 10px 8px 16px;
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  background: var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.actionbar-info {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 9px;
}

.actionbar-ready {
  display: inline-flex;
  width: 27px;
  height: 27px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #cde4d8;
  border-radius: 8px;
  color: var(--green-700);
  background: var(--green-50);
}

.actionbar-ready :deep(svg) {
  width: 14px;
  height: 14px;
}

.actionbar-info strong {
  display: block;
  color: var(--ink-800);
  font-size: 11.5px;
  font-weight: 700;
  line-height: 1.4;
}

.actionbar-info p {
  overflow: hidden;
  color: var(--ink-500);
  font-size: 9.5px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.actionbar-buttons {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.actionbar-buttons .el-button {
  min-height: 36px;
  padding: 8px 15px;
}

.actionbar-buttons .el-button--primary {
  min-height: 39px;
  padding: 9px 19px;
}

.actionbar-buttons .el-button--primary :deep(svg) {
  width: 13px;
  height: 13px;
  margin-left: 6px;
}

.stage-fallback {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--line);
  border-radius: 16px;
  color: var(--ink-500);
  background: var(--surface-warm);
}

.stage-fallback :deep(svg) {
  width: 32px;
  height: 32px;
  margin-bottom: 10px;
  color: var(--brand-400, var(--brand-500));
}

.stage-fallback strong {
  color: var(--ink-800);
  font-size: 14px;
}

.stage-fallback p {
  margin-top: 5px;
  font-size: 11.5px;
}

.stage-swap-enter-active,
.stage-swap-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.stage-swap-enter-from {
  opacity: 0;
  transform: translateY(7px);
}

.stage-swap-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

@media (max-width: 1220px) {
  .review-heading p {
    max-width: 720px;
  }

  .match-banner__doc {
    display: none;
  }

  .signal-note {
    display: none;
  }
}

@media (max-width: 1080px) {
  .review-heading__meta {
    display: none;
  }

  .workflow-label {
    display: none;
  }

  .workflow-card {
    padding-right: 14px;
    padding-left: 14px;
  }
}

@media (max-width: 980px) {
  .review-page {
    height: auto;
    min-height: 100%;
  }

  .review-stage {
    flex: none;
    min-height: 540px;
  }

  .app-content.is-review {
    overflow-y: auto;
    display: block;
  }

  .app-content.is-review > :deep(*) {
    min-height: 100%;
  }
}

@media (max-width: 740px) {
  .review-heading p {
    display: none;
  }

  .workflow-steps :deep(.el-step__description) {
    display: none;
  }

  .match-banner__score {
    display: none;
  }

  .match-banner__signals {
    display: none;
  }

  .stage-actionbar {
    align-items: stretch;
    flex-direction: column;
  }

  .actionbar-buttons {
    justify-content: flex-end;
  }
}
</style>
