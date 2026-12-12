"""Additional HTTP regression cases run only in verify_api.py's isolated database."""
from datetime import datetime
from decimal import Decimal
from urllib.parse import urlencode
import uuid

MAINTENANCE_FIELDS = (
    "maintenance_code", "asset_id", "technician_id", "title", "maintenance_type",
    "scheduled_date", "completed_date", "status", "cost", "notes", "service_provider", "result",
)


def read(v, path):
    status, data, _ = v.request("GET", path)
    if status != 200:
        raise AssertionError(f"Regression oracle {path} returned {status}: {data}")
    return data


def maintenance_body(record):
    return {key: record[key] for key in MAINTENANCE_FIELDS}


def verify_maintenance_mutations(v):
    token = uuid.uuid4().hex[:10]
    baseline_assets = read(v, "/api/assets")
    baseline_rows = read(v, "/api/maintenances")
    category_id = read(v, "/api/categories")[0]["id"]
    technician_id = int(v.mysql("SELECT id FROM users WHERE role='technician' AND is_active=TRUE ORDER BY id LIMIT 1"))
    staff_id = int(v.mysql("SELECT id FROM users WHERE role='staff' ORDER BY id LIMIT 1"))
    v.mysql(
        "INSERT INTO users (username,full_name,email,password_hash,role,is_active) "
        f"SELECT 'reg_inactive_{token}','Regression inactive','reg-{token}@example.invalid',"
        "password_hash,'technician',FALSE FROM users WHERE role='admin' ORDER BY id LIMIT 1"
    )
    inactive_id = int(v.mysql(f"SELECT id FROM users WHERE username='reg_inactive_{token}'"))
    asset_a, _ = v.expect("regression create first asset", "POST", "/api/assets", {
        "asset_code": "REG-A-" + token, "name": "Mutation asset A",
        "category_id": category_id, "status": "active",
    }, 201)
    asset_b, _ = v.expect("regression create second asset", "POST", "/api/assets", {
        "asset_code": "REG-B-" + token, "name": "Mutation asset B",
        "category_id": category_id, "status": "broken",
    }, 201)
    original = {
        "maintenance_code": "REG-M1-" + token, "asset_id": asset_a["id"],
        "technician_id": technician_id, "title": "Original maintenance",
        "maintenance_type": "routine", "scheduled_date": "2026-12-20",
        "completed_date": None, "status": "pending", "cost": "10.25",
        "notes": "Original notes", "service_provider": "Provider", "result": "Initial result",
    }
    first, _ = v.expect("regression create maintenance for mutation", "POST", "/api/maintenances", original, 201)
    other, _ = v.expect("regression create duplicate-code fixture", "POST", "/api/maintenances", {
        **original, "maintenance_code": "REG-M2-" + token,
    }, 201)
    path = "/api/maintenances/" + str(first["id"])
    changed = {
        **original, "maintenance_code": "  REG-UPDATED-" + token + "  ",
        "asset_id": asset_b["id"], "title": "  Updated maintenance  ",
        "maintenance_type": "repair", "status": "done", "completed_date": "2026-12-19",
        "cost": "1234567.89", "notes": "Updated notes",
        "service_provider": "Updated provider", "result": "Completed early",
    }
    updated, _ = v.expect("PUT maintenance accepts full replacement", "PUT", path, changed)
    expected = {**changed, "maintenance_code": changed["maintenance_code"].strip(), "title": "Updated maintenance"}
    v.check("PUT maintenance saves every field", all(
        updated[key] == expected[key] for key in MAINTENANCE_FIELDS if key != "cost"
    ) and Decimal(str(updated["cost"])) == Decimal("1234567.89"))
    v.check("PUT maintenance refreshes joined asset and technician",
            updated["asset_id"] == asset_b["id"] and updated["asset_code"] == asset_b["asset_code"]
            and bool(updated["technician_name"]))
    v.check("PUT maintenance preserves identity and creation timestamp",
            updated["id"] == first["id"] and updated["created_at"] == first["created_at"])
    v.check("PUT maintenance does not change either asset status",
            read(v, "/api/assets/" + str(asset_a["id"]))["status"] == "active"
            and read(v, "/api/assets/" + str(asset_b["id"]))["status"] == "broken")
    matches = read(v, "/api/maintenances?" + urlencode({"asset_id": asset_b["id"], "status": "done"}))
    v.check("PUT maintenance appears under new asset and status filters",
            [row["id"] for row in matches] == [first["id"]])
    old_matches = read(v, "/api/maintenances?" + urlencode({"asset_id": asset_a["id"]}))
    v.check("PUT maintenance leaves original asset filter", [row["id"] for row in old_matches] == [other["id"]])
    same, _ = v.expect("no-op PUT maintenance remains successful", "PUT", path, maintenance_body(updated))
    v.check("no-op PUT maintenance preserves the stored record", same == updated)
    invalid = [
        ("blank code", {"maintenance_code": "  "}),
        ("overlong code", {"maintenance_code": "x" * 51}),
        ("blank title", {"title": " "}),
        ("overlong title", {"title": "x" * 256}),
        ("invalid asset", {"asset_id": 2147483647}),
        ("zero asset", {"asset_id": 0}),
        ("fractional asset", {"asset_id": 1.5}),
        ("invalid technician", {"technician_id": 2147483647}),
        ("staff technician", {"technician_id": staff_id}),
        ("inactive technician", {"technician_id": inactive_id}),
        ("zero technician", {"technician_id": 0}),
        ("bad type", {"maintenance_type": "unsupported"}),
        ("bad status", {"status": "active"}),
        ("missing scheduled date", {"scheduled_date": None}),
        ("bad scheduled date", {"scheduled_date": "2026-02-30"}),
        ("done without completion", {"completed_date": None}),
        ("pending with completion", {"status": "pending"}),
        ("negative cost", {"cost": "-0.01"}),
        ("cost precision", {"cost": "1.001"}),
        ("cost overflow", {"cost": "10000000000000.00"}),
        ("overlong notes", {"notes": "x" * 16001}),
        ("overlong result", {"result": "x" * 16001}),
        ("overlong provider", {"service_provider": "x" * 151}),
        ("readonly id", {"id": first["id"]}),
        ("readonly timestamps", {"updated_at": first["updated_at"]}),
        ("unknown property", {"unexpected": True}),
    ]
    for label, values in invalid:
        v.expect("PUT maintenance rejects " + label, "PUT", path, {**maintenance_body(updated), **values}, 400)
    v.expect("PUT maintenance requires mandatory fields", "PUT", path, {}, 400)
    v.expect("PUT maintenance rejects case-insensitive duplicate code", "PUT", path,
             {**maintenance_body(updated), "maintenance_code": " " + other["maintenance_code"].lower() + " "}, 409)
    v.check("rejected maintenance updates leave complete record unchanged", read(v, path) == updated)
    v.check("duplicate maintenance target remains unchanged",
            read(v, "/api/maintenances/" + str(other["id"])) == other)
    for method in ("PUT", "DELETE"):
        for identifier, status in (("0", 400), ("-1", 400), ("bad-id", 400), ("2147483648", 400), ("2147483647", 404)):
            v.expect(method + " maintenance validates id " + identifier, method,
                     "/api/maintenances/" + identifier,
                     maintenance_body(updated) if method == "PUT" else None, status)
    minimal = {
        "maintenance_code": updated["maintenance_code"], "asset_id": asset_b["id"],
        "title": "Reset optional fields", "scheduled_date": "2026-12-21",
    }
    reset, _ = v.expect("PUT maintenance applies full-replacement defaults", "PUT", path, minimal)
    v.check("omitted maintenance fields reset to defaults and NULL",
            reset["status"] == "pending" and reset["maintenance_type"] == "routine"
            and Decimal(str(reset["cost"])) == 0
            and all(reset[key] is None for key in ("technician_id", "technician_name", "completed_date",
                                                   "notes", "service_provider", "result")))
    v.expect("remaining maintenance blocks deleting its asset", "DELETE", "/api/assets/" + str(asset_b["id"]), status=409)
    _, headers = v.expect("DELETE maintenance returns 204", "DELETE", path, status=204)
    v.check("DELETE maintenance removes only selected record",
            read(v, "/api/maintenances/" + str(other["id"])) == other)
    v.expect("deleted maintenance detail returns 404", "GET", path, status=404)
    v.expect("repeated DELETE maintenance returns 404", "DELETE", path, status=404)
    v.expect("PUT deleted maintenance returns 404", "PUT", path, minimal, 404)
    v.check("deleted maintenance disappears from filtered collection",
            read(v, "/api/maintenances?" + urlencode({"asset_id": asset_b["id"]})) == [])
    v.expect("asset becomes deletable after its last maintenance is deleted",
             "DELETE", "/api/assets/" + str(asset_b["id"]), status=204)
    v.expect("delete second regression maintenance", "DELETE", "/api/maintenances/" + str(other["id"]), status=204)
    v.expect("delete first regression asset", "DELETE", "/api/assets/" + str(asset_a["id"]), status=204)
    v.mysql("DELETE FROM users WHERE id=" + str(inactive_id))
    v.check("maintenance regression preserves original assets and history",
            read(v, "/api/assets") == baseline_assets and read(v, "/api/maintenances") == baseline_rows)


