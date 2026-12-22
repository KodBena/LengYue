"""backend/scripts/read_workspace_schema_version.py

Read the frontend Workspace schema version through its shared domain parser.
This standard-library-only entrypoint is used by the Docker shell wrapper.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

import sys
from pathlib import Path


def main() -> int:
    backend_root = Path(__file__).resolve().parents[1]
    backend_root_text = str(backend_root)
    if backend_root_text not in sys.path:
        sys.path.insert(0, backend_root_text)

    from domain.workspace_schema_version import (
        WorkspaceSchemaVersionError,
        parse_workspace_schema_version,
        workspace_schema_version_source_path,
    )

    source_path = workspace_schema_version_source_path(backend_root.parent)
    try:
        source_text = source_path.read_text(encoding="utf-8")
        version = parse_workspace_schema_version(
            source_text,
            source_name=str(source_path),
        )
    except (OSError, UnicodeError, WorkspaceSchemaVersionError) as error:
        print(
            f"Unable to determine frontend CURRENT_SCHEMA_VERSION: {error}",
            file=sys.stderr,
        )
        return 1

    print(int(version))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
