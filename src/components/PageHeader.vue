<script setup lang="ts">
defineProps<{ eyebrow?: string; title: string; description?: string }>()
</script>
<template>
  <header class="page-header"><h1>{{ title }}</h1><div class="page-header__actions"><slot name="actions" /></div></header>
</template>
<style scoped>
.page-header { display: flex; align-items: center; justify-content: space-between; gap: 24px; margin-bottom: 4px; }
.page-header h1 { margin: 0; color: var(--ink-900); font-size: 24px; font-weight: 700; line-height: 1.35; letter-spacing: 0; }
.page-header__actions { display: flex; flex: 0 0 auto; align-items: center; gap: 10px; }
</style>
