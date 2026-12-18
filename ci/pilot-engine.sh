#!/usr/bin/env bash
set -euo pipefail

S=8276fdfc4f272c1cbd0b94b0e5b48b25c87af0b3
V=1.0.0-pilot.8276fdfc4f27
KIT_DIGEST=72d0299bce9b68cd13e9c9589ed58bf8afb884cb0ac630a6d947d1d6a9b057ca
SOURCE=https://github.com/mp-pinheiro/substrate.git
GO_TOOLCHAIN=go1.27.1

die() {
    printf 'pilot-engine: %s\n' "$*" >&2
    exit 2
}

kit_digest() {
    (
        cd "$1" || exit 2
        find . -mindepth 1 -print0 | LC_ALL=C sort -z | while IFS= read -r -d '' entry; do
            if [ -L "$entry" ]; then
                printf 'l %s %s\n' "$entry" "$(readlink -- "$entry")"
            elif [ -d "$entry" ]; then
                printf 'd %s\n' "$entry"
            elif [ -f "$entry" ]; then
                if [ -x "$entry" ]; then mode=x; else mode=-; fi
                printf 'f %s %s %s\n' "$mode" "$entry" "$(sha256sum -- "$entry" | cut -d' ' -f1)"
            else
                exit 2
            fi
        done | sha256sum | cut -d' ' -f1
    )
}

case "$(uname -s)/$(uname -m)" in
    Linux/x86_64) arch=amd64; expected=b12cbf1b73ebe5136f92f10d0776ea1294dc1cc83f10fe2ec4263b3804e225f3 ;;
    Linux/aarch64 | Linux/arm64) arch=arm64; expected=ad80ad9c959958ca6530e252e469ddf0b3a39db5fc88168ca97ffac08846da3d ;;
    *) die "unsupported platform $(uname -s)/$(uname -m)" ;;
esac

root=$(git rev-parse --show-toplevel 2>/dev/null) || die "run from the consumer checkout"
cd "$root"
for tool in git go jq sha256sum; do
    command -v "$tool" >/dev/null 2>&1 || die "$tool is required"
done
[ -f .substrate/vendor.json ] && [ -f .substrate/VERSION ] && [ -f .substrate/engine.json ] || die "vendored pilot kit is incomplete"
[ "$(jq -r '.source // empty' .substrate/vendor.json)" = worktree ] || die "vendor.json source is not the pilot worktree"
[ "$(jq -r '.kitRevision // empty' .substrate/vendor.json)" = worktree ] || die "vendor.json kitRevision is not the pilot worktree"
[ "$(jq -r '.version // empty' .substrate/vendor.json)" = "$V" ] || die "vendor.json version is not $V"
[ "$(cat .substrate/VERSION)" = "$V" ] || die ".substrate/VERSION is not $V"
[ "$(jq -r '.version // empty' .substrate/engine.json)" = "$V" ] || die "engine.json version is not $V"
[ "$(jq -r '.binary_sha256 // empty' .substrate/engine.json)" = b12cbf1b73ebe5136f92f10d0776ea1294dc1cc83f10fe2ec4263b3804e225f3 ] || die "engine.json does not pin the pilot engine"
[ "$(kit_digest .substrate)" = "$KIT_DIGEST" ] || die "vendored kit differs from the reviewed pilot render"

toolchain=$(GOTOOLCHAIN="$GO_TOOLCHAIN" go version) || die "cannot select $GO_TOOLCHAIN"
[ "$toolchain" = "go version $GO_TOOLCHAIN linux/$arch" ] || die "toolchain mismatch: $toolchain"

work=$(mktemp -d) || die "no scratch directory"
trap 'rm -rf -- "$work"' EXIT
git init -q "$work/src" || die "cannot prepare the source checkout"
git -C "$work/src" fetch -q --depth=1 "$SOURCE" "$S" || die "cannot fetch $S from $SOURCE"
git -C "$work/src" checkout -q --detach FETCH_HEAD || die "cannot check out $S"
[ "$(git -C "$work/src" rev-parse HEAD)" = "$S" ] || die "fetched revision is not $S"
out="${RUNNER_TEMP:-${AGENT_TEMPDIRECTORY:-${PILOT_ENGINE_DIR:-}}}"
[ -n "$out" ] && [ -d "$out" ] || die "set PILOT_ENGINE_DIR outside CI"
bin="$out/substrate-pilot-bin"
rm -rf -- "$bin"
mkdir -p "$bin"
(cd "$work/src" && CGO_ENABLED=0 GOTOOLCHAIN="$GO_TOOLCHAIN" GOOS=linux GOARCH="$arch" GOFLAGS='' \
    go build -trimpath -buildvcs=false -ldflags "-X main.version=$V" -o "$bin/substrate-engine" ./cmd/substrate-engine) \
    || die "engine build failed"
actual=$(sha256sum "$bin/substrate-engine" | cut -d' ' -f1)
[ "$actual" = "$expected" ] || die "engine hash $actual does not match the attested $arch build $expected"
[ "$("$bin/substrate-engine" version)" = "$V" ] || die "engine version is not $V"
printf 'pilot-engine: attested %s %s (%s)\n' "$V" "$arch" "$actual"
if [ -n "${GITHUB_PATH:-}" ]; then
    printf '%s\n' "$bin" >> "$GITHUB_PATH"
elif [ -n "${TF_BUILD:-}" ]; then
    printf '##vso[task.prependpath]%s\n' "$bin"
else
    printf '%s\n' "$bin"
fi
