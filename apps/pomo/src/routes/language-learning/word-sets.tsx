import {Title} from '@solidjs/meta'
import {createResource, ErrorBoundary, Show, Suspense} from 'solid-js'

import {
  appendLanguageLearningWords,
  loadLanguageLearningWordSets,
  localizeLanguageLearningWordSet,
} from 'src/features/language-learning'
import * as m from '@paraglide/message'
import {getAppLocale} from 'src/features/locale'
import {LanguageLearningWordSets} from '../../components/language-learning/WordSets'

export default function LanguageLearningWordSetsPage() {
  const [wordSets] = createResource(loadLanguageLearningWordSets)
  const handleAddSet = (setId: string) => {
    const availableSets = wordSets()
    const set = availableSets?.find((availableSet) => availableSet.id === setId)

    if (set === undefined) {
      throw new Error(`Language learning word set not found: ${setId}`)
    }

    return appendLanguageLearningWords(set.language, set.words)
  }

  return (
    <>
      <Title>{`Pomofi — ${m.learning_word_sets_title()}`}</Title>
      <ErrorBoundary fallback={<p role="alert">{m.learning_word_sets_load_failed()}</p>}>
        <Suspense fallback={<p role="status">{m.learning_word_sets_loading()}</p>}>
          <Show keyed when={wordSets()}>
            {(sets) => (
              <LanguageLearningWordSets
                onAddSet={handleAddSet}
                sets={sets.map((wordSet) =>
                  localizeLanguageLearningWordSet(wordSet, getAppLocale()),
                )}
              />
            )}
          </Show>
        </Suspense>
      </ErrorBoundary>
    </>
  )
}
