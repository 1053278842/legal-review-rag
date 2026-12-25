<script setup lang="ts">
import { computed } from 'vue'
import { Document } from '@element-plus/icons-vue'
import BrandMark from '../BrandMark.vue'
import { PROCESS_COPY } from '../../services/workflow'

const props = defineProps<{
  phase: 'matching' | 'reviewing' | 'summarizing'
  activeIndex: number
  documentName?: string
}>()

const copy = computed(() => PROCESS_COPY[props.phase])
const safeIndex = computed(() =>
  Math.max(0, Math.min(props.activeIndex, copy.value.stages.length - 1)),
)
const progress = computed(() =>
  Math.round(((safeIndex.value + 1) / copy.value.stages.length) * 100),
)
</script>

<template>
  <div class="processing-stage" :class="`is-${phase}`" data-testid="rag-processing">
    <div class="processing-panel">
      <div class="processing-visual">
        <div class="radar">
          <span class="radar-ring radar-ring--one" />
          <span class="radar-ring radar-ring--two" />
          <span class="radar-ring radar-ring--three" />
          <span class="radar-sweep" />
          <span class="radar-spark radar-spark--a" />
          <span class="radar-spark radar-spark--b" />
          <span class="radar-spark radar-spark--c" />
          <div class="radar-core">
            <BrandMark :size="58" />
          </div>
        </div>
        <div class="kernel-pill">
          <span class="kernel-pill__dot" />
          本地 RAG 审核内核运行中
        </div>
      </div>

      <div class="processing-content">
        <div class="processing-eyebrow">{{ copy.eyebrow }}</div>
        <h2>{{ copy.title }}</h2>
        <p class="processing-subtitle">{{ copy.subtitle }}</p>

        <div v-if="documentName" class="processing-file">
          <Document />
          <span>{{ documentName }}</span>
        </div>

        <div class="stage-list">
          <div
            v-for="(stage, index) in copy.stages"
            :key="stage.label"
            class="stage-row"
            :class="{
              'is-done': index < safeIndex,
              'is-current': index === safeIndex,
            }"
          >
            <div class="stage-marker">
              <span v-if="index < safeIndex">✓</span>
              <span v-else-if="index === safeIndex" class="stage-spinner" />
              <span v-else>{{ String(index + 1).padStart(2, '0') }}</span>
            </div>
            <div class="stage-copy">
              <strong>{{ stage.label }}</strong>
              <span>{{ stage.detail }}</span>
            </div>
            <span v-if="index === safeIndex" class="stage-status">进行中</span>
            <span v-else-if="index < safeIndex" class="stage-status is-done">已完成</span>
          </div>
        </div>

        <div class="processing-progress">
          <div class="processing-progress__meta">
            <span>正在处理 · {{ copy.stages[safeIndex].label }}</span>
            <strong class="tabular">{{ progress }}%</strong>
          </div>
          <div class="processing-progress__track">
            <span :style="{ width: `${progress}%` }" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.processing-stage {
  display: flex;
  height: 100%;
  align-items: center;
  justify-content: center;
  padding: 18px;
  overflow: auto;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-xl);
  background:
    radial-gradient(circle at 16% 45%, rgba(188, 61, 74, 0.13), transparent 28%),
    radial-gradient(circle at 92% 3%, rgba(222, 176, 111, 0.14), transparent 25%),
    var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.processing-panel {
  display: grid;
  width: min(880px, 100%);
  grid-template-columns: minmax(220px, 0.72fr) minmax(0, 1.28fr);
  align-items: center;
  gap: 38px;
  padding: 34px 42px;
  border: 1px solid var(--line-soft);
  border-radius: 22px;
  background: rgba(255, 253, 250, 0.88);
  box-shadow: 0 24px 60px rgba(67, 22, 20, 0.08);
}

.processing-visual {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
}

