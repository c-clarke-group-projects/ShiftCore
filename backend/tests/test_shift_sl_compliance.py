from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_shift_type_creation_rejects_sl_statutory_violations() -> None:
    # 10-hour shift (08:00-18:00 = 600m) with 0m break violates SL-HC-01 (480m net) and SL-HC-05 (30m break)
    res = client.post(
        "/api/shift-types",
        json={
            "name": "Illegal Marathon Shift",
            "start_time": "08:00:00",
            "end_time": "18:00:00",
            "break_minutes": 0,
            "is_night": False,
        },
    )
    assert res.status_code == 422
    detail = str(res.json()["detail"])
    assert "SL-HC-01" in detail or "SL-HC-05" in detail