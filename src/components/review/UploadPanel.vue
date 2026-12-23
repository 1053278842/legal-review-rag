<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { UploadFile, UploadInstance } from 'element-plus'
import {
  ArrowRight,
  CircleCheck,
  Collection,
  Document,
  Files,
  Lock,
  MagicStick,
  Reading,
  UploadFilled,
} from '@element-plus/icons-vue'
import { knowledge } from '../../stores/knowledge'

const emit = defineEmits<{
  file: [file: File]
  sample: []
}>()

const uploadRef = ref<UploadInstance>()
const isDragging = ref(false)

const assets = computed(() => [
  { label: '法规条文', value: knowledge.laws.length, icon: Reading },
  { label: '专家意见', value: knowledge.opinions.length, icon: Collection },
  { label: '标准模板', value: knowledge.templates.length, icon: Files },
])

function handleChange(uploadFile: UploadFile): void {
  const raw = uploadFile.raw
  if (raw) emit('file', raw)
  void nextTick(() => uploadRef.value?.clearFiles())
}

function handleDrag(isOver: boolean): void {
  isDragging.value = isOver
}
</script>

<template>
  <div class="upload-stage" data-testid="upload-stage">
    <section class="upload-card">
      <div class="upload-card__watermark" aria-hidden="true">法</div>
      <div class="upload-card__top">
        <div>
          <div class="upload-eyebrow">
            <span />
            01 / START WITH A DOCUMENT
          </div>
          <h2>从一份待审文书开始</h2>
          <p>
            系统将自动识别文书类型、召回匹配模板，并以代码式 Diff
            呈现条款变化，随后进入逐段 AI 审核与人工复核。
          </p>
        </div>
        <div class="upload-trust">
          <Lock />
          <span>纯本地解析</span>
        </div>
      </div>

      <el-upload
        ref="uploadRef"
        class="document-uploader"
        :class="{ 'is-dragging': isDragging }"
        drag
        action="#"
        accept=".docx,.txt,.md,.markdown,.html,.htm"
        :auto-upload="false"
        :show-file-list="false"
        :on-change="handleChange"
        @dragenter="handleDrag(true)"
        @dragleave="handleDrag(false)"
        @drop="handleDrag(false)"
      >
        <div class="uploader-inner">
          <div class="uploader-illustration">
            <span class="uploader-halo" />
            <span class="uploader-file">
              <span class="uploader-file__fold" />
              <UploadFilled />
            </span>
          </div>
          <strong>拖拽文书至此，或 <em>点击选择文件</em></strong>
          <span class="uploader-desc">
            支持 DOCX、TXT、Markdown、HTML · 单个文件不超过 10 MB
          </span>
          <div class="uploader-types">
            <span>采购合同</span>
            <span>技术服务合同</span>
            <span>租赁合同</span>
            <span>法律文书</span>
          </div>
        </div>
      </el-upload>

      <div class="upload-handoff">
        <div class="upload-handoff__item">
          <span class="handoff-step">1</span>
          <div>
            <strong>模板召回</strong>
            <small>自动识别类型并对照标准条款</small>
          </div>
        </div>
        <span class="handoff-line" />
        <div class="upload-handoff__item">
          <span class="handoff-step">2</span>
          <div>
            <strong>逐段审核</strong>
            <small>匹配法规与专家意见，由人工确认</small>
          </div>
        </div>
        <span class="handoff-line" />
        <div class="upload-handoff__item">
          <span class="handoff-step">3</span>
          <div>
            <strong>总结出文</strong>
            <small>生成审核意见书，支持 Word 与打印</small>
          </div>
        </div>
      </div>
    </section>

    <aside class="upload-aside">
      <section class="sample-card">
        <div class="sample-card__head">
          <div class="sample-eyebrow">
            <MagicStick />
            QUICK START
          </div>
          <span class="sample-tag">内置示例</span>
        </div>

        <div class="sample-preview" aria-hidden="true">
          <div class="sample-preview__seal">示例</div>
          <div class="sample-preview__title">办公设备采购合同</div>
          <div class="sample-preview__meta">合同编号：HY-CG-2026-017</div>
          <span class="preview-line preview-line--long" />
          <span class="preview-line preview-line--mid" />
          <span class="preview-line preview-line--long" />
          <span class="preview-line preview-line--short" />
          <span class="preview-line preview-line--mid" />
        </div>

        <h3>没有现成的合同？</h3>
        <p>
          载入一份由标准模板改写而来的办公设备采购合同，立即体验完整审查流程。
        </p>
        <el-button
          class="sample-btn"
          type="primary"
          size="large"
          data-testid="load-sample"
          @click="emit('sample')"
        >
          <MagicStick />
          <span>载入示例合同</span>
          <ArrowRight class="sample-btn__arrow" />
        </el-button>
        <div class="sample-facts">
          <span><b>9</b> 处修改</span>
          <i />
          <span><b>1</b> 处新增</span>
          <i />
          <span><b>2</b> 处缺失</span>
        </div>
      </section>

      <section class="assets-card">
        <div class="assets-card__title">
          <span>DEMO KNOWLEDGE</span>
          <small>演示知识库已就绪</small>
        </div>
        <div class="assets-grid">
          <div v-for="asset in assets" :key="asset.label" class="asset-item">
            <span class="asset-item__icon"><component :is="asset.icon" /></span>
            <strong class="tabular">{{ asset.value }}</strong>
            <small>{{ asset.label }}</small>
          </div>
        </div>
        <p class="assets-note">
          <CircleCheck />
          示例数据已载入；所有新增与修改仅保存在本机浏览器。
        </p>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.upload-stage {
  display: grid;
  height: 100%;
  min-height: 0;
  grid-template-columns: minmax(0, 1.52fr) minmax(286px, 0.68fr);
  gap: 16px;
  overflow: auto;
}