.radar {
  position: relative;
  display: flex;
  width: 226px;
  height: 226px;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid rgba(157, 23, 37, 0.12);
  border-radius: 50%;
  background:
    linear-gradient(rgba(157, 23, 37, 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgba(157, 23, 37, 0.04) 1px, transparent 1px),
    radial-gradient(circle at 50% 50%, #fff7f1 0, #f9e9e4 46%, #f5dedb 100%);
  background-size:
    22px 22px,
    22px 22px,
    auto;
}

.radar-ring {
  position: absolute;
  border: 1px solid rgba(157, 23, 37, 0.15);
  border-radius: 50%;
}

.radar-ring--one {
  inset: 25px;
  border-style: dashed;
  animation: radar-spin 20s linear infinite;
}

.radar-ring--two {
  inset: 50px;
  border-color: rgba(157, 23, 37, 0.2);
}

.radar-ring--three {
  inset: 77px;
  border-color: rgba(157, 23, 37, 0.22);
  background: rgba(255, 250, 245, 0.52);
}

.radar-sweep {
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  background: conic-gradient(from 10deg, transparent 0deg, rgba(181, 45, 57, 0.01) 220deg, rgba(181, 45, 57, 0.22) 350deg, transparent 360deg);
  animation: radar-spin 3.2s linear infinite;
  mix-blend-mode: multiply;
}

.radar-sweep::after {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 44%;
  height: 1px;
  content: '';
  background: linear-gradient(90deg, rgba(157, 23, 37, 0.45), transparent);
  transform-origin: left center;
  transform: rotate(-9deg);
}

.radar-spark {
  position: absolute;
  width: 6px;
  height: 6px;
  border: 2px solid #fff8ef;
  border-radius: 50%;
  background: var(--brand-500);
  box-shadow: 0 0 0 4px rgba(181, 45, 57, 0.11);
  animation: spark-pulse 2.2s ease-in-out infinite;
}

.radar-spark--a {
  top: 41px;
  right: 48px;
}

.radar-spark--b {
  bottom: 38px;
  left: 62px;
  animation-delay: 0.6s;
}

.radar-spark--c {
  top: 90px;
  left: 24px;
  width: 4px;
  height: 4px;
  background: var(--gold-500);
  animation-delay: 1.1s;
}

.radar-core {
  position: relative;
  z-index: 2;
  display: flex;
  width: 84px;
  height: 84px;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255, 255, 255, 0.62);
  border-radius: 26px;
  color: #fff;
  background: linear-gradient(145deg, #b82636, #861321);
  box-shadow:
    0 14px 26px rgba(114, 17, 27, 0.29),
    inset 0 1px rgba(255, 255, 255, 0.3);
}

.kernel-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border: 1px solid var(--line-soft);
  border-radius: 999px;
  color: var(--ink-500);
  background: #fffaf5;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.kernel-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--green-500);
  box-shadow: 0 0 0 3px rgba(76, 150, 123, 0.13);
}

.processing-content {
  min-width: 0;
}

.processing-eyebrow {
  margin-bottom: 10px;
  color: var(--brand-700);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.15em;
}

.processing-content h2 {
  color: var(--ink-900);
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.02em;
  line-height: 1.3;
}

.processing-subtitle {
  margin-top: 8px;
  color: var(--ink-500);
  font-size: 12.5px;
  line-height: 1.7;
}

.processing-file {
  display: flex;
  align-items: center;
  gap: 7px;
  width: fit-content;
  max-width: 100%;
  padding: 6px 10px;
  margin-top: 14px;
  border: 1px solid var(--line-soft);
  border-radius: 8px;
  color: var(--ink-600);
  background: #faf6f2;
  font-size: 11px;
}

.processing-file span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.processing-file :deep(svg) {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  color: var(--brand-600);
}

.stage-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 21px;
}

.stage-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  color: var(--ink-400);
  transition:
    background 0.25s ease,
    border-color 0.25s ease,
    color 0.25s ease;
}

.stage-row.is-current {
  border-color: #f1dddd;
  color: var(--ink-800);
  background: linear-gradient(90deg, #fcf2f0, #fff9f4);
}

.stage-row.is-done {
  color: var(--ink-600);
}

.stage-marker {
  display: inline-flex;
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--ink-400);
  background: #fffaf6;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 700;
}

.stage-row.is-current .stage-marker {
  border-color: #c94854;
  color: #fff;
  background: var(--brand-700);
  box-shadow: 0 4px 11px rgba(157, 23, 37, 0.22);
}

.stage-row.is-done .stage-marker {
  border-color: #cde5d9;
  color: var(--green-700);
  background: var(--green-50);
  font-size: 12px;
}

.stage-spinner {
  width: 11px;
  height: 11px;
  border: 1.6px solid rgba(255, 255, 255, 0.35);
  border-top-color: #fff;
  border-radius: 50%;
  animation: radar-spin 0.8s linear infinite;
}

.stage-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.stage-copy strong {
  font-size: 12px;
  font-weight: 650;
  line-height: 1.45;
}

.stage-copy span {
  overflow: hidden;
  color: var(--ink-400);
  font-size: 10.5px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stage-status {
  color: var(--brand-700);
  font-size: 9.5px;
  font-weight: 650;
  white-space: nowrap;
}

.stage-status.is-done {
  color: var(--green-700);
}

.processing-progress {
  margin-top: 18px;
}

.processing-progress__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  color: var(--ink-500);
  font-size: 10.5px;
}

.processing-progress__meta strong {
  color: var(--brand-700);
  font-size: 12px;
}

.processing-progress__track {
  height: 5px;
  overflow: hidden;
  border-radius: 99px;
  background: #eee3dc;
}

.processing-progress__track span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #8e1423, #cb4250 68%, #ddb16f);
  box-shadow: 0 0 14px rgba(185, 46, 58, 0.3);
  transition: width 0.45s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes radar-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes spark-pulse {
  0%,
  100% {
    opacity: 0.45;
    transform: scale(0.82);
  }
  50% {
    opacity: 1;
    transform: scale(1.15);
  }
}

@media (max-width: 1100px) {
  .processing-panel {
    gap: 24px;
    padding: 28px 26px;
  }

  .radar {
    width: 184px;
    height: 184px;
  }
}

@media (max-width: 780px) {
  .processing-panel {
    grid-template-columns: 1fr;
  }

  .processing-visual {
    display: none;
  }
}
</style>
