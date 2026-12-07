"""Canonical login names, independent of display nicknames."""
import re
from typing import Annotated
from pydantic import AfterValidator, BeforeValidator, Field


def normalize_username(value: str) -> str:
    if not re.fullmatch(r'[A-Za-z0-9_]{3,30}', value):
        raise ValueError('Username must contain 3–30 ASCII letters, digits or underscores')
    return value.lower()


Username = Annotated[str, Field(min_length=3, max_length=30),
                     BeforeValidator(lambda value: value.strip() if isinstance(value, str) else value),
                     AfterValidator(normalize_username)]
