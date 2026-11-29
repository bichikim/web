/**
 * @param {object} options 개발 화면의 입력 연결.
 * @param {() => void} options.cancel 취소 버튼이나 Escape가 게임에 보낼 동작.
 * @param {(revision: number, index: number) => void} options.choose 표시 중인 화면 버전과 1부터 시작하는 선택 번호를 받는 콜백.
 * @param {HTMLDialogElement} options.scriptDialog 코드 보기 모달이 열려 있는 동안 게임 화면 표시를 늦춘다.
 * @returns {() => void} 이벤트 연결을 해제하고 게임 모달을 닫는 함수.
 */
export function bindGameScreen({scriptDialog, choose, cancel}) {
  const dialog = document.getElementById('game-screen')
  const title = document.getElementById('game-screen-title')
  const text = document.getElementById('game-screen-text')
  const choices = document.getElementById('game-screen-choices')
  const cancelButton = document.getElementById('game-screen-cancel')
  const template = document.getElementById('game-screen-choice')
  const listeners = new AbortController()
  const options = {signal: listeners.signal}
  let view = null
  let shown = null

  const sync = () => {
    if (view === null || scriptDialog.open) {
      dialog.close()
      shown = null
      return
    }
    title.textContent = view.title
    if (text.textContent !== view.text) {
      text.textContent = view.text
    }
    text.hidden = view.text === ''
    cancelButton.textContent = view.cancel ?? ''
    cancelButton.hidden = view.cancel === undefined

    const newScreen = shown?.id !== view.id
    const newChoices =
      newScreen ||
      shown.choices.length !== view.choices.length ||
      view.choices.some((label, index) => label !== shown.choices[index])
    if (newChoices) {
      choices.replaceChildren(
        ...view.choices.map((label, index) => {
          const button = template.content.firstElementChild.cloneNode(true)
          button.textContent = label
          button.addEventListener('click', () => choose(view.revision, index + 1))
          return button
        }),
      )
    }
    if (!dialog.open) {
      dialog.showModal()
    }
    if (newChoices || shown.selected !== view.selected) {
      const selected = choices.children.item(view.selected - 1)
      const target = selected ?? (cancelButton.hidden ? title : cancelButton)
      target.focus({preventScroll: true})
    }
    shown = view
  }

  document.addEventListener(
    'tilekit-screen',
    (event) => {
      view = event.detail
      sync()
    },
    options,
  )
  scriptDialog.addEventListener('close', sync, options)
  dialog.addEventListener(
    'cancel',
    (event) => {
      event.preventDefault()
      cancel()
    },
    options,
  )
  cancelButton.addEventListener('click', cancel, options)
  return () => {
    listeners.abort()
    dialog.close()
  }
}
