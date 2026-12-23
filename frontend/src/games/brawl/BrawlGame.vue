<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGameSave, type GameProps, type GameResult } from '../registry'
import BrawlToy from './BrawlToy.vue'
import { buyToy, canPlace, COST, levelOf, fight, moveToy, newGame, reroll, scoreOf, sellToy, TEAM, TOYS, trickOf, WINS, type Frame, type Game, type ToyId } from './logic'

/*
 * Toybox Brawl's page: the shop on top, your team of five below (front on the right, facing the
 * fight), and the battle played picture by picture when you send the team in.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const keeper = useGameSave<Game>()
const restored = keeper.restored
const game = shallowRef<Game>(restored && restored.v === 1 ? restored : newGame(props.seed, props.level))

/** What is picked: a shop toy or a team toy, to be put somewhere with the next tap. */
const picked = ref<{ from: 'shop' | 'team'; index: number }>()
const frames = ref<Frame[]>()
const frame = ref(0)
const outcome = ref<'won' | 'lost' | 'draw'>()
/** The figures from before the battle, shown until it is over so they do not give it away. */
const before = ref<{ wins: number; lives: number; round: number; gold: number }>()
const figures = computed(() => (frames.value && !outcome.value && before.value ? before.value : game.value))
let timer: number | undefined
let finished = false
onBeforeUnmount(() => window.clearInterval(timer))

function commit() {
  triggerRef(game)
  keeper.save(game.value)
}

/** The team slots shown left to right: the back first, the front (slot 0) on the right. */
const slots = computed(() => [...Array(TEAM).keys()].reverse())

function tapShop(index: number) {
  if (frames.value || !game.value.shop[index]) return
  picked.value = picked.value?.from === 'shop' && picked.value.index === index ? undefined : { from: 'shop', index }
  sfx('click')
}
function tapSlot(slot: number) {
  if (frames.value) return
  const pick = picked.value
  if (pick?.from === 'shop') {
    if (buyToy(game.value, pick.index, slot)) {
      sfx('place')
      picked.value = undefined
      commit()
    } else sfx('wrong')
    return
  }
  if (pick?.from === 'team') {
    if (pick.index !== slot) {
      moveToy(game.value, pick.index, slot)
      sfx('flip')
      commit()
    }
    picked.value = undefined
    return
  }
  if (game.value.team[slot]) {
    picked.value = { from: 'team', index: slot }
    sfx('click')
  }
}
function sell() {
  if (picked.value?.from !== 'team') return
  sellToy(game.value, picked.value.index)
  picked.value = undefined
  sfx('coin')
  commit()
}
function roll() {
  if (reroll(game.value)) {
    picked.value = undefined
    sfx('flip')
    commit()
  } else sfx('wrong')
}

function go() {
  if (!game.value.team.some(Boolean)) {
    sfx('wrong')
    return
  }
  picked.value = undefined
  const { wins, lives, round, gold } = game.value
  before.value = { wins, lives, round, gold }
  const result = fight(game.value)
  commit()
  frames.value = result.frames
  outcome.value = undefined
  frame.value = 0
  sfx('alarm')
  window.clearInterval(timer)
  timer = window.setInterval(step, 650)
}
function step() {
  if (!frames.value) return
  if (frame.value < frames.value.length - 1) {
    frame.value++
    if (Object.keys(frames.value[frame.value]!.hits).length) sfx('hit')
    return
  }
  window.clearInterval(timer)
  outcome.value = game.value.last
  sfx(outcome.value === 'won' ? 'win' : outcome.value === 'lost' ? 'hurt' : 'pop')
  if (game.value.over && !finished) {
    finished = true
    window.setTimeout(() => emit('finished', { outcome: game.value.wins >= WINS ? 'WON' : 'LOST', score: scoreOf(game.value) }), 1600)
  }
}
function skip() {
  if (!frames.value) return
  if (outcome.value) {
    if (game.value.over) return
    frames.value = undefined
    outcome.value = undefined
    return
  }
  frame.value = frames.value.length - 1
  step()
}
const shown = computed(() => frames.value?.[frame.value])
const info = computed(() => {
  const pick = picked.value
  if (!pick) return undefined
  const id: ToyId | undefined = pick.from === 'shop' ? game.value.shop[pick.index] : game.value.team[pick.index]?.id
  if (!id) return undefined
  const toy = pick.from === 'team' ? game.value.team[pick.index] : undefined
  return { id, n: toy ? trickOf(toy) : (TOYS[id] as { n?: number }).n ?? 0 }
})
const canDrop = (slot: number) => picked.value?.from === 'shop' && canPlace(game.value, picked.value.index, slot)
</script>

