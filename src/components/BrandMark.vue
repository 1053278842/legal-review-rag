<script setup lang="ts">
withDefaults(defineProps<{ size?: number; muted?: boolean }>(), { size: 28, muted: false })
</script>
<template>
  <span class="brand-mark" :class="{ 'is-muted': muted }" :style="{ width: `${size}px`, height: `${size}px` }" aria-hidden="true">中</span>
</template>
<style scoped>
.brand-mark { display: inline-grid; flex: 0 0 auto; place-items: center; border-radius: 50%; background: var(--brand-700); color: #fff; font-size: 15px; font-weight: 700; line-height: 1; }
.brand-mark.is-muted { background: var(--brand-50); color: var(--brand-700); }
</style>
