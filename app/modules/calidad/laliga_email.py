"""Validación de correos institucionales @laliga.org.co."""
from __future__ import annotations

import re

LALIGA_DOMAIN = "@laliga.org.co"
LALIGA_EMAIL_RE = re.compile(
    r"^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?@laliga\.org\.co$"
)

RESPONSABLE_CORREO_MAX_LEN = 250

# Oracle RESPONSABLE_CORREO es NOT NULL; "" se interpreta como NULL (ORA-01400).
EMPTY_CORREO_ORACLE_MARKER = "__SIN_CORREO__"


def is_empty_correo_storage(value: str | None) -> bool:
    if value is None:
        return True
    stripped = value.strip()
    return stripped == "" or stripped == EMPTY_CORREO_ORACLE_MARKER


def normalize_laliga_email(value: str) -> str:
    return (value or "").strip().lower()


def is_valid_laliga_email(value: str) -> bool:
    email = normalize_laliga_email(value)
    if not email or len(email) > 254:
        return False
    return LALIGA_EMAIL_RE.fullmatch(email) is not None


def dedupe_preserve_order(items: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        key = normalize_laliga_email(item)
        if not key or key in seen:
            continue
        seen.add(key)
        result.append(key)
    return result


def parse_correos_csv(stored: str | None) -> list[str]:
    if is_empty_correo_storage(stored):
        return []
    parts = re.split(r"[,;\s]+", stored.strip())
    return dedupe_preserve_order(
        [
            p
            for p in parts
            if p and p != EMPTY_CORREO_ORACLE_MARKER
        ]
    )


def validate_laliga_correos_list(raw_items: list[str]) -> tuple[list[str], list[str]]:
    invalid: list[str] = []
    candidates: list[str] = []
    for raw in raw_items:
        text = (raw or "").strip()
        if not text:
            continue
        for piece in re.split(r"[,;\s]+", text):
            piece = piece.strip()
            if not piece:
                continue
            candidates.append(piece)

    valid: list[str] = []
    for item in dedupe_preserve_order(candidates):
        if is_valid_laliga_email(item):
            valid.append(normalize_laliga_email(item))
        else:
            invalid.append(item)
    return valid, invalid