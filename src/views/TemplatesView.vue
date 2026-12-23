<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import {
  CircleCheck,
  Collection,
  Delete,
  Document,
  EditPen,
  Files,
  Plus,
  Reading,
  Search,
  View,
} from '@element-plus/icons-vue'
import PageHeader from '../components/PageHeader.vue'
import {
  deleteTemplate,
  knowledge,
  typeCounts,
  upsertTemplate,
} from '../stores/knowledge'
import type { DocumentTemplate, TemplateInput } from '../types'
import { parseTemplateContent } from '../utils/document'
import { formatDate } from '../utils/format'
import { joinTokens, splitTokens } from '../utils/forms'

interface TemplateForm {
  name: string
  docType: string
  code: string
  version: string
  description: string
  tagsText: string
  owner: string
  content: string
}

const keyword = ref('')
const activeType = ref('all')

const typeIndex = computed(() =>
  knowledge.types.map((type) => ({
    ...type,
    ...typeCounts(type.name),
  })),
)

const filteredTemplates = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return knowledge.templates.filter((template) => {
    const matchesType = activeType.value === 'all' || template.docType === activeType.value
    const haystack = [
      template.name,
      template.code,
      template.docType,
      template.description,
      template.owner,
      ...template.tags,
    ]
      .join(' ')
      .toLowerCase()
    return matchesType && (!query || haystack.includes(query))
  })
})

const hasFilters = computed(() => Boolean(keyword.value.trim()) || activeType.value !== 'all')

function templateParagraphCount(template: DocumentTemplate): number {
  return parseTemplateContent(template.content, 'count').length
}

function clearFilters(): void {
  keyword.value = ''
  activeType.value = 'all'
}

/* ---------- 详情预览 ---------- */
const drawerOpen = ref(false)
const selected = ref<DocumentTemplate | null>(null)
const previewBlocks = computed(() =>
  selected.value ? parseTemplateContent(selected.value.content, 'preview') : [],
)

function openDetail(template: DocumentTemplate): void {
  selected.value = template
  drawerOpen.value = true
}

/* ---------- 录入 / 编辑 ---------- */
const formOpen = ref(false)
const editingId = ref<string | null>(null)
const formRef = ref<FormInstance>()

function nextTemplateCode(): string {
  const used = new Set(knowledge.templates.map((item) => item.code))
  for (let index = knowledge.templates.length + 1; index < 999; index += 1) {
    const code = `TPL-NEW-${String(index).padStart(3, '0')}`
    if (!used.has(code)) return code
  }
  return `TPL-NEW-${Date.now().toString().slice(-4)}`
}

function emptyForm(): TemplateForm {
  return {
    name: '',
    docType: activeType.value === 'all' ? '' : activeType.value,
    code: nextTemplateCode(),
    version: 'V1.0',
    description: '',
    tagsText: '',
    owner: '法律合规部',
    content: '',
  }
}

const form = reactive<TemplateForm>(emptyForm())
const rules: FormRules = {
  name: [{ required: true, message: '请输入模板名称', trigger: 'blur' }],
  docType: [{ required: true, message: '请选择已有文书类型或输入新类型', trigger: 'change' }],
  code: [{ required: true, message: '请输入模板编号', trigger: 'blur' }],
  version: [{ required: true, message: '请输入版本号', trigger: 'blur' }],
  description: [{ required: true, message: '请输入模板适用场景说明', trigger: 'blur' }],
  content: [{ required: true, message: '请输入模板正文内容', trigger: 'blur' }],
}

