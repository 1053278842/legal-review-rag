<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import {
  ArrowRight,
  Collection,
  Files,
  Lock,
  Reading,
  ScaleToOriginal,
} from '@element-plus/icons-vue'
import BrandMark from '../components/BrandMark.vue'
import { knowledge } from '../stores/knowledge'

const route = useRoute()

const navGroups = [
  {
    label: '业务工作台',
    items: [
      {
        to: '/review',
        label: '智能审查',
        short: '审查',
        description: '模板比对 · AI 审核 · 总结出文',
        icon: ScaleToOriginal,
      },
    ],
  },
  {
    label: '知识资产',
    items: [
      {
        to: '/laws',
        label: '法规条文库',
        short: '法规',
        description: '法律法规条文录入与检索',
        icon: Reading,
      },
      {
        to: '/opinions',
        label: '专家意见库',
        short: '意见',
        description: '按文书类型沉淀审查经验',
        icon: Collection,
      },
      {
        to: '/templates',
        label: '文书模板库',
        short: '模板',
        description: '标准模板与文书类型索引',
        icon: Files,
      },
    ],
  },
]

const knowledgeAssetCount = computed(
  () => knowledge.laws.length + knowledge.opinions.length + knowledge.templates.length,
)
</script>

<template>
  <div class="app-shell">
    <aside class="app-sidebar">
      <div class="sidebar-ornament" aria-hidden="true" />
      <RouterLink to="/review" class="brand" aria-label="中银法审首页">
        <BrandMark :size="44" />
        <span class="brand__copy">
          <span class="brand__name">中银法审</span>
          <span class="brand__en">LEGAL INTELLIGENCE</span>
        </span>
      </RouterLink>

      <div class="sidebar-rule">
        <span>LEGAL REVIEW WORKSPACE</span>
      </div>

      <nav class="sidebar-nav" aria-label="主导航">
        <div v-for="group in navGroups" :key="group.label" class="nav-group">
          <div class="nav-group__label">{{ group.label }}</div>
          <RouterLink
            v-for="item in group.items"
            :key="item.to"
            :to="item.to"
            class="nav-item"
            :class="{ 'is-active': route.path === item.to }"
            :title="item.label"
          >
            <span class="nav-item__icon">
              <component :is="item.icon" />
            </span>
            <span class="nav-item__copy">
              <span class="nav-item__title">{{ item.label }}</span>
              <span class="nav-item__desc">{{ item.description }}</span>
            </span>
            <ArrowRight class="nav-item__arrow" />
          </RouterLink>
        </div>
      </nav>

      <div class="sidebar-spacer" />

      <div class="sidebar-status">
        <div class="sidebar-status__head">
          <span class="status-dot" />
          <span>LOCAL RAG · DEMO</span>
        </div>
        <strong class="sidebar-status__title">演示内核已就绪</strong>
        <p class="sidebar-status__meta">
          {{ knowledge.laws.length }} 条法规 · {{ knowledge.opinions.length }} 条意见 ·
          {{ knowledge.templates.length }} 份模板
        </p>
        <div class="sidebar-status__line" />
        <span class="sidebar-status__foot">知识资产共 {{ knowledgeAssetCount }} 条</span>
      </div>

      <div class="sidebar-foot">
        <span>PURE FRONTEND</span>
        <span>v0.1.0</span>
      </div>
    </aside>

    <div class="app-viewport">
      <header class="app-topbar">
        <div class="topbar-crumb">
          <span>中银法审</span>
          <ArrowRight />
          <strong>{{ route.meta.title }}</strong>
        </div>
        <div class="topbar-actions">
          <div class="privacy-pill">
            <Lock />
            <span>文件仅在本机处理</span>
          </div>
          <div class="topbar-divider" />
          <div class="user-chip">
            <span class="user-chip__avatar">法</span>
            <span class="user-chip__copy">
              <strong>法务审核岗</strong>
              <small>合规与法律事务部</small>
            </span>
          </div>
        </div>
      </header>

      <main
        class="app-content"
        :class="{ 'is-review': route.meta.reviewLayout }"
      >
        <RouterView />
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-shell {
  display: grid;
  grid-template-columns: 244px minmax(0, 1fr);
  height: 100vh;
  overflow: hidden;
  background: var(--canvas);
}

.app-sidebar {
  position: relative;
  z-index: 2;
  display: flex;
  min-height: 0;
  flex-direction: column;
  padding: 26px 17px 18px;
  overflow: hidden;
  color: #fff;
  background:
    radial-gradient(circle at -10% -10%, rgba(255, 236, 220, 0.2), transparent 34%),
    radial-gradient(circle at 108% 86%, rgba(222, 167, 102, 0.14), transparent 32%),
    linear-gradient(165deg, #a51c2b 0%, #841322 45%, #650f1a 100%);
  box-shadow: 8px 0 34px rgba(80, 17, 20, 0.12);
}

.app-sidebar::after {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 1px;
  content: '';
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.22), transparent 35%, rgba(255, 214, 159, 0.16));
}

