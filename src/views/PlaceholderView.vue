<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
const route = useRoute()
const title = computed(() => String(route.meta.title ?? '功能'))
</script>
<template>
  <section class="placeholder-page">
    <div class="placeholder-head"><h1>{{ title }}</h1></div>
    <div class="placeholder-card"><span class="placeholder-icon">建设中</span><p>{{ title }}功能建设中</p></div>
  </section>
</template>
<style scoped>
.placeholder-page { display: flex; min-height: 100%; flex-direction: column; padding: 5px 24px 24px; }
.placeholder-head h1 { margin: 1px 0 0; color: var(--ink-900); font-size: 26px; font-weight: 700; line-height: 1.25; }
.placeholder-card { display: flex; min-height: 390px; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 14px; margin-top: 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink-500); font-size: 14px; }
.placeholder-icon { display: inline-flex; padding: 5px 12px; border: 1px solid var(--line); border-radius: 4px; background: var(--surface-soft); color: var(--ink-500); font-size: 12px; }
</style>
