<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { defaultOptions, type CardGameId, type Options } from '../engine/types'
import { decodeRules, encodeRules, groupedCode } from '../engine/rulesCode'
import { CARD_GAMES } from '../games'
import { PRESETS } from '../games/presets'
import { notify } from '../session'
import { useRuleSets } from './ruleSets'

/**
 * The rules as a code: shared as a link that opens the game with them, typed in from someone else,
 * or kept on the device under a name. Only who may change the rules ([editable]) takes one over.
 */
const props = defineProps<{ game: CardGameId; options: Options; editable: boolean }>()
const emit = defineEmits<{ apply: [options: Options] }>()
const { t } = useI18n()
const specs = computed(() => CARD_GAMES[props.game].options)
const code = computed(() => encodeRules(specs.value, props.options))
const sets = computed(() => useRuleSets(props.game))
/** The game's house rule variations, each as whole rules (the defaults, with its own set over them) and their code. */
const presets = computed(() => (PRESETS[props.game] ?? []).map(preset => {
  const options = { ...defaultOptions(specs.value), ...preset.options }
  return { key: preset.key, options, code: encodeRules(specs.value, options) }
}))

const entering = ref(false)
const typed = ref('')
const wrong = ref(false)
function take() {
  const options = decodeRules(specs.value, typed.value)
  wrong.value = !options
  if (!options) return
  emit('apply', options)
  entering.value = false
  typed.value = ''
}

const saving = ref(false)
const name = ref('')
function save() {
  if (!name.value.trim()) return
  sets.value.save(name.value, code.value)
  saving.value = false
  name.value = ''
}
function use(saved: string) {
  const options = decodeRules(specs.value, saved)
  if (options) emit('apply', options)
}

async function share() {
  const url = `${window.location.origin}/play/${props.game}?rules=${code.value}`
  const title = t(`games.${props.game}.name`)
  if (navigator.share) {
    try {
      await navigator.share({ title, text: t('games.cards.rulesCode.shareText', { game: title }), url })
      return
    } catch {
      // Closed without sharing, or not allowed here: the link is copied instead.
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    notify('cards.rulesCode.copied')
  } catch {
    // Not even that: the code stands there to read out.
    notify('cards.rulesCode.copyFailed')
  }
}
</script>

<template>
  <div class="grid gap-2 border-t-2 border-foreground/15 pt-3" data-rule-sets>
    <!-- Well-known ways to play, one tap each; the one the rules are now is marked. -->
    <div v-if="presets.length" class="grid gap-1" data-presets>
      <span class="text-sm font-bold">{{ t('games.cards.rulesCode.presets') }}</span>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="preset in presets"
          :key="preset.key"
          type="button"
          class="grid content-start border-2 px-2 py-1 text-left disabled:cursor-default"
          :class="preset.code === code ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-card hover:enabled:border-primary'"
          :aria-pressed="preset.code === code"
          :disabled="!editable"
          :data-preset="preset.key"
          @click="emit('apply', preset.options)"
        >
          <span class="text-sm font-black">{{ t(`games.cards.presets.${game}.${preset.key}.name`) }}</span>
          <span class="text-xs leading-tight" :class="preset.code === code ? '' : 'text-muted-foreground'">{{ t(`games.cards.presets.${game}.${preset.key}.text`) }}</span>
        </button>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-sm font-bold">{{ t('games.cards.rulesCode.title') }}</span>
      <span class="border-2 border-dashed border-foreground/40 px-1.5 font-mono text-sm font-bold" data-rules-code>{{ groupedCode(code) }}</span>
      <span class="ml-auto flex gap-1.5">
        <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-sm font-black hover:border-primary" data-rules-share @click="share"><GameIcon name="link" /> {{ t('games.cards.rulesCode.share') }}</button>
        <button v-if="editable" type="button" class="h-8 border-2 px-2 text-sm font-black hover:border-primary" :class="entering ? 'border-primary' : 'border-foreground/70'" :aria-expanded="entering" data-rules-enter @click="entering = !entering; wrong = false"># {{ t('games.cards.rulesCode.enter') }}</button>
      </span>
    </div>
    <form v-if="entering" class="grid gap-1" @submit.prevent="take">
      <div class="flex gap-1.5">
        <input v-model="typed" class="h-9 min-w-0 flex-1 border border-input bg-background px-2 font-mono text-sm font-bold uppercase" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" :aria-label="t('games.cards.rulesCode.enter')" :aria-invalid="wrong" data-rules-code-input @input="wrong = false" />
        <button type="submit" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground" data-rules-code-apply>{{ t('games.cards.rulesCode.apply') }}</button>
      </div>
      <p v-if="wrong" class="m-0 text-xs font-bold text-destructive" role="alert" data-rules-code-wrong>{{ t('games.cards.rulesCode.wrong') }}</p>
    </form>

    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-sm font-bold">{{ t('games.cards.rulesCode.saved') }}</span>
      <button type="button" class="ml-auto h-8 border-2 px-2 text-sm font-black hover:border-primary" :class="saving ? 'border-primary' : 'border-foreground/70'" :aria-expanded="saving" data-rules-save @click="saving = !saving"><GameIcon name="save" /> {{ t('games.cards.rulesCode.save') }}</button>
    </div>
    <form v-if="saving" class="flex gap-1.5" @submit.prevent="save">
      <input v-model="name" class="h-9 min-w-0 flex-1 border border-input bg-background px-2 text-sm font-bold" maxlength="40" :placeholder="t('games.cards.rulesCode.name')" :aria-label="t('games.cards.rulesCode.name')" data-rules-name />
      <button type="submit" class="h-9 border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground disabled:opacity-40" :disabled="!name.trim()" data-rules-save-confirm>{{ t('games.cards.rulesCode.save') }}</button>
    </form>
    <ul v-if="sets.list.length" class="m-0 grid list-none gap-1 p-0">
      <li v-for="saved in sets.list" :key="saved.name" class="flex items-center gap-1.5 border px-2 py-1" :class="saved.code === code ? 'border-primary bg-primary/10' : 'border-border'" :data-rule-set="saved.name">
        <span class="min-w-0 flex-1 truncate text-sm font-bold">{{ saved.name }}</span>
        <span class="font-mono text-xs text-muted-foreground">{{ groupedCode(saved.code) }}</span>
        <button v-if="editable && saved.code !== code" type="button" class="h-7 border-2 border-foreground/70 px-2 text-xs font-black hover:border-primary" data-rule-set-use @click="use(saved.code)">{{ t('games.cards.rulesCode.use') }}</button>
        <span v-else-if="saved.code === code" class="text-xs font-black" data-rule-set-current>✓</span>
        <button type="button" class="grid size-7 place-items-center text-base font-black text-muted-foreground hover:text-foreground" :aria-label="t('games.cards.rulesCode.remove', { name: saved.name })" v-tooltip="t('games.cards.rulesCode.remove', { name: saved.name })" data-rule-set-remove @click="sets.remove(saved.name)">×</button>
      </li>
    </ul>
    <p v-else class="m-0 text-xs text-muted-foreground">{{ t('games.cards.rulesCode.none') }}</p>
  </div>
</template>
