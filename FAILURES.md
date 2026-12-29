# Failures

Real problems hit while building this, their cause, and the fix. Not a changelog — only things that actually broke.

## `git` operated on the wrong repository

**What broke:** `git status` inside `press-room/` listed hundreds of unrelated files from across the whole home directory (other projects, screenshots, dotfiles), with a GitHub remote pointing at an unrelated personal repo.

**Cause:** `/Users/arkabera` itself is a git repository (root-level `.git`, origin set to an unrelated personal repo), and `press-room` had no `.git` of its own, so git walked up and used the home-dir repo.

**Fix:** `git rev-parse --show-toplevel` before trusting any git command in a new project directory. Ran `git init` inside `press-room/` to scope a fresh repo to just this folder, then created and pushed to a dedicated GitHub repo (`arkabera2004/press-room`) instead of reusing the home-level one.

## TypeScript build failure on `AudioBuffer.copyToChannel`

**What broke:** `npm run build` failed type-checking with `Float32Array<ArrayBufferLike>' is not assignable to parameter of type 'Float32Array<ArrayBuffer>`.

**Cause:** The decoded PCM16→Float32 conversion built the `Float32Array` from an `Int16Array` view over a `Uint8Array`'s `.buffer`, which TypeScript's current DOM lib types as the more general `ArrayBufferLike` rather than the concrete `ArrayBuffer` that `AudioBuffer.copyToChannel` requires.

**Fix:** Allocate the intermediate `Uint8Array` from an explicit `new ArrayBuffer(...)` so the buffer type stays concrete through the `Int16Array`/`Float32Array` views (`lib/live-session.ts`, `base64ToFloat32`).

## `npm run dev` silently used a different port

**What broke:** Curling `localhost:3000` after starting the dev server returned an unrelated app's page ("Sanchay"), not this project.

**Cause:** Port 3000 was already held by another local project's dev server; Next.js printed a warning and fell back to port 3001, which was easy to miss in the log.

**Fix:** Checked `lsof -i :3000` and the dev server's own log line ("Port 3000 is in use... using available port 3001 instead") before testing, and pointed curl at 3001.
