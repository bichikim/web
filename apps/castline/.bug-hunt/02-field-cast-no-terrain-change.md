# Field spells can spend mana with no terrain change (unlisted ground pairs)

## Spec

[plan.md — 지형 반응](../docs/plan.md): combinations not listed in `groundReactions` **keep the existing tile state**.

[`dark-veil`](../docs/magic.json) is a paid field spell (`manaCost: 2`) that should place `dark-smoke` on a chosen tile.

There is **no** `lava` + `dark` (or `lava` + `dark-smoke`) entry in `groundReactions`.

## Implementation

In [`applyGround` / `resolveFields`](../preview/duel/ground.ts), when a tile already has terrain and an incoming overlay does not match any reaction, the resolver **returns the old terrain and drops the pending incoming effect** (no rejection at prepare time).

## Harm

Example: opponent **front** tile has `lava` (2 turns). Caster pays 2 mana for `cast('dark-veil', 'enemy', 'front')`. After resolution, the tile is still `{ status: 'lava', duration: 2 }` with **no smoke**, and mana is gone. The cast succeeds with no visible board change—easy to misread as a silent failure in live play.

(Reproduced at SHA 446af1d: initial `duel.terrain.opponent.front = { duration: 2, status: 'lava' }`, then `resolvePhase(duel, cast('dark-veil', 'enemy', 'front'), null)` → `wizard.mana.mana === 6`, terrain unchanged.)

## Test idea

Vitest in `preview/duel/__tests__/`:

```ts
it('should reject or refund dark-veil when lava leaves no reaction', () => {
  const duel = createDuel()
  duel.terrain.opponent.front = { duration: 2, status: 'lava' }
  const result = resolvePhase(duel, cast('dark-veil', 'enemy', 'front'), null)
  // Product choice — either:
  // expect(result.ok).toBe(false) // prepare-time validation
  // or expect(result.duel.fighters.wizard.mana.mana).toBe(8) // refund on no-op
  expect(result.ok).toBe(true)
  if (result.ok) {
    expect(result.duel.terrain.opponent.front).toEqual({ duration: 2, status: 'lava' })
  }
})
```

Decide desired behavior (reject cast vs. allow but refund vs. document as intentional) against plan.md item 281.