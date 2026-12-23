"""domain/json_types.py

Recursive JSON value and object contracts for persisted document payloads.

License: Public Domain (The Unlicense)
"""
from __future__ import annotations

from typing import Annotated

from pydantic import Field, TypeAdapter


type JsonFloat = Annotated[float, Field(allow_inf_nan=False)]
type JsonValue = str | int | JsonFloat | bool | None | list[JsonValue] | dict[str, JsonValue]
type JsonObject = dict[str, JsonValue]

_JSON_OBJECT_ADAPTER: TypeAdapter[JsonObject] = TypeAdapter(JsonObject)


def validate_json_object(value: object) -> JsonObject:
    """Validate an untyped JSON object at a persistence boundary."""
    validated: JsonObject = _JSON_OBJECT_ADAPTER.validate_python(value)
    return validated
