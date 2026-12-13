"""Integration checks for the core schema, catalog and additive seed migrations (Python stdlib + Docker)."""
import argparse
import re
import secrets
import subprocess
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TABLES = ("users", "categories", "assets", "maintenances")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--image", default="mysql:8.0", help="MySQL Docker image (default: mysql:8.0)")
args = parser.parse_args()
container = "security-schema-check-" + uuid.uuid4().hex[:12]
password = secrets.token_hex(16)
passed = 0


def command(arguments, source=None):
    return subprocess.run(arguments, input=source, text=True, encoding="utf-8",
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)


def sql(source, database="security_asset_db", error=None, headers=False):
    arguments = ["docker", "exec", "-i", "-e", "MYSQL_PWD=" + password, container,
                 "mysql", "-uroot", "--batch", "--raw", "--default-character-set=utf8mb4"]
    if not headers:
        arguments.append("--skip-column-names")
    if database:
        arguments.append(database)
    result = command(arguments, source)
    if error is not None:
        if result.returncode == 0 or not re.search(r"ERROR " + str(error) + r"\b", result.stderr):
            raise AssertionError(f"Expected MySQL error {error}: {result.stdout} {result.stderr}")
    elif result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout.strip()


def check(label, condition=True):
    global passed
    if not condition:
        raise AssertionError(label)
    passed += 1
    print(f"PASS {label}", flush=True)


def rejects(label, statement, error, database):
    sql("START TRANSACTION;\n" + statement + ";\nROLLBACK;", database, error=error)
    check(label)


def signature(database):
    tables = "'users','categories','assets','maintenances'"
    statements = [
        f"SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES "
        f"WHERE TABLE_SCHEMA='{database}' AND TABLE_NAME IN ({tables}) ORDER BY TABLE_NAME",
        f"SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,EXTRA,COLLATION_NAME "
        f"FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='{database}' "
        f"AND TABLE_NAME IN ({tables}) ORDER BY TABLE_NAME,ORDINAL_POSITION",
        f"SELECT TABLE_NAME,CONSTRAINT_NAME,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE "
        f"FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA='{database}' "
        f"ORDER BY TABLE_NAME,CONSTRAINT_NAME",
        f"SELECT CONSTRAINT_NAME,CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS "
        f"WHERE CONSTRAINT_SCHEMA='{database}' ORDER BY CONSTRAINT_NAME",
        f"SELECT TABLE_NAME,INDEX_NAME,NON_UNIQUE,SEQ_IN_INDEX,COLUMN_NAME "
        f"FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='{database}' "
        f"AND (INDEX_NAME LIKE 'idx_%' OR INDEX_NAME IN "
        f"('PRIMARY','username','email','code','name','asset_code','maintenance_code')) "
        f"ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX",
    ]
    return tuple(sql(statement, database) for statement in statements)


def records(database):
    # Compare all legacy business fields except category normalization/password placeholders/timestamps.
    columns = {
        "users": "id,username,full_name,email,role,department,phone,is_active",
        "categories": "id,code,name,description",
        "assets": "id,asset_code,name,assigned_user_id,location,status,purchase_date,warranty,serial,description",
        "maintenances": "id,maintenance_code,asset_id,technician_id,title,maintenance_type,"
                        "scheduled_date,completed_date,status,cost,notes",
    }
    return tuple(sql(f"SELECT {columns[table]} FROM {table} ORDER BY id", database) for table in TABLES)


