# Review rules

What a reviewer checks in a diff of this repository, beyond the tests. Each rule: the trigger
you can see in the diff, what to check, and the mistake it comes from.

1. **A recursive delete of a path taken from `game.json`** (`rm`, `rmSync`, `rm -rf` in code or a skill).
   Run the delete with that path set to `.git`, `node_modules`, `docs` and a folder the author made
   that no config names. The rule is "only a folder the tool itself stamped", never a list of names.
   Incident: a build output folder pointed at a folder of the author's own files, and a build
   emptied it; a list of "known source folders" kept missing the next one.
2. **A new function that confines a path to a folder.** Attack it: other letter case, a trailing
   `/.`, a link as the last part and as a parent, a link to another folder of the same project,
   a path created after the check. Incident: a check that compared names let a link and a
   different spelling through.
3. **A value with a limit that two sides use** (game id, sample rate, window or bin sizes). Search
   the other side for the same constant. One exported constant; one test at the limit and one just
   over it, through every entry (command line, tool server, export). Incident: the writer
   accepted ids the reader refused.
4. **Audio, test tones or signal constants in this public repository.** Only three audio numbers may
   be written with a unit: the game-sound ceiling, the level limit and the 48 kHz sample rate.
   Grep the diff for `Hz\s*[:=]\s*\d{3,5}`, `\d{3,5}\s*[Hh]z`, `(lo|hi|cutoff|freq)\w*\s*[:=]\s*\d`
   and bin or window constants; test bands are factors of the ceiling and of Nyquist. The
   checker's own pattern only sees digits written right before "Hz", so passing it proves little.
5. **A change to `src/core/audio-measure.js` or its parameters.** The owner confirms the numbers
   before merge.
6. **A change to `tools/` (the public-content checker, its allow and deny lists).** Needs the
   owner's yes; the diff stat for those files must otherwise be empty.
7. **A script that finds code through `PATH` or an environment variable.** Say who controls the
   environment; prefer an explicit argument. State in the README whether the project is trusted input.
8. **A process started on project content** (`execFile`, `spawn`, a script hook). The README says
   whether the project is trusted input; flags that stop install scripts are present.
9. **A new tool for the tool server, or a change to its start-up** (`plugin/.mcp.json`). A tool that
   writes outside the project, signs, or listens must hand a step that needs a person to the person
   (a page, `waiting-for-person`) and must never carry a passphrase. Test with the
   host's real working directory, not only with an absolute `--root`.
10. **A listener on the network** (pair, sensor, preview). Check: a limit on connections, idle
    sockets closed, an end after a few wrong codes, one use of the code, an expiry; a test for each.
11. **Example data files** (fonts, sounds, pictures, models). List size and licence file for each;
    refuse lossy or unlicensed files; compare each sound's rate and import mode with the audio rule.
12. **A claim in a skill or README of the form "proved" or "passes N times".** Rerun the command at
    HEAD once and report "not reproduced" for any half that fails. A sentence that tells the agent
    to relax a limit, skip a gate or edit a gate is a finding.
13. **A test bound that was loosened.** Old and new value in the commit message. Grep the history
    for the changed literal; a bound that the game passes by a wide margin tests nothing, so
    compare it with the value the game gives today.
14. **`package.json`: `private` removed.** `files` must be an allowlist and the packed size is read.
15. **Public text and code comments.** No private project names, local paths, machine names,
    network addresses or e-mail; a comment states a reason, not history.
16. **A new protection, or a fix for a security finding.** Before it is written, answer three
   questions in the change description: who it defends against; whether that party has another
   route that is just as easy; what concrete harm follows without it (lost data, a statement in
   the docs that is not true, a feature that breaks). Studio runs on the person's own computer:
   other web sites in the browser, other devices on the local network and files from outside are
   boundaries; a program running as the same user (an agent, the project's own content, a package
   run by the build) is not, because it can already read and write the person's files. A change
   that only slows that party down is not merged. Incident: a retry limit and a one-time page
   address were built against an agent that could read the key file directly.
