<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FormInstance, FormRules } from 'element-plus'
import {
  CircleCheck,
  Collection,
  EditPen,
  Plus,
  Search,
  WarningFilled,
} from '@element-plus/icons-vue'
import PageHeader from '../components/PageHeader.vue'
import { deleteOpinion, knowledge, upsertOpinion } from '../stores/knowledge'
import type {
  ExpertOpinion,
  ExpertOpinionInput,
  RiskLevel,
} from '../types'
import { formatDate } from '../utils/format'
import { joinTokens, splitTokens } from '../utils/forms'
import { RISK_LABEL, RISK_ORDER } from '../utils/labels'

interface OpinionForm {
  title: string
  docType: string
  issueType: string
  riskLevel: RiskLevel
  summary: string
  suggestion: string
  basis: string
  tagsText: string
  source: string
}

const keyword = ref('')
const typeFilter = ref('all')
const riskFilter = ref('all')

const filteredOpinions = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  return knowledge.opinions.filter((opinion) => {
    const haystack = [
      opinion.title,
      opinion.summary,
      opinion.suggestion,
      opinion.basis,
      opinion.issueType,
      opinion.source,
      ...opinion.tags,
    ]
      .join(' ')
      .toLowerCase()
    return (
      (!query || haystack.includes(query)) &&
      (typeFilter.value === 'all' || opinion.docType === typeFilter.value) &&
      (riskFilter.value === 'all' || opinion.riskLevel === riskFilter.value)
    )
  })
})

