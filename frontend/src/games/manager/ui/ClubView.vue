<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BUILDS, CAPACITY, FACILITIES, ROLES, type Facility, type Role, type Staff, type Ticket } from '../model'
import { fire, hire, ownClub, startBuild, ticketPrice } from '../season'
import { money, useManager } from './context'
import { CURRENCY } from '../names'
import StadiumPicture from './StadiumPicture.vue'

/** The club: its ground and buildings, the co-trainers, the money. */
const { t } = useI18n()
const { career, act } = useManager()
type Tab = 'stadium' | 'staff' | 'finance'
const tab = ref<Tab>('stadium')
const club = computed(() => ownClub(career.value))
const message = ref<string>()

const FACILITY_ICONS: Record<Facility, string> = { stands: '🏟️', board: '🔢', training: '⚽', medical: '🩺', youth: '🌱', shop: '🛍️', vip: '🥂' }
const ROLE_ICONS: Record<Role, string> = { assistant: '🧑‍🏫', fitness: '🏋️', physio: '💆', scout: '🔭' }
const maxLevel = (facility: Facility) => BUILDS[facility].cost.length - 1
const nextCost = (facility: Facility) => BUILDS[facility].cost[career.value.facilities[facility] + 1]

function build(facility: Facility) {
  let ok = false
  act((c) => { ok = startBuild(c, facility) })
  message.value = ok ? t('games.manager.buildStarted', { facility: t(`games.manager.facilities.${facility}.name`) }) : career.value.build ? t('games.manager.buildBusy') : t('games.manager.refusal.money')
}
function setTicket(ticket: Ticket) {
  act((c) => { c.ticket = ticket })
}
function doHire(role: Role, member: Staff) {
  act((c) => hire(c, role, member))
}
function doFire(role: Role) {
  act((c) => fire(c, role))
}
const ledger = computed(() => Object.entries(career.value.ledger).sort((a, b) => b[1] - a[1]))
const total = computed(() => ledger.value.reduce((sum, [, value]) => sum + value, 0))
</script>

