"""Cálculo del indicador (paridad con frontend indicatorFormula.js)."""
from __future__ import annotations

import re

DEFAULT_FORMULA_FACTOR = 100
DEFAULT_DECIMAL_PLACES = 1

_MULT_1000_RE = re.compile(
    r"([x×*]|\bpor\b)\s*1000(?:\.0+)?(?!\d)", re.IGNORECASE
)
_MULT_100_RE = re.compile(
    r"([x×*]|\bpor\b)\s*100(?:\.0+)?(?!\d)", re.IGNORECASE
)
_DECIMAL_MARKER_RE = re.compile(r"\s*\[\[decimales:([0-4])\]\]\s*$", re.IGNORECASE)


def meta_es_porcentaje(meta_institucional: str | None) -> bool:
    return bool(meta_institucional) and str(meta_institucional).strip().endswith("%")


def clamp_decimal_places(value: int | None) -> int:
    if value is None:
        return DEFAULT_DECIMAL_PLACES
    try:
        n = int(value)
    except (TypeError, ValueError):
        return DEFAULT_DECIMAL_PLACES
    return max(0, min(4, n))


def strip_formula_display_text(formula: str | None) -> str:
    return _DECIMAL_MARKER_RE.sub("", str(formula or "")).rstrip()


def parse_formula_decimals(formula: str | None) -> int:
    match = _DECIMAL_MARKER_RE.search(str(formula or ""))
    if not match:
        return DEFAULT_DECIMAL_PLACES
    return clamp_decimal_places(int(match.group(1)))


def sync_formula_decimals(formula: str | None, decimales: int | None) -> str:
    base = strip_formula_display_text(formula).rstrip()
    d = clamp_decimal_places(decimales)
    if d == DEFAULT_DECIMAL_PLACES:
        return base
    return f"{base} [[decimales:{d}]]"


def _compact_formula(formula: str) -> str:
    return (
        str(formula)
        .lower()
        .replace("×", "x")
        .replace(" ", "")
    )


def parse_formula_factor(formula: str | None) -> int:
    text = strip_formula_display_text(formula)
    if not text.strip():
        return DEFAULT_FORMULA_FACTOR

    if _MULT_1000_RE.search(text):
        return 1000

    compact = _compact_formula(text)
    if (
        re.search(r"x1000(?:\.0+)?|\*1000(?:\.0+)?|1000paciente", compact)
    ):
        return 1000

    if _MULT_100_RE.search(text):
        return DEFAULT_FORMULA_FACTOR

    if re.search(r"x100(?:\.0+)?|\*100(?:\.0+)?", compact) or "%" in compact:
        return DEFAULT_FORMULA_FACTOR

    return DEFAULT_FORMULA_FACTOR


def sync_formula_multiplier(formula: str | None, factor: int) -> str:
    target = 1000 if factor == 1000 else DEFAULT_FORMULA_FACTOR
    target_label = str(target)
    text = strip_formula_display_text(formula).strip()

    if _MULT_1000_RE.search(text):
        return _MULT_1000_RE.sub(
            lambda m: re.sub(
                r"1000(?:\.0+)?", target_label, m.group(0), flags=re.IGNORECASE
            ),
            text,
            count=1,
        )

    if _MULT_100_RE.search(text):
        return _MULT_100_RE.sub(
            lambda m: re.sub(
                r"100(?:\.0+)?", target_label, m.group(0), flags=re.IGNORECASE
            ),
            text,
            count=1,
        )

    if not text:
        return f"x {target_label}"

    return f"{text} x {target_label}"


def formula_from_payload(
    formula: str | None,
    multiplicador: int | None = None,
    decimales: int | None = None,
) -> str:
    original = formula or ""
    f = strip_formula_display_text(original)
    if multiplicador in (100, 1000):
        f = sync_formula_multiplier(f, multiplicador)
    places = (
        clamp_decimal_places(decimales)
        if decimales is not None
        else parse_formula_decimals(original)
    )
    return sync_formula_decimals(f, places).strip()


def resolve_multiplier(
    formula: str | None,
    indicador_name: str = "",
    meta_institucional: str | None = None,
) -> float:
    _ = indicador_name
    _ = meta_institucional
    return float(parse_formula_factor(formula))


def get_multiplier(formula: str | None, indicador_name: str = "") -> float:
    _ = indicador_name
    return float(parse_formula_factor(formula))


def formula_exige_multiplicador_cien(formula: str | None) -> bool:
    return parse_formula_factor(formula) == DEFAULT_FORMULA_FACTOR


def format_indicator_display_value(
    value: float | int | None,
    formula: str | None,
    meta_institucional: str | None,
) -> str:
    if value is None:
        return "—"
    try:
        n = float(value)
    except (TypeError, ValueError):
        return "—"
    if abs(n) == 0.0:
        n = 0.0
    dec = parse_formula_decimals(formula or "")
    formatted = f"{n:.{dec}f}"
    if meta_es_porcentaje(meta_institucional):
        formatted += "%"
    return formatted


def calculate_indicator_value(
    numerador: float | int | None,
    denominador: float | int | None,
    formula: str | None,
    indicador_name: str = "",
    meta_institucional: str | None = None,
) -> float | None:
    _ = indicador_name
    _ = meta_institucional

    if denominador is None or denominador == "":
        return None

    d = float(denominador or 0)
    if d == 0:
        return None

    n = float(numerador or 0)
    ratio = n / d
    if ratio != ratio:
        return None

    factor = parse_formula_factor(formula)
    exact = ratio * factor
    if abs(exact) == 0.0:
        return 0.0
    return exact