def business_checks(database):
    suffix = " [" + database + "]"
    cases = [
        ("username unique ignoring case", "UPDATE users SET username='ADMIN' WHERE username='tech_nguyena'", 1062),
        ("email unique", "UPDATE users SET email='admin@security-asset.local' WHERE username='tech_nguyena'", 1062),
        ("asset code unique", "UPDATE assets SET asset_code='CAM-001' WHERE asset_code='CAM-002'", 1062),
        ("maintenance code unique", "UPDATE maintenances SET maintenance_code='MNT-001' WHERE maintenance_code='MNT-002'", 1062),
        ("required asset category", "UPDATE assets SET category_id=NULL WHERE asset_code='CAM-001'", 1048),
        ("category FK", "UPDATE assets SET category_id=-1 WHERE asset_code='CAM-001'", 1452),
        ("assigned user FK", "UPDATE assets SET assigned_user_id=-1 WHERE asset_code='CAM-001'", 1452),
        ("maintenance asset FK", "UPDATE maintenances SET asset_id=-1 WHERE maintenance_code='MNT-001'", 1452),
        ("technician FK", "UPDATE maintenances SET technician_id=-1 WHERE maintenance_code='MNT-001'", 1452),
        ("preserve history when deleting asset", "DELETE FROM assets WHERE asset_code='CAM-001'", 1451),
        ("protect category in use", "DELETE FROM categories WHERE code='CAM'", 1451),
        ("nonnegative purchase price", "UPDATE assets SET purchase_price=-1 WHERE asset_code='CAM-001'", 3819),
        ("nonnegative maintenance cost", "UPDATE maintenances SET cost=-1 WHERE maintenance_code='MNT-001'", 3819),
        ("warranty date order", "UPDATE assets SET purchase_date='2026-01-10', warranty_expiry_date='2026-01-09' WHERE asset_code='CAM-001'", 3819),
        ("positive suggested interval", "UPDATE categories SET maintenance_interval_days=0 WHERE code='CAM'", 3819),
        ("boolean active flag", "UPDATE users SET is_active=2 WHERE username='admin'", 3819),
        ("nonblank user identity", "UPDATE users SET username='   ' WHERE username='admin'", 3819),
        ("nonblank category identity", "UPDATE categories SET name='   ' WHERE code='CAM'", 3819),
        ("nonblank asset identity", "UPDATE assets SET name='   ' WHERE asset_code='CAM-001'", 3819),
        ("nonblank maintenance identity", "UPDATE maintenances SET title='   ' WHERE maintenance_code='MNT-001'", 3819),
        ("done requires completion date", "UPDATE maintenances SET status='done', completed_date=NULL WHERE maintenance_code='MNT-002'", 3819),
        ("pending must not have completion date", "UPDATE maintenances SET status='pending', completed_date='2026-11-08' WHERE maintenance_code='MNT-002'", 3819),
        ("asset status enum", "UPDATE assets SET status='invalid' WHERE asset_code='CAM-001'", 1265),
    ]
    for label, statement, error in cases:
        rejects(label + suffix, statement, error, database)

    result = sql("START TRANSACTION; UPDATE maintenances SET status='done', completed_date='2026-11-01' "
                 "WHERE maintenance_code='MNT-002'; SELECT status,completed_date FROM maintenances "
                 "WHERE maintenance_code='MNT-002'; ROLLBACK;", database)
    check("early completion allowed" + suffix, result == "done\t2026-11-01")
    result = sql("START TRANSACTION; UPDATE assets SET assigned_user_id=NULL,purchase_price=NULL,"
                 "purchase_date=NULL,warranty_expiry_date=NULL,manufacturer=NULL "
                 "WHERE asset_code='CAM-001'; UPDATE maintenances SET technician_id=NULL "
                 "WHERE maintenance_code='MNT-002'; SELECT COUNT(*) FROM assets "
                 "WHERE asset_code='CAM-001' AND assigned_user_id IS NULL; ROLLBACK;", database)
    check("unknown details and unassigned work allowed" + suffix, result == "1")
    result = sql("START TRANSACTION; INSERT INTO users (username,full_name,email,password_hash) "
                 "VALUES ('delete_test','Kiểm tra','delete-test@example.local','test-hash'); "
                 "SET @test_user_id=LAST_INSERT_ID(); "
                 "UPDATE assets SET assigned_user_id=@test_user_id WHERE asset_code='CAM-001'; "
                 "UPDATE maintenances SET technician_id=@test_user_id WHERE maintenance_code='MNT-001'; "
                 "DELETE FROM users WHERE id=@test_user_id; "
                 "SELECT assigned_user_id IS NULL FROM assets WHERE asset_code='CAM-001'; "
                 "SELECT technician_id IS NULL FROM maintenances WHERE maintenance_code='MNT-001'; "
                 "ROLLBACK;", database)
    check("deleting user clears assignment and preserves records" + suffix, result == "1\n1")


def full_records(database):
    return tuple(sql(f"SELECT * FROM {table} ORDER BY id", database) for table in TABLES)


