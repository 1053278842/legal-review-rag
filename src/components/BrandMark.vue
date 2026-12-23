<script setup lang="ts">
withDefaults(
  defineProps<{
    size?: number
    muted?: boolean
  }>(),
  {
    size: 42,
    muted: false,
  },
)
</script>

<template>
  <span
    class="brand-mark"
    :class="{ 'is-muted': muted }"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  >
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="2" width="60" height="60" rx="16" fill="currentColor" fill-opacity=".12" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        stroke="currentColor"
        stroke-opacity=".32"
        stroke-width="1.5"
      />
      <path
        d="M32 11.5 46 17v12.6c0 10.4-5.6 17.7-14 22.2-8.4-4.5-14-11.8-14-22.2V17l14-5.5Z"
        stroke="currentColor"
        stroke-width="2.6"
        stroke-linejoin="round"
      />
      <path
        d="M32 22v20M24 30h16M25.5 37.5h13"
        stroke="currentColor"
        stroke-width="2.6"
        stroke-linecap="round"
      />
      <circle cx="49.5" cy="14.5" r="2.6" fill="#E6B66B" />
    </svg>
  </span>
</template>

<style scoped>
.brand-mark {
  display: inline-flex;
  flex: 0 0 auto;
  color: #fff;
}

.brand-mark svg {
  width: 100%;
  height: 100%;
  display: block;
}

.brand-mark.is-muted {
  color: var(--brand-700);
}
</style>
