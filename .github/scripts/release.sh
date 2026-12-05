#!/usr/bin/env bash
# Publishes a GitHub release for the version in package.json, with the three installers attached,
# unless that version has already been released. Run by the workflow after every check on master passes.
#
#   .github/scripts/release.sh INSTALLERS_DIR
#
# Needs: gh (with GH_TOKEN), GITHUB_REPOSITORY, GITHUB_SHA, and a checkout with history and tags.
# DRY_RUN=1 prints what it would do instead of publishing.
set -euo pipefail
DIR="${1:?installers folder}"
REPO="${GITHUB_REPOSITORY:?}"
SHA="${GITHUB_SHA:-$(git rev-parse HEAD)}"
VERSION=$(node -p 'require("./package.json").version')
[ -n "$VERSION" ] || { echo "Couldn't read the version from package.json" >&2; exit 1; }
TAG="v$VERSION"
mapfile -t FILES < <(find "$DIR" -type f \( -name "git-score_${VERSION}_amd64.deb" -o -name "git-score-${VERSION}-macos.pkg" \
                                            -o -name "git-score-${VERSION}-windows-setup.exe" \) | sort)
[ "${#FILES[@]}" -eq 3 ] || { echo "Expected the $VERSION .deb, .pkg and Windows setup .exe in $DIR, found: ${FILES[*]:-nothing}" >&2; exit 1; }

if gh api "repos/$REPO/releases/tags/$TAG" >/dev/null 2>&1; then
  echo "Release $TAG already exists - nothing to publish. (Raise \"version\" in package.json to publish a new release.)"
  exit 0
fi

PREV=$(gh api "repos/$REPO/releases/latest" --jq '.tag_name' 2>/dev/null || true)   # empty if none yet
if [ -n "$PREV" ] && git rev-parse -q --verify "refs/tags/$PREV" >/dev/null; then
  RANGE="$PREV..$SHA"; SINCE="since $PREV"
else
  RANGE="$SHA"; SINCE="so far"
fi

NOTES=$(mktemp)
{
  echo "git-score turns git history into an animated film with music: a single HTML page that plays offline,"
  echo "and with \`--video\`, an MP4 to share. Each installer has Node.js built in, so you need nothing else but git."
  echo
  echo "## Downloads"
  echo
  echo "- **Debian / Ubuntu / Mint** (64-bit Intel/AMD): \`git-score_${VERSION}_amd64.deb\`"
  echo "- **Mac** (Apple Silicon and Intel): \`git-score-${VERSION}-macos.pkg\`"
  echo "- **Windows** (10 and 11, 64-bit): \`git-score-${VERSION}-windows-setup.exe\`"
  echo
  echo "## Installing"
  echo
  echo "**Linux:** \`sudo apt install ./git-score_${VERSION}_amd64.deb\` (installs git too, and suggests ffmpeg)."
  echo
  echo "**Mac:** open the \`.pkg\` and follow the steps. The first time, macOS says it can't check the package:"
  echo "click **Done**, then go to **System Settings → Privacy & Security** and click **Open Anyway**."
  echo
  echo "**Windows:** run the setup program. It installs for you only, with no administrator password, and puts"
  echo "\`git-score\` on your PATH: open a new terminal to use it. If Windows says it \"protected your PC\", click"
  echo "**More info**, then **Run anyway**."
  echo
  echo "For \`--video\` you also need ffmpeg (\`sudo apt install ffmpeg\`, \`brew install ffmpeg\` or"
  echo "\`winget install ffmpeg\`) and Google Chrome, Microsoft Edge or Chromium. Then try \`git-score --help\`."
  echo
  echo "## Changes $SINCE"
  echo
  git log --no-merges --format='- %s' "$RANGE" -- . ':!*.md' | grep -v -i -E 'claude|anthropic' || echo "- First release"
} > "$NOTES"

if [ "${DRY_RUN:-}" = 1 ]; then
  echo "DRY RUN - would publish release $TAG at ${SHA:0:7} with: ${FILES[*]##*/}"
  echo "----- release notes -----"; cat "$NOTES"
  exit 0
fi
gh release create "$TAG" "${FILES[@]}" --repo "$REPO" --target "$SHA" \
  --title "git-score $TAG" --notes-file "$NOTES" --latest
echo "Published release $TAG"
