<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { sfx, type SoundName } from '../audio'
import { notForGame, useTouchScreen } from '../controls'
import { useGamePaused, useGameSave, type GameProps } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { firstPerson, HavenRenderer } from './render'
import { eyeInWater, movingScene, skyAt } from './scene'
import {
  aimed, canCraft, craft, eyeOf, GOALS, HOTBAR, IDLE, isBlock, isNight, itemName, MAX_HP, moveSlot, RECIPES, saveOf, SLOTS, startGame, step,
  type Goal, type Input, type Recipe, type Saved,
} from './sim'
import { paintAtlas, paintBlockIcon, paintIcon } from './textures'
import { BLOCKS, COBBLE, LAMP, LOG, PLANKS, TORCH } from './world'

/**
 * Blockhaven: an island of blocks seen through the player's eyes. Walk, dig, build; craft tools and
 * torches from what you dig; woolies by day, shades by night. Kept on the device, no end.
 */
const props = defineProps<GameProps>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const keeper = useGameSave<Saved>()

const game = startGame(props.seed, props.level, keeper.restored)
const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const failed = ref(false)
const locked = ref(false)
const bagOpen = ref(false)
/** A slot picked up in the bag, to be put down on another. */
const picked = ref<number | null>(null)

/** What the overlays show, copied from the game a few times a second. */
const hud = reactive({ hp: game.player.hp, hurt: 0, dead: false, slots: game.slots.map(slot => (slot ? { ...slot } : null)), selected: game.selected, goals: [...game.goals], night: false, water: false, swing: 0 })
/** A goal just reached, shown big for a moment. */
const reached = ref<Goal | null>(null)
let reachedTimer = 0

// ── Icons ───────────────────────────────────────────────────────────────────

let atlasCanvas: HTMLCanvasElement | undefined
const icons = new Map<number, string>()
function iconOf(item: number): string {
  let url = icons.get(item)
  if (url) return url
  if (typeof document === 'undefined') return ''
  if (!atlasCanvas) {
    const atlas = paintAtlas()
    atlasCanvas = document.createElement('canvas')
    atlasCanvas.width = atlas.width
    atlasCanvas.height = atlas.height
    const context = atlasCanvas.getContext('2d')
    context?.putImageData(new ImageData(new Uint8ClampedArray(atlas.data), atlas.width, atlas.height), 0, 0)
  }
  const icon = document.createElement('canvas')
  icon.width = 48
  icon.height = 48
  const context = icon.getContext('2d')
  if (context) {
    if (isBlock(item)) {
      const info = BLOCKS[item]!
      paintBlockIcon(context, atlasCanvas, info.tiles, info.shape === 'cross' || info.shape === 'torch', 48)
    } else paintIcon(context, itemName(item), 48)
  }
  url = icon.toDataURL()
  icons.set(item, url)
  return url
}
const GOAL_ICONS: Record<Goal, number> = { wood: LOG, planks: PLANKS, pick: 110, stone: COBBLE, torch: TORCH, iron: 102, night: LAMP, gem: 104 }

// ── Input ───────────────────────────────────────────────────────────────────

const keys = new Set<string>()
let digHeld = false
let usePressed = false
const KEY_FORWARD = ['w', 'arrowup']
const KEY_BACK = ['s', 'arrowdown']
const KEY_LEFT = ['a', 'arrowleft']
const KEY_RIGHT = ['d', 'arrowright']

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const key = event.key.toLowerCase()
  const down = event.type === 'keydown'
  if (down && key === 'e') {
    event.preventDefault()
    toggleBag()
    return
  }
  if (down && key === 'escape' && bagOpen.value) {
    toggleBag()
    return
  }
  if (down && /^[1-9]$/.test(key)) {
    select(Number(key) - 1)
    return
  }
  if (down && key === 'q') {
    // Q drops nothing: it eats or puts down like the right button, for a trackpad.
    usePressed = true
    return
  }
  if ([...KEY_FORWARD, ...KEY_BACK, ...KEY_LEFT, ...KEY_RIGHT, ' ', 'shift', 'control'].includes(key)) {
    event.preventDefault()
    if (down) keys.add(key)
    else keys.delete(key)
  }
}

