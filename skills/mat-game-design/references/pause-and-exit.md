# Pause, resume, ready, exit

- `MotionPad.ready()`: call once, when the first screen is drawn and the game can accept steps. Without it the host keeps showing its loading screen and `check` fails. Calling it again does nothing.
- `pause` event: the host pauses the game (a phone call, a menu). Before it, you receive an `up` for every held cell. Freeze the game clock, stop timers and music scheduling, show nothing that punishes the gap.
- `resume` event: the host resumed the game. Continue from the frozen state. Cells held during the pause are not reported as held; the runtime's own held state is the truth (`MotionPad.isHeld`). Give the player a short, gentle moment before hazards resume.
- Use `MotionPad.now()` for event timing and the game clock; subtract paused time yourself when a clock must exclude pauses.
- `MotionPad.exit()`: ask the host to leave the game. Offer an exit that cannot be hit by accident, for example a long hold on a corner cell shown on screen with a progress ring, or a menu choice. Never end the session on a single step.
- `MotionPad.setRoute("menu")` tells the runtime the game is in a menu; repeated downs on a cell within a short interval are then merged to protect menus from foot chatter. Call `setRoute("game")` when play starts.
- `status` events report the sensor state (`needsPermission`, `noPermission`, `off`, `listening`, `muted`). Show a calm hint when it is not `listening`, but never block on it: on a computer with the keyboard, it may never say `listening`.
- Who may operate a menu, and how a menu is stepped, is in `menus.md`; the exit hold above is its "leave" rule.
