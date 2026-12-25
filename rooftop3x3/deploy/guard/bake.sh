#!/usr/bin/env bash
# The authoring tools and editable sources never go in the web directory.
set -euo pipefail
if command -v blender >/dev/null; then
  blender -b --factory-startup --python-exit-code 1 -P deploy/guard/build.py
else
  # Hosted Linux runners have CPython 3.11 in the tool cache. Blender
  # 4.3's official Linux wheel is pinned to this interpreter.
  py=$(command -v python3.11 || true)
  for tool in "${RUNNER_TOOL_CACHE:-/opt/hostedtoolcache}"/Python/3.11.*/x64/bin/python3; do
    if [[ -x "$tool" ]]; then py="$tool"; fi
  done
  if [[ -z "$py" && "$EUID" == 0 && -f /etc/debian_version ]]; then
    apt-get update
    apt-get install -y --no-install-recommends python3.11-venv libsm6 libxrender1 libxext6 libegl1 libgomp1
    py=python3.11
  fi
  "${py:?Blender 4.3 or Python 3.11 is required}" -m venv build/tools/guard
  build/tools/guard/bin/python -m pip install --disable-pip-version-check --only-binary=:all: --quiet 'numpy==1.26.4' 'bpy==4.3.0'
  build/tools/guard/bin/python deploy/guard/build.py
fi
test -s assets/yao.glb
test -s build/yao.blend
mkdir -p build/bundle/authoring
cp build/yao.blend assets/yao.glb build/bundle/authoring/