.upload-card {
  position: relative;
  display: flex;
  min-height: 100%;
  flex-direction: column;
  padding: 28px 30px 24px;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-xl);
  background:
    radial-gradient(circle at 98% 3%, rgba(224, 169, 103, 0.12), transparent 23%),
    linear-gradient(180deg, #fffdf9 0%, #fffbf7 100%);
  box-shadow: var(--shadow-card);
}

.upload-card::before {
  position: absolute;
  top: 0;
  left: 30px;
  width: 64px;
  height: 3px;
  border-radius: 0 0 4px 4px;
  content: '';
  background: linear-gradient(90deg, var(--brand-700), var(--gold-500));
}

.upload-card__watermark {
  position: absolute;
  right: 8px;
  bottom: -42px;
  color: rgba(157, 23, 37, 0.032);
  font-family: var(--font-serif);
  font-size: 270px;
  font-weight: 700;
  line-height: 1;
  pointer-events: none;
  user-select: none;
}

.upload-card__top {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18px;
}

.upload-eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  color: var(--brand-700);
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.13em;
}

.upload-eyebrow span {
  width: 15px;
  height: 2px;
  background: var(--brand-600);
}

.upload-card h2 {
  color: var(--ink-900);
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.02em;
  line-height: 1.32;
}

.upload-card__top p {
  max-width: 570px;
  margin-top: 9px;
  color: var(--ink-500);
  font-size: 12.5px;
  line-height: 1.8;
}

