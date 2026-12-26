"""Authenticated HTTP regressions for warranty/cost reports and admin user management.

Called by verify_api.py against only its disposable MySQL database.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import json
import re
import uuid
from urllib.parse import urlencode

PUBLIC_USER_FIELDS = {
    "id", "username", "full_name", "email", "role", "department", "phone",
    "is_active", "created_at", "updated_at",
}
PROFILE_FIELDS = ("username", "full_name", "email", "role", "department", "phone")
STATES = ("pending", "in-progress", "done")


def read(v, path, headers=None):
    status, content, _ = v.request("GET", path, headers=headers)
    if status != 200:
        raise AssertionError(f"Regression read {path} returned {status}")
    return content


def precise_report(v, label, path):
    status, raw, headers = v.request_binary("GET", path, {"Accept": "application/json"})
    v.check(label + " returns 200", status == 200)
    v.check(label + " JSON and no-store headers", headers.get_content_type() == "application/json"
            and "no-store" in headers.get("Cache-Control", "").lower())
    report = json.loads(raw, parse_float=Decimal)
    generated = datetime.fromisoformat(report["generated_at"].replace("Z", "+00:00"))
    v.check(label + " has UTC timestamp", generated.utcoffset() == timedelta(0))
    return report


def login(v, username, password, expected=200):
    result, _ = v.expect("login " + username, "POST", "/api/auth/login", {
        "username": username, "password": password,
    }, expected, headers={"Authorization": None})
    return {"Authorization": "Bearer " + result["token"]} if expected == 200 else None


def profile(row):
    return {key: row.get(key) for key in PROFILE_FIELDS}


def verify_admin_users(v):
    token = uuid.uuid4().hex[:10]
    baseline = read(v, "/api/users")
    admin = next(row for row in baseline if row["username"] == "admin")
    created_ids = []
    no_auth = {"Authorization": None}
    password = "RegressionPass2026!"
    try:
        v.check("user list contains all five seed profiles", len(baseline) == 5
                and all(set(row) == PUBLIC_USER_FIELDS for row in baseline))
        v.expect("users require authentication", "GET", "/api/users", status=401, headers=no_auth)
        v.expect("unknown user detail", "GET", "/api/users/2147483647", status=404)

        def create(kind, user_password=password):
            body = {"username": "new_" + kind + "_" + token, "full_name": "  Regression user  ",
                    "email": kind + "-" + token + "@example.invalid", "role": kind,
                    "password": user_password, "department": "Test department", "phone": "0901000000"}
            row, headers = v.expect("create managed " + kind, "POST", "/api/users", body, 201)
            created_ids.append(row["id"])
            v.check("created " + kind + " public response", set(row) == PUBLIC_USER_FIELDS
                    and row["is_active"] is True and row["full_name"] == "Regression user"
                    and headers.get("Location", "").endswith("/api/users/" + str(row["id"])))
            return row, body

        staff, staff_body = create("staff")
        technician, _ = create("technician", "\u0111" * 36)
        staff_headers = login(v, staff["username"], password)
        technician_headers = login(v, technician["username"], "\u0111" * 36)
        stored_hash = v.mysql("SELECT password_hash FROM users WHERE id=" + str(staff["id"]))
        v.check("managed passwords use BCrypt without plaintext", bool(re.fullmatch(
            r"\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}", stored_hash)) and password not in stored_hash)
        v.check("user detail excludes credentials", read(v, "/api/users/" + str(staff["id"])) == staff)

        for role, headers in (("staff", staff_headers), ("technician", technician_headers)):
            for method, path, body in (
                ("GET", "/api/users", None),
                ("GET", "/api/users/" + str(staff["id"]), None),
                ("POST", "/api/users", staff_body),
                ("PUT", "/api/users/" + str(staff["id"]), profile(staff)),
                ("PUT", "/api/users/" + str(staff["id"]) + "/lock", None),
                ("PUT", "/api/users/" + str(staff["id"]) + "/unlock", None),
            ):
                v.expect(role + " cannot manage users " + method + " " + path, method, path, body, 403, headers)
            for path in ("/api/reports/expiring-warranties", "/api/reports/maintenance-costs"):
                v.expect(role + " report access " + path, "GET", path,
                         status=200 if role == "technician" else 403, headers=headers)
            v.expect(role + " cannot use encoded users alias", "GET", "/api/%75sers", status=403, headers=headers)
            if role == "staff":
                for alias in ("/api/%72eports/expiring-warranties", "/api/%72eports/maintenance-costs"):
                    v.expect("staff cannot use encoded reports alias " + alias, "GET", alias, status=403, headers=headers)
        for path in ("/api/reports/expiring-warranties", "/api/reports/maintenance-costs"):
            v.expect("reports require JWT " + path, "GET", path, status=401, headers=no_auth)

        valid_new = {**staff_body, "username": "new_invalid_" + token, "email": "invalid-" + token + "@example.invalid"}
        for label, change in (
            ("blank username", {"username": "  "}), ("long username", {"username": "x" * 51}),
            ("blank full name", {"full_name": " "}), ("long full name", {"full_name": "x" * 151}),
            ("invalid email", {"email": "not-an-email"}), ("long email", {"email": "a" * 141 + "@example.invalid"}),
            ("unknown role", {"role": "superadmin"}), ("missing password", {"password": None}),
            ("blank password", {"password": " " * 8}), ("short password", {"password": "short"}),
            ("long ASCII password", {"password": "x" * 73}), ("long UTF8 password", {"password": "\u0111" * 37}),
            ("long department", {"department": "x" * 101}), ("long phone", {"phone": "x" * 21}),
            ("readonly hash", {"password_hash": "hash"}), ("readonly id", {"id": 42}),
        ):
            v.expect("create user rejects " + label, "POST", "/api/users", {**valid_new, **change}, 400)
        v.expect("create user requires fields", "POST", "/api/users", {}, 400)
        for key in ("username", "email"):
            v.expect("create rejects duplicate " + key, "POST", "/api/users", {
                **valid_new, key: staff[key].upper(),
            }, 409)
        path = "/api/users/" + str(staff["id"])
        changed = {**profile(staff), "full_name": "  Updated profile  ", "department": "Changed department"}
        updated, _ = v.expect("update managed user profile", "PUT", path, changed)
        v.check("profile update preserves identity and password", updated["id"] == staff["id"]
                and updated["created_at"] == staff["created_at"] and updated["full_name"] == "Updated profile"
                and updated["department"] == "Changed department" and updated["is_active"] is True
                and v.mysql("SELECT password_hash FROM users WHERE id=" + str(staff["id"])) == stored_hash)
        v.expect("user no-op PUT succeeds", "PUT", path, profile(updated))
        for label, change in (("invalid role", {"role": "unknown"}), ("short password", {"password": "x"}),
                              ("UTF8 overflow", {"password": "\u0111" * 37}), ("bad email", {"email": "broken"})):
            v.expect("update user rejects " + label, "PUT", path, {**profile(updated), **change}, 400)
        v.expect("update user rejects duplicate name", "PUT", path,
                 {**profile(updated), "username": technician["username"].upper()}, 409)
        v.check("failed user updates preserve all fields", read(v, path) == updated)
        minimal = {key: updated[key] for key in ("username", "full_name", "email", "role")}
        reset, _ = v.expect("PUT clears omitted optional profile fields", "PUT", path, minimal)
        v.check("PUT nullable fields and state defaults", reset["department"] is None and reset["phone"] is None
                and reset["is_active"] is True)
        new_password = "x" * 72
        updated, _ = v.expect("admin resets password at BCrypt byte boundary", "PUT", path,
                              {**minimal, "password": new_password})
        login(v, staff["username"], password, 401)
        new_staff_headers = login(v, staff["username"], new_password)
        locked, _ = v.expect("lock user account", "PUT", path + "/lock")
        v.check("lock returns inactive public profile", locked["is_active"] is False and set(locked) == PUBLIC_USER_FIELDS)
        v.expect("locking account is idempotent", "PUT", path + "/lock")
        v.expect("locked token is immediately denied", "GET", "/api/auth/me", status=401, headers=new_staff_headers)
        login(v, staff["username"], new_password, 401)
        unlocked, _ = v.expect("unlock user account", "PUT", path + "/unlock")
        v.check("unlock restores active state", unlocked["is_active"] is True)
        v.expect("unlocking account is idempotent", "PUT", path + "/unlock")
        login(v, staff["username"], new_password)
        v.expect("explicit profile deactivation", "PUT", path, {**minimal, "is_active": False})
        kept, _ = v.expect("omitted is_active preserves locked state", "PUT", path, minimal)
        v.check("profile PUT cannot implicitly unlock account", kept["is_active"] is False)
        v.expect("unlock after profile deactivation", "PUT", path + "/unlock")
        for identifier in ("0", "-1", "bad", "2147483648"):
            for method, suffix, body in (("GET", "", None), ("PUT", "", minimal), ("PUT", "/lock", None), ("PUT", "/unlock", None)):
                v.expect("managed user validates ID " + identifier + suffix, method,
                         "/api/users/" + identifier + suffix, body, 400)
        for suffix in ("", "/lock", "/unlock"):
            v.expect("missing managed user " + suffix, "PUT", "/api/users/2147483647" + suffix,
                     minimal if not suffix else None, 404)
        self_path = "/api/users/" + str(admin["id"])
        v.expect("admin cannot lock own account", "PUT", self_path + "/lock", status=409)
        v.expect("admin cannot deactivate own profile", "PUT", self_path, {**profile(admin), "is_active": False}, 409)
        v.expect("admin cannot demote own account", "PUT", self_path, {**profile(admin), "role": "staff"}, 409)
        v.check("self-protection leaves admin unchanged", read(v, self_path) == admin)
        v.expect("user DELETE is unsupported", "DELETE", path, status=405)
        v.check("only valid managed users were inserted", len(read(v, "/api/users")) == len(baseline) + 2)
    finally:
        if created_ids:
            v.mysql("DELETE FROM users WHERE id IN (" + ",".join(map(str, created_ids)) + ")")
    v.check("user management preserves all original users", read(v, "/api/users") == baseline)


def verify_warranties(v):
    token = uuid.uuid4().hex[:10]
    initial = precise_report(v, "initial warranty report", "/api/reports/expiring-warranties")
    as_of = date.fromisoformat(initial["as_of"])
    baseline = read(v, "/api/assets")
    categories = []
    assets = []
    try:
        for suffix in ("A", "B"):
            row, _ = v.expect("create warranty category " + suffix, "POST", "/api/categories", {
                "code": "WR-" + suffix + "-" + token, "name": "Warranty " + suffix + " " + token,
            }, 201)
            categories.append(row)
        for index, offset in enumerate((-1, 0, 29, 30, 30, 31, 60, 90, 91, None, 30)):
            category = categories[1] if index == 10 else categories[0]
            row, _ = v.expect("create warranty fixture " + str(index), "POST", "/api/assets", {
                "asset_code": "WR-" + token + "-" + str(index), "name": "Warranty fixture " + str(index),
                "category_id": category["id"], "warranty_expiry_date": (as_of + timedelta(days=offset)).isoformat() if offset is not None else None,
            }, 201)
            assets.append(row)
        def check(days=None, category_id=None):
            params = {}
            if days is not None:
                params["days"] = days
            if category_id is not None:
                params["category_id"] = category_id
            report = precise_report(v, "warranty window " + str(params),
                                    "/api/reports/expiring-warranties" + ("?" + urlencode(params) if params else ""))
            actual_date = date.fromisoformat(report["as_of"])
            window = days if days is not None else 30
            expected = []
            for item in read(v, "/api/assets"):
                if item["warranty_expiry_date"] is None or (category_id is not None and item["category_id"] != category_id):
                    continue
                expiry = date.fromisoformat(item["warranty_expiry_date"])
                if actual_date <= expiry <= actual_date + timedelta(days=window):
                    expected.append({key: item[key] for key in ("id", "asset_code", "name", "category_id", "category", "warranty_expiry_date")}
                                    | {"days_remaining": (expiry - actual_date).days})
            expected.sort(key=lambda row: (row["warranty_expiry_date"], row["id"]))
            v.check("warranty exact fields and inclusive dates", set(report) == {
                "generated_at", "as_of", "days", "through_date", "total", "assets"}
                and report["days"] == window and report["through_date"] == (actual_date + timedelta(days=window)).isoformat())
            v.check("warranty rows, boundaries and ordering agree with independent oracle",
                    report["assets"] == expected and report["total"] == len(expected))
            return report
        check()
        for days in (30, 31, 45, 60, 90):
            check(days, categories[0]["id"])
        check(90, categories[1]["id"])
        zero = check(90, 2147483647)
        v.check("unknown warranty category returns an empty report", zero["total"] == 0 and zero["assets"] == [])
        for query in ({"days": 29}, {"days": 91}, {"days": 0}, {"days": -1}, {"days": "bad"},
                      {"days": "30.5"}, {"category_id": 0}, {"category_id": "1.5"}):
            v.expect("warranty rejects invalid filter " + str(query), "GET", "/api/reports/expiring-warranties?" + urlencode(query), status=400)
    finally:
        if assets:
            v.mysql("DELETE FROM assets WHERE id IN (" + ",".join(str(row["id"]) for row in assets) + ")")
        if categories:
            v.mysql("DELETE FROM categories WHERE id IN (" + ",".join(str(row["id"]) for row in categories) + ")")
    v.check("warranty regression preserves all original assets", read(v, "/api/assets") == baseline)

def verify_maintenance_costs(v):
    token = uuid.uuid4().hex[:10]
    baseline_assets = read(v, "/api/assets")
    baseline_rows = read(v, "/api/maintenances")
    categories, assets, records, bodies = [], [], [], []
    first_day = date.today() - timedelta(days=5)
    try:
        for index in range(2):
            category, _ = v.expect("create cost category " + str(index), "POST", "/api/categories", {
                "code": "COST-" + token + "-" + str(index), "name": "Cost category " + token + "-" + str(index),
            }, 201)
            categories.append(category)
        for index in range(3):
            asset, _ = v.expect("create cost asset " + str(index), "POST", "/api/assets", {
                "asset_code": "COST-" + token + "-" + str(index), "name": "Cost fixture",
                "category_id": categories[0 if index < 2 else 1]["id"],
            }, 201)
            assets.append(asset)
        specifications = [(0, "pending", "0.10"), (0, "done", "0.20"),
                          (1, "in-progress", "1234.56"), (1, "done", "9999999999999.99"),
                          (2, "pending", "5.55")]
        for index, (asset_index, status, cost) in enumerate(specifications):
            body = {"maintenance_code": "COST-M-" + token + "-" + str(index),
                    "asset_id": assets[asset_index]["id"], "title": "Cost regression fixture",
                    "scheduled_date": (first_day + timedelta(days=index)).isoformat(),
                    "completed_date": (first_day + timedelta(days=index)).isoformat() if status == "done" else None,
                    "status": status, "cost": cost}
            record, _ = v.expect("create cost maintenance " + str(index), "POST", "/api/maintenances", body, 201)
            records.append(record)
            bodies.append(body)

        def check(label, params=None):
            params = params or {}
            path = "/api/reports/maintenance-costs" + ("?" + urlencode(params) if params else "")
            report = precise_report(v, label, path)
            status, raw, _ = v.request_binary("GET", "/api/maintenances", {"Accept": "application/json"})
            if status != 200:
                raise AssertionError("Cannot read maintenance cost oracle")
            rows = json.loads(raw, parse_float=Decimal)
            asset_categories = {row["id"]: row["category_id"] for row in read(v, "/api/assets")}
            selected = [row for row in rows
                        if (not params.get("asset_id") or row["asset_id"] == params["asset_id"])
                        and (not params.get("category_id") or asset_categories[row["asset_id"]] == params["category_id"])
                        and (not params.get("status") or row["status"] == params["status"])
                        and (not params.get("from_date") or row["scheduled_date"] >= params["from_date"])
                        and (not params.get("to_date") or row["scheduled_date"] <= params["to_date"])]
            expected_groups = [
                {"status": state, "count": sum(row["status"] == state for row in selected),
                 "total_cost": sum((Decimal(str(row["cost"])) for row in selected if row["status"] == state), Decimal(0))}
                for state in STATES
            ]
            v.check(label + " exact response and currency", set(report) == {
                "generated_at", "total_maintenances", "total_cost", "currency", "by_status"}
                and report["currency"] == "VND")
            v.check(label + " exact decimal sum and count", report["total_maintenances"] == len(selected)
                    and report["total_cost"] == sum((Decimal(str(row["cost"])) for row in selected), Decimal(0)))
            v.check(label + " zero-filled status groups", report["by_status"] == expected_groups)
            return report

        check("global maintenance costs")
        category = {"category_id": categories[0]["id"]}
        own = check("category maintenance costs", category)
        v.check("multiple history records do not multiply maintenance cost", own["total_maintenances"] == 4
                and own["total_cost"] == Decimal("10000000001234.85"))
        for state in STATES:
            check("maintenance cost status " + state, {**category, "status": state})
        for asset in assets:
            check("maintenance cost asset " + asset["asset_code"], {"asset_id": asset["id"]})
        check("maintenance cost combined category asset and status", {
            **category, "asset_id": assets[0]["id"], "status": "done"})
        check("maintenance cost inclusive dates", {**category,
              "from_date": (first_day + timedelta(days=1)).isoformat(),
              "to_date": (first_day + timedelta(days=2)).isoformat()})
        check("maintenance cost single day", {**category, "from_date": first_day.isoformat(), "to_date": first_day.isoformat()})
        check("maintenance cost lower date only", {**category, "from_date": (first_day + timedelta(days=3)).isoformat()})
        check("maintenance cost upper date only", {**category, "to_date": (first_day + timedelta(days=1)).isoformat()})
        zero = check("maintenance cost empty AND filters", {**category, "asset_id": assets[2]["id"]})
        v.check("empty maintenance costs are numeric zero", zero["total_cost"] == 0 and zero["total_maintenances"] == 0)
        check("maintenance cost unknown category", {"category_id": 2147483647})
        check("maintenance cost unknown asset", {"asset_id": 2147483647})
        for values in ({"category_id": 0}, {"category_id": -1}, {"category_id": "1.5"},
                       {"asset_id": 0}, {"asset_id": "bad"}, {"asset_id": "2147483648"},
                       {"status": "active"}, {"status": "DONE"}, {"status": ""},
                       {"from_date": "invalid"}, {"to_date": "2026-02-30"},
                       {"from_date": "2027-01-02", "to_date": "2027-01-01"}):
            v.expect("cost report rejects filter " + str(values), "GET", "/api/reports/maintenance-costs?" + urlencode(values), status=400)
        moved_body = {**bodies[0], "asset_id": assets[2]["id"], "cost": "0.15", "status": "done",
                      "completed_date": first_day.isoformat()}
        v.expect("update maintenance reflected in costs", "PUT", "/api/maintenances/" + str(records[0]["id"]), moved_body)
        moved = check("cost totals follow maintenance reassignment", {"category_id": categories[1]["id"]})
        v.check("moved maintenance costs counted once", moved["total_cost"] == Decimal("5.70") and moved["total_maintenances"] == 2)
        v.expect("delete maintenance reflected in costs", "DELETE", "/api/maintenances/" + str(records[0]["id"]), status=204)
        check("cost totals after maintenance deletion", {"category_id": categories[1]["id"]})
    finally:
        if records:
            v.mysql("DELETE FROM maintenances WHERE id IN (" + ",".join(str(row["id"]) for row in records) + ")")
        if assets:
            v.mysql("DELETE FROM assets WHERE id IN (" + ",".join(str(row["id"]) for row in assets) + ")")
        if categories:
            v.mysql("DELETE FROM categories WHERE id IN (" + ",".join(str(row["id"]) for row in categories) + ")")
    v.check("cost regression preserves seed assets and maintenance", read(v, "/api/assets") == baseline_assets
            and read(v, "/api/maintenances") == baseline_rows)
    check("cost totals restored after fixture cleanup")


def verify_report_users(v):
    verify_admin_users(v)
    verify_warranties(v)
    verify_maintenance_costs(v)