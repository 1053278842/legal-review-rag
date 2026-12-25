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
  { label: '法律条文', value: knowledge.laws.length, icon: Reading },
  { label: '专家意见', value: knowledge.opinions.length, icon: Collection },
  { label: '文书模板', value: knowledge.templates.length, icon: Files },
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
          <span class="uploader-icon"><UploadFilled /></span>
          <strong>拖拽文书到此处</strong>
          <span class="uploader-link">或点击选择文件</span>
          <span class="uploader-desc">支持 DOCX、TXT、MD、HTML · 单文件不超过 10 MB</span>
        </div>
      </el-upload>
    </section>

    <aside class="upload-aside">
      <section class="start-card">
        <h2>开始</h2>
        <el-button class="sample-btn" type="primary" data-testid="load-sample" @click="emit('sample')">载入示例合同</el-button>
        <div class="start-divider" />
        <h3>知识库</h3>
        <div class="asset-summary">
          <div v-for="asset in assets" :key="asset.label" class="asset-row">
            <span>{{ asset.label }}</span><strong class="tabular">{{ asset.value }} {{ asset.label === '法律条文' ? '条' : asset.label === '专家意见' ? '条' : '份' }}</strong>
          </div>
        </div>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.upload-stage { display: grid; height: auto; min-height: calc(100vh - 222px); align-items: stretch; grid-template-columns: minmax(0, 1fr) 342px; gap: 20px; }
.upload-card { display: flex; min-height: 0; align-items: center; padding: 24px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.document-uploader { width: 100%; height: auto; }
.document-uploader :deep(.el-upload) { display: block; width: 100%; height: auto; }
.document-uploader :deep(.el-upload-dragger) { display: flex; width: 100%; height: 360px; min-height: 0; align-items: center; justify-content: center; padding: 24px; border: 1px solid var(--line-soft); border-radius: 8px; background: var(--surface-soft); }
.document-uploader :deep(.el-upload-dragger:hover), .document-uploader.is-dragging :deep(.el-upload-dragger) { border-color: var(--brand-300); background: #fff9f8; }
.uploader-inner { display: flex; flex-direction: column; align-items: center; color: var(--ink-900); }
.uploader-icon { display: grid; width: 48px; height: 48px; margin-bottom: 16px; place-items: center; border-radius: 50%; background: var(--brand-50); color: var(--brand-700); }
.uploader-icon .el-icon { font-size: 23px; transform: rotate(180deg); }
.uploader-inner strong { font-size: 20px; font-weight: 700; line-height: 1.5; }
.uploader-link { margin-top: 8px; color: var(--brand-700); font-size: 14px; font-weight: 500; }
.uploader-desc { margin-top: 16px; color: var(--ink-500); font-size: 12px; }
.upload-aside { min-width: 0; }
.start-card { display: flex; height: 100%; min-height: 0; flex-direction: column; padding: 24px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.start-card h2 { margin: 0 0 18px; font-size: 16px; font-weight: 700; }
.start-card .sample-btn { width: 100%; min-height: 40px; }
.start-divider { height: 1px; margin: 28px 0 20px; background: var(--line-soft); }
.start-card h3 { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
.asset-summary { padding: 4px 14px; border-radius: 6px; background: var(--surface-soft); }
.asset-row { display: flex; align-items: center; justify-content: space-between; padding: 12px 0; color: var(--ink-500); font-size: 13px; }
.asset-row + .asset-row { border-top: 1px solid var(--line); }
.asset-row strong { color: var(--ink-900); font-size: 14px; font-weight: 600; }
@media (max-width: 1180px) { .upload-stage { grid-template-columns: minmax(0, 1fr) 300px; gap: 14px; } }
</style>