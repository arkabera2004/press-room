# Decisions

Sensible-default calls made autonomously, with reasoning, so they can be explained or revisited.

## P0

- Amended the existing commit (it was HEAD, nothing built on top of it yet) rather than adding a new "fix" commit, since the goal was to remove the name from history, not just from the working tree. Force-pushed with `--force-with-lease` as explicitly approved, once.
