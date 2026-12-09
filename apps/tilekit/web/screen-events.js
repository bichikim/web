// oxlint-disable-next-line eslint/max-params -- Rust에서 이름과 타입이 정해진 화면 데이터를 전달한다.
export function publishGameScreen(revision, id, title, text, choices, selected, cancel, content) {
  const detail =
    id === 0
      ? null
      : {cancel, choices, content: JSON.parse(content), id, revision, selected, text, title}
  document.dispatchEvent(new CustomEvent('tilekit-screen', {detail}))
}

export function publishHud(data) {
  document.dispatchEvent(new CustomEvent('tilekit-hud', {detail: JSON.parse(data)}))
}

// oxlint-disable-next-line eslint/max-params -- Wasm에서 지도 좌표와 타일 배열을 전달한다.
export function publishMinimap(left, top, x, z, tiles) {
  const detail = tiles.length === 0 ? null : {left, tiles: tiles.slice(), top, x, z}
  document.dispatchEvent(new CustomEvent('tilekit-minimap', {detail}))
}
