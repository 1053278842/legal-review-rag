<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  Clock,
  Collection,
  Document,
  DocumentChecked,
  Download,
  Lock,
  Printer,
  Reading,
  RefreshLeft,
} from '@element-plus/icons-vue'
import BrandMark from '../BrandMark.vue'
import { buildReportDocx, reportFileName } from '../../services/report'
import { session } from '../../stores/session'
import {
  DECISION_LABEL,
  RISK_LABEL,
  RISK_ORDER,
} from '../../utils/labels'
import { formatDate, formatLongDate, truncate } from '../../utils/format'

const exporting = ref(false)
const report = computed(() => session.report)

const conclusionRiskLabel = computed(() => {
  if (!report.value) return ''
  if (report.value.conclusionLevel === 'none') return '低风险提示'
  return `${RISK_LABEL[report.value.conclusionLevel]}结论`
})

function cnNumber(value: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
  if (value <= 0) return String(value)
  if (value < 10) return digits[value]
  if (value === 10) return '十'
  if (value < 20) return `十${digits[value - 10]}`
  if (value < 100) {
    const tens = Math.floor(value / 10)
    const ones = value % 10
    return `${digits[tens]}十${ones ? digits[ones] : ''}`
  }
  return String(value)
}

async function handleExport(): Promise<void> {
  if (!report.value || exporting.value) return
  exporting.value = true
  try {
    const blob = await buildReportDocx(report.value)
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = reportFileName(report.value)
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 5000)
    ElMessage.success('已生成 Word 审核意见书，请在浏览器下载中查看。')
  } catch (error) {
    ElMessage.error(error instanceof Error ? `导出失败：${error.message}` : '导出 Word 失败，请重试。')
  } finally {
    exporting.value = false
  }
}

function handlePrint(): void {
  window.print()
}

function returnToReview(): void {
  session.step = 1
  session.phase = 'review'
}
</script>

