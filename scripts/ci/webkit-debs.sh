#!/usr/bin/env bash
# WebKit's system packages, kept between CI runs (#491). `npx playwright install --with-deps webkit` downloads them
# with apt; a slow mirror once took longer than a try's ten minutes. The .deb files are kept in a cache folder that
# actions/cache restores and saves, so apt finds them in its own archive and downloads only what changed.
#
#   webkit-debs.sh use <dir>       before the install: copy the kept files into apt's archive, and tell apt to keep
#                                  what it downloads (the runner image may clean it after each install)
#   webkit-debs.sh wait            before the second try: wait for a first try's apt-get or dpkg, left running when
#                                  its step timed out, to end (up to 7 minutes), instead of failing on its lock
#   webkit-debs.sh keep <dir>      after the install: copy apt's archive into the cache folder
set -euo pipefail

case "${1:-}" in
  use)
    dir="$2"
    echo 'APT::Keep-Downloaded-Packages "true"; Binary::apt::APT::Keep-Downloaded-Packages "true";' \
      | sudo tee /etc/apt/apt.conf.d/90pd-keep-debs >/dev/null
    if compgen -G "$dir/*.deb" >/dev/null; then
      sudo cp "$dir"/*.deb /var/cache/apt/archives/
      echo "webkit-debs: $(ls "$dir"/*.deb | wc -l | tr -d ' ') kept packages put in apt's archive"
    else
      echo "webkit-debs: no kept packages yet"
    fi
    ;;
  wait)
    # Waiting for the lock alone (DPkg::Lock::Timeout) gave up while a slow download was still going.
    end=$((SECONDS + 420))
    while pgrep -x apt-get >/dev/null || pgrep -x dpkg >/dev/null; do
      if [ "$SECONDS" -ge "$end" ]; then echo "webkit-debs: the first try's apt-get still runs after 7 minutes"; exit 1; fi
      sleep 5
    done
    echo "webkit-debs: no apt-get or dpkg left running"
    echo 'DPkg::Lock::Timeout "120";' | sudo tee /etc/apt/apt.conf.d/90pd-lock-timeout >/dev/null
    ;;
  keep)
    dir="$2"
    mkdir -p "$dir"
    if compgen -G "/var/cache/apt/archives/*.deb" >/dev/null; then
      cp /var/cache/apt/archives/*.deb "$dir"/
    fi
    echo "webkit-debs: $(ls "$dir" | wc -l | tr -d ' ') packages kept in $dir"
    ;;
  *)
    echo "usage: webkit-debs.sh use <dir> | wait | keep <dir>" >&2
    exit 2
    ;;
esac
