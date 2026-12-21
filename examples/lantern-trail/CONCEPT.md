# Concept: Lantern Trail

Title: Lantern Trail (zh-Hant: 燈火小徑, zh-Hans: 灯火小径, ja: ともしびのこみち)
One sentence: two people each steer a small hero with four tiles under their feet, fight gentle monsters side by side through three short stages and a boss, and carry the light home.
Players: 1 to 2. Layout: `cross2` (each player's four tiles are laid out as a plus: front, back, left, right). One player: the second hero is a helper that follows and fights. Cell 5 is never used.
Type: a scene controlled by cells (a real side-scrolling world; the mat is only the controller).
Tile mapping (the same for both players, by position name; shown on screen all the time as a plus, in each player's panel and on the title screen):
- left: walk left. right: walk right. front: jump. back: attack.
Core loop: walk, fight what appears, collect stars, reach the lantern; in pairs, strike the same foe together.
Round: about 4 to 6 minutes for the whole trip (three stages of 60 to 100 seconds, the boss inside the third); a session is one trip; the captain picks "Play again" or "Back to title" at the end.
Timed or free: free movement with telegraphed enemy attacks; nothing needs a precise step.
Hazards: five kinds of enemy and the boss, each with a wind-up of at least a second; shallow gaps cost a few points, not health.
Win, lose, score: every run ends; there is no fail-out. Score counts stars, foes, team strikes, speed, staying together and not falling; four lantern ranks.
First ten seconds: the hero stands in front of a walking prompt that disappears the moment the player walks, then a jump prompt before the first stream, then an attack prompt when the first foe appears.
Viewing: TV or tablet at 2 to 4 metres; large figures, hearts and score in a top band, never anything important at the screen edges.
Rest points: gentle walking stretches between fights, hearts after each arena, a short celebration after each stage.
Sound: music and effects add feel; every warning is also visual.
Stack: webgl-2d (plain WebGL 2 sprite batcher, no framework).
Out of scope: more than two players, online play, accounts, saving.
