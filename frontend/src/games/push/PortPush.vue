<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import EditorBar from '../EditorBar.vue'
import { RESULT_ACTION, type GameProps, type GameResult } from '../registry'
import { EDITOR_SIZE, emptyRoom, fewestPushes, layoutCode, move, room as dealRoom, solved, type Direction, type Room } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
/** After the game, the result offers to edit this board. */
inject(RESULT_ACTION, undefined)?.({ label: t('games.editor.editThis'), run: () => { startEditing() } })

/** The room is worked out once the panel shows: on hard that takes a moment. */
const dealt = ref<{ room: Room; best: number }>()
const room = ref<Room>()
const history = ref<{ room: Room; pushed: boolean }[]>([])
const facing = ref<Direction>('right')
const done = ref(false)

const pushes = computed(() => history.value.filter((entry) => entry.pushed).length)
const steps = computed(() => history.value.length)

function go(direction: Direction) {
  if (!room.value || done.value) return
  facing.value = direction
  const result = move(room.value, direction)
  if (!result) return
  history.value.push({ room: room.value, pushed: result.pushed !== undefined })
  room.value = result.room
  if (solved(result.room)) {
    done.value = true
    window.setTimeout(() => emit('finished', { outcome: 'WON', score: pushes.value }), 500)
  }
}

function undo() {
  const last = history.value.pop()
  if (last && !done.value) room.value = last.room
}

function restart() {
  if (done.value || !dealt.value) return
  room.value = dealt.value.room
  history.value = []
}

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
}

/**
 * The editor: an 8 × 8 room, laid by picking what to put and tapping where. The port, the ball and
 * the player are always there once and move where tapped. It starts from the room dealt where that
 * is as large.
 */
type Tool = 'wall' | 'box' | 'floor' | 'ball' | 'port' | 'player'
const TOOLS: Tool[] = ['wall', 'box', 'floor', 'ball', 'port', 'player']
const editing = ref(false)
const draft = ref<Room>(emptyRoom())
const tool = ref<Tool>('wall')
const draftBest = ref<number | null>()
let counting: number | undefined
const draftCode = computed(() => layoutCode(draft.value))
const verdict = computed(() => draftBest.value === undefined ? t('games.push.counting') : draftBest.value === null ? t('games.push.noWayIn') : t('games.push.wayIn', { count: draftBest.value }, draftBest.value))
watch(draft, () => {
  draftBest.value = undefined
  window.clearTimeout(counting)
  counting = window.setTimeout(() => { draftBest.value = fewestPushes(draft.value) ?? null }, 150)
})

function startEditing() {
  const dealtRoom = dealt.value?.room
  draft.value = dealtRoom && dealtRoom.width === EDITOR_SIZE && dealtRoom.height === EDITOR_SIZE ? { ...dealtRoom, walls: [...dealtRoom.walls], boxes: [...dealtRoom.boxes] } : emptyRoom()
  editing.value = true
}

function inside(cell: number) {
  const row = Math.floor(cell / EDITOR_SIZE)
  const col = cell % EDITOR_SIZE
  return row > 0 && col > 0 && row < EDITOR_SIZE - 1 && col < EDITOR_SIZE - 1
}

function tapCell(cell: number) {
  if (!inside(cell)) return
  const room = draft.value
  const special = [room.port, room.ball, room.player].includes(cell)
  const walls = [...room.walls]
  const boxes = room.boxes.filter((box) => box !== cell)
  const piece = tool.value
  if (piece === 'ball' || piece === 'port' || piece === 'player') {
    if (special) return
    walls[cell] = false
    draft.value = { ...room, walls, boxes, [piece]: cell }
    return
  }
  if (special) return
  walls[cell] = piece === 'wall'
  if (piece === 'box') boxes.push(cell)
  draft.value = { ...room, walls, boxes }
}

function editCell(cell: number) {
  const room = draft.value
  if (cell === room.port) return 'port'
  if (cell === room.ball) return 'ball'
  if (cell === room.player) return 'player'
  if (room.walls[cell]) return 'wall'
  if (room.boxes.includes(cell)) return 'box'
  return 'floor'
}

function onKey(event: KeyboardEvent) {
  if (editing.value) return
  if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  if ((event.key === 'z' || event.key === 'Backspace') && history.value.length) {
    event.preventDefault()
    undo()
    return
  }
  const direction = KEYS[event.key]
  if (!direction) return
  event.preventDefault()
  go(direction)
}