<template>
  <div v-if="report" class="report-layout" data-testid="report-layout">
    <div class="report-scroll">
      <article id="print-report" class="report-paper print-report" aria-label="法律文书审核意见书">
        <div class="report-masthead">
          <div class="report-logo">
            <BrandMark :size="31" muted />
            <div>
              <strong>中银法审</strong>
              <span>LEGAL INTELLIGENCE</span>
            </div>
          </div>
          <div class="report-number">
            <span>报告编号</span>
            <strong>{{ report.reportNo }}</strong>
          </div>
        </div>

        <header class="report-title">
          <span class="report-overline">LEGAL REVIEW OPINION</span>
          <h1>法律文书审核意见书</h1>
          <p>—— {{ report.documentType }}专项审核 ——</p>
        </header>

        <table class="report-info-table">
          <tbody>
            <tr>
              <th>文书名称</th>
              <td>{{ report.documentName }}</td>
              <th>文书类型</th>
              <td>{{ report.documentType }}</td>
            </tr>
            <tr>
              <th>匹配模板</th>
              <td>{{ report.templateName }} {{ report.templateVersion }}</td>
              <th>审核日期</th>
              <td>{{ formatDate(report.generatedAt) }}</td>
            </tr>
            <tr>
              <th>报告编号</th>
              <td class="tabular">{{ report.reportNo }}</td>
              <th>审核人</th>
              <td>{{ report.reviewer }}</td>
            </tr>
          </tbody>
        </table>

        <section class="report-conclusion" :class="`conclusion--${report.conclusionLevel}`">
          <div class="conclusion-head">
            <div>
              <span class="conclusion-label">审核结论</span>
              <strong>综合审查意见</strong>
            </div>
            <span class="conclusion-level" :class="`level-${report.conclusionLevel}`">
              {{ conclusionRiskLabel }}
            </span>
          </div>
          <p class="conclusion-text">{{ report.conclusion }}</p>
          <div class="conclusion-stats">
            <div v-for="level in RISK_ORDER" :key="level" class="conclusion-stat" :class="`is-${level}`">
              <strong class="tabular">{{ report.counts[level] }}</strong>
              <span>已采纳{{ RISK_LABEL[level] }}</span>
            </div>
            <div class="conclusion-stat conclusion-stat--total">
              <strong class="tabular">{{ report.acceptedCount }}<small>/{{ report.totalFindings }}</small></strong>
              <span>采纳 / 识别意见</span>
            </div>
          </div>
        </section>

        <section class="report-section">
          <h2 class="report-section__title">
            <span class="section-number">一</span>
            <span>重点审核意见</span>
            <small>{{ report.findings.length }} 项需重点修改</small>
          </h2>

          <div v-if="!report.findings.length" class="report-no-findings">
            <span>本次未采纳需列示的风险意见，无重点修改事项。</span>
          </div>

          <article
            v-for="finding in report.findings"
            :key="finding.id"
            class="report-finding"
            :class="`finding--${finding.riskLevel}`"
          >
            <div class="report-finding__title">
              <span class="finding-ordinal">{{ cnNumber(finding.ordinal) }}</span>
              <h3>{{ finding.title }}</h3>
              <span class="zy-risk" :class="`zy-risk--${finding.riskLevel}`">
                {{ RISK_LABEL[finding.riskLevel] }}
              </span>
            </div>
            <div class="report-finding__meta">
              <span>问题类型：{{ finding.issueType }}</span>
              <i />
              <span>对应段落：{{ finding.paragraphLabel }}</span>
            </div>

            <blockquote class="report-quote">{{ finding.evidence }}</blockquote>

            <div class="report-field">
              <span class="report-field__label">风险分析</span>
              <p>{{ finding.analysis }}</p>
            </div>
            <div class="report-field report-field--suggest">
              <span class="report-field__label">修改建议</span>
              <p>{{ finding.suggestion }}</p>
            </div>
            <div v-if="finding.humanNote" class="report-field report-field--note">
              <span class="report-field__label">复核批注</span>
              <p>{{ finding.humanNote }}</p>
            </div>

            <div class="report-bases">
              <div v-if="finding.laws.length" class="report-basis">
                <span class="report-basis__label"><Reading /> 法律依据</span>
                <div class="report-basis__items">
                  <span v-for="law in finding.laws" :key="law.id" class="report-law-pill">
                    《{{ law.title }}》{{ law.articleNo }}
                  </span>
                </div>
              </div>
              <div v-if="finding.opinions.length" class="report-basis">
                <span class="report-basis__label"><Collection /> 专家意见</span>
                <div class="report-basis__items">
                  <span v-for="opinion in finding.opinions" :key="opinion.id">
                    《{{ opinion.title }}》
                  </span>
                </div>
              </div>
            </div>
          </article>
        </section>

        <section class="report-section">
          <h2 class="report-section__title">
            <span class="section-number">二</span>
            <span>人工复核记录</span>
            <small>共 {{ report.totalFindings }} 条</small>
          </h2>
          <table v-if="report.reviewRows.length" class="report-review-table">
            <thead>
              <tr>
                <th>序号</th>
                <th>审核意见</th>
                <th>风险等级</th>
                <th>复核结论</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in report.reviewRows" :key="row.ordinal">
                <td class="tabular">{{ String(row.ordinal).padStart(2, '0') }}</td>
                <td>{{ row.title }}</td>
                <td>
                  <span class="table-risk" :class="`is-${row.riskLevel}`">
                    {{ RISK_LABEL[row.riskLevel] }}
                  </span>
                </td>
                <td>
                  <span class="table-decision" :class="`is-${row.decision}`">
                    {{ DECISION_LABEL[row.decision] }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
          <div v-else class="report-no-findings">
            <span>本次审核未触发风险提示，无人工复核记录。</span>
          </div>
        </section>

        <section class="report-section report-section--statement">
          <h2 class="report-section__title">
            <span class="section-number">三</span>
            <span>审查声明</span>
          </h2>
          <p>
            本审核意见书由中银法审审核系统，依据内置示例规则、示例专家意见及法律法规条文自动生成，仅供合同审查参考，不构成正式法律意见，亦不替代执业律师或企业法务的专业判断。实际签署前，请结合交易背景、证据材料及最新有效的法律法规独立审查。
          </p>
        </section>

        <div class="report-signature">
          <div class="signature-lines">
            <span>审核人：{{ report.reviewer }}</span>
            <span>出具日期：{{ formatLongDate(report.generatedAt) }}</span>
          </div>
          <div class="demo-seal" aria-label="审核专用章">
            <span>中银法审</span>
            <strong>审核专用章</strong>
            <small>中银法审</small>
          </div>
        </div>

        <footer class="report-footer">
          <span>中银法审 · 法律文书审核意见书</span>
          <span></span>
        </footer>
      </article>
    </div>

    <aside class="report-side">
      <section class="report-actions-card">
        <h2>审核意见书</h2>
        <p class="report-status">报告已生成</p>
        <el-button class="export-btn" type="primary" :loading="exporting" data-testid="export-docx" @click="handleExport">{{ exporting ? '正在生成 Word…' : '导出 Word 文档' }}</el-button>
        <el-button class="print-btn" :icon="Printer" data-testid="print-report" @click="handlePrint">打印 / 另存为 PDF</el-button>
        <button type="button" class="inline-return" @click="returnToReview">↺ 返回修改复核意见</button>
        <div class="report-info-title">报告信息</div>
        <dl class="report-info-list">
          <div><dt>报告编号</dt><dd class="tabular">{{ report.reportNo }}</dd></div>
          <div><dt>生成时间</dt><dd class="tabular">{{ formatDate(report.generatedAt) }}</dd></div>
          <div><dt>审核人</dt><dd>{{ report.reviewer }}</dd></div>
          <div><dt>审核部门</dt><dd>合规与法律事务部</dd></div>
          <div><dt>合同类型</dt><dd>{{ report.documentType }}</dd></div>
          <div><dt>审核范围</dt><dd>{{ report.totalFindings }} 条意见 · 采纳 {{ report.acceptedCount }} 条</dd></div>
        </dl>
      </section>
    </aside>
  </div>
</template>

<style scoped>
.report-layout {
  display: grid;
  height: 100%;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr) 286px;
  gap: 16px;
}

