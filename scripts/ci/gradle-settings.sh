#!/usr/bin/env bash
# Gradle settings for a CI runner, added to the user-level gradle.properties (which wins over the generated project's).
#   bash scripts/ci/gradle-settings.sh           be patient with Maven repositories (release builds)
#   bash scripts/ci/gradle-settings.sh codeql    also make sure every Kotlin file really is compiled where CodeQL can watch: a result taken
#                                                from a cache, or compiled by a long-lived daemon, is invisible to the extractor and ends in
#                                                "no source code seen during the build"
set -euo pipefail
dir="${GRADLE_USER_HOME:-$HOME/.gradle}"
mkdir -p "$dir"
{
  echo 'systemProp.org.gradle.internal.http.connectionTimeout=120000'
  echo 'systemProp.org.gradle.internal.http.socketTimeout=120000'
  echo 'systemProp.org.gradle.internal.repository.max.tentatives=6'
  echo 'systemProp.org.gradle.internal.repository.initial.backoff=1000'
  if [ "${1:-}" = "codeql" ]; then
    echo 'org.gradle.daemon=false'
    echo 'org.gradle.caching=false'
    echo 'org.gradle.configuration-cache=false'
    echo 'kotlin.compiler.execution.strategy=in-process'
    echo 'kotlin.incremental=false'
    echo 'org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=768m -Dfile.encoding=UTF-8'
  fi
} >> "$dir/gradle.properties"
echo "Gradle settings for this runner ($dir/gradle.properties):"
cat "$dir/gradle.properties"
