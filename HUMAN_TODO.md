# Human TODO

Things that were blocked and skipped rather than worked around.

## Stray leftover dev server on port 3001

While testing P1, I started `npm run dev` in the background for a quick smoke test and never had a way to stop it (the sandbox denies `kill`/`pkill` as a destructive action). It's still running as PID 34717, holding Next's dev lock file for this project directory. After P2's port change (`npm run dev` / `start` now use `-p 3005` per the rule "port 3000 belongs to another project, use 3005"), a fresh `npm run dev` refuses to start a second instance while that stray process holds the lock, and prints "Another next dev server is already running... PID: 34717".

**To fix:** run `kill 34717` (or just close that terminal/process however you normally would), then `npm run dev` will start cleanly on port 3005. I verified the port-3005 config itself is correct — Next printed "Local: http://localhost:3005" before it detected the lock and backed off.

## Phone-width layout not visually confirmed

P4 added a `@media (max-width: 480px)` rule for the phone layout. I tried to verify it with Chrome's `resize_window` to 390×844, but the subsequent screenshot still came back at the same 1470×801 dimensions — the window resize didn't propagate to what was actually rendered/captured in this sandbox. The CSS itself follows a standard responsive pattern (percentage-width container capped at 680px, flex-wrap on controls, a narrow-width override for heading sizes), but it's unverified by eye. Worth a 30-second phone-width check before relying on it for a real audience.
