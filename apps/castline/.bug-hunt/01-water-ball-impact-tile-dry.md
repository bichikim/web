# Water Ball leaves the impact tile dry (plan.md vs implementation)

## Spec

[plan.md — 물 · 워터볼](../docs/plan.md) says the spell deals damage and leaves water for 2 turns on **the hit tile and its orthogonal neighbors** in the same zone.

[magic.json `water-ball`](../docs/magic.json) only applies `impactAdjacentGrounds` (no effect on the impact cell itself). The duel engine follows JSON in [`landProjectile`](../preview/duel/combat.ts) by pushing water only to `nearby(position)`.

## Harm

When Water Ball hits the enemy wizard at **center**, the center stays dry while only the four surrounding tiles get `water`. Plays that expect the primary target’s tile to be wet (e.g. follow-up [연쇄 번개](../docs/plan.md) setups described in validation item 12) do not work as plan text describes. Existing unit coverage explicitly expects a dry center ([`resolve-phase.spec.ts`](../preview/duel/__tests__/resolve-phase.spec.ts) “leave the Water Ball impact tile dry”).

## Test idea

Add a duel test aligned with **plan.md** (may conflict with current JSON-first test):

1. `step(createDuel(), cast('water-ball', 'enemy'))` through react so the bolt hits opponent **center**.
2. Assert `duel.terrain.opponent.center` is `{ status: 'water', duration: 2 }` and each orthogonal neighbor in that zone also has water.
3. Optional: place a summon on wet center and assert a later `chain-lightning` completion can arc from that tile per `positionPriority` rules.

If the product decision is JSON-first, treat this as a **plan.md** documentation bug instead and close.