function select(slot: number) {
  game.selected = ((slot % HOTBAR) + HOTBAR) % HOTBAR
  hud.selected = game.selected
}

function onWheel(event: WheelEvent) {
  if (bagOpen.value) return
  event.preventDefault()
  select(game.selected + Math.sign(event.deltaY))
}

const LOOK = 0.0024
function look(dx: number, dy: number, speed = LOOK) {
  const p = game.player
  p.yaw += dx * speed
  p.pitch = Math.max(-1.55, Math.min(1.55, p.pitch - dy * speed))
}

function onMouseMove(event: MouseEvent) {
  if (!locked.value) return
  look(event.movementX, event.movementY)
}

function onMouseDown(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || bagOpen.value) return
  if (!locked.value) {
    void canvas.value?.requestPointerLock?.()
    return
  }
  if (event.button === 0) digHeld = true
  if (event.button === 2) usePressed = true
}
function onMouseUp(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  if (event.button === 0) digHeld = false
}
function onLockChange() {
  locked.value = document.pointerLockElement === canvas.value
  if (!locked.value) {
    digHeld = false
    keys.clear()
  }
}

// Touch: a stick under the left thumb, looking by dragging on the right; a tap there puts or eats, holding still there digs.
const STICK = 44
const stick = reactive({ active: false, pointer: -1, ox: 0, oy: 0, x: 0, y: 0 })
const lookFinger = { pointer: -1, x: 0, y: 0, moved: 0, since: 0 }
const jumpHeld = ref(false)