/** A swipe steps once that way; a tap on the board steps towards where it was tapped. */
let pressed: { x: number; y: number } | undefined
const board = ref<HTMLElement>()
function press(event: PointerEvent) {
  pressed = { x: event.clientX, y: event.clientY }
}
function release(event: PointerEvent) {
  if (!pressed || !room.value || !board.value) return
  let dx = event.clientX - pressed.x
  let dy = event.clientY - pressed.y
  pressed = undefined
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) {
    const box = board.value.getBoundingClientRect()
    const cell = box.width / room.value.width
    dx = event.clientX - (box.left + (col(room.value.player) + 0.5) * cell)
    dy = event.clientY - (box.top + (row(room.value.player) + 0.5) * cell)
    if (Math.max(Math.abs(dx), Math.abs(dy)) < cell / 2) return
  }
  go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'))
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.setTimeout(() => {
    dealt.value = dealRoom(props.seed, props.level)
    room.value = dealt.value.room
  }, 30)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const row = (cell: number) => Math.floor(cell / room.value!.width)
const col = (cell: number) => cell % room.value!.width
function place(cell: number) {
  return { transform: `translate(${col(cell) * 100}%, ${row(cell) * 100}%)` }
}
/** The walls drawn: the room's border and inner walls, as server racks. */
const walls = computed(() => room.value ? room.value.walls.flatMap((wall, cell) => wall ? [cell] : []) : [])
</script>

<template>
  <div v-if="editing" class="mx-auto grid w-full gap-3" style="max-width: min(28rem, calc(100cqh - 11rem))" data-push-editor>
    <p class="m-0 text-sm text-muted-foreground">{{ t('games.push.editHint') }}</p>
    <div class="grid grid-cols-6 gap-1" role="group" :aria-label="t('games.push.tools')">
      <button
        v-for="option in TOOLS"
        :key="option"
        type="button"
        class="grid h-11 place-items-center border-2 text-[10px] font-bold"
        :class="option === tool ? 'border-primary bg-primary/20' : 'border-foreground/40'"
        :aria-pressed="option === tool"
        :data-tool="option"
        @click="tool = option"
      >
        <span class="relative size-5"><span class="push-icon absolute inset-0" :class="`push-icon-${option}`" /></span>
        {{ t(`games.push.tool.${option}`) }}
      </button>
    </div>
    <div class="push-board relative grid aspect-square w-full border-2 border-foreground/80 select-none" :style="{ '--w': EDITOR_SIZE, '--h': EDITOR_SIZE, gridTemplateColumns: `repeat(${EDITOR_SIZE}, 1fr)` }" data-edit-board>
      <button
        v-for="cell in EDITOR_SIZE * EDITOR_SIZE"
        :key="cell"
        type="button"
        class="relative min-h-0"
        :class="inside(cell - 1) ? 'hover:bg-primary/10' : 'cursor-default'"
        :data-edit-cell="cell - 1"
        :aria-label="t(`games.push.tool.${editCell(cell - 1)}`)"
        @click="tapCell(cell - 1)"
      ><span class="push-icon absolute" :class="[`push-icon-${editCell(cell - 1)}`, editCell(cell - 1) === 'wall' ? 'inset-0' : 'inset-[10%]']" /></button>
    </div>
    <EditorBar :code="draftCode" :verdict="verdict" :playable="!!draftBest" @clear="draft = emptyRoom()" @back="editing = false" />
  </div>
  <div v-else class="mx-auto grid w-full gap-3" style="max-width: min(28rem, calc(100cqh - 6.5rem))" data-push>
    <div class="flex items-center gap-2 text-sm">
      <span class="mr-auto text-muted-foreground">{{ t('games.push.goal') }}</span>
      <span v-if="dealt" class="font-mono font-bold whitespace-nowrap tabular-nums" data-pushes>{{ t('games.push.pushes', { count: pushes, best: dealt.best }, pushes) }}</span>
    </div>
    <div
      v-if="room"
      ref="board"
      class="push-board relative w-full touch-none overflow-hidden border-2 border-foreground/80 select-none"
      :style="{ aspectRatio: `${room.width} / ${room.height}`, '--w': room.width, '--h': room.height }"
      role="application"
      :aria-label="t('games.push.board')"
      data-board
      @pointerdown="press"
      @pointerup="release"
      @pointercancel="pressed = undefined"
    >
      <div v-for="cell in walls" :key="`w${cell}`" class="push-cell push-wall" :style="place(cell)" />
      <div class="push-cell grid place-items-center" :style="place(room.port)" data-port>
        <span class="push-port" :class="{ 'push-port-done': done }" />
      </div>
      <div v-for="(box, index) in room.boxes" :key="`b${index}`" class="push-cell push-move" :style="place(box)" data-box>
        <span class="push-box absolute inset-[6%]" />
      </div>
      <div class="push-cell push-move" :class="{ 'push-sinking': done }" :style="place(room.ball)" data-ball>
        <span class="push-ball absolute inset-[16%]" />
      </div>
      <div class="push-cell push-move" :style="place(room.player)" data-player>
        <svg viewBox="0 0 12 12" class="absolute inset-[12%] size-[76%]" :class="{ '-scale-x-100': facing === 'left' }" shape-rendering="crispEdges" aria-hidden="true">
          <rect x="0.5" y="0.5" width="11" height="11" class="fill-primary stroke-foreground" stroke-width="1" />
          <rect x="7" y="3" width="2" height="2" class="fill-foreground" />
          <rect x="5" y="5" width="1" height="4" class="fill-foreground" />
          <rect x="5" y="8" width="4" height="1" class="fill-foreground" />
        </svg>
      </div>
    </div>
    <div v-else class="grid aspect-square w-full place-items-center border-2 border-dashed border-foreground/30 font-mono text-sm text-muted-foreground" data-building>{{ t('games.push.building') }}</div>
    <div class="flex items-center gap-2">
      <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold whitespace-nowrap disabled:opacity-40" :disabled="!steps || done" data-undo @click="undo">↶ {{ t('games.undo') }}</button>
      <button type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold whitespace-nowrap disabled:opacity-40" :disabled="!steps || done" data-restart @click="restart">⟲ {{ t('games.push.restart') }}</button>
      <button v-if="!steps && !done && dealt" type="button" class="h-9 border-2 border-foreground/70 bg-card px-3 text-sm font-bold whitespace-nowrap hover:border-primary hover:text-primary" data-edit-board-open @click="startEditing">✎ {{ t('games.editor.build') }}</button>
      <span class="ml-auto text-right text-xs text-muted-foreground">{{ t('games.push.controls') }}</span>
    </div>
  </div>
