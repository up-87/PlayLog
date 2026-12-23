<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { signalLink } from '../network/sdp'
import { qrImage } from '../network/qr'
import { playChirps } from '../network/chirp'
import { notify } from '../session'

/**
 * Shows a pairing code every way there is: as a QR code, a link to share, text to copy, or chirps to
 * play. A room code needs only the first two: it is short enough to read out.
 */
const props = defineProps<{ code: string; kind: 'offer' | 'answer' | 'room' }>()
const { t } = useI18n()
type Way = 'qr' | 'link' | 'text' | 'sound'
const way = ref<Way>('qr')
const link = computed(() => signalLink(props.kind, props.code))
const image = ref('')
const playing = ref('')

watch(link, async value => {
  image.value = ''
  try {
    image.value = await qrImage(value)
  } catch {
    image.value = ''
  }
}, { immediate: true })

async function share() {
  const title = t(props.kind !== 'answer' ? 'games.cards.pair.inviteTitle' : 'games.cards.pair.answerTitle')
  if (navigator.share) {
    try {
      await navigator.share({ title, url: link.value })
      return
    } catch (reason) {
      if ((reason as Error)?.name === 'AbortError') return
    }
  }
  await copy(link.value)
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Older browsers and pages without permission: the textarea way.
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.className = 'fixed -left-[9999px]'
    document.body.append(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
  notify('cards.pair.copied')
}

async function play() {
  try {
    await playChirps(props.code, (piece, total) => { playing.value = t('games.cards.pair.playingPiece', { piece, total }) })
  } catch {
    notify('cards.pair.errors.sound')
  }
  playing.value = ''
}

const WAYS = computed<Way[]>(() => props.kind === 'room' ? ['qr', 'link'] : ['qr', 'link', 'text', 'sound'])
</script>

<template>
  <div class="grid gap-2" data-code-share>
    <div class="flex flex-wrap border border-border" role="tablist">
      <button
        v-for="option in WAYS"
        :key="option"
        type="button"
        role="tab"
        class="h-8 flex-1 px-2 text-sm font-bold"
        :class="option === way ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'"
        :aria-selected="option === way"
        :data-share-way="option"
        @click="way = option"
      >{{ t(`games.cards.pair.ways.${option}`) }}</button>
    </div>
    <div v-if="way === 'qr'" class="grid justify-items-center gap-1">
      <img v-if="image" :src="image" :alt="t('games.cards.pair.qrAlt')" class="aspect-square w-full max-w-[16rem] border-2 border-foreground bg-white [image-rendering:pixelated]" data-qr />
      <p class="m-0 text-center text-xs text-muted-foreground">{{ t('games.cards.pair.qrHint') }}</p>
    </div>
    <div v-else-if="way === 'link'" class="grid gap-2">
      <Button type="button" data-share-link @click="share">📤 {{ t('games.cards.pair.shareLink') }}</Button>
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.cards.pair.shareHint') }}</p>
    </div>
    <div v-else-if="way === 'text'" class="grid gap-2">
      <textarea :value="code" readonly rows="3" class="w-full resize-none border border-input bg-background p-2 font-mono text-xs break-all" :aria-label="t('games.cards.pair.code')" data-code-text @focus="($event.target as HTMLTextAreaElement).select()" />
      <Button type="button" variant="outline" data-copy-code @click="copy(code)"><GameIcon name="clipboard" /> {{ t('games.cards.pair.copyCode') }}</Button>
    </div>
    <div v-else class="grid gap-2">
      <Button type="button" :disabled="!!playing" data-play-sound @click="play">🔊 {{ playing || t('games.cards.pair.playSound') }}</Button>
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.cards.pair.soundHint') }}</p>
    </div>
  </div>
</template>
