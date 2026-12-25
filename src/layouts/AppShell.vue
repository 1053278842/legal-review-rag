<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { ArrowDown, Collection, Files, Reading, ScaleToOriginal, Setting, Tickets, UserFilled } from '@element-plus/icons-vue'
import BrandMark from '../components/BrandMark.vue'

const route = useRoute()
const router = useRouter()

/* ---- 临时配色校准：定调后移除本段、模板中的 calibration-panel 与 CSS ---- */
const CALIBRATION_MAX = 48
type PaletteCalibration = Record<string, [base: string, warmTarget: string]>
const paletteCalibration: PaletteCalibration = {
  '--palette-page-bg': ['#f6f4f0', '#f6c692'],
  '--palette-aside-bg': ['#fffefb', '#ffce99'],
  '--palette-card-bg': ['#fffefb', '#ffce99'],
  '--palette-card-subtle': ['#fbfaf6', '#fbca95'],
  '--palette-paper-bg': ['#fffdf8', '#ffcd97'],
  '--palette-border': ['#dac2af94', '#da9d69da'],
  '--palette-border-soft': ['#f2e7da', '#f2bb84'],
  '--palette-border-strong': ['#cfae93', '#cf8c57'],
}
function srgbToLinear(channel: number): number {
  const c = channel / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function linearToSrgb(value: number): number {
  const c = Math.max(0, Math.min(1, value))
  const out = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  return Math.round(out * 255)
}
function warmMix(base: string, target: string, t: number): string {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const baseRgb = rgb(base)
  const targetRgb = rgb(target)
  const mixed = baseRgb.map((value, index) => linearToSrgb(srgbToLinear(value) * (1 - t) + srgbToLinear(targetRgb[index]) * t))
  const alpha = base.length === 9 ? base.slice(7) : ''
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}${alpha}`
}
const storedWarmth = localStorage.getItem('zhongyin-calibration-warmth')
const calibrationWarmth = ref(storedWarmth === null ? CALIBRATION_MAX : Math.min(CALIBRATION_MAX, Math.max(0, Number(storedWarmth) || 0)))
watch(
  calibrationWarmth,
  (value) => {
    const t = Math.min(1, Math.max(0, value / CALIBRATION_MAX))
    for (const [name, [base, target]] of Object.entries(paletteCalibration)) {
      document.documentElement.style.setProperty(name, warmMix(base, target, t))
    }
    localStorage.setItem('zhongyin-calibration-warmth', String(value))
  },
  { immediate: true },
)
/* ---- 临时配色校准结束 ---- */
const knowledgeOpen = ref(true)
const knowledgeItems = [
  { to: '/laws', label: '法规条文库' },
  { to: '/opinions', label: '专家意见库' },
  { to: '/templates', label: '文书模板库' },
]
const managementItems = [
  { to: '/system', label: '系统管理', icon: Setting },
  { to: '/permissions', label: '用户权限', icon: UserFilled },
  { to: '/logs', label: '日志查询', icon: Tickets },
]
interface PageTab { path: string; label: string; pinned?: boolean }
const tabs = ref<PageTab[]>([{ path: '/review', label: '智能审查', pinned: true }])
watch(
  () => route.path,
  (path) => {
    if (!tabs.value.some((tab) => tab.path === path)) {
      tabs.value.push({ path, label: String(route.meta.title ?? '页面'), pinned: path === '/review' })
    }
  },
  { immediate: true },
)
function activateTab(tab: PageTab): void {
  if (route.path !== tab.path) void router.push(tab.path)
}
function closeTab(tab: PageTab): void {
  if (tab.pinned) return
  const index = tabs.value.findIndex((item) => item.path === tab.path)
  if (index < 0) return
  tabs.value.splice(index, 1)
  if (route.path === tab.path) {
    const next = tabs.value[index - 1] ?? tabs.value[index] ?? tabs.value[0]
    if (next) void router.push(next.path)
  }
}
</script>

<template>
  <div class="app-shell">
    <header class="app-topbar">
      <RouterLink to="/review" class="brand" aria-label="中国银行 · 中银法审首页">
        <img class="brand__logo" src="/brand/boc-logo-white.svg" alt="中国银行 BANK OF CHINA" />
        <span class="brand__divider" />
        <span class="brand__product">中银法审</span>
      </RouterLink>
      <div class="topbar-user">
        <span class="topbar-user__copy"><strong>法务审核岗</strong><small>合规与法律事务部</small></span>
        <span class="topbar-user__avatar">法</span>
      </div>
    </header>
    <div class="app-body">
      <aside class="app-sidebar">
        <nav class="sidebar-nav" aria-label="主导航">
          <RouterLink to="/review" class="nav-row" :class="{ 'is-active': route.path === '/review' }">
            <span class="nav-row__icon"><ScaleToOriginal /></span><span class="nav-row__label">智能审查</span>
          </RouterLink>
          <button type="button" class="nav-parent" :class="{ 'is-expanded': knowledgeOpen }" :aria-expanded="knowledgeOpen" @click="knowledgeOpen = !knowledgeOpen">
            <span class="nav-parent__icon"><Collection /></span><span class="nav-row__label">知识库</span>
            <ArrowDown class="nav-parent__arrow" :class="{ 'is-up': knowledgeOpen }" />
          </button>
          <div class="nav-collapse" :class="{ 'is-collapsed': !knowledgeOpen }" :aria-hidden="!knowledgeOpen" :inert="!knowledgeOpen">
            <div class="nav-children">
              <RouterLink v-for="item in knowledgeItems" :key="item.to" :to="item.to" class="nav-child" :class="{ 'is-active': route.path === item.to }">{{ item.label }}</RouterLink>
            </div>
          </div>
          <div class="nav-management">
            <RouterLink v-for="item in managementItems" :key="item.to" :to="item.to" class="nav-row" :class="{ 'is-active': route.path === item.to }">
              <span class="nav-row__icon"><component :is="item.icon" /></span><span class="nav-row__label">{{ item.label }}</span>
            </RouterLink>
          </div>
        </nav>
        <section class="calibration-panel" aria-label="临时配色校准">
          <div class="calibration-panel__head"><span>配色校准（临时）</span><strong class="tabular">{{ calibrationWarmth }}</strong></div>
          <input v-model.number="calibrationWarmth" class="calibration-panel__range" type="range" min="0" :max="CALIBRATION_MAX" step="1" aria-label="暖度补偿强度，0 为当前真实配色，48 为夜间模式等效观感" :aria-valuetext="`${calibrationWarmth} / 48`" />
          <div class="calibration-panel__scale"><span>0 真实配色</span><span>48 原夜间观感</span></div>
          <p class="calibration-panel__note">拖动即可实时对比，数值会记住；定调后移除</p>
        </section>
      </aside>
      <div class="app-main">
        <nav class="page-tabs" aria-label="已打开页面">
          <div v-for="tab in tabs" :key="tab.path" class="page-tab" :class="{ 'is-active': route.path === tab.path }">
            <button type="button" class="page-tab__main" @click="activateTab(tab)">{{ tab.label }}</button>
            <button v-if="!tab.pinned" type="button" class="page-tab__close" :aria-label="`关闭${tab.label}`" @click="closeTab(tab)">×</button>
          </div>
        </nav>
        <main class="app-content">
          <RouterView v-slot="{ Component }"><KeepAlive><component :is="Component" /></KeepAlive></RouterView>
        </main>
      </div>
    </div>
  </div>
</template>

<style scoped>
.app-shell { --sidebar-w: 208px; --topbar-h: 56px; display: flex; height: 100vh; flex-direction: column; overflow: hidden; background: var(--canvas); }
.app-topbar { display: flex; height: var(--topbar-h); flex: 0 0 var(--topbar-h); align-items: center; justify-content: space-between; padding: 0 24px 0 20px; background: #981329; color: #fff; }
.brand { display: flex; align-items: center; color: #fff; text-decoration: none; }
.brand__logo { display: block; width: 108px; height: 32px; object-fit: contain; }
.brand__divider { width: 1px; height: 18px; margin: 0 14px; background: rgba(255,255,255,.35); }
.brand__product { color: #fff; font-family: cursive; font-size: 21px; font-weight: 700; letter-spacing: .14em; line-height: 1; }
.topbar-user { display: flex; align-items: center; gap: 10px; }
.topbar-user__copy { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; color: #fff; font-size: 13px; font-weight: 600; line-height: 1.4; }
.topbar-user__copy small { color: #f2cdbd; font-size: 12px; font-weight: 400; }
.topbar-user__avatar { display: grid; width: 28px; height: 28px; place-items: center; border-radius: 50%; background: #fff1de; color: #981329; font-size: 13px; font-weight: 700; }
.app-body { display: flex; min-height: 0; flex: 1; }
.app-sidebar { display: flex; width: var(--sidebar-w); flex: 0 0 var(--sidebar-w); flex-direction: column; padding: 20px 16px 20px 12px; border-right: 1px solid var(--line); background: var(--aside-bg); overflow-y: auto; }
.sidebar-nav { display: flex; flex-direction: column; gap: 10px; }
.nav-row, .nav-parent { display: flex; width: 100%; min-height: 40px; align-items: center; gap: 10px; padding: 0 12px; border: 0; border-radius: 6px; background: transparent; color: var(--ink-700); cursor: pointer; font: inherit; text-align: left; }
.nav-row { color: var(--ink-900); font-size: 14px; font-weight: 500; }
.nav-row.is-active { background: var(--brand-700); color: #fff; font-weight: 600; }
.nav-row__icon { display: inline-grid; width: 16px; height: 16px; place-items: center; color: var(--ink-500); }
.nav-row.is-active .nav-row__icon { color: #fff; }
.nav-row__icon .el-icon { font-size: 16px; }
.nav-row__label { flex: 1; }
.nav-parent { margin-top: 0; background: transparent; color: var(--ink-900); font-size: 14px; font-weight: 500; transition: background-color .22s ease, color .22s ease; }
.nav-parent:hover { background: var(--brand-50); }
.nav-parent.is-expanded { background: var(--brand-700); color: #fff; }
.nav-parent.is-expanded:hover { background: var(--brand-600); }
.nav-parent__icon { display: inline-grid; width: 16px; height: 16px; place-items: center; color: var(--ink-500); transition: color .22s ease; }
.nav-parent__arrow { width: 14px; height: 14px; color: var(--ink-500); transition: color .22s ease, transform .26s cubic-bezier(.2,.75,.25,1); }
.nav-parent__arrow.is-up { transform: rotate(180deg); }
.nav-parent.is-expanded .nav-parent__icon, .nav-parent.is-expanded .nav-parent__arrow { color: #fff; }
.nav-collapse { display: grid; grid-template-rows: 1fr; opacity: 1; overflow: hidden; visibility: visible; transition: grid-template-rows .26s cubic-bezier(.2,.75,.25,1), opacity .2s ease, visibility 0s linear 0s; }
.nav-collapse.is-collapsed { grid-template-rows: 0fr; opacity: 0; visibility: hidden; transition: grid-template-rows .22s cubic-bezier(.4,0,.2,1), opacity .15s ease, visibility 0s linear .22s; }
.nav-children { display: flex; min-height: 0; flex-direction: column; gap: 10px; padding: 0 0 0 34px; transition: padding-top .22s cubic-bezier(.4,0,.2,1); }
.nav-collapse:not(.is-collapsed) .nav-children { padding-top: 4px; }
.nav-child { display: flex; height: 36px; align-items: center; border-radius: 5px; color: var(--ink-700); font-size: 14px; text-decoration: none; }
.nav-child:hover { color: var(--ink-900); }
.nav-child.is-active { color: var(--ink-900); font-weight: 600; }
.nav-management { display: flex; flex-direction: column; gap: 10px; padding-top: 0; margin-top: 0; border-top: 0; }
.calibration-panel { flex: 0 0 auto; padding: 10px 10px 8px; margin-top: auto; border: 1px solid var(--line); border-radius: 8px; background: var(--surface-soft); color: var(--ink-700); font-size: 12px; }
.calibration-panel__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; }
.calibration-panel__head strong { display: inline-grid; width: 26px; height: 22px; place-items: center; border-radius: 4px; background: var(--brand-50); color: var(--brand-700); font-size: 12px; }
.calibration-panel__range { width: 100%; margin: 9px 0 3px; accent-color: var(--brand-700); cursor: pointer; }
.calibration-panel__scale { display: flex; justify-content: space-between; gap: 8px; color: var(--ink-500); font-size: 10px; line-height: 1.5; }
.calibration-panel__note { margin: 7px 0 0; color: var(--ink-500); font-size: 10px; line-height: 1.5; }
.app-main { display: flex; min-width: 0; min-height: 0; flex: 1; flex-direction: column; }
.page-tabs { display: flex; height: 40px; flex: 0 0 40px; align-items: stretch; gap: 4px; padding: 0 24px; overflow-x: auto; border-bottom: 1px solid var(--line); background: var(--surface); }
.page-tab { position: relative; display: flex; align-items: center; border-bottom: 2px solid transparent; color: var(--ink-500); font-size: 12px; white-space: nowrap; }
.page-tab + .page-tab::before { width: 1px; height: 12px; margin: 0 2px 0 -2px; content: ''; background: var(--line); }
.page-tab.is-active { border-bottom-color: var(--brand-700); color: var(--brand-700); font-weight: 600; }
.page-tab__main { height: 100%; padding: 0 8px; border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.page-tab.is-active .page-tab__main { font-weight: 600; }
.page-tab__close { width: 20px; height: 20px; margin-left: -2px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--ink-500); cursor: pointer; font-size: 15px; line-height: 20px; }
.page-tab__close:hover { background: var(--brand-50); color: var(--brand-700); }
.app-content { min-width: 0; min-height: 0; flex: 1; overflow: auto; background: var(--canvas); }
@media (max-width: 1280px) { .app-shell { --sidebar-w: 188px; } .app-sidebar { padding-right: 10px; } .nav-row, .nav-parent { padding-left: 8px; } .nav-children { padding-left: 30px; } .page-tabs { padding: 0 16px; } }
</style>
