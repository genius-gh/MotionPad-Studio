# Readability from a distance

Big screen, mixed ability, accessibility. The look of the whole game: `mpstudio skill game-look`.

One line per technique: when to add it, cost to add, link. Costs are rough: low is an hour, medium is an afternoon, high needs art or design time. Open a technique file only when you decide to add it.

- [accessibility-switches](techniques/accessibility-switches.md): shake, flash, motion, palette, a slower and a quiet way to play, no sound-only info. Cost: medium.
- [flicker-stability](techniques/flicker-stability.md): no flashing above three per second; snap pixel art. Cost: low.
- [legibility-safe-area](techniques/legibility-safe-area.md): big contrast text, inset margin, one focal point; a usual default. Cost: low.
- [silhouette-colours](techniques/silhouette-colours.md): shape plus colour for each player so greyscale still works. Cost: low.
- [telegraphing](techniques/telegraphing.md): warnings several times longer than thumb games, tied to distance. Cost: medium.

Described here only (no separate file):

- Hick's law (term 84, ADAPT): Three or four options at once are comfortable for a mixed group; put more on pages or in groups. Cost: low.
- Focus states / controller nav (term 92, ADAPT): Menus driven by cells need a clear highlighted choice and a safe confirm; add to menu screens. Cost: low.
- Capsule shadows (term 200, ADAPT): Concept only: a dark blob under characters shows ground contact cheaply. Cost: low.
- Texel density (term 222, ADAPT): Keep art at one consistent pixel scale so mixed sharpness does not distract on a big screen. Cost: low.
- Colour grading / LUT (term 247, ADAPT): One palette pass keeps contrast strong on varied TVs; add as a late polish step. Cost: low.
- MSAA / FXAA / SMAA (term 262, ADAPT): Turn on cheap edge smoothing; check the cost on phone. Cost: low.
- Mip mapping (term 268, ADAPT): Prevents shimmer on scaled textures; turn off or tune for crisp pixel art. Cost: low.
