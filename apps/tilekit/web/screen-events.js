// oxlint-disable-next-line eslint/max-params -- Rust에서 이름과 타입이 정해진 화면 데이터를 전달한다.
export function publishGameScreen(revision, id, title, text, choices, selected, cancel) {
  const detail = id === 0 ? null : {cancel, choices, id, revision, selected, text, title}
  document.dispatchEvent(new CustomEvent('tilekit-screen', {detail}))
}
