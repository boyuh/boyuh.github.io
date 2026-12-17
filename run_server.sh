#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

# Use the project-local Jekyll installation when available.
if [[ -x vendor/preview/bin/jekyll ]]; then
  export GEM_HOME="$PWD/vendor/preview"
  export JEKYLL_NO_BUNDLER_REQUIRE=true
  exec "$GEM_HOME/bin/jekyll" serve --host 127.0.0.1 --livereload "$@"
fi

exec bundle exec jekyll liveserve "$@"