def catalog_checks(database, expanded=True):
    suffix = " [" + database + "]"
    codes = sql("SELECT code FROM categories ORDER BY code", database).splitlines()
    expected = ["ACC", "CAM", "FIRE", "NET", "REC", "SEC", "SEN", "UPS"]
    if expanded:
        expected += ["COM", "SPC", "SRV"]
    check("catalog has all expected category codes" + suffix, codes == sorted(expected))
    check("new catalog names and intervals" + suffix,
          sql("SELECT code,name,maintenance_interval_days FROM categories "
              "WHERE code IN ('REC','UPS','FIRE') ORDER BY code", database)
          == "FIRE\tThiết bị báo cháy\t30\nREC\tĐầu ghi hình\t180\nUPS\tBộ lưu điện\t90")
    check("catalog extension keeps existing asset classifications" + suffix,
          sql("SELECT a.asset_code,c.code FROM assets a JOIN categories c ON c.id=a.category_id "
              "WHERE a.asset_code IN ('NET-012','NET-013') ORDER BY a.asset_code", database)
          == "NET-012\tNET\nNET-013\tNET")


def preserves_records(before, after):
    return all(set(old.splitlines()).issubset(set(new.splitlines())) for old, new in zip(before, after))


def seed_checks(database):
    suffix = " [" + database + "]"
    counts = sql("SELECT (SELECT COUNT(*) FROM users),(SELECT COUNT(*) FROM categories),"
                 "(SELECT COUNT(*) FROM assets),(SELECT COUNT(*) FROM maintenances)", database)
    check("expanded seed counts 5 users / 11 categories / 50 assets / 20 maintenances" + suffix,
          counts == "5\t11\t50\t20")
    check("all eleven categories contain demo equipment" + suffix,
          sql("SELECT COUNT(DISTINCT category_id) FROM assets", database) == "11")
    check("server communication and specialized catalog names and intervals" + suffix,
          sql("SELECT code,name,maintenance_interval_days FROM categories "
              "WHERE code IN ('SRV','COM','SPC') ORDER BY code", database)
          == "COM\tTruyền tin\t90\nSPC\tChuyên dụng\t90\nSRV\tMáy chủ\t90")
    check("35 added assets include management purchase and warranty details" + suffix,
          sql("SELECT COUNT(*) FROM assets WHERE serial LIKE 'DEMO-%' "
              "AND assigned_user_id IS NOT NULL AND location IS NOT NULL AND description IS NOT NULL "
              "AND manufacturer IS NOT NULL AND model IS NOT NULL AND supplier IS NOT NULL "
              "AND purchase_price > 0 AND warranty_expiry_date >= purchase_date", database) == "35")
    check("seed covers all asset and maintenance statuses and maintenance types" + suffix,
          sql("SELECT COUNT(DISTINCT status) FROM assets", database) == "3"
          and sql("SELECT COUNT(DISTINCT status),COUNT(DISTINCT maintenance_type) FROM maintenances", database) == "3\t4")
    check("new categories have linked maintenance history" + suffix,
          sql("SELECT COUNT(DISTINCT c.code) FROM maintenances m JOIN assets a ON a.id=m.asset_id "
              "JOIN categories c ON c.id=a.category_id WHERE c.code IN ('SRV','COM','SPC')", database) == "3")
    check("all seeded maintenance technicians are active technicians" + suffix,
          sql("SELECT COUNT(*) FROM maintenances m LEFT JOIN users u ON u.id=m.technician_id "
              "WHERE u.id IS NULL OR u.role <> 'technician' OR u.is_active <> TRUE", database) == "0")


