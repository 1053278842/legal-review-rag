<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import {
  CircleCheck,
  Collection,
  EditPen,
  Plus,
  Reading,
  Search,
} from '@element-plus/icons-vue'
import PageHeader from '../components/PageHeader.vue'
import { deleteLaw, knowledge, upsertLaw } from '../stores/knowledge'
import type {
  LegalArticle,
  LegalArticleInput,
  LegalCategory,
  LegalStatus,
} from '../types'
import {
  LEGAL_CATEGORIES,
  LEGAL_STATUS_LABEL,
} from '../utils/labels'
import { formatDate } from '../utils/format'
import { joinTokens, splitTokens } from '../utils/forms'

interface LawForm {
  title: string
  articleNo: string
  category: LegalCategory
  issuingAuthority: string
  effectiveDate: string
  status: LegalStatus
  docTypes: string[]
  keywordsText: string
  content: string
}

const keyword = ref('')
const typeFilter = ref('all')
const statusFilter = ref('all')
const categoryFilter = ref('all')

const filteredLaws = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return knowledge.laws.filter((law) => {
    const haystack = [
      law.title,
      law.articleNo,
      law.content,
      law.issuingAuthority,
      ...law.keywords,
    ]
      .join(' ')
      .toLowerCase()
    return (
      (!query || haystack.includes(query)) &&
      (typeFilter.value === 'all' || law.docTypes.includes(typeFilter.value)) &&
      (statusFilter.value === 'all' || law.status === statusFilter.value) &&
      (categoryFilter.value === 'all' || law.category === categoryFilter.value)
    )
  })
})

const hasFilters = computed(
  () =>
    Boolean(keyword.value.trim()) ||
    typeFilter.value !== 'all' ||
    statusFilter.value !== 'all' ||
    categoryFilter.value !== 'all',
)

const effectiveCount = computed(
  () => knowledge.laws.filter((law) => law.status === 'effective').length,
)
const coverageCount = computed(
  () => new Set(knowledge.laws.flatMap((law) => law.docTypes)).size,
)
const latestUpdate = computed(() => {
  const latest = [...knowledge.laws].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  return latest ? formatDate(latest.updatedAt).slice(5) : '—'
})

function clearFilters(): void {
  keyword.value = ''
  typeFilter.value = 'all'
  statusFilter.value = 'all'
  categoryFilter.value = 'all'
}

/* ---------- 录入 / 编辑 ---------- */
const drawerOpen = ref(false)
const selected = ref<LegalArticle | null>(null)
const formOpen = ref(false)
const editingId = ref<string | null>(null)
const formRef = ref<FormInstance>()

function emptyForm(): LawForm {
  return {
    title: '',
    articleNo: '',
    category: '法律',
    issuingAuthority: '',
    effectiveDate: '',
    status: 'effective',
    docTypes: [],
    keywordsText: '',
    content: '',
  }
}

const form = reactive<LawForm>(emptyForm())
const rules: FormRules = {
  title: [{ required: true, message: '请输入法规名称', trigger: 'blur' }],
  articleNo: [{ required: true, message: '请输入条文序号', trigger: 'blur' }],
  issuingAuthority: [{ required: true, message: '请输入发文机关', trigger: 'blur' }],
  effectiveDate: [{ required: true, message: '请选择施行日期', trigger: 'change' }],
  docTypes: [{ required: true, type: 'array', min: 1, message: '请至少选择一个适用文书类型', trigger: 'change' }],
  content: [{ required: true, message: '请输入法规条文原文', trigger: 'blur' }],
}

