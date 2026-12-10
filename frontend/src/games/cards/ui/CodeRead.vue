<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { decodeSignal } from '../network/sdp'
import { QrScanner } from '../network/qr'
import { ChirpListener } from '../network/chirp'
import { notify } from '../session'

/** Reads the other phone's pairing code: from its QR code with the camera, pasted, or heard as chirps. */
const props = defineProps<{ expect: 'offer' | 'answer' }>()
const emit = defineEmits<{ read: [code: string] }>()
const { t } = useI18n()
type Way = 'scan' | 'paste' | 'listen'
const way = ref<Way>('paste')
const pasted = ref('')
const video = ref<HTMLVideoElement>()
const status = ref('')
let scanner: QrScanner | undefined
let listener: ChirpListener | undefined

const fits = (text: string) => decodeSignal(text)?.kind === props.expect

function stop() {
  scanner?.stop()
  listener?.stop()
  scanner = undefined
  listener = undefined
  status.value = ''
}

watch(way, async next => {
  stop()
  if (next === 'scan') {
    await Promise.resolve()
    if (!video.value) return
    scanner = new QrScanner()
    try {
      await scanner.start(video.value, text => {
        if (!fits(text)) return false
        emit('read', text)
        return true
      })
    } catch {
      notify('cards.pair.errors.camera')
      way.value = 'paste'
    }
  } else if (next === 'listen') {
    listener = new ChirpListener()
    status.value = t('games.cards.pair.listening')
    try {
      await listener.start(code => {
        status.value = ''
        if (fits(code)) emit('read', code)
        else notify(props.expect === 'offer' ? 'cards.pair.errors.notAnOffer' : 'cards.pair.errors.notAnAnswer')
      }, (have, total) => { status.value = t('games.cards.pair.heardPieces', { have, total }) })
    } catch {
      notify('cards.pair.errors.microphone')
      way.value = 'paste'
    }
  }
})

async function pasteAndConnect() {
  let text = pasted.value.trim()
  if (!text && navigator.clipboard?.readText) {
    try {
      text = (await navigator.clipboard.readText()).trim()
      pasted.value = text
    } catch {
      // Not allowed: the field takes it by hand.
    }
  }
  if (!text) return
  if (fits(text)) emit('read', text)
  else notify(props.expect === 'offer' ? 'cards.pair.errors.notAnOffer' : 'cards.pair.errors.notAnAnswer')
}

onBeforeUnmount(stop)
const WAYS: Way[] = ['scan', 'paste', 'listen']
</script>

<template>
  <div class="grid gap-2" data-code-read>
    <div class="flex flex-wrap border border-border" role="tablist">
      <button
        v-for="option in WAYS"
        :key="option"
        type="button"
        role="tab"
        class="h-8 flex-1 px-2 text-sm font-bold"
        :class="option === way ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'"
        :aria-selected="option === way"
        :data-read-way="option"
        @click="way = option"
      >{{ t(`games.cards.pair.ways.${option}`) }}</button>
    </div>
    <div v-if="way === 'scan'" class="grid justify-items-center gap-1">
      <video ref="video" muted playsinline class="aspect-square w-full max-w-[16rem] border-2 border-foreground bg-black object-cover" />
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.cards.pair.scanHint') }}</p>
    </div>
    <form v-else-if="way === 'paste'" class="grid gap-2" @submit.prevent="pasteAndConnect">
      <textarea v-model="pasted" rows="3" class="w-full resize-none border border-input bg-background p-2 font-mono text-xs" :placeholder="t('games.cards.pair.pasteHere')" :aria-label="t('games.cards.pair.pasteHere')" spellcheck="false" autocomplete="off" data-paste-code />
      <Button type="submit" data-paste-connect>📥 {{ t('games.cards.pair.pasteConnect') }}</Button>
    </form>
    <div v-else class="grid gap-1">
      <p class="m-0 font-bold" role="status">🎙️ {{ status }}</p>
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.cards.pair.listenHint') }}</p>
    </div>
  </div>
</template>