.sidebar-ornament {
  position: absolute;
  top: 92px;
  right: -66px;
  width: 190px;
  height: 190px;
  border: 1px solid rgba(255, 255, 255, 0.075);
  border-radius: 50%;
  pointer-events: none;
}

.sidebar-ornament::before,
.sidebar-ornament::after {
  position: absolute;
  border: 1px solid rgba(255, 255, 255, 0.055);
  border-radius: inherit;
  content: '';
}

.sidebar-ornament::before {
  inset: 20px;
}

.sidebar-ornament::after {
  inset: 44px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 8px;
  color: #fff;
  text-decoration: none;
}

.brand__copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}

.brand__name {
  font-size: 21px;
  font-weight: 750;
  letter-spacing: 0.08em;
  line-height: 1.2;
}

.brand__en {
  color: rgba(255, 243, 231, 0.62);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.2em;
}

.sidebar-rule {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 25px 9px 22px;
  color: rgba(255, 241, 230, 0.42);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.15em;
  white-space: nowrap;
}

.sidebar-rule::before {
  width: 15px;
  height: 1px;
  content: '';
  background: var(--gold-400);
}

.sidebar-nav {
  min-height: 0;
  overflow-y: auto;
  scrollbar-width: none;
}

.sidebar-nav::-webkit-scrollbar {
  display: none;
}

.nav-group + .nav-group {
  margin-top: 24px;
}

.nav-group__label {
  padding: 0 11px;
  margin-bottom: 9px;
  color: rgba(255, 241, 230, 0.46);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 10px;
  margin-bottom: 5px;
  border: 1px solid transparent;
  border-radius: 11px;
  color: rgba(255, 248, 242, 0.72);
  text-decoration: none;
  transition:
    background 0.2s ease,
    color 0.2s ease,
    border-color 0.2s ease,
    transform 0.2s ease;
}

.nav-item:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.075);
  transform: translateX(1px);
}

.nav-item.is-active {
  color: #fff;
  background: linear-gradient(100deg, rgba(255, 255, 255, 0.2), rgba(255, 255, 255, 0.09));
  border-color: rgba(255, 255, 255, 0.16);
  box-shadow: 0 8px 24px rgba(62, 5, 11, 0.14);
}

.nav-item.is-active::before {
  position: absolute;
  top: 12px;
  bottom: 12px;
  left: -1px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  content: '';
  background: var(--gold-300);
  box-shadow: 0 0 12px rgba(245, 205, 145, 0.55);
}

.nav-item__icon {
  display: inline-flex;
  width: 20px;
  height: 20px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  color: rgba(255, 236, 222, 0.8);
}

.nav-item.is-active .nav-item__icon {
  color: #fff5e6;
}

.nav-item__icon :deep(svg) {
  width: 18px;
  height: 18px;
  stroke-width: 1.8;
}

.nav-item__copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 3px;
}

.nav-item__title {
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: 0.02em;
  line-height: 1.35;
}

.nav-item__desc {
  overflow: hidden;
  color: rgba(255, 241, 230, 0.48);
  font-size: 10px;
  line-height: 1.45;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-item.is-active .nav-item__desc {
  color: rgba(255, 242, 229, 0.68);
}

.nav-item__arrow {
  width: 12px;
  flex: 0 0 auto;
  opacity: 0;
  transition: opacity 0.2s ease;
}

.nav-item:hover .nav-item__arrow,
.nav-item.is-active .nav-item__arrow {
  opacity: 0.72;
}

.sidebar-spacer {
  flex: 1;
  min-height: 22px;
}

.sidebar-status {
  position: relative;
  padding: 14px 13px 12px;
  overflow: hidden;
  border: 1px solid rgba(255, 239, 224, 0.14);
  border-radius: 13px;
  background: rgba(48, 3, 10, 0.25);
  box-shadow: inset 0 1px rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(6px);
}

.sidebar-status::after {
  position: absolute;
  right: -24px;
  bottom: -34px;
  width: 96px;
  height: 96px;
  border: 1px solid rgba(255, 220, 173, 0.13);
  border-radius: 50%;
  content: '';
}

.sidebar-status__head {
  display: flex;
  align-items: center;
  gap: 7px;
  color: rgba(255, 234, 211, 0.65);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.13em;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #a9e2bd;
  box-shadow: 0 0 0 3px rgba(169, 226, 189, 0.15);
}

.sidebar-status__title {
  display: block;
  margin-top: 9px;
  color: #fff5e9;
  font-size: 12.5px;
  font-weight: 650;
}

.sidebar-status__meta {
  margin: 7px 0 0;
  color: rgba(255, 235, 215, 0.57);
  font-size: 10px;
  line-height: 1.65;
}

.sidebar-status__line {
  height: 1px;
  margin: 10px 0 8px;
  background: rgba(255, 235, 215, 0.12);
}

.sidebar-status__foot {
  color: rgba(255, 226, 190, 0.63);
  font-size: 9.5px;
}

.sidebar-foot {
  display: flex;
  justify-content: space-between;
  padding: 14px 4px 0;
  color: rgba(255, 239, 224, 0.34);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.14em;
}

.app-viewport {
  display: flex;
  min-width: 0;
  height: 100vh;
  flex-direction: column;
  overflow: hidden;
}

.app-topbar {
  display: flex;
  height: 64px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 0 30px;
  border-bottom: 1px solid var(--line-soft);
  background: rgba(255, 253, 250, 0.9);
  backdrop-filter: blur(14px);
}

.topbar-crumb {
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--ink-400);
  font-size: 12px;
}

