import {createSignal} from 'solid-js'
import {useUndoHistory} from 'src/hooks/use-undo-history'
import type {PictureDiaryStroke} from 'src/features/picture-diary'

interface UseDrawingHistoryProps {
  readonly strokes: ReadonlyArray<PictureDiaryStroke>
  readonly onChange?: (strokes: ReadonlyArray<PictureDiaryStroke>) => void
}

export const useDrawingHistory = (props: UseDrawingHistoryProps) => {
  const [strokes, change] = createSignal(props.strokes)
  const history = useUndoHistory({
    limit: 200,
    onChange: change,
    valueAccessor: strokes,
  })

  return {
    begin: history.capture,
    canRedo: history.canRedo,
    canUndo: history.canUndo,
    change,
    clear: () => {
      history.capture()
      change([])
    },
    commit: () => {
      const current = strokes()
      if (current !== props.strokes) {
        props.onChange?.(current)
      }
    },
    redo: history.redo,
    reset: () => {
      change(props.strokes)
      history.reset()
    },
    strokes,
    undo: history.undo,
  }
}
