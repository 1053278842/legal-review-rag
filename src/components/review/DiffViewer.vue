<script setup lang="ts">
import { computed, ref } from 'vue'
import type { DiffRow, ParagraphKind, TextSegment } from '../../types'
import { diffTextSegments, summarizeDiff } from '../../utils/diff'

const props = defineProps<{
  rows: DiffRow[]
  templateLabel: string
  documentName: string
}>()

const viewMode = ref<'split' | 'unified'>('split')
const onlyChanges = ref(true)

interface DisplayRow {
  row: DiffRow
  oldSegments: TextSegment[]
  newSegments: TextSegment[]
  oldSign: string
  newSign: string
}

const summary = computed(() => summarizeDiff(props.rows))
const visibleRows = computed(() =>
  props.rows.filter((row) => !onlyChanges.value || row.type !== 'equal'),
)

const displayRows = computed<DisplayRow[]>(() =>
  visibleRows.value.map((row) => {
    const oldText = row.oldBlock?.text ?? ''
    const newText = row.newBlock?.text ?? ''
    if (row.type === 'modified' && row.oldBlock && row.newBlock) {
      const segments = diffTextSegments(oldText, newText)
      return {
        row,
        oldSegments: segments.old.filter((segment) => segment.type !== 'added'),
        newSegments: segments.new.filter((segment) => segment.type !== 'removed'),
        oldSign: '−',
        newSign: '+',
      }
    }
    return {
      row,
      oldSegments: row.oldBlock ? [{ type: 'equal', text: oldText }] : [],
      newSegments: row.newBlock ? [{ type: 'equal', text: newText }] : [],
      oldSign: row.type === 'removed' ? '−' : row.type === 'equal' ? ' ' : '',
      newSign: row.type === 'added' ? '+' : row.type === 'equal' ? ' ' : '',
    }
  }),
)

interface UnifiedLine {
  key: string
  kind: 'context' | 'removed' | 'added'
  oldLine?: number
  newLine?: number
  sign: string
  segments: TextSegment[]
  kindHint: ParagraphKind | undefined
}

const unifiedLines = computed<UnifiedLine[]>(() => {
  const lines: UnifiedLine[] = []
  for (const display of displayRows.value) {
    const { row } = display
    if (row.type === 'equal' && row.newBlock) {
      lines.push({
        key: `${row.id}-ctx`,
        kind: 'context',
        oldLine: row.oldLine,
        newLine: row.newLine,
        sign: ' ',
        segments: [{ type: 'equal', text: row.newBlock.text }],
        kindHint: row.newBlock.kind,
      })
    } else if (row.type === 'modified' && row.oldBlock && row.newBlock) {
      const segments = diffTextSegments(row.oldBlock.text, row.newBlock.text)
      lines.push({
        key: `${row.id}-old`,
        kind: 'removed',
        oldLine: row.oldLine,
        sign: '−',
        segments: segments.old,
        kindHint: row.oldBlock.kind,
      })
      lines.push({
        key: `${row.id}-new`,
        kind: 'added',
        newLine: row.newLine,
        sign: '+',
        segments: segments.new,
        kindHint: row.newBlock.kind,
      })
    } else if (row.type === 'removed' && row.oldBlock) {
      lines.push({
        key: `${row.id}-removed`,
        kind: 'removed',
        oldLine: row.oldLine,
        sign: '−',
        segments: [{ type: 'equal', text: row.oldBlock.text }],
        kindHint: row.oldBlock.kind,
      })
    } else if (row.type === 'added' && row.newBlock) {
      lines.push({
        key: `${row.id}-added`,
        kind: 'added',
        newLine: row.newLine,
        sign: '+',
        segments: [{ type: 'equal', text: row.newBlock.text }],
        kindHint: row.newBlock.kind,
      })
    }
  }
  return lines
})

function segmentClass(segment: TextSegment): string {
  return `diff-seg diff-seg--${segment.type}`
}
</script>

