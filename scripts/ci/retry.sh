#!/usr/bin/env bash
# Runs a command that depends on someone else's server (a package registry, an apt mirror, a download) and tries again when it fails.
#
#   bash scripts/ci/retry.sh npm ci
#   bash scripts/ci/retry.sh -n 5 -d 30 sdkmanager --install "platforms;android-35"
#
#   -n N   attempts in all (default 4)
#   -d S   seconds to wait after the first failure, doubling each time (default 10)
#
# Only for downloads and installs, which are safe to repeat. Never wrap a test or a check in this: a failure there must be seen.
set -uo pipefail
attempts=4
delay=10
while getopts 'n:d:' flag; do
  case "$flag" in
    n) attempts="$OPTARG" ;;
    d) delay="$OPTARG" ;;
    *) echo "usage: retry.sh [-n attempts] [-d seconds] command [args...]" >&2; exit 2 ;;
  esac
done
shift $((OPTIND - 1))
if [ "$#" -eq 0 ]; then echo "usage: retry.sh [-n attempts] [-d seconds] command [args...]" >&2; exit 2; fi

n=1
while true; do
  echo "retry.sh: attempt $n of $attempts: $*"
  started=$SECONDS
  if "$@"; then
    echo "retry.sh: succeeded on attempt $n after $((SECONDS - started))s"
    exit 0
  else
    code=$?
  fi
  if [ "$n" -ge "$attempts" ]; then
    echo "::error::Failed $attempts times (last exit code $code): $1"
    exit "$code"
  fi
  echo "::warning::Attempt $n of $attempts failed with exit code $code; trying again in ${delay}s: $1"
  sleep "$delay"
  delay=$((delay * 2))
  n=$((n + 1))
done
