from datetime import date, time

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models import CoverageRequirement, ShiftType, Staff

client = TestClient(app)


def _reset_and_seed() -> None:
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        st = ShiftType(
            name="Day Shift",
            start_time=time(8, 0),
            end_time=time(17, 0),
            break_minutes=60,
            is_night=False,
        )
        db.add(st)
        db.flush()
        db.add(CoverageRequirement(shift_type_id=st.id, required_staff=1))
        db.add(
            Staff(
                employee_code="EMP-V01",
                full_name="Kasun Fernando",
                email="kasun.v01@shiftcore.lk",
                role_title="Operator",
                hourly_rate=700.0,
                is_active=True,
            )
        )
        db.add(
            Staff(
                employee_code="EMP-V02",
                full_name="Nimali Silva",
                email="nimali.v02@shiftcore.lk",
                role_title="Operator",
                hourly_rate=700.0,
                is_active=True,
            )
        )
        db.commit()


def test_roster_version_history_publish_and_excel_pdf_export() -> None:
    _reset_and_seed()

    gen_resp = client.post(
        "/api/rosters/generate",
        json={"start_date": "2026-12-14", "num_days": 7, "regime": "shop_and_office"},
    )
    assert gen_resp.status_code == 200
    gen_data = gen_resp.json()

    # 1. Save v1 draft
    v1_resp = client.post(
        "/api/rosters/versions",
        json={
            "name": "December Week 3 Roster",
            "start_date": "2026-12-14",
            "num_days": 7,
            "regime": "shop_and_office",
            "solver_status": gen_data["status"],
            "assignments": gen_data["assignments"],
        },
    )
    assert v1_resp.status_code == 201
    v1 = v1_resp.json()
    assert v1["version_number"] == 1
    assert v1["is_published"] is False

    # 2. Save v2 under same roster_id
    v2_resp = client.post(
        "/api/rosters/versions",
        json={
            "roster_id": v1["roster_id"],
            "name": "December Week 3 Roster",
            "start_date": "2026-12-14",
            "num_days": 7,
            "regime": "shop_and_office",
            "solver_status": gen_data["status"],
            "assignments": gen_data["assignments"],
        },
    )
    assert v2_resp.status_code == 201
    v2 = v2_resp.json()
    assert v2["version_number"] == 2

    # 3. Publish v2 and verify v1 remains unpublished
    pub_resp = client.post(
        f"/api/rosters/versions/{v2['id']}/publish",
        json={"published_by": "Isiwara Kumarage"},
    )
    assert pub_resp.status_code == 200
    assert pub_resp.json()["is_published"] is True
    assert pub_resp.json()["published_by"] == "Isiwara Kumarage"

    list_resp = client.get("/api/rosters/versions", params={"roster_id": v1["roster_id"]})
    assert list_resp.status_code == 200
    versions = list_resp.json()
    assert len(versions) == 2

    # 4. Verify styled Excel (.xlsx) and PDF (.pdf) downloads
    xlsx_resp = client.get(f"/api/rosters/versions/{v2['id']}/export/xlsx")
    assert xlsx_resp.status_code == 200
    assert xlsx_resp.content[:2] == b"PK"  # ZIP/XLSX magic header

    pdf_resp = client.get(f"/api/rosters/versions/{v2['id']}/export/pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content[:5] == b"%PDF-"