<template>
  <div class="diff-viewer" data-testid="diff-viewer">
    <div class="diff-toolbar">
      <div class="diff-toolbar__stats">
        <div class="diff-stat diff-stat--modified">
          <strong class="tabular">{{ summary.modified }}</strong>
          <span>处修改</span>
        </div>
        <div class="diff-stat diff-stat--added">
          <strong class="tabular">+{{ summary.added }}</strong>
          <span>处新增</span>
        </div>
        <div class="diff-stat diff-stat--removed">
          <strong class="tabular">−{{ summary.removed }}</strong>
          <span>处缺失</span>
        </div>
        <span class="diff-aligned">已逐段对齐 {{ summary.total }} 个段落</span>
      </div>
      <div class="diff-toolbar__tools">
        <el-checkbox v-model="onlyChanges">仅显示差异</el-checkbox>
        <span class="diff-toolbar__sep" />
        <el-radio-group v-model="viewMode" size="small" aria-label="Diff 视图">
          <el-radio-button value="split">双栏</el-radio-button>
          <el-radio-button value="unified">统一</el-radio-button>
        </el-radio-group>
      </div>
    </div>

    <div v-if="!displayRows.length" class="diff-empty">
      <span class="diff-empty__mark">✓</span>
      <strong>与模板完全一致</strong>
      <p>当前可见范围内没有新增、缺失或修改的条款。</p>
    </div>

    <div v-else-if="viewMode === 'split'" class="diff-split">
      <div class="diff-pane-heads">
        <div class="diff-pane-head diff-pane-head--old">
          <span class="pane-swatch" />
          <div>
            <small>BASELINE · 匹配模板</small>
            <strong>{{ templateLabel }}</strong>
          </div>
          <span class="pane-legend">基准</span>
        </div>
        <div class="diff-pane-head diff-pane-head--new">
          <span class="pane-swatch" />
          <div>
            <small>CURRENT · 上传文书</small>
            <strong>{{ documentName }}</strong>
          </div>
          <span class="pane-legend">待审</span>
        </div>
      </div>

      <div class="diff-scroll">
        <div class="diff-grid">
          <template v-for="item in displayRows" :key="item.row.id">
            <div
              class="diff-cell diff-cell--old"
              :class="[
                `is-${item.row.type}`,
                { 'is-void': !item.row.oldBlock, 'is-title': item.row.oldBlock?.kind === 'title' },
              ]"
            >
              <span class="line-no" aria-hidden="true">{{ item.row.oldLine ?? '' }}</span>
              <span class="line-sign" aria-hidden="true">{{ item.oldSign }}</span>
              <div v-if="item.row.oldBlock" class="line-content">
                <template v-for="(segment, index) in item.oldSegments" :key="index">
                  <span :class="segmentClass(segment)">{{ segment.text }}</span>
                </template>
              </div>
            </div>

            <div
              class="diff-cell diff-cell--new"
              :class="[
                `is-${item.row.type}`,
                { 'is-void': !item.row.newBlock, 'is-title': item.row.newBlock?.kind === 'title' },
              ]"
            >
              <span class="line-no" aria-hidden="true">{{ item.row.newLine ?? '' }}</span>
              <span class="line-sign" aria-hidden="true">{{ item.newSign }}</span>
              <div v-if="item.row.newBlock" class="line-content">
                <template v-for="(segment, index) in item.newSegments" :key="index">
                  <span :class="segmentClass(segment)">{{ segment.text }}</span>
                </template>
              </div>
            </div>
          </template>
        </div>
      </div>
      <div class="diff-legend">
        <span><i class="legend-swatch legend-swatch--removed" />红色删除 / 旧条款</span>
        <span><i class="legend-swatch legend-swatch--added" />绿色新增 / 新条款</span>
        <span><i class="legend-swatch legend-swatch--modified" />行内高亮为字符级变化</span>
      </div>
    </div>

    <div v-else class="diff-unified">
      <div class="unified-head">
        <span class="pane-swatch" />
        <small>UNIFIED VIEW</small>
        <strong>统一差异视图</strong>
        <span class="pane-legend">− 旧 · + 新</span>
      </div>
      <div class="unified-scroll">
        <div
          v-for="line in unifiedLines"
          :key="line.key"
          class="unified-line"
          :class="[`is-${line.kind}`, { 'is-heading': line.kindHint === 'heading' || line.kindHint === 'title' }]"
        >
          <span class="unified-no">{{ line.oldLine ?? '' }}</span>
          <span class="unified-no">{{ line.newLine ?? '' }}</span>
          <span class="unified-sign" aria-hidden="true">{{ line.sign }}</span>
          <div class="line-content">
            <template v-for="(segment, index) in line.segments" :key="index">
              <span :class="segmentClass(segment)">{{ segment.text }}</span>
            </template>
          </div>
        </div>
      </div>
      <div class="diff-legend">
        <span><i class="legend-swatch legend-swatch--removed" />− 模板有、待审缺失</span>
        <span><i class="legend-swatch legend-swatch--added" />+ 模板无、待审新增</span>
        <span>修改条款拆为旧 / 新两行</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.diff-viewer {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  border-radius: 16px;
  background: var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.diff-toolbar {
  display: flex;
  min-height: 48px;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 9px 16px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--line-soft);
  background: linear-gradient(180deg, #fffaf6, #fffdfa);
}

.diff-toolbar__stats {
  display: flex;
  align-items: center;
  gap: 12px;
}

.diff-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}

