#!/usr/bin/env bash
# Build the Papra Docker image locally and push it to the private registry.
#
# Usage: scripts/build-push-image.sh [tag]
#
# Environment overrides:
#   REGISTRY    registry host           (default: code.springfield.onl)
#   IMAGE       image path              (default: rootnamespace/papra)
#   PLATFORM    target platform         (default: host platform, e.g. linux/arm64)
#   DOCKERFILE  Dockerfile to build     (default: packages/app/Dockerfile.rootless)
#   ENGINE      podman or docker        (default: whichever is installed, podman first)

set -euo pipefail

REGISTRY="${REGISTRY:-code.springfield.onl}"
IMAGE="${IMAGE:-rootnamespace/papra}"
DOCKERFILE="${DOCKERFILE:-packages/app/Dockerfile.rootless}"
TAG="${1:-latest}"

cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

if [[ -z "${ENGINE:-}" ]]; then
  if command -v podman >/dev/null; then
    ENGINE=podman
  elif command -v docker >/dev/null; then
    ENGINE=docker
  else
    echo "Error: neither podman nor docker is installed." >&2
    exit 1
  fi
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Warning: working tree has uncommitted changes, they will be included in the image." >&2
fi

GIT_COMMIT="$(git rev-parse HEAD)"
SHORT_SHA="$(git rev-parse --short HEAD)"
BUILD_DATE="$(git show -s --format=%cI HEAD)"
PAPRA_VERSION="$(git describe --tags --always)"

IMAGE_REF="$REGISTRY/$IMAGE"

platform_args=()
if [[ -n "${PLATFORM:-}" ]]; then
  platform_args=(--platform "$PLATFORM")
fi

echo "Building $IMAGE_REF:$TAG ($PAPRA_VERSION, $SHORT_SHA) with $ENGINE..."

"$ENGINE" build \
  "${platform_args[@]}" \
  -f "$DOCKERFILE" \
  --build-arg PAPRA_VERSION="$PAPRA_VERSION" \
  --build-arg GIT_COMMIT="$GIT_COMMIT" \
  --build-arg BUILD_DATE="$BUILD_DATE" \
  -t "$IMAGE_REF:$TAG" \
  -t "$IMAGE_REF:$SHORT_SHA" \
  .

for ref in "$IMAGE_REF:$TAG" "$IMAGE_REF:$SHORT_SHA"; do
  echo "Pushing $ref..."
  if ! "$ENGINE" push "$ref"; then
    echo "Error: push failed. If you are not logged in, run: $ENGINE login $REGISTRY" >&2
    exit 1
  fi
done

echo "Done: $IMAGE_REF:$TAG (also tagged $SHORT_SHA)"
