#!/usr/bin/env bash
set -eo pipefail
cd "$(dirname "$0")/.."
node_version=$(cat .node-version)
if [[ "$(node --version 2>/dev/null || true)" != "v$node_version" ]]; then
  nvm_script="${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  if [[ ! -s "$nvm_script" ]]; then
    echo "Select Node $node_version in the environment image and rerun setup." >&2
    exit 1
  fi
  source "$nvm_script"
  nvm install "$node_version"
  nvm alias default "$node_version"
fi
npm_package=$(node -p "require('./package.json').packageManager")
if [[ "npm@$(npm --version)" != "$npm_package" ]]; then
  npm install --global "$npm_package"
fi
npm ci
npx --no-install playwright install --with-deps chromium