</template>

<style scoped>
.push-board {
  background:
    linear-gradient(90deg, color-mix(in srgb, var(--foreground) 8%, transparent) 1px, transparent 1px) 0 0 / calc(100% / var(--w)) 100%,
    linear-gradient(color-mix(in srgb, var(--foreground) 8%, transparent) 1px, transparent 1px) 0 0 / 100% calc(100% / var(--h)),
    var(--card);
  box-shadow: 4px 4px 0 var(--hard-shadow);
}
.push-cell { position: absolute; top: 0; left: 0; width: calc(100% / var(--w)); height: calc(100% / var(--h)); }
.push-move { transition: transform 110ms cubic-bezier(0.2, 0.7, 0.3, 1); }
/* A wall: a server rack, its slots lit now and then. */
.push-wall {
  background:
    repeating-linear-gradient(0deg, transparent 0 22%, rgb(255 255 255 / 0.08) 22% 28%),
    linear-gradient(90deg, transparent 70%, color-mix(in srgb, var(--primary) 55%, transparent) 70% 78%, transparent 78%) 0 30% / 100% 8% no-repeat,
    #2b323d;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.5);
}
.push-box {
  background: repeating-linear-gradient(90deg, rgb(255 255 255 / 0.18) 0 2px, transparent 2px 6px) center / 50% 30% no-repeat, #4b5566;
  border: 2px solid rgb(0 0 0 / 0.6);
  box-shadow: 3px 3px 0 rgb(0 0 0 / 0.4);
}
.push-port {
  width: 70%;
  height: 70%;
  background: #0b0f14;
  border: 3px solid var(--primary);
  box-shadow: inset 0 0 0 3px rgb(0 0 0 / 0.6);
}
.push-port-done { animation: push-flash 500ms ease-out; }
.push-ball {
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #fff6 0 18%, transparent 19%), var(--primary);
  border: 2px solid rgb(0 0 0 / 0.65);
  box-shadow: 2px 2px 0 rgb(0 0 0 / 0.45);
}
.push-sinking .push-ball { animation: push-sink 420ms 110ms ease-in forwards; }
/* The editor's pieces, as in the game. */
.push-icon-wall { background: repeating-linear-gradient(0deg, transparent 0 22%, rgb(255 255 255 / 0.08) 22% 28%), #2b323d; box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.5); }
.push-icon-box { background: #4b5566; border: 2px solid rgb(0 0 0 / 0.6); }
.push-icon-ball { border-radius: 50%; background: var(--primary); border: 2px solid rgb(0 0 0 / 0.65); }
.push-icon-port { background: #0b0f14; border: 3px solid var(--primary); }
.push-icon-player { background: var(--primary); border: 2px solid var(--foreground); }
.push-icon-floor { border: 1px dashed color-mix(in srgb, var(--foreground) 25%, transparent); }
@keyframes push-sink { to { transform: scale(0.2); opacity: 0; } }
@keyframes push-flash { 50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--primary) 50%, transparent); } }
@media (prefers-reduced-motion: reduce) {
  .push-move { transition: none; }
  .push-sinking .push-ball, .push-port-done { animation: none; }
}
</style>
