#!/usr/bin/env bash
# Portable entry point; database credentials stay inside the MySQL container.
set -euo pipefail
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if command -v python3 >/dev/null 2>&1; then
    exec python3 "$script_dir/backup.py" "$@"
fi
exec python "$script_dir/backup.py" "$@"
