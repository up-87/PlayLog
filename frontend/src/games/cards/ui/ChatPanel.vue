<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import type { ChatLine } from '../protocol'
import { say } from '../session'

/** The table's chat: the latest lines, one's own on the right, and a line to write. */
const props = defineProps<{ chat: ChatLine[]; you: string }>()
const { t } = useI18n()
const text = ref('')
const list = ref<HTMLOListElement>()

function send() {
  const line = text.value.trim()
  if (!line) return
  say(line)
  text.value = ''
}

// The newest line stays in sight.
watch(() => props.chat.length, async () => {
  await nextTick()
  list.value?.scrollTo?.({ top: list.value.scrollHeight })
}, { immediate: true })

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <section class="grid gap-2 border-2 border-foreground/30 bg-card p-3" data-chat>
    <strong class="text-base">💬 {{ t('games.cards.chat.title') }}</strong>
    <ol ref="list" class="m-0 grid max-h-48 list-none content-start gap-1 overflow-y-auto p-0" aria-live="polite">
      <li v-if="!chat.length" class="text-sm text-muted-foreground">{{ t('games.cards.chat.empty') }}</li>
      <li
        v-for="line in chat"
        :key="line.seq"
        class="max-w-[85%] border px-2 py-1 text-sm break-words"
        :class="line.from === you ? 'justify-self-end border-foreground bg-primary text-primary-foreground' : 'justify-self-start border-border bg-background'"
        data-chat-line
      >
        <span class="text-xs font-black">{{ line.name }}</span>
        <span class="ml-1 text-[0.65rem] opacity-60">{{ time(line.at) }}</span>
        <span class="block">{{ line.text }}</span>
      </li>
    </ol>
    <form class="flex gap-2" @submit.prevent="send">
      <input v-model="text" class="h-9 min-w-0 flex-1 border-2 border-foreground/60 bg-background px-2 text-sm" maxlength="200" autocomplete="off" :placeholder="t('games.cards.chat.placeholder')" :aria-label="t('games.cards.chat.placeholder')" data-chat-input />
      <Button type="submit" size="sm" :disabled="!text.trim()" data-chat-send>{{ t('games.cards.chat.send') }}</Button>
    </form>
  </section>
</template>
