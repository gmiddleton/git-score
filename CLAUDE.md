# CLAUDE.md: git-score

A command-line tool that turns git history into an animated film with music. See
[README.md](README.md) for what it does and how it is laid out.

## Commits: always as Graham

- **Every commit is authored and committed as Graham Middleton**
  (`5668523+gmiddleton@users.noreply.github.com`), never as Claude. Before the first commit
  in a session, check `git config user.name` and `user.email`, and set them if they are
  missing or name Claude.
- **No Claude lines in commit messages or pull requests**: no `Co-Authored-By: Claude`, no
  `Claude-Session:`. `attribution` in [.claude/settings.json](.claude/settings.json) keeps
  Claude Code from adding them, and a hook there refuses a commit that names Claude.
- Dependabot's own commits stay Dependabot's. Merging its pull requests is fine.
- Work on a branch and push freely; ask before merging into `master`, opening a pull
  request, or rewriting published history.

## Content

- **Nothing about any real company, customer or project.** Examples, tests, the demo and
  its config use the made-up shop Acme (`acme.example`) and invented commits only.
- Music shipped in the repo is original (`examples/acme-theme.mid` is written by
  `scripts/example-midi.js`). Never add someone else's song.

## Versions and releases

- A passing build of `master` publishes `v<version>` from `package.json`, with the Debian, macOS
  and Windows installers, if that version isn't released yet (`.github/scripts/release.sh`).
- A change to how git-score behaves raises `version` in the same pull request: a fix raises the
  last number, a new feature the middle one. Docs, tests and build changes don't. Never create
  release tags by hand.

## Before pushing

```sh
npm test    # with Chromium and ffmpeg present the video tests run too; REQUIRE_VIDEO=1 makes them required
```

A change to how the film looks or sounds: run `npm run demo` and commit the new
`docs/demo.mp4` and `docs/demo.gif`. CI runs the same tests on every pull request and push to
`master`.
