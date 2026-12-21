import { mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { PRESS_DELAY, PRESS_LINGER, vTooltip } from '@/directives/tooltip'

const Host = defineComponent({
  directives: { tooltip: vTooltip },
  props: { text: { type: String, default: undefined } },
  template: '<button type="button" v-tooltip="text">Icon</button>',
})

function bubble() {
  return document.querySelector<HTMLElement>('[role="tooltip"]')
}

describe('v-tooltip', () => {
  afterEach(() => vi.useRealTimers())

  it('shows its own bubble after a short pause on hover and hides it on leaving', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { props: { text: 'Open the work' }, attachTo: document.body })
    await wrapper.trigger('mouseenter')
    expect(bubble()).toBeNull()
    vi.advanceTimersByTime(300)
    expect(bubble()?.textContent).toBe('Open the work')
    expect(wrapper.attributes('aria-describedby')).toBe(bubble()?.id)
    expect(wrapper.attributes('title')).toBeUndefined()

    await wrapper.setProps({ text: 'Changed' })
    expect(bubble()?.textContent).toBe('Changed')
    await wrapper.trigger('mouseleave')
    expect(bubble()).toBeNull()
    expect(wrapper.attributes('aria-describedby')).toBeUndefined()
    wrapper.unmount()
  })

  it('shows at once on keyboard focus, closes on Escape and stays away without text', async () => {
    const wrapper = mount(Host, { props: { text: 'Settings' }, attachTo: document.body })
    await wrapper.trigger('focusin')
    expect(bubble()?.textContent).toBe('Settings')
    await wrapper.trigger('keydown', { key: 'Escape' })
    expect(bubble()).toBeNull()

    await wrapper.setProps({ text: undefined })
    await wrapper.trigger('focusin')
    expect(bubble()).toBeNull()
    wrapper.unmount()
    expect(document.querySelectorAll('[role="tooltip"]')).toHaveLength(0)
  })

  it('removes its bubble when the element goes', async () => {
    const shown = ref(true)
    const Parent = defineComponent({
      components: { Host },
      setup: () => ({ shown }),
      template: '<Host v-if="shown" text="Gone soon" />',
    })
    const wrapper = mount(Parent, { attachTo: document.body })
    await wrapper.get('button').trigger('focusin')
    expect(bubble()).not.toBeNull()
    shown.value = false
    await wrapper.vm.$nextTick()
    expect(bubble()).toBeNull()
    wrapper.unmount()
  })

  it('shows on a long press on a touch screen, swallows the tap it ends in, and stays a while after', async () => {
    vi.useFakeTimers()
    const clicked = vi.fn()
    const Pressed = defineComponent({
      directives: { tooltip: vTooltip },
      setup: () => ({ clicked }),
      template: '<button type="button" v-tooltip="\'Hands left\'" @click="clicked">✋</button>',
    })
    const wrapper = mount(Pressed, { attachTo: document.body })
    const touch = (type: string, x = 10) => wrapper.element.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', clientX: x, clientY: 10, bubbles: true }))

    // A short tap is a tap: no tooltip, the click goes through.
    touch('pointerdown')
    vi.advanceTimersByTime(100)
    touch('pointerup')
    await wrapper.trigger('focusin')
    await wrapper.trigger('click')
    expect(bubble()).toBeNull()
    expect(clicked).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(10)

    // Held, it shows; the tap it ends in does nothing; it goes a while after the finger lifts.
    touch('pointerdown')
    vi.advanceTimersByTime(PRESS_DELAY + 10)
    expect(bubble()?.textContent).toBe('Hands left')
    touch('pointerup')
    await wrapper.trigger('click')
    expect(clicked).toHaveBeenCalledTimes(1)
    expect(bubble()).not.toBeNull()
    vi.advanceTimersByTime(PRESS_LINGER + 10)
    expect(bubble()).toBeNull()

    // A touch that moves is a scroll, no long press.
    touch('pointerdown')
    touch('pointermove', 40)
    vi.advanceTimersByTime(PRESS_DELAY + 10)
    expect(bubble()).toBeNull()
    wrapper.unmount()
  })
})