<template>
  <div class="mx-auto grid w-full max-w-3xl content-start gap-3 p-2" data-brawl>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 border-2 border-foreground/80 bg-card px-2 py-1 font-mono text-sm font-black shadow-[3px_3px_0_var(--hard-shadow)]">
      <span data-lives class="inline-flex gap-px"><GameIcon v-for="n in figures.lives" :key="n" name="heart" /><GameIcon v-for="n in Math.max(0, 6 - figures.lives)" :key="`e${n}`" name="heartEmpty" /></span>
      <span data-wins><GameIcon name="trophy" /> {{ figures.wins }}/{{ WINS }}</span>
      <span>{{ t('games.brawl.round', { round: figures.round }) }}</span>
      <span data-gold><GameIcon name="coin" /> {{ figures.gold }}</span>
    </div>

    <!-- The battle. -->
    <div v-if="frames && shown" class="grid gap-3" data-battle @click="skip">
      <div class="flex items-end justify-center gap-1 sm:gap-2">
        <div class="flex flex-1 flex-row-reverse justify-start gap-1">
          <div v-for="toy in shown.lines[0]" :key="toy.uid" class="w-14 sm:w-16"><BrawlToy :toy="toy" :hit="shown.hits[toy.uid]" :buffed="shown.buffs.includes(toy.uid)" /></div>
        </div>
        <span class="px-1 text-2xl"><GameIcon name="swords" /></span>
        <div class="flex flex-1 justify-start gap-1">
          <div v-for="toy in shown.lines[1]" :key="toy.uid" class="w-14 sm:w-16"><BrawlToy :toy="toy" :hit="shown.hits[toy.uid]" :buffed="shown.buffs.includes(toy.uid)" flip /></div>
        </div>
      </div>
      <div class="flex justify-between px-2 text-xs font-bold text-muted-foreground"><span>{{ t('games.brawl.you') }}</span><span>{{ t('games.brawl.rival') }}</span></div>
      <div v-if="outcome" class="grid justify-items-center gap-2" data-outcome>
        <strong class="text-2xl"><GameIcon :name="outcome === 'won' ? 'trophy' : outcome === 'lost' ? 'heartEmpty' : 'shield'" /> {{ outcome === 'won' ? t('games.brawl.won') : outcome === 'lost' ? t('games.brawl.lost') : t('games.brawl.draw') }}</strong>
        <strong v-if="game.over" class="text-lg">{{ game.wins >= WINS ? t('games.brawl.champion') : t('games.brawl.out', { wins: game.wins }) }}</strong>
        <button v-else type="button" class="border-2 border-foreground bg-primary px-5 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)]" data-next>{{ t('games.brawl.next') }}</button>
      </div>
      <p v-else class="m-0 text-center text-xs text-muted-foreground">{{ t('games.brawl.tapSkip') }}</p>
    </div>

    <template v-else>
      <!-- The shop. -->
      <div class="grid gap-1">
        <div class="flex items-center justify-between">
          <strong class="text-sm">{{ t('games.brawl.shop', { cost: COST }) }}</strong>
          <button type="button" class="border-2 border-foreground/70 bg-card px-3 py-1 text-xs font-black shadow-[2px_2px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="game.gold < 1" data-reroll @click="roll"><GameIcon name="dice" /> {{ t('games.brawl.reroll') }} · <GameIcon name="coin" />1</button>
        </div>
        <div class="flex gap-2">
          <button v-for="(id, index) in game.shop" :key="index" type="button" class="w-16 sm:w-20" :class="{ invisible: !id, 'opacity-40': id && game.gold < COST }" :data-shop="index" @click="tapShop(index)">
            <BrawlToy v-if="id" :id="id" :picked="picked?.from === 'shop' && picked.index === index" />
          </button>
        </div>
      </div>

      <!-- What the picked toy does. -->
      <p class="m-0 min-h-8 border-l-4 border-primary bg-card px-2 py-1 text-xs" data-info>
        <template v-if="info">{{ TOYS[info.id].icon }} <strong>{{ t(`games.brawl.toys.${info.id}`) }}</strong>: {{ 'trigger' in TOYS[info.id] ? t(`games.brawl.tricks.${info.id}`, { n: info.n }) : t('games.brawl.plain') }}</template>
        <template v-else>{{ t('games.brawl.hint') }}</template>
      </p>

      <!-- Your team, front on the right. -->
      <div class="grid gap-1">
        <div class="flex items-center justify-between text-xs font-bold text-muted-foreground"><span>{{ t('games.brawl.team') }}</span><span>{{ t('games.brawl.front') }} →</span></div>
        <div class="flex gap-2">
          <button v-for="slot in slots" :key="slot" type="button" class="slot grid h-24 w-16 place-items-center border-2 border-dashed sm:w-20" :class="{ drop: canDrop(slot) }" :data-slot="slot" @click="tapSlot(slot)">
            <BrawlToy v-if="game.team[slot]" :toy="game.team[slot]" :picked="picked?.from === 'team' && picked.index === slot" />
          </button>
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <button v-if="picked?.from === 'team'" type="button" class="border-2 border-foreground/70 bg-card px-4 py-2 text-sm font-black" data-sell @click="sell"><GameIcon name="coin" /> {{ t('games.brawl.sell', { gold: levelOf(game.team[picked.index]!) }) }}</button>
        <button type="button" class="ml-auto border-2 border-foreground bg-primary px-6 py-2 font-black text-primary-foreground shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" :disabled="!game.team.some(Boolean)" data-fight @click="go"><GameIcon name="swords" /> {{ t('games.brawl.fight') }}</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.slot { border-color: rgb(127 127 127 / 0.35); }
.slot.drop { border-color: #ffd23f; background: color-mix(in srgb, #ffd23f 12%, transparent); }
</style>
