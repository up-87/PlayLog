<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { mainSections, sectionOf, type Section } from './mainSections'

/**
 * The main navigation on phones: a bar at the bottom of the screen, in reach of the thumb, as in an
 * installed app. Tablets in portrait use it as well: from the width on where all sections fit into
 * the header side by side (the nav breakpoint, style.css), the header navigates. The profile is in
 * the settings menu, as in the header.
 */
/** [managing]: the administrator, with the start page and the administration (see AppHeader). */
const props = defineProps<{ managing?: boolean }>()
const { t } = useI18n()
const route = useRoute()
const tabs = computed(() => mainSections(t, props.managing))
const active = computed(() => sectionOf(String(route.name ?? '')))

// Pages make room at their bottom for the bar; notices rise above it (see style.css).
onMounted(() => { document.documentElement.dataset.mobileNavigation = '' })
onBeforeUnmount(() => {
  delete document.documentElement.dataset.mobileNavigation
})

const tab = 'relative flex min-w-0 flex-col items-center justify-center gap-1 px-0.5 pt-2 pb-1.5 text-[10px] leading-none min-[400px]:text-[11px] font-bold transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [&_svg]:size-6 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2 [&_svg]:[stroke-linecap:round] [&_svg]:[stroke-linejoin:round]'
function tabClass(name: Section) {
  return active.value === name
    ? 'text-primary before:absolute before:inset-x-3 before:top-0 before:h-0.5 before:bg-primary'
    : 'text-muted-foreground hover:text-foreground'
}
</script>

<template>
  <nav
    class="fixed inset-x-0 bottom-0 z-30 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl nav:hidden"
    :aria-label="t('dashboardSections')"
    data-mobile-navigation
  >
    <div class="mx-auto grid h-16 max-w-md auto-cols-fr grid-flow-col">
      <template v-for="section in tabs" :key="section.name">
        <a
          :href="section.path"
          :class="[tab, tabClass(section.name)]"
          :aria-current="active === section.name ? 'page' : undefined"
          :data-tab="section.name"
        >
          <svg v-if="section.name === 'home'" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="3"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r=".8"/><circle cx="18" cy="13.5" r=".8"/></svg>
          <svg v-else-if="section.name === 'history'" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
          <span class="max-w-full truncate">{{ section.label }}</span>
        </a>
      </template>
    </div>
  </nav>
</template>