const hasFilters = computed(
  () => Boolean(keyword.value.trim()) || typeFilter.value !== 'all' || riskFilter.value !== 'all',
)
const highRiskCount = computed(
  () => knowledge.opinions.filter((opinion) => opinion.riskLevel === 'high').length,
)
const coveredTypeCount = computed(() => new Set(knowledge.opinions.map((item) => item.docType)).size)
const latestUpdate = computed(() => {
  const latest = [...knowledge.opinions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  return latest ? formatDate(latest.updatedAt).slice(5) : '—'
})

function clearFilters(): void {
  keyword.value = ''
  typeFilter.value = 'all'
  riskFilter.value = 'all'
}

/* ---------- 详情抽屉 ---------- */
const drawerOpen = ref(false)
const selected = ref<ExpertOpinion | null>(null)

function openDetail(opinion: ExpertOpinion): void {
  selected.value = opinion
  drawerOpen.value = true
}

/* ---------- 录入 / 编辑 ---------- */
const formOpen = ref(false)
const editingId = ref<string | null>(null)
const formRef = ref<FormInstance>()

function emptyForm(): OpinionForm {
  return {
    title: '',
    docType: knowledge.types[0]?.name ?? '',
    issueType: '',
    riskLevel: 'medium',
    summary: '',
    suggestion: '',
    basis: '',
    tagsText: '',
    source: '法务部 · 专家经验库',
  }
}

const form = reactive<OpinionForm>(emptyForm())
const rules: FormRules = {
  title: [{ required: true, message: '请输入意见标题', trigger: 'blur' }],
  docType: [{ required: true, message: '请选择已建立索引的文书类型', trigger: 'change' }],
  issueType: [{ required: true, message: '请输入问题类型', trigger: 'blur' }],
  riskLevel: [{ required: true, message: '请选择风险等级', trigger: 'change' }],
  summary: [{ required: true, message: '请输入风险分析 / 核心观点', trigger: 'blur' }],
  suggestion: [{ required: true, message: '请输入修改建议', trigger: 'blur' }],
  basis: [{ required: true, message: '请输入依据或经验来源', trigger: 'blur' }],
  source: [{ required: true, message: '请输入来源说明', trigger: 'blur' }],
}

function openCreate(): void {
  if (!knowledge.types.length) {
    ElMessage.warning('暂无文书类型索引，请先到文书模板库录入模板，系统会自动建立类型索引。')
    return
  }
  editingId.value = null
  Object.assign(form, emptyForm())
  formOpen.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function editOpinion(opinion: ExpertOpinion): void {
  editingId.value = opinion.id
  Object.assign(form, {
    title: opinion.title,
    docType: opinion.docType,
    issueType: opinion.issueType,
    riskLevel: opinion.riskLevel,
    summary: opinion.summary,
    suggestion: opinion.suggestion,
    basis: opinion.basis,
    tagsText: joinTokens(opinion.tags),
    source: opinion.source,
  })
  drawerOpen.value = false
  formOpen.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

async function submitForm(): Promise<void> {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  try {
    const payload: ExpertOpinionInput = {
      ...(editingId.value ? { id: editingId.value } : {}),
      title: form.title,
      docType: form.docType,
      issueType: form.issueType,
      riskLevel: form.riskLevel,
      summary: form.summary,
      suggestion: form.suggestion,
      basis: form.basis,
      tags: splitTokens(form.tagsText),
      source: form.source,
    }
    const saved = upsertOpinion(payload)
    formOpen.value = false
    ElMessage.success(
      editingId.value ? '专家意见已更新。' : `已将“${saved.title}”加入“${saved.docType}”意见库。`,
    )
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败，请重试。')
  }
}

async function handleDelete(opinion: ExpertOpinion): Promise<void> {
  try {
    await ElMessageBox.confirm(
      `确认删除“${opinion.title}”吗？删除后新的 AI 审核不再引用该专家意见。`,
      '删除专家意见',
      {
        type: 'warning',
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
      },
    )
    deleteOpinion(opinion.id)
    if (selected.value?.id === opinion.id) drawerOpen.value = false
    ElMessage.success('专家意见已删除。')
  } catch {
    // 用户取消
  }
}
</script>

<template>
  <div class="page-shell">
    <PageHeader
      eyebrow="KNOWLEDGE BASE / 02"
      title="专家意见库"
      description="沉淀法务专家的审查经验、风险判断与修改建议。每条意见必须归属一个已索引的文书类型，供 AI 审核在同类型文书中精准召回。"
    >
      <template #actions>
        <el-button type="primary" :icon="Plus" data-testid="add-opinion" @click="openCreate">
          录入专家意见
        </el-button>
      </template>
    </PageHeader>
    <p class="summary-line">{{ knowledge.opinions.length }} 条 · 高风险经验 {{ highRiskCount }} · 覆盖 {{ new Set(knowledge.opinions.map(item => item.docType)).size }}/{{ knowledge.types.length }} 类 · 最近更新 {{ latestUpdate }}</p>

    <div class="stats-grid">
      <article class="stat-card stat-card--brand">
        <span class="stat-card__icon"><Collection /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">专家意见总数</span>
          <div class="stat-card__value">
            {{ knowledge.opinions.length }}<small>条</small>
          </div>
          <p class="stat-card__hint">覆盖价款、交付、违约、保密等多类风险</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><WarningFilled /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">高风险审查经验</span>
          <div class="stat-card__value">
            {{ highRiskCount }}<small>条</small>
          </div>
          <p class="stat-card__hint">需重点提示并优先人工复核</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><CircleCheck /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">已索引文书类型</span>
          <div class="stat-card__value">
            {{ coveredTypeCount }}<small>/ {{ knowledge.types.length }} 类</small>
          </div>
          <p class="stat-card__hint">只可引用由模板录入建立的类型索引</p>
        </div>
      </article>
      <article class="stat-card">
        <span class="stat-card__icon"><EditPen /></span>
        <div class="stat-card__body">
          <span class="stat-card__label">最近更新</span>
          <div class="stat-card__value stat-card__value--date">{{ latestUpdate }}</div>
          <p class="stat-card__hint">修改即时生效，仅保存在本机浏览器</p>
        </div>
      </article>
    </div>

    <section class="notice-strip">
      <Collection />
      <span>
        <strong>类型索引约束：</strong>专家意见的“适用文书类型”只能选择文书模板库自动维护的类型索引。若需新增类型，请先
        <RouterLink to="/templates" class="inline-link">录入对应文书模板</RouterLink>。
      </span>
    </section>

    <section class="content-card">
      <div class="list-toolbar">
        <el-input
          v-model="keyword"
          class="list-toolbar__search"
          :prefix-icon="Search"
          clearable
          placeholder="搜索意见标题、风险分析或修改建议"
        />
        <el-select v-model="typeFilter" class="list-toolbar__select list-toolbar__select--wide" aria-label="按文书类型筛选">
          <el-option label="全部文书类型" value="all" />
          <el-option v-for="type in knowledge.types" :key="type.id" :label="type.name" :value="type.name" />
        </el-select>
        <el-select v-model="riskFilter" class="list-toolbar__select" aria-label="按风险等级筛选">
          <el-option label="全部风险等级" value="all" />
          <el-option v-for="level in RISK_ORDER" :key="level" :label="RISK_LABEL[level]" :value="level" />
        </el-select>
        <div class="list-toolbar__spacer" />
        <span class="list-toolbar__count">
          共 <strong>{{ filteredOpinions.length }}</strong> 条
          <template v-if="hasFilters"> / {{ knowledge.opinions.length }} 条</template>
        </span>
        <el-button v-if="hasFilters" text type="primary" size="small" @click="clearFilters">重置筛选</el-button>
      </div>

      <div class="table-wrap">
        <el-table v-if="filteredOpinions.length" :data="filteredOpinions" row-key="id" style="width: 100%">
          <el-table-column label="专家意见" min-width="280">
            <template #default="{ row }">
              <div class="opinion-title-line">
                <div class="cell-title">{{ row.title }}</div>
              </div>
              <div class="opinion-meta-line">
                <el-tag size="small" type="danger" effect="plain">{{ row.docType }}</el-tag>
                <span class="cell-sub">{{ row.issueType }}</span>
                <span v-for="tag in row.tags.slice(0, 2)" :key="tag" class="mini-hash">#{{ tag }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="风险分析与核心观点" min-width="340">
            <template #default="{ row }">
              <div class="cell-clamp-2">{{ row.summary }}</div>
              <div class="cell-sub opinion-basis">依据：{{ row.basis }}</div>
            </template>
          </el-table-column>
          <el-table-column label="风险等级" width="96">
            <template #default="{ row }">
              <span class="zy-risk" :class="`zy-risk--${row.riskLevel}`">{{ RISK_LABEL[row.riskLevel as RiskLevel] }}</span>
            </template>
          </el-table-column>
          <el-table-column label="来源 / 更新" width="162">
            <template #default="{ row }">
              <div class="cell-sub opinion-source">{{ row.source }}</div>
              <div class="cell-sub tabular">{{ formatDate(row.updatedAt) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="147" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button link @click="openDetail(row)">查看</el-button>
                <el-button link @click="editOpinion(row)">编辑</el-button>
                <el-button link type="danger" @click="handleDelete(row)">删除</el-button>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <div v-else class="empty-wrap">
          <el-empty :description="hasFilters ? '没有符合当前条件的专家意见' : '专家意见库暂无内容'">
            <el-button v-if="hasFilters" @click="clearFilters">清空筛选条件</el-button>
            <el-button v-else type="primary" :icon="Plus" @click="openCreate">录入第一条专家意见</el-button>
          </el-empty>
        </div>
      </div>
    </section>

    <el-drawer v-model="drawerOpen" size="530px" title="专家意见详情">
      <template v-if="selected">
        <div class="detail-kicker">
          <Collection />
          EXPERT OPINION · {{ selected.issueType }}
        </div>
        <h2 class="detail-title">{{ selected.title }}</h2>
        <div class="detail-meta">
          <span class="zy-risk" :class="`zy-risk--${selected.riskLevel}`">{{ RISK_LABEL[selected.riskLevel] }}</span>
          <span class="zy-chip zy-chip--brand">{{ selected.docType }}</span>
          <span v-for="tag in selected.tags" :key="tag" class="zy-chip">{{ tag }}</span>
        </div>

        <section class="detail-section">
          <div class="detail-section__label">风险分析 / 核心观点</div>
          <p class="detail-text">{{ selected.summary }}</p>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">修改建议</div>
          <p class="detail-text detail-text--soft">{{ selected.suggestion }}</p>
        </section>

        <section class="detail-section">
          <div class="detail-section__label">依据与经验来源</div>
          <p class="detail-text detail-text--soft">{{ selected.basis }}</p>
        </section>

        <section class="detail-section">
          <div class="detail-grid">
            <div class="detail-meta-card">
              <span>适用文书类型</span>
              <strong>{{ selected.docType }}</strong>
            </div>
            <div class="detail-meta-card">
              <span>问题类型</span>
              <strong>{{ selected.issueType }}</strong>
            </div>
            <div class="detail-meta-card">
              <span>来源</span>
              <strong>{{ selected.source }}</strong>
            </div>
            <div class="detail-meta-card">
              <span>最近更新</span>
              <strong>{{ formatDate(selected.updatedAt) }}</strong>
            </div>
          </div>
        </section>

        <div class="detail-disclaimer">
          专家意见为审查经验沉淀，代表一种风险识别与谈判思路，不构成对具体交易的法律结论；请结合交易背景独立判断。
        </div>

        <div class="drawer-actions">
          <el-button :icon="EditPen" @click="editOpinion(selected)">编辑意见</el-button>
          <el-button type="primary" @click="drawerOpen = false">关闭详情</el-button>
        </div>
      </template>
    </el-drawer>

    <el-dialog
      v-model="formOpen"
      :title="editingId ? '编辑专家意见' : '录入专家意见'"
      width="760px"
      align-center
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent>
        <div class="form-grid">
          <el-form-item label="意见标题" prop="title">
            <el-input v-model="form.title" maxlength="42" show-word-limit placeholder="概括风险点与核心判断" />
          </el-form-item>
          <el-form-item label="适用文书类型（取自类型索引）" prop="docType">
            <el-select v-model="form.docType" filterable placeholder="选择已索引的文书类型" style="width: 100%">
              <el-option v-for="type in knowledge.types" :key="type.id" :label="type.name" :value="type.name" />
            </el-select>
          </el-form-item>
          <el-form-item label="问题类型" prop="issueType">
            <el-input v-model="form.issueType" maxlength="20" placeholder="例如：价款支付、交付验收、知识产权" />
          </el-form-item>
          <el-form-item label="风险等级" prop="riskLevel">
            <el-select v-model="form.riskLevel" style="width: 100%">
              <el-option v-for="level in RISK_ORDER" :key="level" :label="RISK_LABEL[level]" :value="level" />
            </el-select>
          </el-form-item>
          <el-form-item label="风险分析 / 核心观点" prop="summary" class="span-2">
            <el-input
              v-model="form.summary"
              type="textarea"
              :rows="3"
              placeholder="说明该条款为何存在风险、可能造成什么后果"
            />
          </el-form-item>
          <el-form-item label="修改建议" prop="suggestion" class="span-2">
            <el-input
              v-model="form.suggestion"
              type="textarea"
              :rows="3"
              placeholder="给出可执行的修改方向、条款安排或谈判底线"
            />
          </el-form-item>
          <el-form-item label="依据 / 经验来源" prop="basis" class="span-2">
            <el-input v-model="form.basis" placeholder="例如：《民法典》第585条；合同审查实务经验" />
          </el-form-item>
          <el-form-item label="来源说明" prop="source">
            <el-input v-model="form.source" placeholder="例如：法务部 · 合同审查专家经验库" />
          </el-form-item>
          <el-form-item label="标签（可选）" prop="tagsText">
            <el-input v-model="form.tagsText" placeholder="用顿号或逗号分隔，例如：违约金、上限" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <div class="dialog-footer">
          <el-button @click="formOpen = false">取消</el-button>
          <el-button type="primary" :icon="editingId ? EditPen : Plus" @click="submitForm">
            {{ editingId ? '保存修改' : '保存并加入意见库' }}
          </el-button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.inline-link {
  color: var(--brand-700);
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.opinion-title-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.opinion-meta-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 7px;
  margin-top: 6px;
}

.opinion-meta-line .cell-sub {
  margin-top: 0;
}

.mini-hash {
  color: var(--ink-400);
  font-size: 9.5px;
}

.opinion-basis {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  line-clamp: 1;
}

.opinion-source {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  font-size: 10px;
}
</style>