created = False
try:
    print("Starting isolated MySQL container: " + container, flush=True)
    result = command(["docker", "run", "--detach", "--rm", "--name", container,
                      "--env", "MYSQL_ROOT_PASSWORD=" + password,
                      "--tmpfs", "/var/lib/mysql", args.image,
                      "--character-set-server=utf8mb4", "--collation-server=utf8mb4_unicode_ci"])
    if result.returncode:
        raise RuntimeError(result.stderr)
    created = True
    deadline = time.monotonic() + 120
    while True:
        ready = command(["docker", "exec", "-e", "MYSQL_PWD=" + password, container,
                         "mysqladmin", "-h127.0.0.1", "-uroot", "ping", "--silent"])
        if ready.returncode == 0:
            break
        if time.monotonic() > deadline:
            logs = command(["docker", "logs", "--tail", "40", container])
            raise RuntimeError("MySQL did not become ready.\n" + logs.stdout + logs.stderr)
        time.sleep(1)
    print("MySQL " + sql("SELECT VERSION()", database=None), flush=True)
    init = (ROOT / "database/init.sql").read_text(encoding="utf-8")
    migration = (ROOT / "database/migrations/001_complete_core_schema.sql").read_text(encoding="utf-8")
    catalog_migration = (ROOT / "database/migrations/002_expand_security_categories.sql").read_text(encoding="utf-8")
    seed_migration = (ROOT / "database/migrations/003_expand_demo_seed.sql").read_text(encoding="utf-8")
    legacy = (ROOT / "database/tests/fixtures/legacy-init.sql").read_text(encoding="utf-8")
    sql(init, database=None)
    seed_checks("security_asset_db")
    check("exactly four core tables", sql("SELECT COUNT(*) FROM information_schema.TABLES "
          "WHERE TABLE_SCHEMA='security_asset_db'") == "4")
    check("Vietnamese round trip", sql("SELECT full_name FROM users WHERE username='tech_nguyena'") == "Nguyễn Văn A")
    hashes = sql("SELECT password_hash FROM users").splitlines()
    check("valid bcrypt demo hash format", all(re.fullmatch(r"\$2b\$12\$[./A-Za-z0-9]{53}", value) for value in hashes))
    fresh_signature = signature("security_asset_db")
    business_checks("security_asset_db")
    catalog_checks("security_asset_db")
    fresh_records = full_records("security_asset_db")
    sql(catalog_migration, database=None)
    sql(catalog_migration, database=None)
    check("catalog migration is a no-op on current fresh seed",
          full_records("security_asset_db") == fresh_records)
    sql(seed_migration, database=None)
    sql(seed_migration, database=None)
    check("seed migration is a no-op on the expanded fresh database including timestamps",
          full_records("security_asset_db") == fresh_records)


    # Schema checks remain independent of the backend implementation.
    # Actual HTTP compatibility is covered by backend/scripts/verify_api.py.
    query = ("SELECT a.*, c.name AS category FROM assets a "
             "JOIN categories c ON c.id=a.category_id "
             "ORDER BY a.created_at DESC, a.id DESC")
    api_result = sql(query, headers=True).splitlines()
    check("category JOIN returns 50 assets and category label",
          len(api_result) == 51 and "category" in api_result[0].split("\t"))
    sql(init, database=None)
    check("seed replay does not duplicate rows",
          sql("SELECT COUNT(*) FROM assets") == "50" and sql("SELECT COUNT(*) FROM maintenances") == "20")

    migrated_db = "legacy_schema_test"
    sql(legacy.replace("security_asset_db", migrated_db), database=None)
    sql("UPDATE assets SET name='Tài sản tùy chỉnh' WHERE asset_code='CAM-001'; "
        "UPDATE categories SET name='Camera cập nhật' WHERE code='CAM'; "
        "UPDATE assets SET category_id=NULL WHERE asset_code='SEC-002'; "
        "UPDATE users SET password_hash='custom_hash_keep' WHERE username='admin';", migrated_db)
    before = records(migrated_db)
    sql(migration.replace("security_asset_db", migrated_db), database=None)
    check("migration preserves legacy business data", records(migrated_db) == before)
    check("migration and fresh init produce same schema", signature(migrated_db) == fresh_signature)
    check("migration preserves custom password hash",
          sql("SELECT password_hash FROM users WHERE username='admin'", migrated_db) == "custom_hash_keep")
    check("migration replaces only placeholder demo hashes",
          sql("SELECT COUNT(*) FROM users WHERE LENGTH(password_hash)=60", migrated_db) == "4")
    check("migration backfills missing category",
          sql("SELECT c.code FROM assets a JOIN categories c ON c.id=a.category_id "
              "WHERE a.asset_code='SEC-002'", migrated_db) == "SEC")
    migrated_api = sql(query, migrated_db, headers=True).splitlines()
    check("API reads renamed category after migration",
          len(migrated_api) == 16 and any("Camera cập nhật" in line for line in migrated_api[1:]))
    business_checks(migrated_db)

    before_catalog = full_records(migrated_db)
    original_categories = sql("SELECT * FROM categories ORDER BY id", migrated_db)
    sql(catalog_migration.replace("security_asset_db", migrated_db), database=None)
    after_catalog = full_records(migrated_db)
    check("catalog migration preserves users assets and maintenance including timestamps",
          before_catalog[0] == after_catalog[0] and before_catalog[2:] == after_catalog[2:])
    check("catalog migration preserves all original category data",
          sql("SELECT * FROM categories WHERE code IN ('CAM','ACC','SEN','NET','SEC') ORDER BY id",
              migrated_db) == original_categories)
    check("catalog migration does not change schema", signature(migrated_db) == fresh_signature)
    catalog_checks(migrated_db, expanded=False)
    sql(catalog_migration.replace("security_asset_db", migrated_db), database=None)
    check("catalog migration is idempotent on upgraded legacy data",
          full_records(migrated_db) == after_catalog)

    before_seed = full_records(migrated_db)
    sql(seed_migration.replace("security_asset_db", migrated_db), database=None)
    after_seed = full_records(migrated_db)
    check("seed migration preserves every legacy record including timestamps",
          preserves_records(before_seed, after_seed))
    check("seed migration leaves schema unchanged", signature(migrated_db) == fresh_signature)
    seed_checks(migrated_db)
    catalog_checks(migrated_db)
    sql(seed_migration.replace("security_asset_db", migrated_db), database=None)
    check("seed migration is idempotent on upgraded legacy data", full_records(migrated_db) == after_seed)

    custom_db = "custom_catalog_test"
    sql(legacy.replace("security_asset_db", custom_db), database=None)
    sql(migration.replace("security_asset_db", custom_db), database=None)
    sql("INSERT INTO categories (code,name,description,maintenance_interval_days) VALUES "
        "('REC','Đầu ghi tùy chỉnh','Mô tả giữ nguyên',365),"
        "('ALT-UPS','Bộ lưu điện','Nguồn điện tùy chỉnh',45);", custom_db)
    custom_before = full_records(custom_db)
    custom_categories = sql("SELECT * FROM categories ORDER BY id", custom_db)
    sql(catalog_migration.replace("security_asset_db", custom_db), database=None)
    custom_after = full_records(custom_db)
    check("catalog migration preserves conflicting code and name including timestamps",
          sql("SELECT * FROM categories WHERE code <> 'FIRE' ORDER BY id", custom_db)
          == custom_categories)
    check("catalog migration skips duplicate names under other codes",
          sql("SELECT COUNT(*) FROM categories WHERE code='UPS'", custom_db) == "0"
          and sql("SELECT COUNT(*) FROM categories WHERE name='Bộ lưu điện'", custom_db) == "1")
    check("catalog migration inserts remaining nonconflicting category",
          sql("SELECT name,maintenance_interval_days FROM categories WHERE code='FIRE'", custom_db)
          == "Thiết bị báo cháy\t30")
    check("catalog migration leaves other core records untouched with conflicts",
          custom_before[0] == custom_after[0] and custom_before[2:] == custom_after[2:])
    sql(catalog_migration.replace("security_asset_db", custom_db), database=None)
    check("catalog conflict handling is idempotent", full_records(custom_db) == custom_after)

    custom_seed_db = "custom_seed_test"
    sql(legacy.replace("security_asset_db", custom_seed_db), database=None)
    sql(migration.replace("security_asset_db", custom_seed_db), database=None)
    sql(catalog_migration.replace("security_asset_db", custom_seed_db), database=None)
    sql("INSERT INTO categories (code,name,description,maintenance_interval_days) VALUES "
        "('SRV','Máy chủ tùy chỉnh','Giữ cấu hình riêng',365),"
        "('ALT-COM','Truyền tin','Danh mục tên trùng giữ nguyên',45); "
        "INSERT INTO assets (asset_code,name,category_id,status,description) "
        "SELECT 'CAM-005','Thiết bị riêng trùng mã',id,'broken','Không ghi đè tài sản' "
        "FROM categories WHERE code='CAM'; "
        "INSERT INTO maintenances (maintenance_code,asset_id,title,scheduled_date,status,notes) "
        "SELECT 'MNT-007',id,'Phiếu riêng trùng mã','2026-12-31','pending','Giữ lịch sử riêng' "
        "FROM assets WHERE asset_code='CAM-001';", custom_seed_db)
    before_custom_seed = full_records(custom_seed_db)
    sql(seed_migration.replace("security_asset_db", custom_seed_db), database=None)
    after_custom_seed = full_records(custom_seed_db)
    check("seed conflicts preserve all existing records and timestamps",
          preserves_records(before_custom_seed, after_custom_seed))
    check("seed skips conflicting category name and retains custom code settings",
          sql("SELECT COUNT(*) FROM categories WHERE code='COM'", custom_seed_db) == "0"
          and sql("SELECT name,maintenance_interval_days FROM categories WHERE code='SRV'", custom_seed_db)
          == "Máy chủ tùy chỉnh\t365")
    check("seed only inserts assets whose category codes are available",
          sql("SELECT COUNT(*) FROM assets WHERE asset_code LIKE 'COM-%'", custom_seed_db) == "0"
          and sql("SELECT COUNT(*) FROM assets WHERE asset_code LIKE 'SPC-%'", custom_seed_db) == "3")
    check("seed does not attach demo maintenance to a conflicting custom asset",
          sql("SELECT COUNT(*) FROM maintenances WHERE maintenance_code='MNT-017'", custom_seed_db) == "0")
    check("seed inserts only available nonconflicting maintenance fixtures",
          sql("SELECT COUNT(*) FROM assets", custom_seed_db) == "47"
          and sql("SELECT COUNT(*) FROM maintenances", custom_seed_db) == "17")
    sql(seed_migration.replace("security_asset_db", custom_seed_db), database=None)
    check("seed conflict handling remains idempotent", full_records(custom_seed_db) == after_custom_seed)

    missing_technician_db = "missing_seed_technician"
    sql(legacy.replace("security_asset_db", missing_technician_db), database=None)
    sql(migration.replace("security_asset_db", missing_technician_db), database=None)
    sql(catalog_migration.replace("security_asset_db", missing_technician_db), database=None)
    sql("DELETE FROM users WHERE username='tech_nguyena'; "
        "UPDATE users SET is_active=FALSE WHERE username='tech_tranb'; "
        "UPDATE users SET role='staff' WHERE username='tech_lec';", missing_technician_db)
    before_missing_technician = full_records(missing_technician_db)
    sql(seed_migration.replace("security_asset_db", missing_technician_db), database=None)
    check("seed tolerates missing inactive or reclassified demo technicians without overwriting users",
          sql("SELECT COUNT(*) FROM maintenances WHERE maintenance_code >= 'MNT-007' "
              "AND technician_id IS NULL", missing_technician_db) == "14"
          and sql("SELECT * FROM users ORDER BY id", missing_technician_db) == before_missing_technician[0])

    blocked_db = "preflight_schema_test"
    sql(legacy.replace("security_asset_db", blocked_db), database=None)
    sql("UPDATE assets SET category_id=NULL,category='Unknown category' WHERE asset_code='SEC-002'", blocked_db)
    blocked_before = signature(blocked_db)
    blocked_records = records(blocked_db)
    sql(migration.replace("security_asset_db", blocked_db), database=None, error=3819)
    check("unmapped category stops migration before permanent DDL", signature(blocked_db) == blocked_before and records(blocked_db) == blocked_records)
    for index, invalid_update in enumerate([
        "UPDATE maintenances SET cost=-1 WHERE maintenance_code='MNT-001'",
        "UPDATE maintenances SET status='pending' WHERE maintenance_code='MNT-001'",
        "UPDATE users SET is_active=2 WHERE username='admin'",
    ]):
        invalid_db = "invalid_legacy_" + str(index)
        sql(legacy.replace("security_asset_db", invalid_db), database=None)
        sql(invalid_update, invalid_db)
        old_signature, old_records = signature(invalid_db), records(invalid_db)
        sql(migration.replace("security_asset_db", invalid_db), database=None, error=3819)
        check("invalid legacy data stops before any permanent change " + str(index),
              signature(invalid_db) == old_signature and records(invalid_db) == old_records)
    print(f"All {passed} checks passed.", flush=True)
finally:
    if created:
        result = command(["docker", "rm", "--force", container])
        if result.returncode:
            raise RuntimeError("Could not remove test container: " + result.stderr)
        print("Removed isolated test container.", flush=True)
