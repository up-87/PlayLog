<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { clubById, type Article } from '../model'
import { answerEffect, answerPress } from '../press'
import { SCREENS, useManager } from './context'

/** The local paper on the desk: the latest articles, each leading to what can be done, some to answer. */
const { t } = useI18n()
const { career, act, go, showPlayer } = useManager()
const more = ref(false)
const articles = computed(() => (career.value.press ?? []).slice(0, more.value ? 10 : 3))
const town = computed(() => clubById(career.value, career.value.clubId).town)

function follow(article: Article) {
  if (article.action === 'player' && article.player) showPlayer(article.player)
  else if (article.action && article.action !== 'player') go(article.action)
}
const actionLabel = (article: Article) => {
  if (article.action === 'player') return `🧑 ${article.params.player}`
  const screen = SCREENS.find((entry) => entry.key === article.action)
  return screen ? `${screen.icon} ${t(`games.manager.screens.${screen.key}`)}` : ''
}
/** What an answer does, as small signs: the board, the fans, his form or the squad's. */
function effects(key: string, choice: string) {
  const effect = answerEffect(key, choice)
  const sign = (value: number) => (value > 0 ? '+' : '−')
  return [
    effect.board ? `🏛️${sign(effect.board)}` : '',
    effect.fans ? `📣${sign(effect.fans)}` : '',
    effect.form ? `💪${sign(effect.form)}` : '',
    effect.squad ? `👥${sign(effect.squad)}` : '',
    effect.rest ? '🔋+' : '',
  ].filter(Boolean)
}
/** An article's params with a position put in words: the line it is about. */
const paramsOf = (article: Article): Article['params'] => (typeof article.params.pos === 'string' ? { ...article.params, pos: t(`games.manager.lines.${article.params.pos}`) } : article.params)
const TONES = { good: 'border-l-green-600', bad: 'border-l-red-600', neutral: 'border-l-[#1f1d16]/40' }
</script>

<template>
  <div v-if="career.press?.length" class="border-2 border-foreground bg-[#f7f3e8] p-2 text-[#1f1d16] shadow-[3px_3px_0_var(--hard-shadow)]" data-press>
    <div class="flex items-baseline justify-between border-b-4 border-double border-[#1f1d16] pb-0.5">
      <h3 class="m-0 font-serif text-lg font-black tracking-tight">📰 {{ t('games.manager.paper', { town }) }}</h3>
      <span class="font-serif text-[0.65rem] italic">{{ t('games.manager.paperIssue', { season: career.season, week: career.week }) }}</span>
    </div>
    <article v-for="article in articles" :key="article.id" class="mt-2 border-l-4 pl-2" :class="TONES[article.tone]" :data-article="article.key">
      <h4 class="m-0 font-serif text-base font-black leading-tight">
        <span v-if="article.week === career.week" class="mr-1 bg-[#d62828] px-1 align-middle font-sans text-[0.55rem] font-black uppercase text-white">{{ t('games.manager.paperNew') }}</span>{{ t(`games.manager.press.${article.key}.headline`, paramsOf(article)) }}
      </h4>
      <p class="m-0 mt-0.5 font-serif text-[0.8rem] leading-snug">{{ t(`games.manager.press.${article.key}.text`, paramsOf(article)) }}</p>
      <p v-if="article.reacted" class="m-0 mt-0.5 font-serif text-[0.8rem] italic" data-reacted>“{{ t(`games.manager.press.${article.key}.${article.reacted}Quote`, paramsOf(article)) }}”</p>
      <div class="mt-1 flex flex-wrap gap-1">
        <button v-if="article.action" type="button" class="border-2 border-[#1f1d16] bg-[#ffe17a] px-1.5 py-0.5 text-xs font-black shadow-[2px_2px_0_#1f1d16]" data-article-action @click="follow(article)">{{ actionLabel(article) }} →</button>
        <template v-if="!article.reacted">
          <button
            v-for="choice in article.reactions ?? []"
            :key="choice"
            type="button"
            class="border-2 border-[#1f1d16] bg-white px-1.5 py-0.5 text-xs font-bold hover:bg-[#fff3c4]"
            :data-reaction="choice"
            @click="act((c) => answerPress(c, article.id, choice))"
          >🎙️ {{ t(`games.manager.press.${article.key}.${choice}`) }} <span class="opacity-70">{{ effects(article.key, choice).join(' ') }}</span></button>
        </template>
      </div>
    </article>
    <button v-if="(career.press?.length ?? 0) > 3" type="button" class="mt-2 font-serif text-xs italic underline" data-press-more @click="more = !more">{{ more ? t('games.manager.paperLess') : t('games.manager.paperMore') }}</button>
  </div>
</template>