function openCreate(): void {
  editingId.value = null
  Object.assign(form, emptyForm())
  formOpen.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function editTemplate(template: DocumentTemplate): void {
  editingId.value = template.id
  Object.assign(form, {
    name: template.name,
    docType: template.docType,
    code: template.code,
    version: template.version,
    description: template.description,
    tagsText: joinTokens(template.tags),
    owner: template.owner,
    content: template.content,
  })
  drawerOpen.value = false
  formOpen.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

async function submitForm(): Promise<void> {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  const docType = form.docType.trim()
  const isNewType = !knowledge.types.some((type) => type.name === docType)
  const payload: TemplateInput = {
    ...(editingId.value ? { id: editingId.value } : {}),
    name: form.name,
    docType,
    code: form.code,
    version: form.version,
    description: form.description,
    tags: splitTokens(form.tagsText),
    owner: form.owner.trim() || '法律合规部',
    content: form.content,
  }
  const saved = upsertTemplate(payload)
  formOpen.value = false
  if (activeType.value !== 'all' && activeType.value !== saved.docType) activeType.value = saved.docType
  ElMessage.success(
    isNewType
      ? `模板已保存，并自动完成“${saved.docType}”文书类型索引。`
      : editingId.value
        ? '文书模板已更新。'
        : '文书模板已录入模板库。',
  )
}

async function handleDelete(template: DocumentTemplate): Promise<void> {
  const counts = typeCounts(template.docType)
  const relatedNote =
    counts.opinions > 0
      ? `该类型下仍有关联的 ${counts.opinions} 条专家意见，类型索引将保留。`
      : '删除后该类型索引仍会保留，供其他知识条目引用。'
  try {
    await ElMessageBox.confirm(`确认删除“${template.name}”吗？${relatedNote}`, '删除文书模板', {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    })
    deleteTemplate(template.id)
    if (selected.value?.id === template.id) drawerOpen.value = false
    ElMessage.success('文书模板已删除。')
  } catch {
    // 用户取消
  }
}
</script>

<template>
  <div class="page-shell">
    <PageHeader
      eyebrow="KNOWLEDGE ASSETS / 03"
      title="文书模板库"
      description="管理用作比对基准的标准合同与法律文书模板。录入模板时填写的新文书类型会自动写入类型索引，成为专家意见库必须引用的分类依据。"
    >
      <template #actions>
        <el-button type="primary" :icon="Plus" data-testid="add-template" @click="openCreate">
          录入文书模板
        </el-button>
      </template>
    </PageHeader>

    <div class="stats-grid stats-grid--three">
      <article class="stat-card stat-card--brand">
        <span class="stat-card__icon"><Files /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">标准文书模板</span>
          <div class="stat-card__value">
            {{ knowledge.templates.length }}<small>份</small>
          </div>
          <p class="stat-card__hint">覆盖采购、技术服务、租赁、劳动与保密场景</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><Collection /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">已索引文书类型</span>
          <div class="stat-card__value">
            {{ knowledge.types.length }}<small>类</small>
          </div>
          <p class="stat-card__hint">由模板录入自动建立和维护，供专家意见库引用</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><Reading /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">已关联专家意见</span>
          <div class="stat-card__value">
            {{ knowledge.opinions.length }}<small>条</small>
          </div>
          <p class="stat-card__hint">同文书类型下可被 AI 审核规则召回</p>
        </div>
      </article>
    </div>

    <section class="type-index-card">
      <div class="type-index-head">
        <div>
          <div class="type-index-eyebrow">
            <span />
            DOCUMENT TYPE INDEX
          </div>
          <h2>文书类型索引</h2>
          <p>录入模板时新建的类型将立即出现在这里；专家意见库的录入选项只读取这一索引。</p>
        </div>
        <span class="index-auto">
          <CircleCheck />
          自动维护 · {{ knowledge.types.length }} 个类型
        </span>
      </div>

      <div class="type-chip-list">
        <button
          type="button"
          class="type-chip type-chip--all"
          :class="{ 'is-active': activeType === 'all' }"
          @click="activeType = 'all'"
        >
          <span class="type-chip__icon"><Files /></span>
          <span class="type-chip__copy">
            <strong>全部模板</strong>
            <small>{{ knowledge.templates.length }} 份模板</small>
          </span>
        </button>
        <button
          v-for="type in typeIndex"
          :key="type.id"
          type="button"
          class="type-chip"
          :class="{ 'is-active': activeType === type.name }"
          :title="type.description"
          @click="activeType = type.name"
        >
          <span class="type-chip__icon"><Collection /></span>
          <span class="type-chip__copy">
            <strong>{{ type.name }}</strong>
            <small>{{ type.templates }} 模板 · {{ type.opinions }} 意见</small>
          </span>
        </button>
      </div>
    </section>

    <section class="content-card template-list-card">
      <div class="list-toolbar">
        <el-input
          v-model="keyword"
          class="list-toolbar__search"
          :prefix-icon="Search"
          clearable
          placeholder="搜索模板名称、编号或适用场景"
        />
        <div class="list-toolbar__spacer" />
        <span class="list-toolbar__count">
          当前展示 <strong>{{ filteredTemplates.length }}</strong> 份模板
          <template v-if="hasFilters"> / 共 {{ knowledge.templates.length }} 份</template>
        </span>
        <el-button v-if="hasFilters" text type="primary" size="small" @click="clearFilters">
          重置筛选
        </el-button>
      </div>

      <div v-if="filteredTemplates.length" class="template-grid">
        <article
          v-for="template in filteredTemplates"
          :key="template.id"
          class="template-card"
          tabindex="0"
          @click="openDetail(template)"
          @keydown.enter="openDetail(template)"
        >
          <div class="template-card__top">
            <span class="template-code">{{ template.code }}</span>
            <span class="template-version">{{ template.version }}</span>
            <span class="template-type">{{ template.docType }}</span>
          </div>

          <div class="template-card__main">
            <span class="template-card__icon"><Files /></span>
            <div class="template-card__copy">
              <h3>{{ template.name }}</h3>
              <p>{{ template.description }}</p>
            </div>
          </div>

          <div class="template-card__tags">
            <span v-for="tag in template.tags.slice(0, 4)" :key="tag" class="zy-chip"># {{ tag }}</span>
            <span v-if="!template.tags.length" class="template-no-tag">暂无标签</span>
          </div>

          <div class="template-card__meta">
            <span><Document /> {{ templateParagraphCount(template) }} 个段落</span>
            <i />
            <span>更新于 {{ formatDate(template.updatedAt) }}</span>
          </div>

          <div class="template-card__footer">
            <span class="template-owner"><i />{{ template.owner }}</span>
            <div class="template-actions">
              <el-button text size="small" :icon="View" @click.stop="openDetail(template)">预览</el-button>
              <el-button text size="small" :icon="EditPen" @click.stop="editTemplate(template)">编辑</el-button>
              <el-button text size="small" type="danger" :icon="Delete" @click.stop="handleDelete(template)">
                删除
              </el-button>
            </div>
          </div>
        </article>
      </div>

      <div v-else class="empty-wrap">
        <el-empty :description="hasFilters ? '没有符合当前条件的文书模板' : '文书模板库暂无内容'">
          <el-button v-if="hasFilters" @click="clearFilters">清空筛选条件</el-button>
          <el-button v-else type="primary" :icon="Plus" @click="openCreate">录入第一份文书模板</el-button>
        </el-empty>
      </div>
    </section>

    <el-drawer v-model="drawerOpen" size="660px" title="文书模板预览">
      <template v-if="selected">
        <div class="detail-kicker">
          <Files />
          TEMPLATE PREVIEW · {{ selected.code }} · {{ selected.version }}
        </div>
        <h2 class="detail-title">{{ selected.name }}</h2>
        <div class="detail-meta">
          <span class="zy-chip zy-chip--brand">{{ selected.docType }}</span>
          <span class="zy-chip">{{ selected.owner }}</span>
          <span class="zy-chip">更新 {{ formatDate(selected.updatedAt) }}</span>
        </div>
        <p class="template-detail-desc">{{ selected.description }}</p>

        <section class="detail-section">
          <div class="detail-section__label">模板正文</div>
          <div class="template-paper">
            <template v-for="block in previewBlocks" :key="block.id">
              <h2 v-if="block.kind === 'title'" class="template-paper__title" v-html="block.html" />
              <h3 v-else-if="block.kind === 'heading'" class="template-paper__heading" v-html="block.html" />
              <p v-else class="template-paper__para" v-html="block.html" />
            </template>
          </div>
        </section>

        <section v-if="selected.tags.length" class="detail-section">
          <div class="detail-section__label">适用标签</div>
          <div class="tags-row">
            <span v-for="tag in selected.tags" :key="tag" class="zy-chip"># {{ tag }}</span>
          </div>
        </section>

        <div class="drawer-actions">
          <el-button :icon="EditPen" @click="editTemplate(selected)">编辑模板</el-button>
          <el-button type="primary" @click="drawerOpen = false">关闭预览</el-button>
        </div>
      </template>
    </el-drawer>

    <el-dialog
      v-model="formOpen"
      :title="editingId ? '编辑文书模板' : '录入文书模板'"
      width="820px"
      align-center
      destroy-on-close
    >
      <div class="template-form-note">
        <CircleCheck />
        <span>
          <strong>文书类型索引：</strong>选择已有类型，或直接输入新类型名称并按回车。保存时系统会自动把新类型写入索引，专家意见库即可引用。
        </span>
      </div>
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent>
        <div class="form-grid">
          <el-form-item label="模板名称" prop="name">
            <el-input v-model="form.name" placeholder="例如：设备采购合同（标准模板）" />
          </el-form-item>
          <el-form-item label="文书类型（可输入新类型建立索引）" prop="docType">
            <el-select
              v-model="form.docType"
              filterable
              allow-create
              default-first-option
              :reserve-keyword="false"
              placeholder="选择已有类型，或输入新类型后按回车"
              style="width: 100%"
            >
              <el-option v-for="type in knowledge.types" :key="type.id" :label="type.name" :value="type.name" />
            </el-select>
            <div class="form-hint">新建类型会自动建立索引，成为专家意见库可选的类型选项。</div>
          </el-form-item>
          <el-form-item label="模板编号" prop="code">
            <el-input v-model="form.code" placeholder="例如：TPL-CG-006" />
          </el-form-item>
          <el-form-item label="版本号" prop="version">
            <el-input v-model="form.version" placeholder="例如：V1.0" />
          </el-form-item>
          <el-form-item label="适用场景说明" prop="description" class="span-2">
            <el-input v-model="form.description" placeholder="简要说明模板适用于哪些交易或法律文书场景" />
          </el-form-item>
          <el-form-item label="维护部门" prop="owner">
            <el-input v-model="form.owner" placeholder="例如：法律合规部" />
          </el-form-item>
          <el-form-item label="模板标签（可选）" prop="tagsText">
            <el-input v-model="form.tagsText" placeholder="用顿号或逗号分隔，例如：设备采购、安装调试" />
          </el-form-item>
          <el-form-item label="模板正文" prop="content" class="span-2">
            <el-input
              v-model="form.content"
              type="textarea"
              :rows="11"
              resize="vertical"
              placeholder="每行一个段落，以 # 开头表示标题；首行建议使用 # 合同标题，条款以“第X条”或数字编号开头。"
            />
            <div class="form-hint">
              每一非空行会被解析为一个段落；以“第X条”“一、”等开头的行自动识别为条款标题，用于代码式 Diff 对齐与审核段落拆分。
            </div>
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <span class="dialog-footer__hint">录入模板时如使用新类型，将自动完成类型索引并同步到专家意见库。</span>
          <el-button @click="formOpen = false">取消</el-button>
          <el-button type="primary" :icon="editingId ? EditPen : Plus" @click="submitForm">
            {{ editingId ? '保存修改' : '保存模板并建立索引' }}
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.type-index-card {
  padding: 17px 19px 18px;
  margin-bottom: 18px;
  border: 1px solid var(--line-soft);
  border-radius: 17px;
  background:
    radial-gradient(circle at 99% 0, rgba(223, 172, 102, 0.15), transparent 23%),
    var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.type-index-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.type-index-eyebrow {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 4px;
  color: var(--brand-700);
  font-size: 8.5px;
  font-weight: 750;
  letter-spacing: 0.15em;
}

.type-index-eyebrow span {
  width: 14px;
  height: 2px;
  background: var(--brand-600);
}

.type-index-head h2 {
  color: var(--ink-900);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
}

.type-index-head p {
  margin-top: 3px;
  color: var(--ink-500);
  font-size: 11px;
  line-height: 1.65;
}

.index-auto {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  padding: 6px 9px;
  border: 1px solid #d3e8dd;
  border-radius: 999px;
  color: var(--green-700);
  background: var(--green-50);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
}

.index-auto :deep(svg) {
  width: 12px;
  height: 12px;
}

.type-chip-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
  gap: 8px;
  margin-top: 14px;
}

.type-chip {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid #ecdfd8;
  border-radius: 10px;
  color: var(--ink-700);
  background: #fffaf6;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.18s ease,
    background 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

.type-chip:hover {
  border-color: #ddb8b9;
  background: #fff;
  box-shadow: 0 5px 14px rgba(86, 35, 29, 0.07);
  transform: translateY(-1px);
}

.type-chip.is-active {
  border-color: #d5a1a5;
  color: var(--brand-800);
  background: linear-gradient(135deg, #fff8f4, #fcf0ef);
  box-shadow:
    0 4px 12px rgba(146, 29, 39, 0.09),
    inset 0 0 0 1px rgba(157, 23, 37, 0.06);
}

.type-chip__icon {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #f0dddd;
  border-radius: 8px;
  color: var(--brand-700);
  background: #fbeceb;
}

.type-chip__icon :deep(svg) {
  width: 14px;
  height: 14px;
}

.type-chip__copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.type-chip__copy strong {
  overflow: hidden;
  font-size: 11.5px;
  font-weight: 650;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-chip__copy small {
  overflow: hidden;
  color: var(--ink-400);
  font-size: 9px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.type-chip--all .type-chip__icon {
  border-color: #ecdcc0;
  color: #9b7239;
  background: #fdf4e3;
}

.template-list-card {
  margin-bottom: 6px;
}

.template-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  padding: 17px 18px 19px;
  background:
    radial-gradient(circle at 1px 1px, rgba(125, 94, 80, 0.065) 1px, transparent 0) 0 0 / 16px 16px,
    #fbf8f4;
}

.template-card {
  position: relative;
  display: flex;
  min-width: 0;
  flex-direction: column;
  padding: 16px 16px 10px;
  overflow: hidden;
  border: 1px solid #e9ddd5;
  border-radius: 13px;
  outline: none;
  background: #fffdfa;
  box-shadow: 0 4px 13px rgba(74, 41, 28, 0.045);
  cursor: pointer;
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    box-shadow 0.2s ease;
}

.template-card::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 3px;
  content: '';
  background: linear-gradient(180deg, #b52837, #e1b677);
  opacity: 0.8;
}

.template-card:hover {
  border-color: #dbb5b7;
  box-shadow: 0 12px 27px rgba(80, 30, 28, 0.1);
  transform: translateY(-2px);
}

.template-card:focus-visible {
  box-shadow: 0 0 0 2px rgba(157, 23, 37, 0.22);
}

.template-card__top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.template-code {
  color: var(--ink-400);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.03em;
}

.template-version {
  padding: 2px 5px;
  border-radius: 4px;
  color: #8d6b3c;
  background: #fbf1df;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  line-height: 1.4;
}

.template-type {
  padding: 2px 6px;
  margin-left: auto;
  border: 1px solid #f0d4d6;
  border-radius: 5px;
  color: var(--brand-700);
  background: #fcf0f0;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.5;
}

.template-card__main {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin-top: 13px;
}

.template-card__icon {
  display: inline-flex;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border: 1px solid #f0d9d8;
  border-radius: 10px;
  color: var(--brand-700);
  background: #fcf2f0;
}

.template-card__icon :deep(svg) {
  width: 18px;
  height: 18px;
}

.template-card__copy {
  min-width: 0;
}

.template-card__copy h3 {
  color: var(--ink-900);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.5;
}

.template-card__copy p {
  display: -webkit-box;
  margin-top: 4px;
  overflow: hidden;
  color: var(--ink-500);
  font-size: 11px;
  line-height: 1.72;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.template-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 11px;
}

.template-no-tag {
  color: var(--ink-400);
  font-size: 10px;
}

.template-card__meta {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 0 8px;
  margin-top: 10px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--ink-400);
  font-size: 9.5px;
}

.template-card__meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.template-card__meta :deep(svg) {
  width: 11px;
  height: 11px;
}

.template-card__meta i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: var(--ink-300);
}

.template-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 3px;
}

.template-owner {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 5px;
  overflow: hidden;
  color: var(--ink-500);
  font-size: 9.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.template-owner i {
  width: 5px;
  height: 5px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--gold-500);
}

.template-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
}

.template-actions .el-button {
  min-height: 26px;
  padding: 3px 5px;
  font-size: 10.5px;
}

.template-detail-desc {
  margin-top: 14px;
  color: var(--ink-500);
  font-size: 12px;
  line-height: 1.75;
}

.template-paper {
  max-height: 55vh;
  padding: 27px 30px 24px;
  overflow-y: auto;
  border: 1px solid #e3d5c9;
  border-radius: 3px;
  color: #332a27;
  background: #fffdf8;
  box-shadow: 0 8px 24px rgba(73, 43, 29, 0.08);
  font-family: var(--font-serif);
}

.template-paper__title {
  margin: 0 0 22px;
  color: #30231f;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.6;
  text-align: center;
}

.template-paper__heading {
  margin: 15px 0 3px;
  color: #3b2d28;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.8;
}

.template-paper__para {
  margin: 0 0 5px;
  color: #473c36;
  font-size: 12px;
  line-height: 1.95;
  text-align: justify;
}

.template-form-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  margin-bottom: 16px;
  border: 1px solid #cfe4d9;
  border-radius: 10px;
  color: #496c5d;
  background: var(--green-50);
  font-size: 11px;
  line-height: 1.65;
}

.template-form-note :deep(svg) {
  width: 15px;
  height: 15px;
  flex: 0 0 auto;
  margin-top: 2px;
}

.template-form-note strong {
  color: var(--green-700);
}

.dialog-footer__hint {
  margin-right: auto;
  color: var(--ink-400);
  font-size: 10px;
  line-height: 1.5;
  text-align: left;
}

@media (max-width: 930px) {
  .template-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 620px) {
  .type-index-head {
    flex-direction: column;
  }

  .dialog-footer {
    flex-wrap: wrap;
  }

  .dialog-footer__hint {
    width: 100%;
    flex-basis: 100%;
  }
}
</style>