.upload-trust {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  padding: 6px 9px;
  border: 1px solid #f0e1cf;
  border-radius: 999px;
  color: #896c45;
  background: #fdf8f0;
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.upload-trust :deep(svg) {
  width: 11px;
  height: 11px;
}

.document-uploader {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 230px;
  margin-top: 22px;
}

.document-uploader :deep(.el-upload) {
  display: block;
  width: 100%;
  height: 100%;
}

.document-uploader :deep(.el-upload-dragger) {
  display: flex;
  width: 100%;
  height: 100%;
  min-height: 230px;
  align-items: center;
  justify-content: center;
  padding: 24px;
  border: 1px dashed #d7b9b7;
  border-radius: 15px;
  background:
    radial-gradient(circle at 50% 36%, rgba(255, 255, 255, 0.94), transparent 36%),
    linear-gradient(135deg, rgba(251, 240, 238, 0.74), rgba(255, 251, 245, 0.78));
  transition:
    border-color 0.22s ease,
    background 0.22s ease,
    box-shadow 0.22s ease,
    transform 0.22s ease;
}

.document-uploader :deep(.el-upload-dragger:hover),
.document-uploader.is-dragging :deep(.el-upload-dragger) {
  border-color: var(--brand-500);
  background:
    radial-gradient(circle at 50% 36%, rgba(255, 255, 255, 0.96), transparent 36%),
    linear-gradient(135deg, rgba(250, 231, 230, 0.9), rgba(255, 249, 242, 0.9));
  box-shadow: inset 0 0 0 4px rgba(157, 23, 37, 0.035);
}

.uploader-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.uploader-illustration {
  position: relative;
  display: flex;
  width: 94px;
  height: 84px;
  align-items: center;
  justify-content: center;
  margin-bottom: 14px;
}

.uploader-halo {
  position: absolute;
  inset: 5px;
  border: 1px solid rgba(157, 23, 37, 0.1);
  border-radius: 50%;
  box-shadow: 0 0 0 10px rgba(157, 23, 37, 0.03);
}

.uploader-file {
  position: relative;
  z-index: 1;
  display: inline-flex;
  width: 58px;
  height: 68px;
  align-items: center;
  justify-content: center;
  border: 1px solid #efcfd0;
  border-radius: 11px 13px 13px 13px;
  color: var(--brand-700);
  background: linear-gradient(160deg, #fff, #fff5f2);
  box-shadow: 0 10px 20px rgba(115, 35, 31, 0.11);
  transform: rotate(3deg);
}

.uploader-file__fold {
  position: absolute;
  top: -1px;
  right: -1px;
  width: 18px;
  height: 18px;
  border-bottom: 1px solid #efcfd0;
  border-left: 1px solid #efcfd0;
  border-radius: 0 12px 0 7px;
  background: #fae9e5;
}

.uploader-file :deep(svg) {
  width: 24px;
  height: 24px;
}

.uploader-inner strong {
  color: var(--ink-800);
  font-size: 14px;
  font-weight: 650;
  letter-spacing: 0.01em;
}

.uploader-inner em {
  color: var(--brand-700);
  font-style: normal;
  font-weight: 700;
}

.uploader-desc {
  margin-top: 7px;
  color: var(--ink-400);
  font-size: 10.5px;
  line-height: 1.6;
}

.uploader-types {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 15px;
}

.uploader-types span {
  padding: 4px 8px;
  border: 1px solid var(--line-soft);
  border-radius: 6px;
  color: var(--ink-500);
  background: rgba(255, 253, 249, 0.75);
  font-size: 9.5px;
  line-height: 1.2;
}

.upload-handoff {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 18px;
  margin-top: 19px;
  border-top: 1px solid var(--line-soft);
}

.upload-handoff__item {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 9px;
}

.handoff-step {
  display: inline-flex;
  width: 25px;
  height: 25px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #efd5d5;
  border-radius: 8px;
  color: var(--brand-700);
  background: #fcf2f0;
  font-family: Georgia, serif;
  font-size: 13px;
  font-weight: 700;
}

.upload-handoff__item div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.upload-handoff__item strong {
  color: var(--ink-700);
  font-size: 11.5px;
  font-weight: 650;
  line-height: 1.35;
}

.upload-handoff__item small {
  color: var(--ink-400);
  font-size: 9.5px;
  line-height: 1.5;
  white-space: nowrap;
}

.handoff-line {
  width: 20px;
  height: 1px;
  flex: 0 1 auto;
  background: var(--line);
}

.upload-aside {
  display: flex;
  min-height: 100%;
  flex-direction: column;
  gap: 14px;
}

.sample-card {
  position: relative;
  padding: 19px 20px 18px;
  overflow: hidden;
  border: 1px solid #eadad1;
  border-radius: var(--radius-xl);
  background:
    radial-gradient(circle at 100% 0, rgba(217, 167, 102, 0.19), transparent 31%),
    linear-gradient(155deg, #7c111d 0%, #8e1522 52%, #6a0e19 100%);
  box-shadow: 0 15px 32px rgba(102, 20, 28, 0.2);
  color: #fff;
}

.sample-card::after {
  position: absolute;
  right: -45px;
  bottom: -54px;
  width: 165px;
  height: 165px;
  border: 1px solid rgba(255, 232, 201, 0.11);
  border-radius: 50%;
  content: '';
}

.sample-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.sample-eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  color: rgba(255, 236, 211, 0.8);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.sample-eyebrow :deep(svg) {
  width: 12px;
  height: 12px;
}

.sample-tag {
  padding: 4px 7px;
  border: 1px solid rgba(255, 235, 209, 0.22);
  border-radius: 5px;
  color: rgba(255, 243, 228, 0.8);
  background: rgba(255, 255, 255, 0.08);
  font-size: 9px;
}

.sample-preview {
  position: relative;
  padding: 17px 18px 14px;
  margin-top: 15px;
  overflow: hidden;
  border-radius: 8px;
  color: var(--ink-800);
  background:
    linear-gradient(90deg, transparent 0, transparent 16px, rgba(182, 61, 61, 0.08) 16px, rgba(182, 61, 61, 0.08) 17px, transparent 17px),
    #fffaf3;
  box-shadow: 0 10px 24px rgba(43, 5, 12, 0.18);
  transform: rotate(-1.4deg);
}

.sample-preview::after {
  position: absolute;
  top: 0;
  right: 0;
  width: 0;
  height: 0;
  border-width: 0 27px 27px 0;
  border-style: solid;
  border-color: transparent #ecdccf transparent transparent;
  content: '';
}

.sample-preview__seal {
  position: absolute;
  top: 16px;
  right: 16px;
  display: inline-flex;
  width: 38px;
  height: 38px;
  align-items: center;
  justify-content: center;
  border: 1.5px solid rgba(177, 36, 50, 0.67);
  border-radius: 50%;
  color: rgba(177, 36, 50, 0.72);
  font-family: var(--font-serif);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
  transform: rotate(12deg);
}

.sample-preview__title {
  max-width: 76%;
  color: #3c2b28;
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.sample-preview__meta {
  margin-top: 4px;
  color: #a18f87;
  font-size: 8px;
}

.preview-line {
  display: block;
  height: 3px;
  margin-top: 8px;
  border-radius: 3px;
  background: #e4d9d1;
}

.preview-line--long {
  width: 91%;
}

.preview-line--mid {
  width: 74%;
}

.preview-line--short {
  width: 51%;
}

.sample-card h3 {
  margin-top: 19px;
  color: #fff9f0;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.sample-card p {
  margin-top: 7px;
  color: rgba(255, 237, 219, 0.74);
  font-size: 11.5px;
  line-height: 1.75;
}

.sample-btn {
  position: relative;
  z-index: 1;
  width: 100%;
  margin-top: 15px;
  border-color: #f9e5cb !important;
  color: var(--brand-900) !important;
  background: linear-gradient(180deg, #fff7e9, #f5e1c7) !important;
  box-shadow: 0 9px 22px rgba(35, 3, 9, 0.23) !important;
  font-weight: 700 !important;
}

.sample-btn:hover {
  background: #fff9ee !important;
}

.sample-btn__arrow {
  width: 14px;
  margin-left: auto;
  transition: transform 0.2s ease;
}

.sample-btn:hover .sample-btn__arrow {
  transform: translateX(3px);
}

.sample-facts {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: 13px;
  color: rgba(255, 235, 214, 0.7);
  font-size: 9.5px;
}

.sample-facts b {
  color: #ffe2b9;
  font-family: Georgia, serif;
  font-size: 12px;
  font-weight: 700;
}

.sample-facts i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: rgba(255, 228, 193, 0.36);
}

.assets-card {
  flex: 1;
  padding: 17px 18px 15px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-xl);
  background: var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.assets-card__title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.assets-card__title span {
  color: var(--brand-700);
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.15em;
}

.assets-card__title small {
  color: var(--ink-400);
  font-size: 9.5px;
}

.assets-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 14px;
}

.asset-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  border-right: 1px solid var(--line-soft);
}

.asset-item:last-child {
  border-right: none;
}

.asset-item__icon {
  display: inline-flex;
  width: 27px;
  height: 27px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  color: var(--brand-700);
  background: var(--brand-50);
}

.asset-item__icon :deep(svg) {
  width: 14px;
  height: 14px;
}

.asset-item strong {
  margin-top: 5px;
  color: var(--ink-900);
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 20px;
  line-height: 1.25;
}

.asset-item small {
  color: var(--ink-400);
  font-size: 9.5px;
}

.assets-note {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin-top: 13px;
  padding-top: 11px;
  border-top: 1px solid var(--line-soft);
  color: var(--ink-400);
  font-size: 9.5px;
  line-height: 1.55;
}

.assets-note :deep(svg) {
  width: 12px;
  height: 12px;
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--green-500);
}

@media (max-width: 1240px) {
  .upload-stage {
    grid-template-columns: minmax(0, 1.4fr) minmax(260px, 0.6fr);
  }

  .upload-card {
    padding: 24px 22px 20px;
  }

  .upload-card h2 {
    font-size: 23px;
  }

  .upload-handoff__item small {
    display: none;
  }
}

/* 常见笔记本电脑高度（1366×768 / 1280×720）：收起装饰性预览，让示例按钮保持可见。 */
@media (max-height: 840px) {
  .sample-preview {
    display: none;
  }

  .sample-card {
    padding: 16px 18px 14px;
  }

  .sample-card h3 {
    margin-top: 13px;
    font-size: 18px;
  }

  .sample-card p {
    margin-top: 5px;
    line-height: 1.65;
  }

  .sample-btn {
    margin-top: 11px;
    min-height: 38px;
  }

  .sample-facts {
    margin-top: 8px;
  }
}

@media (max-height: 760px) {
  .sample-card {
    padding: 13px 16px 11px;
  }

  .sample-card h3 {
    margin-top: 9px;
    font-size: 17px;
  }

  .sample-card p {
    font-size: 10.5px;
    line-height: 1.55;
  }

  .sample-btn {
    margin-top: 9px;
    min-height: 36px;
  }

  .assets-card {
    padding: 13px 16px 11px;
  }

  .assets-grid {
    margin-top: 9px;
  }

  .assets-note {
    padding-top: 8px;
    margin-top: 9px;
  }
}

@media (max-width: 960px) {
  .upload-stage {
    grid-template-columns: 1fr;
    overflow: visible;
  }

  .upload-aside {
    min-height: 0;
    flex-direction: row;
  }

  .sample-card,
  .assets-card {
    min-width: 0;
    flex: 1;
  }
}

@media (max-width: 720px) {
  .upload-aside {
    flex-direction: column;
  }

  .upload-trust {
    display: none;
  }

  .upload-handoff {
    align-items: flex-start;
    flex-direction: column;
  }

  .handoff-line {
    display: none;
  }
}
</style>