.report-scroll {
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px 36px;
  border: 1px solid var(--line-soft);
  border-radius: 16px;
  background:
    radial-gradient(circle at 1px 1px, rgba(119, 85, 70, 0.085) 1px, transparent 0) 0 0 / 16px 16px,
    #ebe4dc;
  box-shadow: var(--shadow-card);
  scroll-behavior: smooth;
}

.report-paper {
  position: relative;
  width: 100%;
  max-width: 794px;
  padding: 41px 53px 30px;
  margin: 0 auto;
  border: 1px solid #e0d1c4;
  color: #2b2320;
  background: #fffdf8;
  box-shadow:
    0 18px 42px rgba(58, 34, 24, 0.14),
    0 2px 5px rgba(58, 34, 24, 0.07);
  font-family: var(--font-serif);
}

.report-paper::before {
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 4px;
  content: '';
  background: linear-gradient(90deg, #8b1522, #b82b39 44%, #d8ad70);
}

.report-masthead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 13px;
  border-bottom: 1px solid #eadcd1;
  font-family: var(--font-sans);
}

.report-logo {
  display: flex;
  align-items: center;
  gap: 8px;
}

.report-logo > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.report-logo strong {
  color: var(--brand-800);
  font-size: 13px;
  font-weight: 750;
  letter-spacing: 0.14em;
  line-height: 1.2;
}

