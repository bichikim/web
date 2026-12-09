import {createEffect, createSignal, createUniqueId} from 'solid-js'
import type {JSX} from '@solidjs/web'
import {useListResize} from '../use-list-resize'
export interface SEncyclopediaSplitProps {
  readonly list?: JSX.Element
  readonly children?: JSX.Element
}
export const SEncyclopediaSplit = (props: SEncyclopediaSplitProps) => {
  const [element, setElement] = createSignal<HTMLDivElement | null>(null)
  const [available, setAvailable] = createSignal(0)
  const listId = createUniqueId()
  const resize = useListResize({available})
  createEffect(element, (container) => {
    if (container === null) {
      return
    }
    setAvailable(container.clientWidth)
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        setAvailable(entry.contentRect.width)
      }
    })
    observer.observe(container)
    return () => observer.disconnect()
  })
  const handlePointerDown: JSX.EventHandler<HTMLDivElement, PointerEvent> = (event) => {
    if (event.button !== 0 || !event.isPrimary || resize.dragging()) {
      return
    }
    event.preventDefault()
    event.currentTarget.focus({preventScroll: true})
    event.currentTarget.setPointerCapture(event.pointerId)
    resize.begin(event.pointerId, event.clientX)
  }
  const handlePointerMove: JSX.EventHandler<HTMLDivElement, PointerEvent> = (event) => {
    resize.move(event.pointerId, event.clientX)
  }
  const handlePointerEnd: JSX.EventHandler<HTMLDivElement, PointerEvent> = (event) => {
    resize.end(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }
  const handleKeyDown: JSX.EventHandler<HTMLDivElement, KeyboardEvent> = (event) => {
    if (!event.altKey && !event.ctrlKey && !event.metaKey && resize.keyboard(event.key)) {
      event.preventDefault()
    }
  }
  return (
    <div
      ref={setElement}
      class={[
        [
          'grid min-h-0 flex-1 grid-rows-[minmax(0,35%)_minmax(0,1fr)]',
          'md:grid-cols-[var(--encyclopedia-list-width)_0.5rem_minmax(0,1fr)] md:grid-rows-1',
        ].join(' '),
        {'select-none': resize.dragging()},
      ]}
      style={{'--encyclopedia-list-width': `${resize.width()}px`}}
    >
      <div class="min-h-0 min-w-0" id={listId}>
        {props.list}
      </div>
      <div
        role="separator"
        tabindex={0}
        aria-label="목록 너비 조절"
        aria-controls={listId}
        aria-orientation="vertical"
        aria-valuemin={resize.minimum}
        aria-valuemax={resize.maximum()}
        aria-valuenow={resize.width()}
        aria-valuetext={`${resize.width()}픽셀`}
        class={[
          [
            'group hidden touch-none cursor-col-resize justify-center outline-none',
            'hover:bg-line focus-visible:bg-line md:flex',
          ].join(' '),
          {'bg-line': resize.dragging()},
        ]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onKeyDown={handleKeyDown}
        onDblClick={resize.reset}
      >
        <span
          aria-hidden="true"
          class="w-px bg-line group-hover:bg-signal group-focus-visible:bg-signal"
        />
      </div>
      <div class="flex min-h-0 min-w-0 flex-col">{props.children}</div>
    </div>
  )
}
