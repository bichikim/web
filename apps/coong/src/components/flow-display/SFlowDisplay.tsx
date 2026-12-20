import {
  ComponentProps,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  Show,
  splitProps,
} from 'solid-js'
import {cva} from 'class-variance-authority'
import {getWindow, HUNDRED} from '@winter-love/utils'
import {useEvent, useStyles} from '@winter-love/solid-use'
import {useResizeObserver} from './resize-observer'

export interface SFlowDisplayProps extends ComponentProps<'span'> {
  move?: boolean
  speed?: number
}

const rootStyle = cva('relative block', {
  variants: {
    move: {
      true: 'animate-slide-text',
    },
  },
})

export const SFlowDisplay = (props: SFlowDisplayProps) => {
  const [element, setElement] = createSignal<HTMLSpanElement | null>(null)
  const [textElement, setTextElement] = createSignal<HTMLSpanElement | null>(null)
  const [dimensions, setDimensions] = createSignal({parentWidth: 0, textWidth: 0})
  const [innerProps, restProps] = splitProps(props, ['move', 'class', 'speed', 'style'])

  const isMove = createMemo(() => {
    const {parentWidth, textWidth} = dimensions()

    return Boolean(innerProps.move && parentWidth < textWidth)
  })

  const duration = createMemo(() => {
    const _move = isMove()

    if (_move) {
      const _width = dimensions().textWidth

      return (_width / HUNDRED) * (innerProps.speed ?? 1)
    }

    return 0
  })

  const measureDimensions = () => {
    setDimensions({
      parentWidth: element()?.parentElement?.clientWidth ?? 0,
      textWidth: textElement()?.getBoundingClientRect().width ?? 0,
    })
  }
  createEffect(() => {
    const _move = innerProps.move

    if (_move) {
      measureDimensions()
      const text = textElement()

      if (text) {
        // Observe the rendered subtree so nested reactive children are measured after DOM updates.
        const observer = new MutationObserver(measureDimensions)
        observer.observe(text, {characterData: true, childList: true, subtree: true})
        onCleanup(() => observer.disconnect())
      }
    }
  })

  useResizeObserver(
    () => (innerProps.move ? (element()?.parentElement ?? null) : null),
    measureDimensions,
  )
  useResizeObserver(() => (innerProps.move ? textElement() : null), measureDimensions)

  const globalTarget = createMemo(() => {
    if (innerProps.move) {
      return getWindow()
    }

    return null
  })

  useEvent(() => globalTarget(), 'resize', measureDimensions)

  const style = useStyles(() => [
    {
      'animation-duration': `${duration()}s`,
    },
    innerProps.style,
  ])

  return (
    <span
      {...restProps}
      ref={setElement}
      class={rootStyle({class: innerProps.class, move: isMove()})}
      style={style()}
    >
      <span ref={setTextElement}>{props.children}</span>
      <Show when={isMove()}>
        <span>{props.children}</span>
      </Show>
    </span>
  )
}