function onStickDown(event: PointerEvent) {
  if (stick.active) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  const box = stage.value!.getBoundingClientRect()
  Object.assign(stick, { active: true, pointer: event.pointerId, ox: event.clientX - box.left, oy: event.clientY - box.top, x: 0, y: 0 })
}
function onStickMove(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  const box = stage.value!.getBoundingClientRect()
  let dx = (event.clientX - box.left - stick.ox) / STICK
  let dy = (event.clientY - box.top - stick.oy) / STICK
  const length = Math.hypot(dx, dy)
  if (length > 1) {
    dx /= length
    dy /= length
  }
  stick.x = dx
  stick.y = dy
}
function onStickUp(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  Object.assign(stick, { active: false, pointer: -1, x: 0, y: 0 })
}
function onLookDown(event: PointerEvent) {
  if (lookFinger.pointer >= 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  Object.assign(lookFinger, { pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, since: performance.now() })
}
function onLookMove(event: PointerEvent) {
  if (event.pointerId !== lookFinger.pointer) return
  const dx = event.clientX - lookFinger.x
  const dy = event.clientY - lookFinger.y
  lookFinger.x = event.clientX
  lookFinger.y = event.clientY
  lookFinger.moved += Math.hypot(dx, dy)
  if (lookFinger.moved > 8) {
    digHeld = false
    look(dx, dy, 0.006)
  }
}
function onLookUp(event: PointerEvent) {
  if (event.pointerId !== lookFinger.pointer) return
  if (lookFinger.moved <= 8 && performance.now() - lookFinger.since < 280) usePressed = true
  lookFinger.pointer = -1
  digHeld = false
}

function input(): Input {
  if (bagOpen.value) return IDLE
  // A finger held still on the right digs.
  if (lookFinger.pointer >= 0 && lookFinger.moved <= 8 && performance.now() - lookFinger.since > 280) digHeld = true
  const has = (list: string[]) => list.some(key => keys.has(key))
  let forward = (has(KEY_FORWARD) ? 1 : 0) - (has(KEY_BACK) ? 1 : 0)
  let right = (has(KEY_RIGHT) ? 1 : 0) - (has(KEY_LEFT) ? 1 : 0)
  if (stick.active) {
    forward = -stick.y
    right = stick.x
  }
  const result: Input = { forward, right, jump: keys.has(' ') || jumpHeld.value, sprint: keys.has('shift') || keys.has('control') || (stick.active && -stick.y > 0.92), dig: digHeld, use: usePressed }
  usePressed = false
  return result
}

function toggleBag() {
  bagOpen.value = !bagOpen.value
  picked.value = null
  if (bagOpen.value) document.exitPointerLock?.()
  keys.clear()
  digHeld = false
  copyHud()
}

function tapSlot(index: number) {
  if (!bagOpen.value) {
    select(index)
    return
  }
  if (picked.value === null) {
    if (game.slots[index]) picked.value = index
  } else {
    moveSlot(game, picked.value, index)
    picked.value = null
  }
  copyHud()
}

function doCraft(recipe: Recipe) {
  if (craft(game, recipe)) copyHud()
}
const recipes = computed(() => {
  // Read the slots so this is worked out again when they change.
  void hud.slots
  return RECIPES.map(recipe => ({ recipe, can: canCraft(game, recipe) }))
})

// ── The loop ────────────────────────────────────────────────────────────────

const SOUNDS: Partial<Record<string, SoundName>> = { break: 'drop', place: 'place', pickup: 'coin', craft: 'item', hurt: 'hurt', hit: 'hit', kill: 'kill', eat: 'heart', dead: 'over', step: 'jump', burn: 'fire' }
let digSound = 0
let saveClock = 0
let hudClock = 0

function tick() {
  step(game, input())
  for (const event of game.events) {
    if (event.kind === 'changed') renderer?.touched(event.x, event.z)
    else if (event.kind === 'goal') {
      reached.value = event.goal
      window.clearTimeout(reachedTimer)
      reachedTimer = window.setTimeout(() => (reached.value = null), 3500)
      sfx('secret')
    } else {
      const sound = SOUNDS[event.kind]
      if (sound) sfx(sound)
    }
    if (event.kind === 'place' || event.kind === 'break' || event.kind === 'hit') hud.swing++
  }
  game.events.length = 0
  if (game.breaking) {
    digSound -= 1 / 60
    if (digSound <= 0) {
      sfx('tick')
      digSound = 0.25
      hud.swing++
    }
  }
  saveClock += 1 / 60
  if (saveClock > 15) save()
  hudClock += 1 / 60
  if (hudClock > 0.1) copyHud()
}

function copyHud() {
  hudClock = 0
  hud.hp = game.player.hp
  hud.hurt = game.player.hurt
  hud.dead = game.player.dead > 0
  hud.slots = game.slots.map(slot => (slot ? { ...slot } : null))
  hud.selected = game.selected
  hud.goals = [...game.goals]
  hud.night = isNight(game.clock)
}

function save() {
  saveClock = 0
  keeper.save(saveOf(game))
}

let renderer: HavenRenderer | undefined
let clock = 0

function draw() {
  if (!renderer || !canvas.value) return
  clock += 1 / 60
  const eye = eyeOf(game)
  const p = game.player
  // A little bob as one walks.
  const bob = p.ground ? Math.sin(clock * 11) * Math.min(1, Math.hypot(p.vx, p.vz) / 4.3) * 0.05 : 0
  const at = [eye.x, eye.y + bob - (p.dead > 0 ? 1.2 : 0), eye.z] as const
  renderer.catchUp(at[0], at[2])
  const aspect = canvas.value.width / canvas.value.height
  const sky = skyAt(game.clock)
  const water = eyeInWater(game, at)
  hud.water = water
  const fog = water ? { daylight: sky.daylight, clear: [0.08, 0.2, 0.45] as const } : sky
  const target = !bagOpen.value && p.dead <= 0 ? aimed(game) : undefined
  renderer.draw(firstPerson(at, p.yaw, p.pitch, aspect), at, fog, clock, movingScene(game, clock, at, target), water ? 18 : 90)
}

useFixedLoop(tick, draw, paused)

function fit() {
  const element = canvas.value
  const holder = stage.value
  if (!element || !holder) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const room = Math.max(260, (area?.clientHeight || window.innerHeight * 0.75) - 8)
  const width = holder.clientWidth
  const height = Math.min(room, Math.max(260, width * 1.6))
  holder.style.height = `${height}px`
  const pixel = Math.max(1, Math.min(2.2, width / 560))
  element.width = Math.round(width / pixel)
  element.height = Math.round(height / pixel)
}

let observer: ResizeObserver | undefined
onMounted(() => {
  try {
    renderer = new HavenRenderer(canvas.value!, game.world)
    renderer.catchUp(game.player.x, game.player.z, 400)
  } catch {
    failed.value = true
  }
  observer = new ResizeObserver(fit)
  observer.observe(stage.value!)
  const area = stage.value!.closest('[data-game-area]')
  if (area) observer.observe(area)
  fit()
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', releaseAll)
  document.addEventListener('pointerlockchange', onLockChange)
  document.addEventListener('mousemove', onMouseMove)
})
onBeforeUnmount(() => {
  save()
  observer?.disconnect()
  window.clearTimeout(reachedTimer)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', releaseAll)
  document.removeEventListener('pointerlockchange', onLockChange)
  document.removeEventListener('mousemove', onMouseMove)
  if (document.pointerLockElement) document.exitPointerLock?.()
  renderer?.dispose()
})
watch(paused, now => {
  if (now) {
    save()
    if (document.pointerLockElement) document.exitPointerLock?.()
    releaseAll()
  }
})
function releaseAll() {
  keys.clear()
  digHeld = false
  jumpHeld.value = false
}

const hearts = computed(() => Array.from({ length: MAX_HP / 2 }, (_, k) => (hud.hp >= (k + 1) * 2 ? 'full' : hud.hp === k * 2 + 1 ? 'half' : 'empty')))
const nextGoal = computed(() => GOALS.find(goal => !hud.goals.includes(goal)))
const hotbar = computed(() => hud.slots.slice(0, HOTBAR))
const bag = computed(() => hud.slots.slice(HOTBAR, SLOTS))
const heldItem = computed(() => hud.slots[hud.selected]?.item)
</script>

<template>
  <div class="grid w-full justify-items-center" data-haven>
    <div
      ref="stage"
      class="relative w-full touch-none overflow-hidden border-2 border-foreground/80 bg-black select-none shadow-[4px_4px_0_var(--hard-shadow)]"
      data-haven-stage
      @pointerdown="onMouseDown"
      @pointerup="onMouseUp"
      @wheel="onWheel"
      @contextmenu.prevent
    >
      <canvas ref="canvas" class="absolute inset-0 block h-full w-full [image-rendering:pixelated]" :aria-label="t('games.haven.name')" />
      <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white" data-haven-no-webgl>{{ t('games.haven.noWebgl') }}</p>
      <div v-if="hud.water" class="pointer-events-none absolute inset-0 bg-[#1a4aa0]/35" />
      <div v-if="hud.hurt > 0" class="pointer-events-none absolute inset-0 bg-[#ff2020]/25" />

      <!-- The cross in the middle, to aim with. -->
      <div v-if="!bagOpen" class="pointer-events-none absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2 mix-blend-difference" data-haven-cross>
        <div class="absolute top-1/2 left-0 h-0.5 w-full -translate-y-1/2 bg-white" />
        <div class="absolute top-0 left-1/2 h-full w-0.5 -translate-x-1/2 bg-white" />
      </div>

      <!-- The goals, the next one named. -->
      <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 font-mono text-xs text-white [text-shadow:1px_1px_0_#000]">
        <div class="grid gap-1">
          <div class="flex gap-0.5" data-haven-goals>
            <span v-for="goal in GOALS" :key="goal" class="grid size-6 place-items-center border-2 border-black" :class="hud.goals.includes(goal) ? 'bg-[#ffd23f]/90' : 'bg-black/50 opacity-60'" v-tooltip="t(`games.haven.goals.${goal}`)">
              <img :src="iconOf(GOAL_ICONS[goal])" alt="" class="size-4 [image-rendering:pixelated]" :class="hud.goals.includes(goal) ? '' : 'grayscale'" />
            </span>
          </div>
          <span v-if="nextGoal" class="max-w-[16rem] leading-tight" data-haven-next>▸ {{ t(`games.haven.goals.${nextGoal}`) }}</span>
          <span v-else class="text-[#ffd23f]" data-haven-all>★ {{ t('games.haven.allGoals') }}</span>
        </div>
        <span class="text-base leading-none" v-tooltip="hud.night ? t('games.haven.night') : t('games.haven.day')">{{ hud.night ? '🌙' : '☀️' }}</span>
      </div>

      <div v-if="reached" :key="reached" class="pointer-events-none absolute inset-x-0 top-[26%] mx-auto flex w-fit items-center gap-2 border-2 border-black bg-[#ffd23f] px-3 py-1.5 font-mono text-sm font-bold text-black shadow-[4px_4px_0_#000]" data-haven-reached>
        <img :src="iconOf(GOAL_ICONS[reached])" alt="" class="size-6 [image-rendering:pixelated]" />
        {{ t(`games.haven.goals.${reached}`) }}
      </div>

      <div v-if="hud.dead" class="pointer-events-none absolute inset-0 grid place-items-center bg-[#5a0000]/50 font-mono text-lg font-black text-white [text-shadow:2px_2px_0_#000]" data-haven-dead>{{ t('games.haven.fainted') }}</div>

      <!-- Held in the hand, bottom right, swinging with each blow. -->
      <img v-if="heldItem && !bagOpen" :key="hud.swing" :src="iconOf(heldItem)" alt="" class="haven-swing pointer-events-none absolute right-[8%] bottom-16 size-20 [image-rendering:pixelated] sm:size-28" />

      <!-- Hearts and the hotbar. -->
      <div class="absolute inset-x-0 bottom-0 grid justify-items-center gap-1 p-1.5">
        <div class="pointer-events-none flex gap-px text-sm leading-none [text-shadow:1px_1px_0_#000]" :aria-label="t('games.haven.health', { hp: hud.hp })" data-haven-hearts>
          <span v-for="(heart, k) in hearts" :key="k" :class="heart === 'empty' ? 'text-black/50' : 'text-[#ff3b3b]'">{{ heart === 'half' ? '❥' : '♥' }}</span>
        </div>
        <div class="flex gap-0.5" data-haven-hotbar>
          <button
            v-for="(slot, k) in hotbar"
            :key="k"
            type="button"
            class="relative grid size-9 place-items-center border-2 bg-black/55 sm:size-11"
            :class="[k === hud.selected ? 'border-white' : 'border-black', picked === k ? 'outline-2 outline-[#ffd23f]' : '']"
            :aria-label="slot ? `${t(`games.haven.items.${itemName(slot.item)}`)} ×${slot.count}` : t('games.haven.empty')"
            :data-haven-slot="k"
            @pointerdown.stop
            @click.stop="tapSlot(k)"
          >
            <img v-if="slot" :src="iconOf(slot.item)" alt="" class="size-6 [image-rendering:pixelated] sm:size-8" />
            <span v-if="slot && slot.count > 1" class="absolute right-0.5 bottom-0 font-mono text-[0.65rem] font-bold text-white [text-shadow:1px_1px_0_#000]">{{ slot.count }}</span>
          </button>
          <button type="button" class="grid size-9 place-items-center border-2 border-black bg-[#ffd23f] text-lg sm:size-11" :aria-label="t('games.haven.bag')" data-haven-bag-button @pointerdown.stop @click.stop="toggleBag">🎒</button>
        </div>
      </div>

      <!-- The bag: the rest of what is carried, and every recipe, the ones that can be made bright. -->
      <div v-if="bagOpen" class="absolute inset-x-2 top-2 bottom-24 grid grid-rows-[auto_1fr] gap-2 overflow-hidden border-2 border-black bg-card/95 p-2 shadow-[4px_4px_0_#000] sm:inset-x-[12%]" data-haven-bag @pointerdown.stop>
        <div class="mx-auto grid w-fit grid-cols-9 gap-0.5">
          <button
            v-for="(slot, k) in bag"
            :key="k"
            type="button"
            class="relative grid size-8 place-items-center border-2 bg-muted sm:size-11"
            :class="picked === k + HOTBAR ? 'border-[#e0a800]' : 'border-foreground/40'"
            :aria-label="slot ? `${t(`games.haven.items.${itemName(slot.item)}`)} ×${slot.count}` : t('games.haven.empty')"
            :data-haven-slot="k + HOTBAR"
            @click="tapSlot(k + HOTBAR)"
          >
            <img v-if="slot" :src="iconOf(slot.item)" alt="" class="size-[70%] [image-rendering:pixelated]" />
            <span v-if="slot && slot.count > 1" class="absolute right-0.5 bottom-0 font-mono text-[0.6rem] font-bold">{{ slot.count }}</span>
          </button>
        </div>
        <div class="grid content-start gap-1 overflow-y-auto pr-1 sm:grid-cols-2" data-haven-recipes>
          <button
            v-for="({ recipe, can }, k) in recipes"
            :key="k"
            type="button"
            class="flex items-center gap-1.5 border-2 px-1.5 py-1 text-left font-mono text-xs"
            :class="can ? 'border-foreground bg-[#ffd23f]/30 hover:bg-[#ffd23f]/60' : 'border-foreground/20 opacity-45'"
            :disabled="!can"
            :data-haven-recipe="itemName(recipe.makes)"
            @click="doCraft(recipe)"
          >
            <span class="flex items-center gap-0.5">
              <span v-for="([item, count], n) in recipe.needs" :key="n" class="flex items-center">
                <img :src="iconOf(item)" alt="" class="size-5 [image-rendering:pixelated]" /><span class="text-[0.65rem]">{{ count }}</span>
              </span>
            </span>
            <span class="text-muted-foreground">→</span>
            <img :src="iconOf(recipe.makes)" alt="" class="size-6 [image-rendering:pixelated]" />
            <span class="min-w-0 flex-1 truncate font-bold">{{ t(`games.haven.items.${itemName(recipe.makes)}`) }}<span v-if="recipe.count > 1"> ×{{ recipe.count }}</span></span>
          </button>
        </div>
      </div>

      <!-- Touch: a stick on the left, looking on the right, jump above the hotbar. -->
      <template v-if="touch && !bagOpen">
        <div class="absolute top-14 bottom-24 left-0 w-[45%]" data-haven-stick @pointerdown.prevent.stop="onStickDown" @pointermove="onStickMove" @pointerup="onStickUp" @pointercancel="onStickUp" />
        <div class="absolute top-14 right-0 bottom-24 w-[55%]" data-haven-look @pointerdown.prevent.stop="onLookDown" @pointermove="onLookMove" @pointerup="onLookUp" @pointercancel="onLookUp" />
        <div v-if="stick.active" class="pointer-events-none absolute size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40" :style="{ left: `${stick.ox}px`, top: `${stick.oy}px` }">
          <div class="absolute top-1/2 left-1/2 size-10 rounded-full bg-white/40" :style="{ transform: `translate(calc(-50% + ${stick.x * STICK}px), calc(-50% + ${stick.y * STICK}px))` }" />
        </div>
        <p v-else class="pointer-events-none absolute bottom-24 left-3 m-0 max-w-[40%] font-mono text-[0.65rem] text-white/70 [text-shadow:1px_1px_0_#000]">{{ t('games.haven.touchHint') }}</p>
        <button
          type="button"
          class="absolute right-3 bottom-24 grid size-14 place-items-center rounded-full border-2 border-white/60 bg-black/40 text-xl text-white"
          :aria-label="t('games.haven.jump')"
          data-haven-jump
          @pointerdown.prevent.stop="jumpHeld = true"
          @pointerup="jumpHeld = false"
          @pointercancel="jumpHeld = false"
        >⤒</button>
      </template>
      <p v-else-if="!locked && !bagOpen && !failed" class="pointer-events-none absolute inset-x-0 bottom-28 m-0 text-center font-mono text-xs text-white/80 [text-shadow:1px_1px_0_#000]" data-haven-click>{{ t('games.haven.clickToLook') }}</p>
    </div>
  </div>
</template>

<style scoped>
.haven-swing {
  animation: haven-swing 0.22s ease-out;
  transform-origin: 80% 100%;
}
@keyframes haven-swing {
  0% {
    transform: rotate(0deg);
  }
  40% {
    transform: rotate(-28deg) translateY(-6px);
  }
  100% {
    transform: rotate(0deg);
  }
}
</style>
