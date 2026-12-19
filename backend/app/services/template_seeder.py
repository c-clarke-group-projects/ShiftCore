"""[SC-216] Industry template seed data for Apparel Factory, Hotel & Hospitality, and Supermarket Retail."""

from datetime import time

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Contract,
    CoverageRequirement,
    ShiftType,
    Site,
    Skill,
    SkillRequirement,
    Staff,
    StaffSkill,
)


class TemplateSummary(BaseModel):
    key: str
    name: str
    regime: str
    description: str
    shift_count: int
    staff_count: int
    skills: list[str]


class TemplateApplyResponse(BaseModel):
    template_key: str
    template_name: str
    regime: str
    site_name: str
    created_skills: int
    created_shifts: int
    created_staff: int
    message: str


TEMPLATES: dict[str, dict] = {
    "apparel_factory": {
        "name": "Apparel Factory (BOI Export Line)",
        "regime": "factories_ordinance",
        "site_name": "Katunayake Export Processing Plant",
        "description": "High-volume garment production line under Sri Lanka Factories Ordinance with Line Supervisors, Machine Operators, and QC Inspectors.",
        "skills": ["Machine Operation", "Quality Control", "Line Supervision"],
        "shifts": [
            {
                "name": "Factory Shift A (Morning)",
                "start": time(6, 0),
                "end": time(14, 30),
                "break_minutes": 45,
                "is_night": False,
                "required_staff": 3,
                "skill_reqs": [("Line Supervision", 1), ("Machine Operation", 2)],
            },
            {
                "name": "Factory Shift B (Afternoon)",
                "start": time(14, 30),
                "end": time(23, 0),
                "break_minutes": 45,
                "is_night": False,
                "required_staff": 3,
                "skill_reqs": [("Quality Control", 1), ("Machine Operation", 2)],
            },
        ],
        "staff": [
            ("APP-001", "Chamari Jayawardena", "chamari.apparel@shiftcore.lk", "Line Supervisor", 48, 780.0, ["Line Supervision", "Quality Control"]),
            ("APP-002", "Nuwan Bandara", "nuwan.apparel@shiftcore.lk", "Senior Operator", 48, 650.0, ["Machine Operation", "Quality Control"]),
            ("APP-003", "Sanduni Perera", "sanduni.apparel@shiftcore.lk", "Sewing Operator", 48, 600.0, ["Machine Operation"]),
            ("APP-004", "Tharindu Silva", "tharindu.apparel@shiftcore.lk", "Sewing Operator", 48, 600.0, ["Machine Operation"]),
            ("APP-005", "Dilrukshi Fernando", "dilrukshi.apparel@shiftcore.lk", "QC Inspector", 48, 680.0, ["Quality Control", "Machine Operation"]),
            ("APP-006", "Asela Wijesinghe", "asela.apparel@shiftcore.lk", "Line Supervisor", 48, 780.0, ["Line Supervision", "Machine Operation"]),
            ("APP-007", "Hashini Rathnayake", "hashini.apparel@shiftcore.lk", "Sewing Operator", 48, 600.0, ["Machine Operation"]),
            ("APP-008", "Pradeep Kumara", "pradeep.apparel@shiftcore.lk", "Sewing Operator", 48, 600.0, ["Machine Operation"]),
        ],
    },
    "hotel": {
        "name": "Hotel & Resort Operations",
        "regime": "shop_and_office",
        "site_name": "Colombo Oceanfront Resort",
        "description": "24/7 hospitality front-office, housekeeping, and F&B service roster under Shop & Office Employees Act.",
        "skills": ["Front Desk", "Housekeeping", "Duty Manager"],
        "shifts": [
            {
                "name": "Hotel Morning Reception",
                "start": time(7, 0),
                "end": time(15, 30),
                "break_minutes": 60,
                "is_night": False,
                "required_staff": 2,
                "skill_reqs": [("Front Desk", 1), ("Housekeeping", 1)],
            },
            {
                "name": "Hotel Evening Hospitality",
                "start": time(15, 0),
                "end": time(23, 30),
                "break_minutes": 60,
                "is_night": False,
                "required_staff": 2,
                "skill_reqs": [("Duty Manager", 1), ("Front Desk", 1)],
            },
            {
                "name": "Hotel Night Audit",
                "start": time(23, 0),
                "end": time(7, 30),
                "break_minutes": 60,
                "is_night": True,
                "required_staff": 1,
                "skill_reqs": [("Front Desk", 1)],
            },
        ],
        "staff": [
            ("HTL-001", "Kavindi Mendis", "kavindi.hotel@shiftcore.lk", "Duty Manager", 45, 850.0, ["Duty Manager", "Front Desk"]),
            ("HTL-002", "Shehan De Silva", "shehan.hotel@shiftcore.lk", "Front Desk Executive", 45, 680.0, ["Front Desk"]),
            ("HTL-003", "Nethmi Rajapaksa", "nethmi.hotel@shiftcore.lk", "Guest Relations", 45, 680.0, ["Front Desk", "Housekeeping"]),
            ("HTL-004", "Lahiru Wickramasinghe", "lahiru.hotel@shiftcore.lk", "Night Auditor", 45, 720.0, ["Front Desk", "Duty Manager"]),
            ("HTL-005", "Ayesha Karunaratne", "ayesha.hotel@shiftcore.lk", "Housekeeping Lead", 45, 620.0, ["Housekeeping"]),
            ("HTL-006", "Dinuka Senanayake", "dinuka.hotel@shiftcore.lk", "Hospitality Associate", 45, 620.0, ["Housekeeping", "Front Desk"]),
            ("HTL-007", "Malsha Gunasekara", "malsha.hotel@shiftcore.lk", "Duty Supervisor", 45, 800.0, ["Duty Manager", "Housekeeping"]),
        ],
    },
    "supermarket": {
        "name": "Supermarket Retail Branch",
        "regime": "shop_and_office",
        "site_name": "Nugegoda Flagship Supermarket",
        "description": "Retail POS cashiering, fresh produce replenishment, and branch supervisor shifts under Shop & Office Act.",
        "skills": ["POS Cashier", "Inventory & Floor", "Branch Supervisor"],
        "shifts": [
            {
                "name": "Supermarket Opening Shift",
                "start": time(7, 30),
                "end": time(16, 0),
                "break_minutes": 60,
                "is_night": False,
                "required_staff": 2,
                "skill_reqs": [("Branch Supervisor", 1), ("POS Cashier", 1)],
            },
            {
                "name": "Supermarket Closing Shift",
                "start": time(13, 30),
                "end": time(22, 0),
                "break_minutes": 60,
                "is_night": False,
                "required_staff": 2,
                "skill_reqs": [("POS Cashier", 1), ("Inventory & Floor", 1)],
            },
        ],
        "staff": [
            ("SUP-001", "Roshan Abeysekara", "roshan.retail@shiftcore.lk", "Branch Supervisor", 45, 790.0, ["Branch Supervisor", "POS Cashier"]),
            ("SUP-002", "Hiruni Dissanayake", "hiruni.retail@shiftcore.lk", "Head Cashier", 45, 640.0, ["POS Cashier"]),
            ("SUP-003", "Chathura Gamage", "chathura.retail@shiftcore.lk", "Floor Merchandiser", 45, 600.0, ["Inventory & Floor"]),
            ("SUP-004", "Oshadi Ekanayake", "oshadi.retail@shiftcore.lk", "POS Associate", 45, 610.0, ["POS Cashier", "Inventory & Floor"]),
            ("SUP-005", "Isuru Herath", "isuru.retail@shiftcore.lk", "Assistant Supervisor", 45, 750.0, ["Branch Supervisor", "Inventory & Floor"]),
            ("SUP-006", "Pavithra Liyanage", "pavithra.retail@shiftcore.lk", "POS Associate", 45, 610.0, ["POS Cashier"]),
        ],
    },
}


