# git-score

Turn git history into an animated film with music.

![A 30-second git-score film of a made-up shop's history](docs/demo.gif)

*Thirty seconds of an invented history: a made-up online shop, two repositories, five
weeks. [Watch it with sound (docs/demo.mp4)](docs/demo.mp4). It is built from
[examples/acme.score.yaml](examples/acme.score.yaml) by `npm run demo`, which makes up
the commits as well; none of them are real.*

git-score reads one or more git repositories and writes a single HTML file that plays the
whole history back:

- **A mind map** of the code grows as the film plays. Every commit is a spark that flies from
  the score to the part of the code it changed, and that node bounces when it lands. Things
  that are replaced (an old hosting provider, a retired module) are struck through and drift
  away.
- **The score** along the bottom shows one waveform of every commit, the merged pull
  requests, events as they happen, and eras (who built it, where it ran).
- **Chapters** stop the film for the big moves: the band drops out, a card tells the story,
  and a drum fill brings it back in.
- **The music is made from the commits.** Every commit is a drum hit, and the drum tells you
  which part of the code changed. Every merged pull request is two notes sliding into one.
  A band plays underneath, either pads and picked guitar or a rock-and-roll shuffle, and
  busy weeks play louder.

Everything runs on your machine. git is read locally, nothing is uploaded, and the HTML file
makes no requests of its own, so it opens offline. With `--video`, it also renders an MP4
to share.

## Install

### With an installer (Debian, macOS, Windows)

Each installer has Node.js built in, so you need nothing else but git. For `--video` you also need
ffmpeg, and Google Chrome, Microsoft Edge or Chromium (git-score uses whichever is there).

Download one from the repository's **Releases** page. Or build one yourself on that system with
`npm ci && npm run package`, which writes it to `dist/`.

- **Debian, Ubuntu, Mint** (64-bit Intel/AMD): `git-score_<version>_amd64.deb`

  ```sh
  sudo apt install ./git-score_*_amd64.deb     # also installs git, and suggests ffmpeg
  ```

  It goes in `/usr/lib/git-score`, with the command in `/usr/bin`. To remove it:
  `sudo apt remove git-score`.

- **macOS** (Apple Silicon and Intel): `git-score-<version>-macos.pkg`. Open it and follow the steps.
  macOS says it can't check the package the first time, because it isn't signed by a paid Apple
  developer account: click **Done**, then **System Settings → Privacy & Security → Open Anyway**.
  It goes in `/usr/local/lib/git-score`, with the command in `/usr/local/bin`. ffmpeg:
  `brew install ffmpeg`. To remove it:

  ```sh
  sudo rm -rf /usr/local/lib/git-score /usr/local/bin/git-score && sudo pkgutil --forget io.github.gmiddleton.git-score
  ```

- **Windows** (10 and 11, 64-bit): `git-score-<version>-windows-setup.exe`. Run it; if Windows says
  it "protected your PC", click **More info**, then **Run anyway**. It installs for you only, in
  `%LOCALAPPDATA%\Programs\git-score`, with no administrator password, and puts `git-score` on your
  PATH: open a new terminal to use it. ffmpeg: `winget install ffmpeg`. To remove it, use
  **Settings → Apps → Installed apps**.

### From the source

Requires Node 20 or later, and git.

```sh
git clone https://github.com/gmiddleton/git-score && cd git-score
npm install
npm link            # puts `git-score` on your PATH (optional)
```

For `--video` you also need ffmpeg, and a Chromium for Playwright (which `npm install`
brings with it):

```sh
npx playwright install chromium
# ffmpeg: brew install ffmpeg / apt install ffmpeg / winget install ffmpeg
```

## Uninstall

Installed with an installer? See [Install](#with-an-installer-debian-macos-windows) for how to remove
it. The rest of this section is for a copy installed from the source.

git-score keeps nothing outside its own folder: no settings, no cache, no background
service. Undo what you installed, in this order:

```sh
cd git-score
npm unlink -g git-score        # only if you ran `npm link`: removes the `git-score` command
npx playwright uninstall       # only if you installed Chromium for --video: removes the browsers this copy of Playwright downloaded
cd .. && rm -rf git-score      # the tool itself (on Windows: rmdir /s /q git-score)
```

`npx playwright uninstall --all` removes every browser Playwright has downloaded on the
machine, including ones other projects use, so only add `--all` if nothing else needs them.
Remove ffmpeg only if you installed it just for this: `brew uninstall ffmpeg`,
`sudo apt remove ffmpeg` or `winget uninstall ffmpeg`.

What git-score made stays where you saved it: the HTML pages and videos you wrote with `-o`
and `--video`, and any exported from the page, which your browser saved to its downloads
folder. Delete those yourself if you no longer want them. A video render uses a working
folder in your system's temp directory and removes it when it finishes, however it finishes.

## Use

```sh
git-score                                   # the repository you are in -> score.html
git-score ../shop ../infra -o shop.html     # several repositories in one film
git-score -c score.yaml                     # the story from a config file
git-score -c score.yaml --video shop.mp4    # just the MP4 to share (1920x1080, 30 fps)
git-score -c score.yaml -o shop.html --video shop.mp4   # both the page and the MP4
git-score --from 2025-01-01 --until 2025-12-31
git-score --midi song.mid --video film.mp4  # the band plays your MIDI song, in time with the film
```

| Option | |
| --- | --- |
| `-c, --config FILE` | a YAML or JSON config with the story (see below) |
| `-o, --out FILE` | the HTML to write (default `score.html`, unless `--video` is given alone) |
| `--video FILE` | render an MP4; on its own it writes only the video, add `-o` for the HTML too |
| `--band NAME` | the video's band: `original` (default) or `rock` |
| `--fps N` | video frames per second (default 30) |
| `--from DATE`, `--until DATE` | trim the history (YYYY-MM-DD) |
| `--title TEXT` | the film's title |
| `--length SECONDS` | fit the whole film to this many seconds |
| `--compact` | shorter opening, chapter cards and finale, for short histories |
| `--midi FILE` | a MIDI song for the band to play, in time with the film (see below) |
| `--midi-fit` | stretch or squeeze the film to the song's length instead of looping the song |
| `--midi-drums` | keep the song's own drums (by default the commits are the drums) |
| `--json FILE` | also write the score's data as JSON |
| `--chromium PATH` | a Chromium to use for `--video` (or set `GIT_SCORE_CHROMIUM`); by default Playwright's own, else Google Chrome or Microsoft Edge |

Clone with full history: a shallow clone (`--depth`) is missing its early commits, and
git-score warns when it sees one (`git fetch --unshallow` fixes it).

In the HTML player you can pick the band, set the volume of the music and of the commit
sounds separately, skip chapters, jump to any chapter from the list below the film, and play
an audio file of your own underneath. A short track loops under the film, or the film can
stretch to fit it. The file never leaves your browser.

## Play a MIDI song

Give git-score a MIDI file and the film's own instruments play it in place of the band:
`--midi song.mid` on the command line (it is baked into the page and the video), or
**Use a MIDI file** on the page.

- **In time with the film.** The song sets the pace: the film steps in sixteenths of the
  song's beat, so commit drums, merged pull requests and chapter hits land on its beats.
  The song loops for as long as the film runs. With `--midi-fit` (or *Fit the film to the
  track* on the page) the film is stretched or squeezed to the song's length instead.
- **On our instruments.** Each part plays on the nearest instrument the film has, by its
  General MIDI family: piano, bells, organ, guitar, bass, strings and pads, leads.
- **The commits stay the drums.** The song's drum channel is left out unless you ask for it
  (`--midi-drums`, or *Keep its drums*).
- Standard MIDI files of type 0 and 1 are read, with tempo changes; the page and the command
  line read them with the same code (`src/midi.js`).

[examples/acme-theme.mid](examples/acme-theme.mid) is a short tune written for git-score
(`scripts/example-midi.js` writes it), free to use with your films. A MIDI file of
someone else's song is still their song: fine to watch yourself, but a video you share needs
the rights to it.

## Export from the page

**Export MP4** on the page saves the film as a video, straight from your browser: it plays
the film from the start at 1920x1080 and records the picture and the sound (your own
soundtrack included), then saves the file. It runs in real time, so a six-minute film takes
six minutes, and the tab must stay open and in front while it records. The sound is recorded
even with the speakers muted. Chrome, Edge and Safari save MP4; Firefox can only record
WebM, so there the button says so. For a sharper result without waiting, use `--video`
from the command line, which draws each frame rather than recording the screen.

## The story: a config file

With no config, git-score works it out from the history:

- **Topics** come from each commit's conventional-commit scope (`feat(cart): ...` goes to
  *cart*), or else the top-level folder it touched most. Each repository keeps its ten
  busiest topics.
- **Drums** go to the busiest folders, one voice each.
- **Events** are added for each repository's first commit, release tags (`v1.0`, `v2.0.0`),
  the first merged pull request, the busiest day and round-number commits.
- **Chapters** open for each new repository and each release.

A config tells the rest of the story: what the parts of your system are called, how commits
map to them, and what happened when. [examples/acme.score.yaml](examples/acme.score.yaml) is
a complete, commented example for a made-up shop. The keys are:

| Key | What it does |
| --- | --- |
| `title`, `lede` | the film's title and the line under it |
| `repos` | repositories (path, short name, colour), if none are named on the command line |
| `authors` | groups of authors drawn in their own colour, such as an AI builder or a contractor |
| `groups` | the branches of the mind map |
| `nodes` | the topics: a regex on the message (`match`), on file paths (`paths`), optionally limited to a `repo` and a `from`/`until` window, with extra `rules`, and `born`/`died` dates |
| `links` | dashed lines between related nodes |
| `drums` | pin a drum to a repository or a path |
| `kinds` | event kinds and their colours |
| `events` | things that happened: date, kind, title, text and the node they belong to |
| `chapters` | the big moves that stop the film: date, title, body and the nodes to zoom in on |
| `eras` | bands under the score, such as "hosted on" or "built by" |
| `autoTopics`, `autoEvents` | switch off the automatic topics, or any kind of automatic event |
| `from`, `until`, `highlightLabel` | trim the history; the label for nodes marked `highlight` |

A commit goes to the first rule that fits, tried in three passes: its message, then the names
of the pages and functions it touched (so a terse "Changes" commit to `CartPage.tsx` still
lands on *cart*), then the folders it touched. Put specific rules before broad ones.

How each count is made:

- every non-merge commit on every branch, counted once (a cherry-picked copy has the same
  author, date and message, so it is not counted twice), on its author date;
- a pull request on the first day it was merged, from GitHub's merge commits
  (`Merge pull request #12`) or a squash merge's `(#12)`;
- quiet days pass in a quarter of a second, and the busiest take about a second.

## Develop

```sh
npm test       # unit tests, the CLI end to end, and --video when Chromium and ffmpeg are present
```

`npm run demo` rebuilds `docs/demo.mp4` and `docs/demo.gif` from an invented history
(`scripts/demo.js`). Run it after a change to how the film looks or sounds.

GitHub Actions runs the same tests on every pull request and every push to `master`
(`.github/workflows/test.yml`), with ffmpeg and Chromium installed and `REQUIRE_VIDEO` set,
so there the video test must run rather than skip. It also builds the installers on Debian, macOS
and Windows (`scripts/package.js`, and `packaging/git-score.iss` for the Windows setup program),
runs the tests on macOS and Windows, installs each installer, films this repository with the
installed `git-score`, and keeps the installers with the run.

**Releases are automatic.** When a build of `master` passes, `.github/scripts/release.sh` reads
`version` from `package.json`. If that version hasn't been released yet, it publishes a release
(for example `v0.2.0`) with the three installers, install notes and the changes since the last
release, taken from the commit messages. To release, raise `version` (a fix: `0.2.0` → `0.2.1`; a
new feature: `0.2.1` → `0.3.0`) and merge to `master`. Builds that don't change it release nothing. Dependabot proposes npm and Actions
updates each Monday (`.github/dependabot.yml`); CI checks each one before you merge it.

- `src/ingest.js`: reads git.
- `src/classify.js`: topics and drums.
- `src/build-data.js`: the per-day score and the automatic events.
- `src/render-html.js`: fills `template/player.html`, which holds the drawing and the sound.
- `src/video.js`: drives that player in headless Chromium, on a virtual clock, for `--video`.

Tests build throwaway repositories with made-up history; keep any example data invented.
