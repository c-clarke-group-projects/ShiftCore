import json
from pathlib import Path


def test_sri_lanka_rule_pack_structure_and_statutory_limits() -> None:
    rule_path = Path(__file__).resolve().parents[1] / "app" / "rules" / "sri_lanka_2026_v1.json"
    assert rule_path.exists(), "Rule pack JSON must exist"

    data = json.loads(rule_path.read_text(encoding="utf-8"))
    assert data["rule_pack_version"] == "SL-2026-v1"
    assert data["jurisdiction"] == "LK"

    shop = data["regimes"]["shop_and_office"]
    assert shop["max_daily_regular_minutes"] == 480
    assert shop["max_weekly_regular_minutes"] == 2700
    assert shop["max_weekly_overtime_minutes"] == 720
    assert shop["min_rest_between_shifts_minutes"] == 660
    assert shop["min_full_rest_days_per_week"] == 1
    assert shop["requires_night_consent"] is True

    factory = data["regimes"]["factories_ordinance"]
    assert factory["max_weekly_regular_minutes"] == 2880
    assert factory["max_weekly_overtime_minutes"] == 720