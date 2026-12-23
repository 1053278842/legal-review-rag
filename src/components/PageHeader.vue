<script setup lang="ts">
defineProps<{
  eyebrow: string
  title: string
  description: string
}>()
</script>

<template>
  <header class="page-header">
    <div class="page-header__copy">
      <div class="page-header__eyebrow">
        <span class="page-header__line" />
        {{ eyebrow }}
      </div>
      <h1>{{ title }}</h1>
      <p>{{ description }}</p>
    </div>
    <div class="page-header__actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 22px;
}

.page-header__copy {
  min-width: 0;
}

.page-header__eyebrow {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 9px;
  color: var(--brand-700);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.page-header__line {
  width: 24px;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--brand-700), var(--gold-500));
}

.page-header h1 {
  margin: 0;
  color: var(--ink-900);
  font-size: 28px;
  font-weight: 750;
  line-height: 1.25;
  letter-spacing: -0.02em;
}

.page-header p {
  max-width: 760px;
  margin: 9px 0 0;
  color: var(--ink-500);
  font-size: 13px;
  line-height: 1.75;
}

.page-header__actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 10px;
}

@media (max-width: 850px) {
  .page-header {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
