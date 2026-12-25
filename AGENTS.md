# Compute

Agents work on this repo in parallel, on one machine with little spare RAM. A video render with
several workers has already been killed for lack of memory. Keep local work light:

- **Test what you changed.** `npm run build`, then `node scripts/e2e.mjs <part of a file name>` runs only the
  matching scenarios in `scripts/e2e/`. The full suite runs in CI on every pull request; leave it to CI unless
  you are changing the harness itself.
- **One heavy job at a time.** Heavy means the full e2e suite, `render-capture.mjs`, `render-bench.mjs` and any
  video render. Start it with `flock "${XDG_RUNTIME_DIR:-/tmp}/heavy-job.lock" <command>`, which waits for its
  turn; all projects on the machine share this lock. Lighter work runs outside it, so also check `free -m` and
  `uptime` first and hold off below 4 GB available or with a load above the core count.
- **Give parallel renders a worker limit**, one browser page plus encoder being about 1 GB, and write the
  pieces so that an interrupted render resumes instead of starting over.
- **Wait by notification.** Start long jobs in the background and let their exit wake you; read the log once then.
- **Big files go to `out/`** (git-ignored, on disk). `/tmp` is often a RAM disk, so frames and videos there use
  up memory. Delete your own when done.