def verify_reports(v):
    token = uuid.uuid4().hex[:10]
    baseline_assets = read(v, "/api/assets")
    baseline_categories = read(v, "/api/categories")
    baseline_maintenances = read(v, "/api/maintenances")

    def check_report(label, params=None):
        params = params or {}
        query = "?" + urlencode(params) if params else ""
        report, headers = v.expect(label, "GET", "/api/reports/overview" + query)
        assets = read(v, "/api/assets")
        categories = read(v, "/api/categories")
        maintenances = read(v, "/api/maintenances")
        selected = [item for item in assets
                    if (not params.get("category_id") or item["category_id"] == int(params["category_id"]))
                    and (not params.get("status") or item["status"] == params["status"])]
        groups = [item for item in categories
                  if not params.get("category_id") or item["id"] == int(params["category_id"])]
        ids = {item["id"] for item in selected}
        relevant = [item for item in maintenances if item["asset_id"] in ids]
        expected_groups = []
        for category in groups:
            rows = [item for item in selected if item["category_id"] == category["id"]]
            expected_groups.append({
                "category_id": category["id"], "category": category["name"], "total": len(rows),
                **{status: sum(item["status"] == status for item in rows)
                   for status in ("active", "maintenance", "broken")},
            })
        expected_assets = {
            "total": len(selected),
            **{status: sum(item["status"] == status for item in selected)
               for status in ("active", "maintenance", "broken")},
        }
        expected_maintenances = {
            "total": len(relevant), "pending": sum(item["status"] == "pending" for item in relevant),
            "in_progress": sum(item["status"] == "in-progress" for item in relevant),
            "done": sum(item["status"] == "done" for item in relevant),
        }
        v.check(label + " exact response fields", set(report) == {"generated_at", "assets", "categories", "maintenances"})
        generated = datetime.fromisoformat(report["generated_at"].replace("Z", "+00:00"))
        v.check(label + " timestamp is UTC and response disables caching",
                generated.utcoffset() is not None and generated.utcoffset().total_seconds() == 0
                and "no-store" in headers.get("Cache-Control", "").lower())
        v.check(label + " asset counts agree with collection", report["assets"] == expected_assets)
        v.check(label + " category counts and ordering agree with collection", report["categories"] == expected_groups)
        v.check(label + " maintenance counts agree with selected assets", report["maintenances"] == expected_maintenances)
        return report

    check_report("initial overview report")
    first_category, _ = v.expect("create report category", "POST", "/api/categories", {
        "code": "REG-RPT-" + token, "name": "Report category " + token,
    }, 201)
    empty_category, _ = v.expect("create empty report category", "POST", "/api/categories", {
        "code": "REG-ZERO-" + token, "name": "Empty report category " + token,
    }, 201)
    fixtures = []
    for index, status in enumerate(("active", "maintenance", "broken")):
        asset, _ = v.expect("create report asset " + status, "POST", "/api/assets", {
            "asset_code": "REG-RPT-" + str(index) + "-" + token,
            "name": "Report asset " + status, "category_id": first_category["id"], "status": status,
        }, 201)
        fixtures.append(asset)
    records = []
    for index, status in enumerate(("pending", "in-progress", "done", "done")):
        record, _ = v.expect("create report maintenance " + str(index), "POST", "/api/maintenances", {
            "maintenance_code": "REG-RPT-M" + str(index) + "-" + token,
            "asset_id": fixtures[index % 3]["id"], "title": "Report maintenance",
            "scheduled_date": "2026-12-20", "completed_date": "2026-12-19" if status == "done" else None,
            "status": status, "cost": "9999999999999.99" if index == 0 else "0.00",
        }, 201)
        records.append(record)
    report = check_report("report after fixture creation", {"category_id": first_category["id"]})
    v.check("multiple maintenance rows do not multiply asset counts",
            report["assets"] == {"total": 3, "active": 1, "maintenance": 1, "broken": 1}
            and report["maintenances"] == {"total": 4, "pending": 1, "in_progress": 1, "done": 2})
    for status in ("active", "maintenance", "broken"):
        check_report("report status filter " + status, {"status": status})
        check_report("report combined filter " + status, {"category_id": first_category["id"], "status": status})
    zero = check_report("report empty category", {"category_id": empty_category["id"]})
    v.check("existing empty category remains visible with zero counts",
            len(zero["categories"]) == 1 and zero["assets"]["total"] == zero["maintenances"]["total"] == 0)
    check_report("report unknown category", {"category_id": 2147483647})
    check_report("report unknown category with valid status", {"category_id": 2147483647, "status": "active"})
    check_report("report blank optional numeric category", {"category_id": ""})
    for values in (
        {"category_id": 0}, {"category_id": -1}, {"category_id": "1.5"},
        {"category_id": "invalid"}, {"category_id": "2147483648"},
        {"status": ""}, {"status": "pending"}, {"status": "ACTIVE"},
        {"status": "active "}, {"status": "x' OR 1=1 --"},
    ):
        v.expect("report rejects invalid query " + str(values), "GET",
                 "/api/reports/overview?" + urlencode(values), status=400)
    v.expect("report endpoint is read-only", "POST", "/api/reports/overview", {}, 405)

    changed, _ = v.expect("change maintenance for report regression", "PUT",
                         "/api/maintenances/" + str(records[0]["id"]), {
                             **maintenance_body(records[0]), "asset_id": fixtures[2]["id"],
                             "status": "done", "completed_date": "2026-12-18",
                         })
    after_put = check_report("report reflects maintenance reassignment and completion",
                             {"category_id": first_category["id"], "status": "broken"})
    v.check("report counts transferred completed maintenance exactly once",
            after_put["maintenances"] == {"total": 2, "pending": 0, "in_progress": 0, "done": 2})
    v.expect("delete maintenance for report regression", "DELETE",
             "/api/maintenances/" + str(changed["id"]), status=204)
    after_delete = check_report("report reflects maintenance deletion",
                                {"category_id": first_category["id"], "status": "broken"})
    v.check("report no longer counts deleted maintenance", after_delete["maintenances"]["total"] == 1)
    moved_asset = fixtures[2]
    v.expect("move report asset to another category and status", "PUT",
             "/api/assets/" + str(moved_asset["id"]), {
                 "asset_code": moved_asset["asset_code"], "name": moved_asset["name"],
                 "category_id": empty_category["id"], "status": "active",
             })
    moved = check_report("report follows changed asset category and status",
                         {"category_id": empty_category["id"], "status": "active"})
    v.check("report transfers asset and its history to new filter",
            moved["assets"] == {"total": 1, "active": 1, "maintenance": 0, "broken": 0}
            and moved["maintenances"] == {"total": 1, "pending": 0, "in_progress": 0, "done": 1})
    previous = check_report("report removes moved asset from original filter",
                            {"category_id": first_category["id"], "status": "broken"})
    v.check("original report filter no longer includes moved asset or history",
            previous["assets"]["total"] == previous["maintenances"]["total"] == 0)
    for record in records[1:]:
        v.expect("cleanup report maintenance " + str(record["id"]), "DELETE",
                 "/api/maintenances/" + str(record["id"]), status=204)
    for asset in fixtures:
        v.expect("cleanup report asset " + str(asset["id"]), "DELETE", "/api/assets/" + str(asset["id"]), status=204)
    for category in (first_category, empty_category):
        v.expect("cleanup report category " + str(category["id"]), "DELETE",
                 "/api/categories/" + str(category["id"]), status=204)
    final = check_report("report after cleanup")
    v.check("report regression preserves all original collections",
            read(v, "/api/assets") == baseline_assets
            and read(v, "/api/categories") == baseline_categories
            and read(v, "/api/maintenances") == baseline_maintenances)
    v.check("report cleanup restores baseline totals",
            final["assets"]["total"] == len(baseline_assets)
            and final["maintenances"]["total"] == len(baseline_maintenances))
