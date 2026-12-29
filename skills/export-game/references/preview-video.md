# Making a preview video

A preview video is about 10 seconds of the game being played. MotionPad Play shows it when people swipe through games, MotionPad Plaza where the game is listed. A game without one is shown with its cover, so a video is worth having and never needed.

It is a file of its own, `preview-video.mp4` next to `game.json`. It never goes into the package: `export` puts a copy beside the package (`<id>.mp4` beside `<id>.mpsg`), and the person uploads it apart from the package when they list the game on Plaza.

## A game that shows itself has one already

When `game.json` says `"attract": true` (`mpstudio skill motionpad-game attract.md`) and there is no `preview-video.mp4`, `export` records about 10 seconds of the game showing itself, with its sound, and puts them beside the package. A later export uses the same video again until the game's content changes; delete `.mpstudio/auto-video` in the project to have it recorded again as it is. When the game cannot be recorded, the export says why and goes on without a video. The person does not want it: `--no-auto-video` (MCP: `autoVideo: false`).

Look at it with the person before they upload it. What it shows is what the game shows of itself: for better seconds change those, or make a video in one of the ways below. **A `preview-video.mp4` of their own always comes first**, and the export never writes, changes or removes that file.

## Three ways to make one

- **The person plays.** Open the preview (`mpstudio preview . --open`; MCP `preview` with `open: true`). The game stands under a bar. They press "Get ready to record" once and allow Chrome to see that tab, with its sound. Then they play, and when something great has just happened they press "Keep the last 10 seconds" or the K key. They watch it at once, leave the sound out if they like, and keep it or play on and try again. Studio judges it before it is kept. This needs Google Chrome on the computer. With a phone as the mat, somebody else presses, or the moment is gone before the player is back at the computer.
- **You record it.** `mpstudio video <dir>` (MCP `video`) lets a simulated player play, or the steps of a shots file. A game that shows itself does so here as well, from its first point on, unless you name a player (`--who sharp`) or give a shots file. Say where to begin: `--from play --after 3`. While the game does not report `next` in `window.__probe()`, the player steps on any tile, which seldom shows the best of a game: report it, or write the moment as a shots file. Look at the pictures it gives you before you show them to the person.

- **You cut it from clips**, the way a trailer is made: `mpstudio video` keeps several clips of real play, and a script you write joins them, closer or slower where it helps, with a few words over them. `preview-cut.md` has all of it, with a script to begin with.

Offer the first two. A person who knows the game catches moments that no simulated player looks for; a shots file repeats the same moment after a change. Offer the cut when the video is to sell the game: when the best moments lie far apart, or the action is small on the screen.

Make it again as often as you like: each video that was there before is kept as `preview-video/earlier_video_1.mp4`, `earlier_video_2.mp4` and so on (the highest number is the last one). To go back to one, give the video that is there now a name of its own first, then move the earlier one to `preview-video.mp4`.

## Which seconds

1. **The best in the first two seconds.** Because people swipe on when nothing happens: begin in the middle of play, not before it.
2. **Play, not a menu.** Because the game's title screen, a tutorial, a countdown or a result says nothing about how it feels. Studio warns when nobody steps or nothing changes (`W_VIDEO_MENU`).
3. **A step and what it does.** Because this is a mat game: whoever watches should see that feet make this happen.
4. **What matters in the middle of the picture.** Because a phone cuts off about 9% at the top and at the bottom, and the name, the buttons and the texts stand over the lower left and the right side.
5. **An end that can go back to the beginning.** Because it plays round and round. A round that has just been lost is a poor last picture.
6. **With several players, all of them at it**, when playing together is the point of the game.

Ten seconds is a good length; 5 to 15 are allowed.

## What may be in it

- **Real play of this game for most of the time.** It may be cut, enlarged and slowed down, and titles, transitions and animations of your own may be added. Nobody may be led to believe that the game has play that it does not have: no made-up scene of play, no level, move or number that is not in it.
- **Only the sound of the game itself**, its music, a narrator and characters that speak in it included. Nothing that was recorded on top: no player, no bystander, no microphone, no voice added afterwards. No real person's face either. Studio's own recordings hold only the game's page; look out for this in a video that comes from another program.
- **Music and sound the person may publish, and that others may post as well.** Plaza asks for more here than for the package: players may put the video on other social platforms, such as Instagram or TikTok. Music the person wrote is theirs to allow; a track from a library or a music generator goes by its licence, and one that covers only the game is not enough. When it is not allowed, or they are not sure, leave the sound out (`--no-sound`, or the tick under the video in the preview): people hear it only when they turn it on.
- **No fast flashing** in a large part of the picture (`W_VIDEO_FLASHING`): it plays without being asked, and flashing can cause seizures.

## A video from another program

`mpstudio video <file.mp4>` judges any MP4 as `export` will: 5 to 15 seconds, 16:9 between 854x480 and 1280x720, H.264, at most 30 pictures a second, sound in AAC-LC or Opus or none, at most 4 MB, its index in front ("fast start"), not turned by a note in the file, as a phone writes it, and without a note of the place where it was recorded (`E_VIDEO_LOCATION`), which phones write too. Plaza refuses one that breaks these rules; each finding says how to save it again. Put a good one at `preview-video.mp4` next to `game.json`.

## At the export

- **There is one and it can be used:** it stands beside the package under the same name. Tell the person that there are two files to upload.
- **It cannot be used:** the notice says why, and the game is exported all the same, without a video: none is recorded in place of the person's own. Fix the video and copy it by hand, or export again; the package does not change.
- **There is none, and the game shows itself:** the export records one (above), and there are two files to upload.
- **There is none, and the game does not:** the export says once that one can be added. That is an offer, not a fault. Do not hold up an export for it.

On Plaza the video counts towards the space of the creator's account, and a new video for the same game takes the place of the old one, which is then no longer shown.

A changed look of the game wants a new video: compare the old one with the game before each update.
