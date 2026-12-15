# Performance on phones

Frame budget on a mid-range phone, possibly mirrored to a TV.

One line per technique: when to add it, cost to add, link. Costs are rough: low is an hour, medium is an afternoon, high needs art or design time. Open a technique file only when you decide to add it.

- [avoid-hitches](techniques/avoid-hitches.md): warm up shaders, pool objects, slice big jobs. Cost: medium.
- [batching-overdraw](techniques/batching-overdraw.md): atlas and instancing, no stacked full-screen translucent layers. Cost: medium.
- [frame-budget](techniques/frame-budget.md): pick 30 or 60, watch the slowest 1 percent, measure on the phone. Cost: low.
- [render-scale](techniques/render-scale.md): cap canvas pixels and lower the scale when frames slip. Cost: medium.

Described here only (no separate file):

- Prefetching (term 77, ADAPT): Load next round assets during play; add to multi-level games on weak phones. Cost: medium.
- Loading masking (term 78, ADAPT): Hide loads behind transitions or a fun intro; add to multi-scene games. Cost: medium.
- Culling (term 148, ADAPT): Skip drawing off-screen things in scrollers. Cost: medium.
- Asset compression (term 151, ADAPT): Download size and texture memory matter for web and weak phones. Cost: medium.
- Linear colour space (term 166, ADAPT): In three.js keep colour management consistent so tints match on TV; set once. Cost: low.