.report-logo span {
  color: #a59489;
  font-size: 7px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.report-number {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.report-number span {
  color: #a09187;
  font-size: 8.5px;
  letter-spacing: 0.06em;
}

.report-number strong {
  color: #6c5b54;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.02em;
}

.report-title {
  padding: 27px 0 21px;
  text-align: center;
}

.report-overline {
  color: var(--brand-700);
  font-family: var(--font-sans);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.26em;
}

.report-title h1 {
  margin: 8px 0 8px;
  color: #2a1e1b;
  font-family: var(--font-serif);
  font-size: 31px;
  font-weight: 700;
  letter-spacing: 0.11em;
  line-height: 1.35;
}

.report-title p {
  color: var(--brand-700);
  font-family: var(--font-sans);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.report-title::after {
  display: block;
  width: 62px;
  height: 2px;
  margin: 18px auto 0;
  content: '';
  background: linear-gradient(90deg, transparent, var(--gold-500), transparent);
}

.report-info-table,
.report-review-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-family: var(--font-sans);
}

.report-info-table {
  margin-top: 2px;
  font-size: 10.5px;
  line-height: 1.6;
}

.report-info-table th,
.report-info-table td {
  padding: 8px 10px;
  border: 1px solid #e9ddd4;
  text-align: left;
  vertical-align: top;
  word-break: break-word;
}

.report-info-table th {
  width: 13%;
  color: #8d7e76;
  background: #faf4ef;
  font-weight: 600;
  white-space: nowrap;
}

.report-info-table td {
  width: 37%;
  color: #453832;
  font-weight: 500;
}

.report-conclusion {
  position: relative;
  padding: 17px 19px 16px;
  margin-top: 18px;
  border-left: 4px solid var(--brand-600);
  border-radius: 0 10px 10px 0;
  background:
    radial-gradient(circle at 98% 0, rgba(213, 160, 96, 0.11), transparent 27%),
    #fbf3f0;
}

.report-conclusion.conclusion--medium {
  border-left-color: #bb772b;
  background: #fdf7ee;
}

.report-conclusion.conclusion--low,
.report-conclusion.conclusion--none {
  border-left-color: #4f7d69;
  background: #f4faf6;
}

.conclusion-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  font-family: var(--font-sans);
}

.conclusion-head > div {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.conclusion-label {
  color: var(--brand-700);
  font-size: 12px;
  font-weight: 750;
  letter-spacing: 0.08em;
}

.conclusion-head strong {
  color: #8b7b71;
  font-size: 9.5px;
  font-weight: 500;
}

.conclusion-level {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 5px;
  color: #fff;
  background: var(--brand-700);
  font-size: 9.5px;
  font-weight: 650;
  white-space: nowrap;
}

.conclusion-level.level-medium {
  background: #ad6b24;
}

.conclusion-level.level-low,
.conclusion-level.level-none {
  color: var(--green-700);
  background: #dceee4;
}

.conclusion-text {
  margin: 10px 0 0;
  color: #372d29;
  font-family: var(--font-serif);
  font-size: 13px;
  line-height: 1.95;
  text-align: justify;
}

.conclusion-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 13px;
  margin-top: 13px;
  border-top: 1px solid rgba(151, 105, 94, 0.15);
  font-family: var(--font-sans);
}

.conclusion-stat {
  display: flex;
  min-width: 86px;
  align-items: baseline;
  gap: 6px;
  padding-right: 11px;
  border-right: 1px solid rgba(151, 105, 94, 0.15);
}

.conclusion-stat:last-child {
  border-right: none;
}

.conclusion-stat strong {
  color: var(--brand-700);
  font-family: Georgia, serif;
  font-size: 20px;
  line-height: 1;
}

.conclusion-stat.is-medium strong {
  color: #aa641a;
}

.conclusion-stat.is-low strong {
  color: #4a7185;
}

.conclusion-stat span {
  color: #83736c;
  font-size: 9.5px;
}

.conclusion-stat--total strong {
  color: #44342f;
}

.conclusion-stat--total small {
  color: #9a8a82;
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 500;
}

.report-section {
  margin-top: 27px;
}

.report-section__title {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-bottom: 8px;
  border-bottom: 1px solid #e8d9cc;
  color: #342521;
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1.5;
}

.report-section__title small {
  margin-left: auto;
  color: #aa9990;
  font-family: var(--font-sans);
  font-size: 9px;
  font-weight: 500;
  white-space: nowrap;
}

.section-number {
  display: inline-flex;
  width: 25px;
  height: 25px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  color: var(--brand-700);
  background: #f9e9e7;
  font-size: 13px;
  font-weight: 700;
}

.report-finding {
  padding: 17px 0 16px;
  border-bottom: 1px solid #eee3da;
}

.report-finding:last-child {
  border-bottom: none;
}

.report-finding__title {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-family: var(--font-sans);
}

.finding-ordinal {
  display: inline-flex;
  width: 22px;
  height: 22px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
  border: 1px solid #e7d5ca;
  border-radius: 50%;
  color: #8d6f62;
  background: #fbf5ef;
  font-family: var(--font-serif);
  font-size: 11px;
  font-weight: 700;
}

.report-finding__title h3 {
  min-width: 0;
  flex: 1;
  margin: 0;
  color: #332520;
  font-family: var(--font-serif);
  font-size: 15px;
  font-weight: 700;
  line-height: 1.55;
}

.report-finding__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin: 6px 0 0 30px;
  color: #9a8a81;
  font-family: var(--font-sans);
  font-size: 9px;
  line-height: 1.55;
}

