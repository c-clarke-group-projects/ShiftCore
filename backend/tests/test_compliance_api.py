from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_get_sl_rule_pack_and_regimes() -> None:
    res = client.get("/compliance/rule-pack")
    assert res.status_code == 200
    assert res.json()["rule_pack_version"] == "SL-2026-v1"

    factory_res = client.get("/compliance/regimes/factories_ordinance")
    assert factory_res.status_code == 200
    assert factory_res.json()["max_weekly_regular_minutes"] == 2880


def test_validate_shift_enforces_sl_hard_constraints() -> None:
    # Compliant 8h day shift (9h gross with 60m break)
    ok_res = client.post(
        "/compliance/validate-shift",
        json={
            "gross_shift_minutes": 540,
            "break_minutes": 60,
            "is_night": False,
            "regime": "shop_and_office",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["compliant"] is True
    assert ok_res.json()["violations"] == []

    # Non-compliant night shift without consent + missing break
    bad_res = client.post(
        "/compliance/validate-shift",
        json={
            "gross_shift_minutes": 480,
            "break_minutes": 0,
            "is_night": True,
            "night_work_consent": False,
            "regime": "shop_and_office",
        },
    )
    assert bad_res.status_code == 200
    body = bad_res.json()
    assert body["compliant"] is False
    assert any("SL-HC-05" in v for v in body["violations"])
    assert any("SL-HC-07" in v for v in body["violations"])