.diff-stat strong {
  font-family: Georgia, 'Times New Roman', serif;
  font-size: 16px;
  line-height: 1;
}

.diff-stat span {
  color: var(--ink-500);
  font-size: 10.5px;
}

.diff-stat--modified strong {
  color: #b15623;
}

.diff-stat--added strong {
  color: #2d7a5c;
}

.diff-stat--removed strong {
  color: #b32633;
}

.diff-aligned {
  padding-left: 12px;
  border-left: 1px solid var(--line);
  color: var(--ink-400);
  font-size: 10.5px;
  white-space: nowrap;
}

.diff-toolbar__tools {
  display: flex;
  align-items: center;
  gap: 11px;
}

.diff-toolbar__sep {
  width: 1px;
  height: 19px;
  background: var(--line);
}

.diff-split,
.diff-unified {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.diff-pane-heads {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  border-bottom: 1px solid var(--line);
  background: #faf5f1;
}

.diff-pane-head,
.unified-head {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 9px;
  padding: 9px 16px;
}

.diff-pane-head--old {
  border-right: 1px solid var(--line);
  background: linear-gradient(90deg, rgba(252, 236, 234, 0.6), transparent);
}

.diff-pane-head--new {
  background: linear-gradient(90deg, rgba(234, 246, 239, 0.6), transparent);
}

.diff-pane-head div {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 1px;
}

.diff-pane-head small,
.unified-head small {
  color: var(--ink-400);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.13em;
}

.diff-pane-head strong,
.unified-head strong {
  overflow: hidden;
  color: var(--ink-700);
  font-size: 11.5px;
  font-weight: 650;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pane-swatch {
  width: 9px;
  height: 9px;
  flex: 0 0 auto;
  border-radius: 3px;
  background: #ca5c64;
  box-shadow: 0 0 0 3px rgba(202, 92, 100, 0.11);
}

.diff-pane-head--new .pane-swatch,
.unified-head .pane-swatch {
  background: #4e9878;
  box-shadow: 0 0 0 3px rgba(78, 152, 120, 0.11);
}

.pane-legend {
  flex: 0 0 auto;
  padding: 3px 6px;
  border: 1px solid var(--line);
  border-radius: 5px;
  color: var(--ink-400);
  background: rgba(255, 255, 255, 0.55);
  font-size: 9px;
  white-space: nowrap;
}

.diff-scroll,
.unified-scroll {
  min-height: 0;
  flex: 1;
  overflow: auto;
  background: #fffdfa;
  overscroll-behavior: contain;
}

.diff-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.diff-cell {
  display: grid;
  min-width: 0;
  min-height: 39px;
  grid-template-columns: 33px 19px minmax(0, 1fr);
  column-gap: 4px;
  align-items: start;
  padding: 8px 12px 8px 0;
  border-bottom: 1px solid #f2ebe5;
  color: var(--ink-700);
  background: #fffdfa;
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.83;
}

.diff-cell--old {
  border-right: 1px solid #eee4dd;
}

.diff-cell.is-title .line-content {
  font-family: var(--font-serif);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.diff-cell.is-modified.diff-cell--old {
  background: #fff8f4;
  box-shadow: inset 3px 0 #ce6c58;
}

.diff-cell.is-modified.diff-cell--new {
  background: #f5fbf6;
  box-shadow: inset 3px 0 #5a9b7c;
}

.diff-cell.is-removed.diff-cell--old {
  background: #fdf2f0;
  box-shadow: inset 3px 0 #c53d43;
}

.diff-cell.is-added.diff-cell--new {
  background: #f1faf5;
  box-shadow: inset 3px 0 #4c9275;
}

.diff-cell.is-void {
  background:
    repeating-linear-gradient(
      -45deg,
      rgba(166, 146, 136, 0.045) 0,
      rgba(166, 146, 136, 0.045) 1px,
      transparent 1px,
      transparent 8px
    ),
    #fbf8f4;
}

.line-no {
  padding-top: 3px;
  color: #b7a9a2;
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.85;
  text-align: right;
  user-select: none;
}

.line-sign {
  padding-top: 1px;
  color: transparent;
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.85;
  text-align: center;
  user-select: none;
}

.diff-cell.is-modified.diff-cell--old .line-sign,
.diff-cell.is-removed.diff-cell--old .line-sign {
  color: #bb3b43;
}

.diff-cell.is-modified.diff-cell--new .line-sign,
.diff-cell.is-added.diff-cell--new .line-sign {
  color: #2d7a5e;
}

.line-content {
  min-width: 0;
  word-break: break-word;
  white-space: pre-wrap;
}

.diff-seg {
  border-radius: 2px;
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}

.diff-seg--removed {
  padding: 0 1px;
  color: #8b1b23;
  background: #f8d3d2;
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}

.diff-seg--added {
  padding: 0 1px;
  color: #185c43;
  background: #ccecd9;
}

.diff-legend {
  display: flex;
  min-height: 32px;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 15px;
  padding: 6px 16px;
  border-top: 1px solid var(--line-soft);
  color: var(--ink-400);
  background: #fffbf7;
  font-size: 9.5px;
}

.diff-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.legend-swatch {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 2px;
}

.legend-swatch--removed {
  background: #eaa5a3;
}

.legend-swatch--added {
  background: #98d2b4;
}

.legend-swatch--modified {
  background: linear-gradient(90deg, #eaa5a3 0 50%, #98d2b4 50% 100%);
}

.diff-empty {
  display: flex;
  flex: 1;
  min-height: 230px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--ink-500);
}

.diff-empty__mark {
  display: inline-flex;
  width: 42px;
  height: 42px;
  align-items: center;
  justify-content: center;
  margin-bottom: 11px;
  border: 1px solid #cfe4d9;
  border-radius: 50%;
  color: var(--green-700);
  background: var(--green-50);
  font-size: 18px;
}

.diff-empty strong {
  color: var(--ink-800);
  font-size: 14px;
}

.diff-empty p {
  margin-top: 4px;
  font-size: 11.5px;
}

.unified-head {
  background: linear-gradient(180deg, #faf5f1, #fffaf6);
  border-bottom: 1px solid var(--line);
}

.unified-head strong {
  flex: 1;
}

.unified-line {
  display: grid;
  min-width: 0;
  grid-template-columns: 35px 35px 22px minmax(0, 1fr);
  column-gap: 3px;
  align-items: start;
  padding: 7px 17px 7px 4px;
  border-bottom: 1px solid #f3ede7;
  color: var(--ink-700);
  background: #fffdfa;
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.83;
}

.unified-line.is-removed {
  background: #fdf2f0;
  box-shadow: inset 3px 0 #c53d43;
}

.unified-line.is-added {
  background: #f1faf5;
  box-shadow: inset 3px 0 #4c9275;
}

.unified-line.is-heading .line-content {
  font-weight: 700;
  letter-spacing: 0.035em;
}

.unified-no {
  padding-top: 3px;
  color: #b7a9a2;
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.85;
  text-align: right;
  user-select: none;
}

.unified-sign {
  padding-top: 1px;
  color: var(--ink-400);
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.85;
  text-align: center;
  user-select: none;
}

.unified-line.is-removed .unified-sign {
  color: #bb3b43;
}

.unified-line.is-added .unified-sign {
  color: #2d7a5e;
}

@media (max-width: 1130px) {
  .diff-aligned {
    display: none;
  }

  .diff-pane-head {
    padding-right: 10px;
    padding-left: 11px;
  }

  .diff-cell {
    padding-right: 8px;
    font-size: 12.5px;
  }
}

@media (max-width: 780px) {
  .diff-pane-legend,
  .pane-legend {
    display: none;
  }

  .diff-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .diff-pane-heads {
    display: none;
  }
}
</style>