<template>
  <section class="grid gap-2 pb-2" data-club>
    <div class="grid grid-cols-3 gap-1">
      <button v-for="option in (['stadium', 'staff', 'finance'] as const)" :key="option" type="button" class="border-2 py-1 text-sm font-black" :class="tab === option ? 'border-foreground bg-foreground text-background' : 'border-foreground/40 bg-card'" :data-club-tab="option" @click="tab = option; message = undefined">{{ t(`games.manager.clubTabs.${option}`) }}</button>
    </div>
    <p v-if="message" class="m-0 border-2 border-foreground bg-primary/30 p-1.5 text-sm font-bold">{{ message }}</p>

    <template v-if="tab === 'stadium'">
      <StadiumPicture :stands="career.facilities.stands" :board="career.facilities.board" :colors="club.colors" :building="career.build?.facility" />
      <div class="flex flex-wrap items-center gap-2 text-sm">
        <span class="font-black"><GameIcon name="people" /> {{ club.cap.toLocaleString() }}</span>
        <span class="ml-auto text-xs font-bold uppercase">{{ t('games.manager.tickets') }}</span>
        <button v-for="price in ([0, 1, 2] as const)" :key="price" type="button" class="border-2 px-2 py-0.5 text-xs font-bold" :class="career.ticket === price ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/40 bg-card'" :data-ticket="price" @click="setTicket(price)">{{ t(`games.manager.ticket.${price}`) }}</button>
      </div>
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.manager.ticketHint', { price: `${CURRENCY[career.country]}${Math.round(ticketPrice(career) * 1000)}` }) }}</p>
      <div v-if="career.build" class="border-2 border-dashed border-foreground bg-card p-2 text-sm font-bold" data-building>
        🏗️ {{ t('games.manager.building', { facility: t(`games.manager.facilities.${career.build.facility}.name`), weeks: career.build.weeks }) }}
      </div>
      <div class="grid gap-1.5">
        <div v-for="facility in FACILITIES" :key="facility" class="flex items-center gap-2 border-2 border-foreground/40 bg-card p-1.5" :data-facility="facility">
          <span class="text-2xl">{{ FACILITY_ICONS[facility] }}</span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 text-sm font-black">
              {{ t(`games.manager.facilities.${facility}.name`) }}
              <span class="flex gap-0.5"><span v-for="n in maxLevel(facility)" :key="n" class="h-2 w-2 border border-foreground" :class="n <= career.facilities[facility] ? 'bg-primary' : 'bg-transparent'" /></span>
            </div>
            <div class="text-xs text-muted-foreground">{{ facility === 'stands' ? t('games.manager.facilities.stands.text', { seats: (CAPACITY[career.facilities.stands + 1] ?? club.cap).toLocaleString() }) : t(`games.manager.facilities.${facility}.text`) }}</div>
          </div>
          <button v-if="nextCost(facility) !== undefined" type="button" class="shrink-0 border-2 border-foreground bg-card px-2 py-1 text-xs font-bold disabled:opacity-40" :disabled="!!career.build || career.money < nextCost(facility)!" :data-build="facility" @click="build(facility)">
            🔨 {{ money(career, nextCost(facility)!) }}<br><span class="font-normal">{{ t('games.manager.weeks', { count: BUILDS[facility].weeks[career.facilities[facility] + 1] }, BUILDS[facility].weeks[career.facilities[facility] + 1] ?? 0) }}</span>
          </button>
          <span v-else class="shrink-0 text-xs font-black">{{ t('games.manager.maxed') }}</span>
        </div>
      </div>
    </template>

    <template v-else-if="tab === 'staff'">
      <div v-for="role in ROLES" :key="role" class="border-2 border-foreground/40 bg-card p-2" :data-role="role">
        <div class="flex items-center gap-2">
          <span class="text-2xl">{{ ROLE_ICONS[role] }}</span>
          <div class="min-w-0 flex-1">
            <div class="text-sm font-black">{{ t(`games.manager.roles.${role}.name`) }}</div>
            <div class="text-xs text-muted-foreground">{{ t(`games.manager.roles.${role}.text`) }}</div>
          </div>
        </div>
        <div v-if="career.staff[role]" class="mt-1 flex items-center gap-2 border-2 border-foreground bg-primary/20 px-2 py-1 text-sm">
          <b class="flex-1">{{ career.staff[role]!.name }}</b>
          <span class="text-amber-500">{{ '★'.repeat(career.staff[role]!.level) }}</span>
          <span class="text-xs">{{ money(career, career.staff[role]!.wage) }}/{{ t('games.manager.weekShort') }}</span>
          <button type="button" class="border border-foreground px-1.5 text-xs font-bold" @click="doFire(role)">{{ t('games.manager.fire') }}</button>
        </div>
        <div class="mt-1 grid gap-1">
          <div v-for="member in career.candidates[role] ?? []" :key="member.name + member.level" class="flex items-center gap-2 px-2 text-sm">
            <span class="flex-1">{{ member.name }}</span>
            <span class="text-amber-500">{{ '★'.repeat(member.level) }}<span class="opacity-25">{{ '★'.repeat(5 - member.level) }}</span></span>
            <span class="text-xs">{{ money(career, member.wage) }}/{{ t('games.manager.weekShort') }}</span>
            <button type="button" class="border-2 border-foreground bg-card px-1.5 text-xs font-bold" :data-hire="role" @click="doHire(role, member)">{{ t('games.manager.hire') }}</button>
          </div>
        </div>
      </div>
      <p class="m-0 text-xs text-muted-foreground">{{ t('games.manager.staffHint') }}</p>
    </template>

    <template v-else>
      <div class="border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]" data-ledger>
        <h3 class="m-0 mb-1 text-sm font-black uppercase">{{ t('games.manager.seasonMoney', { season: career.season }) }}</h3>
        <div v-for="[kind, value] in ledger" :key="kind" class="flex justify-between border-b border-foreground/10 py-0.5 text-sm">
          <span>{{ t(`games.manager.ledger.${kind}`) }}</span>
          <span class="font-mono font-bold" :class="value >= 0 ? 'text-green-600' : 'text-red-500'">{{ money(career, value, true) }}</span>
        </div>
        <div class="mt-1 flex justify-between text-sm font-black"><span>{{ t('games.manager.total') }}</span><span class="font-mono" :class="total >= 0 ? 'text-green-600' : 'text-red-500'">{{ money(career, total, true) }}</span></div>
      </div>
      <div v-if="Object.keys(career.lastWeek).length" class="border-2 border-foreground/40 bg-card p-2">
        <h3 class="m-0 mb-1 text-sm font-black uppercase">{{ t('games.manager.lastWeekMoney') }}</h3>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="(value, kind) in career.lastWeek" :key="kind" class="border px-1.5 text-xs font-bold" :class="value >= 0 ? 'border-green-600 text-green-700' : 'border-red-500 text-red-600'">{{ t(`games.manager.ledger.${kind}`) }} {{ money(career, value, true) }}</span>
        </div>
      </div>
      <p v-if="career.debtWeeks" class="m-0 border-2 border-red-500 bg-red-500/10 p-1.5 text-sm font-bold"><GameIcon name="coin" /> {{ t('games.manager.inDebt', { weeks: career.debtWeeks }) }}</p>
    </template>
  </section>
</template>