def list_available_templates() -> list[TemplateSummary]:
    return [
        TemplateSummary(
            key=key,
            name=cfg["name"],
            regime=cfg["regime"],
            description=cfg["description"],
            shift_count=len(cfg["shifts"]),
            staff_count=len(cfg["staff"]),
            skills=cfg["skills"],
        )
        for key, cfg in TEMPLATES.items()
    ]


def apply_industry_template(template_key: str, session: Session) -> TemplateApplyResponse:
    if template_key not in TEMPLATES:
        raise ValueError(f"Unknown template '{template_key}'. Valid options: {list(TEMPLATES.keys())}")

    cfg = TEMPLATES[template_key]

    # Ensure Site exists
    site = session.scalar(select(Site).where(Site.name == cfg["site_name"]))
    if site is None:
        site = Site(name=cfg["site_name"], timezone="Asia/Colombo")
        session.add(site)
        session.flush()

    # Upsert Skills
    created_skills = 0
    skill_objs: dict[str, Skill] = {}
    for sk_name in cfg["skills"]:
        sk = session.scalar(select(Skill).where(Skill.name == sk_name))
        if sk is None:
            sk = Skill(name=sk_name, description=f"{cfg['name']} certified skill")
            session.add(sk)
            session.flush()
            created_skills += 1
        skill_objs[sk_name] = sk

    # Upsert ShiftTypes + CoverageRequirements + SkillRequirements
    created_shifts = 0
    for sh in cfg["shifts"]:
        st = session.scalar(select(ShiftType).where(ShiftType.name == sh["name"]))
        if st is None:
            st = ShiftType(
                name=sh["name"],
                start_time=sh["start"],
                end_time=sh["end"],
                break_minutes=sh["break_minutes"],
                is_night=sh["is_night"],
            )
            session.add(st)
            session.flush()
            cov = CoverageRequirement(shift_type_id=st.id, required_staff=sh["required_staff"])
            session.add(cov)
            session.flush()
            for req_sk_name, req_cnt in sh["skill_reqs"]:
                session.add(
                    SkillRequirement(
                        coverage_requirement_id=cov.id,
                        skill_name=req_sk_name,
                        required_count=req_cnt,
                    )
                )
            created_shifts += 1

    # Upsert Staff + Contract + StaffSkill links
    created_staff = 0
    for emp_code, full_name, email, role_title, max_wk_hrs, rate, emp_skills in cfg["staff"]:
        emp = session.scalar(select(Staff).where(Staff.employee_code == emp_code))
        if emp is None:
            emp = Staff(
                employee_code=emp_code,
                full_name=full_name,
                email=email,
                role_title=role_title,
                site_id=site.id,
                hourly_rate=rate,
                is_active=True,
            )
            session.add(emp)
            session.flush()
            session.add(
                Contract(
                    staff_id=emp.id,
                    contract_type="full_time",
                    max_weekly_hours=max_wk_hrs,
                    min_rest_hours=11,
                )
            )
            for sk_name in emp_skills:
                session.add(StaffSkill(staff_id=emp.id, skill_id=skill_objs[sk_name].id))
            created_staff += 1

    session.commit()
    return TemplateApplyResponse(
        template_key=template_key,
        template_name=cfg["name"],
        regime=cfg["regime"],
        site_name=site.name,
        created_skills=created_skills,
        created_shifts=created_shifts,
        created_staff=created_staff,
        message=f"Applied '{cfg['name']}' template ({created_shifts} shifts, {created_staff} staff seeded).",
    )