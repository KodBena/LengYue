"""domain/json_types.py

Recursive JSON value and object contracts for persisted document payloads.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from pydantic import TypeAdapter


type JsonValue = str | int | float | bool | None | list[JsonValue] | dict[str, JsonValue]
type JsonObject = dict[str, JsonValue]

_JSON_OBJECT_ADAPTER: TypeAdapter[JsonObject] = TypeAdapter(JsonObject)


def validate_json_object(value: object) -> JsonObject:
    """Validate an untyped JSON object at a persistence boundary."""
    validated: JsonObject = _JSON_OBJECT_ADAPTER.validate_python(value)
    return validated
