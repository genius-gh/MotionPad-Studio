# When doctor says something is behind

`mpstudio doctor --skills-version <the version these skills state>` compares, on this computer only, the tools, the skills and the project's kit. Say a warning once; if the person chooses to leave it, go on with the work.

- **The tools are older than the skills**: `skills-version` or `project-kit` says so, or doctor refuses `--skills-version` (an unknown option) or the `skillsVersion` argument. Tell the person to update the tools before you go on: doctor's `next:` line, `npm install -g motionpad-studio@latest`, or the same `npm install -g` line they installed with from a release file.
- **The skills are older**: `skills-version` says so. Tell the person how to update the plugin or the copied skills (its `next:` line), and that they start a new session afterwards.
- **The project is older**, or has no kit record (`project-kit`), or its rules block is missing or older (`project-rules`): offer `mpstudio upgrade <dir>`, below.

## Upgrading a project

`mpstudio upgrade <dir>` also refreshes the rules block, and rewrites tags from tag list version 2.

1. Run it without `--apply` and show the person the plan: what would be updated, what would be added, and every conflict with its diff.
2. Run it with `--apply` only when they agree.
3. Read the release notes (`CHANGELOG.md` in the Studio repository) for what else an older project should change.

**A conflict** is a file the person or you changed. It is never overwritten; merge the kit's change by hand only if the person wants it.

**A `held` file** is a kit file that goes with a conflict or a removed (deleted or moved) file of its group, a kit module and its tests, and is not written either. So is a kit file that calls what such a file gained (`main.js` beside your own older `menu.js`). A conflict merged by hand stays one, so its group stays held on every upgrade. To take a held group, follow the steps the plan prints under the file that holds it: copy that file to a folder outside the project, put the kit's in its place, run `--apply` again, then make the changes again in the kit's new file. Never copy the old file back: beside the rest of the kit's new group it can stop the build.
