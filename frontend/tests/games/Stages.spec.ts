import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { i18n } from '@/i18n'
import EditorBar from '@/games/EditorBar.vue'
import HighScoresPanel from '@/games/HighScoresPanel.vue'
import StagesPanel from '@/games/StagesPanel.vue'
import { SAVE_STAGE } from '@/games/registry'

const apiFetch = vi.hoisted(() => vi.fn())
const isStaff = vi.hoisted(() => ({ __v_isRef: true, value: false }))
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ apiFetch, isStaff }) }))

const stage = (changes: object = {}) => ({
  id: 's1', game: 'jam', code: 'XABCDEFGHJKMNPQR', title: 'Gridlock', author: 'bob', mine: false, curated: true, up: 2, down: 1, vote: null, createdAt: '2026-12-10T10:00:00Z', ...changes,
})
const page = (items: object[]) => ({ items, page: 1, size: 20, totalElements: items.length, totalPages: 1 })

describe('Stages', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    apiFetch.mockReset()
    isStaff.value = false
  })

  it('lists the curated stages first, plays one, and takes a thumb, a second tap taking it back', async () => {
    apiFetch.mockResolvedValueOnce(page([stage()]))
    const wrapper = mount(StagesPanel, { props: { game: 'jam' }, global: { plugins: [i18n] } })
    await flushPromises()
    expect(apiFetch).toHaveBeenCalledWith('/api/games/jam/stages?list=CURATED&page=1&size=20')
    expect(wrapper.get('[data-stage]').text()).toContain('★ Gridlock')

    await wrapper.get('[data-play-stage]').trigger('click')
    expect(wrapper.emitted('play')).toEqual([['XABCDEFGHJKMNPQR']])

    apiFetch.mockResolvedValueOnce(stage({ up: 3, vote: 'UP' }))
    await wrapper.get('[data-vote="UP"]').trigger('click')
    await flushPromises()
    expect(JSON.parse(apiFetch.mock.calls[1]![1].body)).toEqual({ vote: 'UP' })
    expect(wrapper.get('[data-vote="UP"]').attributes('aria-pressed')).toBe('true')
    apiFetch.mockResolvedValueOnce(stage())
    await wrapper.get('[data-vote="UP"]').trigger('click')
    expect(JSON.parse(apiFetch.mock.calls[2]![1].body)).toEqual({ vote: null })
  })

  it('reports a stage with a note; ones own cannot be rated or reported, only removed', async () => {
    apiFetch.mockResolvedValueOnce(page([stage(), stage({ id: 's2', code: 'XBBBBBBBBBBBBBBB', mine: true })]))
    const wrapper = mount(StagesPanel, { props: { game: 'jam' }, global: { plugins: [i18n] } })
    await flushPromises()
    const [theirs, mine] = wrapper.findAll('[data-stage]')
    expect(mine!.get('[data-vote="UP"]').attributes('disabled')).toBeDefined()
    expect(mine!.find('[data-report]').exists()).toBe(false)
    expect(mine!.find('[data-remove-stage]').exists()).toBe(true)
    expect(theirs!.find('[data-remove-stage]').exists()).toBe(false)

    await theirs!.get('[data-report]').trigger('click')
    await wrapper.get('[data-report-form] textarea').setValue('A rude title')
    apiFetch.mockResolvedValueOnce(undefined)
    await wrapper.get('[data-report-form]').trigger('submit')
    await flushPromises()
    expect(apiFetch).toHaveBeenLastCalledWith('/api/games/stages/s1/reports', expect.objectContaining({ method: 'POST', body: JSON.stringify({ note: 'A rude title' }) }))
    expect(wrapper.find('[data-reported]').exists()).toBe(true)
  })

  it('lets the team curate', async () => {
    isStaff.value = true
    apiFetch.mockResolvedValueOnce(page([stage({ curated: false })]))
    const wrapper = mount(StagesPanel, { props: { game: 'jam' }, global: { plugins: [i18n] } })
    await flushPromises()
    apiFetch.mockResolvedValueOnce(stage({ curated: true }))
    await wrapper.get('[data-curate]').trigger('click')
    await flushPromises()
    expect(apiFetch).toHaveBeenLastCalledWith('/api/admin/stages/s1/curated', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ curated: true }) }))
  })

  it('shows the best of everyone, and ones own place below when it is not among them', async () => {
    apiFetch.mockResolvedValueOnce({ game: 'breaker', level: 'hard', top: [{ rank: 1, username: 'ann', score: 900, at: '', mine: false }], mine: { rank: 14, username: 'me', score: 120, at: '', mine: true } })
    const wrapper = mount(HighScoresPanel, { props: { game: 'breaker', level: 'hard' }, global: { plugins: [i18n] } })
    await flushPromises()
    expect(apiFetch).toHaveBeenCalledWith('/api/games/breaker/high-scores?level=hard&limit=10')
    expect(wrapper.get('[data-rank="1"]').text()).toContain('ann')
    expect(wrapper.get('[data-my-rank]').text()).toBe('Your best: 120, place 14')
  })

  it('shows a tab for each variant, opened on the one whose switch is on, the plain one asked without a name', async () => {
    localStorage.setItem('playlog.bumble.settings', JSON.stringify({ items: true }))
    const table = (score: number) => ({ game: 'bumble', level: 'easy', top: [{ rank: 1, username: 'ann', score, at: '', mine: false }], mine: null })
    apiFetch.mockResolvedValueOnce(table(90)).mockResolvedValueOnce(table(40))
    const wrapper = mount(HighScoresPanel, { props: { game: 'bumble', level: 'easy', variants: ['plain', 'items'] }, global: { plugins: [i18n] } })
    await flushPromises()
    expect(apiFetch).toHaveBeenLastCalledWith('/api/games/bumble/high-scores?level=easy&limit=10&variant=items')
    expect(wrapper.get('[data-variant="items"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.get('[data-rank="1"]').text()).toContain('90')
    await wrapper.get('[data-variant="plain"]').trigger('click')
    await flushPromises()
    expect(apiFetch).toHaveBeenLastCalledWith('/api/games/bumble/high-scores?level=easy&limit=10')
    expect(wrapper.get('[data-variant="plain"]').text()).toBe('Plain')
    expect(wrapper.get('[data-rank="1"]').text()).toContain('40')
    localStorage.removeItem('playlog.bumble.settings')
  })

  it('saves a board from the editor under a title, while signed in', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const signedIn = ref(false)
    const wrapper = mount(EditorBar, { props: { code: 'XABCDEFGHJKMNPQR', verdict: 'ok', playable: true }, global: { plugins: [i18n], provide: { [SAVE_STAGE as symbol]: { signedIn, save } } } })
    expect(wrapper.find('[data-save-stage]').exists()).toBe(false)
    signedIn.value = true
    await wrapper.vm.$nextTick()
    await wrapper.get('[data-save-stage]').trigger('click')
    await wrapper.get('[data-stage-title]').setValue('  Rush hour ')
    await wrapper.get('[data-stage-title-form]').trigger('submit')
    await flushPromises()
    expect(save).toHaveBeenCalledWith('XABCDEFGHJKMNPQR', 'Rush hour')
    expect(wrapper.get('[data-stage-saved]').text()).toContain('Saved')
  })
})
