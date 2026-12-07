import {SGame} from './components/SGame'
import {SEncyclopedia} from './components/SEncyclopedia'
import {useAppPage} from './use-app-page'
import {SExperiments} from './experiments/SExperiments'
import {Show} from 'solid-js'
import {SBriefing} from './components/SBriefing'
import {useGame} from './use-game'
export const App = () => {
  const game = useGame()
  const page = useAppPage()
  const encyclopedia = () => {
    const current = page()
    return current.kind === 'encyclopedia' ? current.location : null
  }
  const experiment = () => {
    const current = page()
    return current.kind === 'experiments' ? current.location : null
  }
  return (
    <>
      <Show when={encyclopedia()}>
        {(location) => <SEncyclopedia location={location()} state={game.state()} />}
      </Show>
      <Show when={experiment()}>{(location) => <SExperiments location={location()} />}</Show>
      <div hidden={page().kind !== 'game'}>
        <Show
          when={game.state()}
          fallback={
            <>
              <Show when={game.notice()}>
                <p class="mx-auto max-w-6xl px-6 text-sm text-amber" role="alert">
                  {game.notice()}
                </p>
              </Show>
              <SBriefing onStart={game.start} />
            </>
          }
        >
          <Show when={game.revision()} keyed>
            {(_revision) => <SGame game={game} visible={page().kind === 'game'} />}
          </Show>
        </Show>
      </div>
    </>
  )
}
