<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** How to connect phones, offline or online: the guide on the host and join screens, folded by default. */
const { t } = useI18n()

/** A text with **bold** parts, safe to show as HTML. */
function rich(key: string) {
  const escaped = t(key).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
}
const g = 'games.cards.setup'
</script>

<template>
  <details class="border-2 border-foreground/30 bg-card p-3 text-sm" data-setup-guide>
    <summary class="cursor-pointer font-black">📖 {{ t(`${g}.summary`) }}</summary>
    <div class="mt-2 grid gap-2">
      <h3 class="m-0 text-base font-black">{{ t(`${g}.title`) }}</h3>
      <p class="m-0" v-html="rich(`${g}.load`)" />
      <p class="m-0" v-html="rich(`${g}.network`)" />
      <ul class="m-0 grid gap-1 pl-5">
        <li v-html="rich(`${g}.plane`)" />
        <li v-html="rich(`${g}.home`)" />
        <li v-html="rich(`${g}.internet`)" />
      </ul>
      <p class="m-0" v-html="rich(`${g}.pair`)" />
      <ul class="m-0 grid gap-1 pl-5">
        <li v-html="rich(`${g}.name`)" />
        <li>
          <span v-html="rich(`${g}.methods`)" />
          <ul class="m-0 mt-1 grid gap-1 pl-5">
            <li v-html="rich(`${g}.qr`)" />
            <li v-html="rich(`${g}.link`)" />
            <li v-html="rich(`${g}.copy`)" />
          </ul>
        </li>
        <li v-html="rich(`${g}.stay`)" />
      </ul>
      <p class="m-0 italic" v-html="rich(`${g}.note`)" />
    </div>
  </details>
</template>