.report-finding__meta i {
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: #c6b6ac;
}

.report-quote {
  padding: 9px 13px;
  margin: 11px 0 0 30px;
  border-left: 2px solid #d6a4a6;
  color: #5e504a;
  background: #faf4ef;
  font-family: var(--font-serif);
  font-size: 12px;
  line-height: 1.85;
}

.report-field {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  column-gap: 10px;
  align-items: start;
  margin: 9px 0 0 15px;
  font-size: 12px;
  line-height: 1.95;
  text-align: justify;
}

.report-field__label {
  display: inline-block;
  padding-top: 1px;
  color: var(--brand-700);
  font-family: var(--font-sans);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.report-field p {
  color: #3d322d;
  font-family: var(--font-serif);
  font-size: 12.5px;
  line-height: 1.95;
}

.report-field--suggest p {
  padding: 6px 10px;
  border-radius: 4px;
  background: #f8f3ed;
}

.report-field--note p {
  color: #5a4b45;
  font-style: italic;
}

.report-bases {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 11px;
  margin: 9px 0 0 30px;
  border: 1px dashed #ead9cc;
  border-radius: 6px;
  font-family: var(--font-sans);
}

.report-basis {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.report-basis__label {
  display: inline-flex;
  min-width: 64px;
  align-items: center;
  gap: 4px;
  padding-top: 1px;
  color: #88776f;
  font-size: 9px;
  font-weight: 600;
  white-space: nowrap;
}

.report-basis__label :deep(svg) {
  width: 10px;
  height: 10px;
}

.report-basis__items {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 9px;
  color: #75655e;
  font-family: var(--font-serif);
  font-size: 10.5px;
  line-height: 1.7;
}

.report-law-pill {
  color: #6d4d47;
}

.report-no-findings {
  padding: 16px 14px;
  margin-top: 12px;
  border: 1px dashed #d9cdc5;
  border-radius: 7px;
  color: #7c6e67;
  background: #faf6f2;
  font-size: 12px;
}

.report-review-table {
  margin-top: 12px;
  font-size: 10.5px;
  line-height: 1.6;
}

.report-review-table th,
.report-review-table td {
  padding: 7px 8px;
  border: 1px solid #e8ddd4;
  text-align: left;
  vertical-align: top;
}

.report-review-table thead th {
  color: #8e776e;
  background: #faf4ef;
  font-size: 9.5px;
  font-weight: 600;
}

.report-review-table th:nth-child(1),
.report-review-table td:nth-child(1) {
  width: 38px;
  text-align: center;
}

.report-review-table th:nth-child(3),
.report-review-table td:nth-child(3) {
  width: 65px;
  white-space: nowrap;
}

.report-review-table th:nth-child(4),
.report-review-table td:nth-child(4) {
  width: 65px;
  white-space: nowrap;
}

.table-risk {
  font-weight: 650;
}

.table-risk.is-high {
  color: var(--risk-high);
}

.table-risk.is-medium {
  color: var(--risk-medium);
}

.table-risk.is-low {
  color: var(--risk-low);
}

.table-decision.is-accepted {
  color: var(--green-700);
  font-weight: 650;
}

.table-decision.is-rejected {
  color: #9b8d86;
}

.report-section--statement p {
  margin-top: 10px;
  color: #675851;
  font-family: var(--font-serif);
  font-size: 11.5px;
  line-height: 1.95;
  text-align: justify;
}

.report-signature {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 14px;
  padding: 24px 10px 0 0;
  margin-top: 7px;
}

.signature-lines {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-left: 15px;
  color: #4b3c36;
  font-family: var(--font-serif);
  font-size: 12px;
  line-height: 1.7;
}

.demo-seal {
  position: relative;
  display: flex;
  width: 82px;
  height: 82px;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 2px solid rgba(178, 32, 46, 0.7);
  border-radius: 50%;
  color: rgba(178, 32, 46, 0.76);
  font-family: var(--font-serif);
  line-height: 1.25;
  transform: rotate(-8deg);
  opacity: 0.84;
}

.demo-seal::before {
  position: absolute;
  width: 70px;
  height: 70px;
  border: 1px solid rgba(178, 32, 46, 0.45);
  border-radius: 50%;
  content: '';
}

.demo-seal span {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.demo-seal strong {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.demo-seal small {
  margin-top: 2px;
  font-family: var(--font-sans);
  font-size: 6.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.report-footer {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding-top: 12px;
  margin-top: 22px;
  border-top: 1px solid #eadfd5;
  color: #ae9d93;
  font-family: var(--font-sans);
  font-size: 8px;
  line-height: 1.5;
}

.report-actions {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
}

.generated-card {
  padding: 20px 18px 17px;
  border: 1px solid var(--line-soft);
  border-radius: 16px;
  background:
    radial-gradient(circle at 100% 0, rgba(224, 169, 103, 0.15), transparent 25%),
    var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.generated-card__icon {
  display: inline-flex;
  width: 43px;
  height: 43px;
  align-items: center;
  justify-content: center;
  margin-bottom: 13px;
  border: 1px solid #cce2d8;
  border-radius: 12px;
  color: var(--green-700);
  background: var(--green-50);
}

.generated-card__icon :deep(svg) {
  width: 22px;
  height: 22px;
}

.generated-card__eyebrow {
  color: var(--brand-700);
  font-size: 9px;
  font-weight: 750;
  letter-spacing: 0.16em;
}

.generated-card h2 {
  margin-top: 5px;
  color: var(--ink-900);
  font-size: 20px;
  font-weight: 750;
  letter-spacing: -0.02em;
  line-height: 1.35;
}

.generated-card > p {
  margin-top: 8px;
  color: var(--ink-500);
  font-size: 11.5px;
  line-height: 1.75;
}

.report-file {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 9px 10px;
  margin-top: 14px;
  border: 1px solid var(--line-soft);
  border-radius: 9px;
  background: #faf5f0;
}

.report-file__icon {
  display: inline-flex;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  color: var(--brand-700);
  background: var(--brand-50);
}

.report-file__icon :deep(svg) {
  width: 14px;
  height: 14px;
}

.report-file div {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.report-file strong {
  overflow: hidden;
  color: var(--ink-700);
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.report-file small {
  color: var(--ink-400);
  font-size: 9px;
}

.export-btn,
.print-btn {
  width: 100%;
  margin-top: 10px;
}

.print-btn {
  margin-left: 0 !important;
}

.back-link {
  width: 100%;
  margin-top: 7px !important;
  font-size: 11px !important;
  color: var(--ink-500) !important;
}

.generated-meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 13px;
  margin-top: 14px;
  border-top: 1px solid var(--line-soft);
}

.generated-meta div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.generated-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--ink-400);
  font-size: 9.5px;
}

.generated-meta span :deep(svg) {
  width: 11px;
  height: 11px;
}

.generated-meta strong {
  color: var(--ink-600);
  font-size: 9.5px;
  font-weight: 600;
  text-align: right;
}

.report-tip {
  padding: 15px 17px;
  border: 1px solid var(--line-soft);
  border-radius: 14px;
  background: var(--surface-warm);
  box-shadow: var(--shadow-card);
}

.report-tip__title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 7px;
}

.report-tip__title span {
  color: var(--ink-700);
  font-size: 11.5px;
  font-weight: 700;
}

.report-tip__title small {
  color: var(--ink-400);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.report-tip ul {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 0 0 0 14px;
  margin: 0;
  color: var(--ink-500);
  font-size: 10px;
  line-height: 1.65;
}

.report-tip li::marker {
  color: var(--brand-400);
}

.report-legal-note {
  padding: 12px 14px;
  border: 1px solid #ecdcc8;
  border-radius: 12px;
  background: #fdf8f0;
}

.report-legal-note span {
  color: #85633a;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.report-legal-note p {
  margin-top: 4px;
  color: #8d7355;
  font-size: 10px;
  line-height: 1.65;
}

@media (max-width: 1160px) {
  .report-layout {
    grid-template-columns: minmax(0, 1fr) 262px;
    gap: 12px;
  }

  .report-paper {
    padding-right: 36px;
    padding-left: 36px;
  }
}

@media (max-width: 980px) {
  .report-layout {
    grid-template-columns: 1fr;
    height: auto;
    overflow: auto;
  }

  .report-scroll {
    overflow: visible;
  }

  .report-actions {
    overflow: visible;
  }
}

@media (max-width: 640px) {
  .report-scroll {
    padding: 12px 9px 20px;
  }

  .report-paper {
    padding: 27px 20px 23px;
  }

  .report-title h1 {
    font-size: 25px;
  }

  .report-field {
    grid-template-columns: 1fr;
    row-gap: 2px;
    margin-left: 0;
  }

  .report-quote,
  .report-bases {
    margin-left: 0;
  }

  .report-info-table,
  .report-review-table {
    font-size: 9px;
  }
}
</style>

<style scoped>
.report-layout { grid-template-columns: minmax(0, 1fr) 314px; gap: 20px; }
.report-scroll { padding: 16px 24px 28px; border: 1px solid var(--line); border-radius: 8px; background: var(--palette-card-subtle); box-shadow: none; }
.report-paper { max-width: 760px; padding: 28px 42px 24px; border: 1px solid #e4e6e0; border-color: #e4e6e0; background: var(--surface-warm); box-shadow: none; }
.report-paper::before { display: none; }
.report-masthead { padding-bottom: 10px; border-color: #e5e7e1; }
.report-logo > div { flex-direction: row; align-items: center; gap: 8px; }
.report-logo strong { color: var(--brand-700); font-size: 13px; font-weight: 700; letter-spacing: .04em; }
.report-logo span, .report-overline, .report-justify-note, .demo-seal { display: none; }
.report-title { padding-top: 18px; }
.report-title h1 { color: var(--ink-900); font-family: var(--font-serif); font-size: 27px; font-weight: 700; letter-spacing: .08em; }
.report-title p { color: var(--ink-500); font-size: 13px; }
.report-info-table { border-color: #e4e6e0; background: var(--surface-warm); }
.report-info-table th { color: var(--ink-500); background: #f8f9f7; font-size: 12px; font-weight: 500; }
.report-info-table td { color: var(--ink-900); font-size: 13px; }
.report-conclusion { border-color: var(--line); background: var(--surface); }
.report-conclusion .conclusion-label, .report-conclusion .conclusion-head strong { color: var(--brand-700); }
.report-conclusion .conclusion-level { color: var(--risk-high); }
.report-section__title { font-size: 16px; }
.report-finding { border-color: var(--line); background: var(--surface-warm); }
.report-finding__title h3 { font-size: 15px; }
.report-quote { border-left-color: #d8d3c8; background: #faf8f3; font-family: var(--font-serif); }
.report-side { display: flex; min-width: 0; }
.report-actions-card { display: flex; width: 100%; flex-direction: column; padding: 24px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
.report-actions-card h2 { margin: 0; color: var(--ink-900); font-size: 20px; font-weight: 700; line-height: 1.4; }
.report-status { margin: 4px 0 18px; color: var(--green-700); font-size: 13px; }
.report-actions-card .el-button { width: 100%; margin-left: 0; }
.report-actions-card .export-btn { margin-bottom: 12px; }
.report-actions-card .print-btn { margin-bottom: 0; }
.inline-return { display: block; width: 100%; margin-top: 14px; padding: 0; border: 0; background: transparent; color: var(--ink-500); cursor: pointer; font: inherit; font-size: 12px; line-height: 1.5; text-align: center; }
.inline-return:hover { color: var(--brand-700); }
.report-info-title { margin: 24px 0 8px; padding-top: 18px; border-top: 1px solid var(--line); color: var(--ink-900); font-size: 14px; font-weight: 700; }
.report-info-list { display: flex; flex-direction: column; gap: 12px; margin: 0; }
.report-info-list > div { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.report-info-list dt { color: var(--ink-500); }
.report-info-list dd { margin: 0; color: var(--ink-900); text-align: right; }
@media (max-width: 1180px) { .report-layout { grid-template-columns: minmax(0, 1fr) 280px; gap: 14px; } .report-side { display: flex; min-width: 0; } }
@media print { .report-layout { display: block !important; } .report-side { display: none !important; } .report-scroll { padding: 0 !important; border: 0 !important; background: var(--surface) !important; overflow: visible !important; } .report-paper { max-width: none !important; border: 0 !important; } }
</style>