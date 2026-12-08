"""Loader and compliance validator for versioned Sri Lankan labour-law rule packs."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

RULES_DIR = Path(__file__).resolve().parent
DEFAULT_RULE_PACK_VERSION = "SL-2026-v1"


@lru_cache(maxsize=4)
def load_rule_pack(version: str = DEFAULT_RULE_PACK_VERSION) -> dict[str, Any]:
    if version != "SL-2026-v1":
        raise ValueError(f"Unsupported rule pack version: {version}")

    rule_file = RULES_DIR / "sri_lanka_2026_v1.json"
    if not rule_file.exists():
        raise FileNotFoundError(f"Rule pack file not found: {rule_file}")

    return json.loads(rule_file.read_text(encoding="utf-8"))


def get_regime_rules(
    regime: str = "shop_and_office",
    version: str = DEFAULT_RULE_PACK_VERSION,
) -> dict[str, Any]:
    pack = load_rule_pack(version)
    regimes = pack.get("regimes", {})
    if regime not in regimes:
        raise ValueError(
            f"Unknown statutory regime '{regime}'. Valid options: {list(regimes.keys())}"
        )
    return {
        "rule_pack_version": pack["rule_pack_version"],
        "jurisdiction": pack["jurisdiction"],
        "regime": regime,
        **regimes[regime],
    }


def validate_shift_against_regime(
    *,
    gross_shift_minutes: int,
    break_minutes: int,
    is_night: bool,
    night_work_consent: bool = False,
    is_minor: bool = False,
    regime: str = "shop_and_office",
) -> list[str]:
    """Return a list of statutory hard-constraint violation messages (empty if compliant)."""
    rules = get_regime_rules(regime=regime)
    violations: list[str] = []

    net_work_minutes = gross_shift_minutes - break_minutes
    if net_work_minutes <= 0:
        violations.append("Net working duration must be greater than 0 minutes.")

    if net_work_minutes > rules["max_daily_regular_minutes"]:
        violations.append(
            f"SL-HC-01: Net work ({net_work_minutes}m) exceeds daily regular limit "
            f"({rules['max_daily_regular_minutes']}m) under {regime}."
        )

    if gross_shift_minutes > rules["max_daily_spread_over_minutes"]:
        violations.append(
            f"SL-HC-01: Gross spread-over ({gross_shift_minutes}m) exceeds 12h statutory limit "
            f"({rules['max_daily_spread_over_minutes']}m)."
        )

    if gross_shift_minutes > 240 and break_minutes < rules["min_break_minutes_over_4h"]:
        violations.append(
            f"SL-HC-05: Shifts over 4h require at least {rules['min_break_minutes_over_4h']}m meal/rest break."
        )

    if is_night and is_minor:
        violations.append(
            "SL-HC-08: Persons under 18 are strictly prohibited from night work (22:00-05:00)."
        )

    if is_night and rules["requires_night_consent"] and not night_work_consent:
        violations.append(
            "SL-HC-07: Night shift assignment requires explicit written employee consent."
        )

    return violations