.topbar-crumb :deep(svg) {
  width: 11px;
  height: 11px;
  opacity: 0.58;
}

.topbar-crumb strong {
  color: var(--ink-800);
  font-weight: 650;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 18px;
}

.privacy-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border: 1px solid var(--line-soft);
  border-radius: 999px;
  color: var(--ink-500);
  background: #fffaf5;
  font-size: 11px;
  white-space: nowrap;
}

.privacy-pill :deep(svg) {
  width: 12px;
  height: 12px;
  color: var(--brand-600);
}

.topbar-divider {
  width: 1px;
  height: 26px;
  background: var(--line);
}

.user-chip {
  display: flex;
  align-items: center;
  gap: 9px;
}

.user-chip__avatar {
  display: inline-flex;
  width: 34px;
  height: 34px;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(235, 194, 196, 0.7);
  border-radius: 11px;
  color: var(--brand-700);
  background: linear-gradient(145deg, #fff7f4, #f9e6e5);
  font-size: 14px;
  font-weight: 750;
}

.user-chip__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.user-chip__copy strong {
  color: var(--ink-800);
  font-size: 12px;
  font-weight: 650;
  line-height: 1.25;
}

.user-chip__copy small {
  color: var(--ink-400);
  font-size: 9.5px;
  line-height: 1.3;
}

.app-content {
  min-height: 0;
  flex: 1;
  padding: 26px 30px 36px;
  overflow-y: auto;
  background:
    radial-gradient(circle at 90% -10%, rgba(222, 165, 109, 0.1), transparent 30%),
    var(--canvas);
}

.app-content.is-review {
  display: flex;
  padding: 18px 26px 22px;
  overflow: hidden;
}

.app-content.is-review > :deep(*) {
  width: 100%;
  min-height: 0;
  flex: 1;
}

@media (max-width: 1220px) {
  .app-shell {
    grid-template-columns: 214px minmax(0, 1fr);
  }

  .app-topbar {
    padding: 0 22px;
  }

  .app-content {
    padding: 22px 22px 30px;
  }

  .app-content.is-review {
    padding: 16px 18px 18px;
  }

  .privacy-pill {
    display: none;
  }
}

@media (max-width: 1050px) {
  .app-shell {
    grid-template-columns: 82px minmax(0, 1fr);
  }

  .app-sidebar {
    padding: 23px 12px 16px;
  }

  .brand {
    justify-content: center;
    padding: 0;
  }

  .brand__copy,
  .sidebar-rule,
  .nav-group__label,
  .nav-item__copy,
  .nav-item__arrow,
  .sidebar-status__head,
  .sidebar-status__title,
  .sidebar-status__meta,
  .sidebar-status__line,
  .sidebar-status__foot,
  .sidebar-foot {
    display: none;
  }

  .sidebar-nav {
    margin-top: 30px;
  }

  .nav-group + .nav-group {
    margin-top: 18px;
  }

  .nav-item {
    justify-content: center;
    padding: 12px 8px;
  }

  .nav-item__icon {
    width: 24px;
    height: 24px;
  }

  .nav-item__icon :deep(svg) {
    width: 19px;
    height: 19px;
  }

  .sidebar-status {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 42px;
    padding: 8px;
  }

  .sidebar-status::after {
    display: none;
  }
}

@media (max-width: 760px) {
  .app-shell {
    grid-template-columns: 66px minmax(0, 1fr);
  }

  .app-sidebar {
    padding-right: 8px;
    padding-left: 8px;
  }

  .app-topbar {
    height: 56px;
    padding: 0 14px;
  }

  .topbar-divider,
  .user-chip__copy {
    display: none;
  }

  .app-content {
    padding: 16px 14px 24px;
  }

  .app-content.is-review {
    padding: 12px 11px 14px;
  }
}
</style>