function openCreate(): void {
  editingId.value = null
  Object.assign(form, emptyForm())
  formOpen.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function editArticle(article: LegalArticle): void {
  editingId.value = article.id
  Object.assign(form, {
    title: article.title,
    articleNo: article.articleNo,
    category: article.category,
    issuingAuthority: article.issuingAuthority,
    effectiveDate: article.effectiveDate,
    status: article.status,
    docTypes: [...article.docTypes],
    keywordsText: joinTokens(article.keywords),
    content: article.content,
  })
  drawerOpen.value = false
  formOpen.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

async function submitForm(): Promise<void> {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  const payload: LegalArticleInput = {
    ...(editingId.value ? { id: editingId.value } : {}),
    title: form.title,
    articleNo: form.articleNo,
    category: form.category,
    issuingAuthority: form.issuingAuthority,
    effectiveDate: form.effectiveDate,
    status: form.status,
    docTypes: [...form.docTypes],
    keywords: splitTokens(form.keywordsText),
    content: form.content,
  }
  const saved = upsertLaw(payload)
  formOpen.value = false
  ElMessage.success(editingId.value ? '法规条文已更新。' : `已录入《${saved.title}》${saved.articleNo}。`)
}

async function handleDelete(article: LegalArticle): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确认删除《${article.title}》${article.articleNo} 吗？删除后新的审核将不再引用该条文。`,
      '删除法规条文',
      {
        type: 'warning',
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
      },
    )
    deleteLaw(article.id)
    if (selected.value?.id === article.id) drawerOpen.value = false
    ElMessage.success('法规条文已删除。')
  } catch {
    // 取消删除
  }
}

function openDetail(article: LegalArticle): void {
  selected.value = article
  drawerOpen.value = true
}
</script>

<template>
  <div class="page-shell">
    <PageHeader
      eyebrow="KNOWLEDGE BASE / 01"
      title="法律法规条文库"
      description="沉淀合同审查所依据的法律法规原文，按文书类型与关键词建立可检索索引。审核时，系统将按段落风险焦点自动召回关联条文。"
    >
      <template #actions>
        <el-button type="primary" :icon="Plus" data-testid="add-law" @click="openCreate">
          录入法规条文
        </el-button>
      </template>
    </PageHeader>
    <p class="summary-line">{{ knowledge.laws.length }} 条 · 现行有效 {{ effectiveCount }} · 覆盖 {{ coverageCount }}/{{ knowledge.types.length }} 类 · 最近更新 {{ latestUpdate }}</p>

    <div class="stats-grid">
      <article class="stat-card stat-card--brand">
        <span class="stat-card__icon"><Reading /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">收录法规条文</span>
          <div class="stat-card__value">
            {{ knowledge.laws.length }}<small>条</small>
          </div>
          <p class="stat-card__hint">覆盖合同订立、履行、违约与争议解决</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><CircleCheck /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">现行有效</span>
          <div class="stat-card__value">
            {{ effectiveCount }}<small>条</small>
          </div>
          <p class="stat-card__hint">审核召回时自动排除已废止条文</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><Collection /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">文书类型覆盖</span>
          <div class="stat-card__value">
            {{ coverageCount }}<small>/ {{ knowledge.types.length }} 类</small>
          </div>
          <p class="stat-card__hint">与文书类型索引联动，按类召回</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><EditPen /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">最近更新</span>
          <div class="stat-card__value stat-card__value--date">{{ latestUpdate }}</div>
          <p class="stat-card__hint">纯前端本地保存，仅当前浏览器可见</p>
        </div>
      </article>
    </div>

    <section class="notice-strip legacy-notice">
      <Reading />
      <span>
        <strong>说明：</strong>内置条文为示例知识库，法规原文请以官方发布的最新文本为准。新增或修改的条文将保存在本机浏览器，刷新后仍保留。
      </span>
    </section>

    <section class="content-card">
      <div class="list-toolbar">
        <el-input
          v-model="keyword"
          class="list-toolbar__search"
          :prefix-icon="Search"
          clearable
          placeholder="搜索法规名称、条文序号或正文关键词"
        />
        <el-select v-model="typeFilter" class="list-toolbar__select list-toolbar__select--wide" aria-label="按文书类型筛选">
          <el-option label="全部文书类型" value="all" />
          <el-option v-for="type in knowledge.types" :key="type.id" :label="type.name" :value="type.name" />
        </el-select>
        <el-select v-model="categoryFilter" class="list-toolbar__select" aria-label="按法规类别筛选">
          <el-option label="全部类别" value="all" />
          <el-option v-for="category in LEGAL_CATEGORIES" :key="category" :label="category" :value="category" />
        </el-select>
        <el-select v-model="statusFilter" class="list-toolbar__select" aria-label="按效力状态筛选">
          <el-option label="全部状态" value="all" />
          <el-option label="现行有效" value="effective" />
          <el-option label="已修订" value="amended" />
          <el-option label="已废止" value="repealed" />
        </el-select>
        <div class="list-toolbar__spacer" />
        <span class="list-toolbar__count">
          共 <strong>{{ filteredLaws.length }}</strong> 条
          <template v-if="hasFilters"> / {{ knowledge.laws.length }} 条</template>
        </span>
        <el-button v-if="hasFilters" text type="primary" size="small" @click="clearFilters">重置筛选</el-button>
      </div>

      <div class="table-wrap">
        <el-table v-if="filteredLaws.length" :data="filteredLaws" row-key="id" style="width: 100%">
          <el-table-column label="法规名称 / 条文" min-width="220">
            <template #default="{ row }">
              <div class="cell-title">{{ row.title }}</div>
              <div class="cell-sub">{{ row.articleNo }} · {{ row.issuingAuthority }}</div>
            </template>
          </el-table-column>
          <el-table-column label="条文原文" min-width="350">
            <template #default="{ row }">
              <div class="cell-article">{{ row.content }}</div>
            </template>
          </el-table-column>
          <el-table-column label="适用文书类型" min-width="170">
            <template #default="{ row }">
              <div class="tags-row">
                <el-tag v-for="type in row.docTypes.slice(0, 2)" :key="type" size="small" type="info" effect="plain">
                  {{ type }}
                </el-tag>
                <span v-if="row.docTypes.length > 2" class="tag-more">+{{ row.docTypes.length - 2 }}</span>
              </div>
              <div v-if="!row.docTypes.length" class="cell-sub">全类型通用</div>
            </template>
          </el-table-column>
          <el-table-column label="效力" width="98">
            <template #default="{ row }">
              <span class="status-dot-line" :class="`status-dot-line--${row.status}`">
                {{ LEGAL_STATUS_LABEL[row.status as LegalStatus] }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="更新日期" width="108">
            <template #default="{ row }">
              <span class="tabular muted">{{ formatDate(row.updatedAt).slice(5) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="147" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button link @click="openDetail(row)">查看</el-button>
                <el-button link @click="editArticle(row)">编辑</el-button>
                <el-button link type="danger" @click="handleDelete(row)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <div v-else class="empty-wrap">
          <el-empty :description="hasFilters ? '没有符合当前条件的法规条文' : '法规条文库暂无内容'">
            <el-button v-if="hasFilters" @click="clearFilters">清空筛选条件</el-button>
            <el-button v-else type="primary" :icon="Plus" @click="openCreate">录入第一条法规条文</el-button>
          </el-empty>
        </div>
      </div>
    </section>

    <el-drawer v-model="drawerOpen" size="530px" title="法规条文详情">
      <template v-if="selected">
        <div class="detail-kicker">
          <Reading />
          LEGAL ARTICLE · {{ selected.category }}
        </div>
        <h2 class="detail-title">《{{ selected.title }}》{{ selected.articleNo }}</h2>
        <div class="detail-meta">
          <span class="status-dot-line" :class="`status-dot-line--${selected.status}`">
            {{ LEGAL_STATUS_LABEL[selected.status] }}
          </span>
          <span class="zy-chip">{{ selected.issuingAuthority }}</span>
          <span class="zy-chip">施行 {{ selected.effectiveDate }}</span>
        </div>

        <section class="detail-section">
          <div class="detail-section__label">条文原文</div>
          <p class="detail-text detail-text--law">{{ selected.content }}</p>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">适用文书类型</div>
          <div class="tags-row">
            <el-tag v-for="type in selected.docTypes" :key="type" type="danger" effect="light" size="small">
              {{ type }}
            </el-tag>
            <span v-if="!selected.docTypes.length" class="muted">未限定文书类型</span>
          </div>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">检索关键词</div>
          <div class="tags-row">
            <span v-for="word in selected.keywords" :key="word" class="zy-chip">{{ word }}</span>
            <span v-if="!selected.keywords.length" class="muted">未配置关键词</span>
          </div>
        </section>

        <section class="detail-section">
          <div class="detail-grid">
            <div class="detail-meta-card">
              <span>发文机关</span>
              <strong>{{ selected.issuingAuthority }}</strong>
            </div>
            <div class="detail-meta-card">
              <span>施行日期</span>
              <strong>{{ selected.effectiveDate }}</strong>
            </div>
            <div class="detail-meta-card">
              <span>效力位阶</span>
              <strong>{{ selected.category }}</strong>
            </div>
            <div class="detail-meta-card">
              <span>最近更新</span>
              <strong>{{ formatDate(selected.updatedAt) }}</strong>
            </div>
          </div>
        </section>

        <div class="detail-disclaimer">
          内置法规原文用于检索与标注参考。正式使用时请核对官方发布文本，并及时更新修订、废止状态。
        </div>

        <div class="drawer-actions">
          <el-button :icon="EditPen" @click="editArticle(selected)">编辑条文</el-button>
          <el-button type="primary" @click="drawerOpen = false">关闭详情</el-button>
        </div>
      </template>
    </el-drawer>

    <el-dialog
      v-model="formOpen"
      :title="editingId ? '编辑法规条文' : '录入法规条文'"
      width="760px"
      align-center
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent>
        <div class="form-grid">
          <el-form-item label="法规名称" prop="title">
            <el-input v-model="form.title" placeholder="例如：中华人民共和国民法典" />
          </el-form-item>
          <el-form-item label="条文序号" prop="articleNo">
            <el-input v-model="form.articleNo" placeholder="例如：第五百八十五条" />
          </el-form-item>
          <el-form-item label="效力位阶 / 类别" prop="category">
            <el-select v-model="form.category" style="width: 100%">
              <el-option v-for="category in LEGAL_CATEGORIES" :key="category" :label="category" :value="category" />
            </el-select>
          </el-form-item>
          <el-form-item label="效力状态" prop="status">
            <el-select v-model="form.status" style="width: 100%">
              <el-option label="现行有效" value="effective" />
              <el-option label="已修订" value="amended" />
              <el-option label="已废止" value="repealed" />
            </el-select>
          </el-form-item>
          <el-form-item label="发文机关" prop="issuingAuthority">
            <el-input v-model="form.issuingAuthority" placeholder="例如：全国人民代表大会" />
          </el-form-item>
          <el-form-item label="施行日期" prop="effectiveDate">
            <el-date-picker
              v-model="form.effectiveDate"
              type="date"
              value-format="YYYY-MM-DD"
              format="YYYY-MM-DD"
              placeholder="选择施行日期"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="适用文书类型" prop="docTypes" class="span-2">
            <el-select
              v-model="form.docTypes"
              multiple
              filterable
              collapse-tags
              collapse-tags-tooltip
              placeholder="选择该条文适用的文书类型（来自文书类型索引）"
              style="width: 100%"
            >
              <el-option v-for="type in knowledge.types" :key="type.id" :label="type.name" :value="type.name" />
            </el-select>
            <div class="form-hint">类型选项来自文书模板库自动维护的索引，可按多个文书类型关联。</div>
          </el-form-item>
          <el-form-item label="检索关键词（可选）" prop="keywordsText" class="span-2">
            <el-input v-model="form.keywordsText" placeholder="用顿号或逗号分隔，例如：违约金、违约金上限、迟延履行" />
            <div class="form-hint">审核时，段落命中关键词的现行有效法规可被补充召回，增强与知识库的联动。</div>
          </el-form-item>
          <el-form-item label="法规条文原文" prop="content" class="span-2">
            <el-input
              v-model="form.content"
              type="textarea"
              :rows="7"
              placeholder="请粘贴准确、完整的法规条文原文，支持换行分段。"
            />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="formOpen = false">取消</el-button>
          <el-button type="primary" :icon="editingId ? EditPen : Plus" @click="submitForm">
            {{ editingId ? '保存修改' : '保存并加入法规库' }}
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>
