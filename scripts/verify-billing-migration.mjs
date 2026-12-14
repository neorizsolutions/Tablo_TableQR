// Run from the repository root with @electric-sql/pglite installed in a temporary npm prefix.
// No server connection, database URL or restaurant credentials are used.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { PGlite } = createRequire(
  resolve(process.argv[2] || ".", "package.json"),
)("@electric-sql/pglite");
const db = new PGlite();
const migration = readFileSync(
  "Tablo.Api/Migrations/20261214020000_AddBillingProfiles.cs",
  "utf8",
);
const sql = migration.match(/migrationBuilder\.Sql\("""([\s\S]*?)"""\);/)[1];
const tables = [
  "Restaurants",
  "RestaurantSettings",
  "TableBills",
  "Orders",
  "BillPayments",
];
async function snapshot() {
  const rows = {};
  for (const table of tables) {
    const result = await db.query(
      "SELECT (to_jsonb(t) - 'BillingProfileJson' - 'BillingProfileSnapshot' - 'OnboardingPending') AS record FROM \"" +
        table +
        '" t ORDER BY 1',
    );
    rows[table] = result.rows;
  }
  return rows;
}
try {
  console.log((await db.query("SELECT version()")).rows[0].version);
  await db.exec(`
    CREATE TABLE "Restaurants" ("Id" uuid PRIMARY KEY, "Name" text, "Gstin" text);
    CREATE TABLE "RestaurantSettings" ("RestaurantId" uuid PRIMARY KEY REFERENCES "Restaurants", "IsAcceptingOrders" boolean, "UpiQrEnabled" boolean);
    CREATE TABLE "TableBills" ("Id" uuid PRIMARY KEY, "RestaurantId" uuid REFERENCES "Restaurants", "BillNumber" text, "Subtotal" numeric(18,2), "Tax" numeric(18,2), "TotalAmount" numeric(18,2), "ReceiptJson" text, "SettledAtUtc" timestamptz, "PaymentRevision" text, "AllocationJson" text);
    CREATE TABLE "Orders" ("Id" uuid PRIMARY KEY, "TableBillId" uuid REFERENCES "TableBills", "Status" text, "Tax" numeric(18,2), "TotalAmount" numeric(18,2));
    CREATE TABLE "BillPayments" ("Id" uuid PRIMARY KEY, "TableBillId" uuid REFERENCES "TableBills", "Amount" numeric(18,2));
    INSERT INTO "Restaurants" SELECT md5(i::text)::uuid, 'Fixture ' || i, 'TEST-' || i FROM generate_series(1,3) i;
    INSERT INTO "RestaurantSettings" SELECT "Id", "Name"='Fixture 1', true FROM "Restaurants" WHERE "Name" <> 'Fixture 3';
    INSERT INTO "TableBills" SELECT gen_random_uuid(), "Id", 'BILL-' || n, 250, 13, 263,
      CASE WHEN n=1 THEN '{"Tax":13,"TotalAmount":263,"Label":"old receipt"}' END,
      CASE WHEN n=1 THEN now() END, CASE WHEN n=2 THEN 'paid-part' END,
      CASE WHEN n=3 THEN '{"Tax":13,"TotalAmount":263}' END
      FROM "Restaurants" CROSS JOIN generate_series(1,4) n;
    INSERT INTO "Orders" SELECT gen_random_uuid(), "Id", CASE WHEN "BillNumber"='BILL-4' THEN 'Preparing' ELSE 'Served' END, "Tax","TotalAmount" FROM "TableBills";
    INSERT INTO "BillPayments" SELECT gen_random_uuid(), "Id", CASE WHEN "SettledAtUtc" IS NULL THEN 100 ELSE 263 END FROM "TableBills" WHERE "PaymentRevision" IS NOT NULL OR "SettledAtUtc" IS NOT NULL;
  `);
  const before = await snapshot();
  await db.exec("BEGIN;" + sql + "COMMIT;");
  const onboarding = readFileSync(
    "Tablo.Api/Migrations/20261214030000_AddRestaurantOnboarding.cs",
    "utf8",
  );
  await db.exec(
    onboarding.match(/migrationBuilder\.Sql\("""([\s\S]*?)"""\);/)[1],
  );
  assert.deepEqual(await snapshot(), before);
  assert.equal(
    (
      await db.query(
        'SELECT * FROM "Restaurants" WHERE "OnboardingPending" IS NOT NULL',
      )
    ).rows.length,
    0,
  );
  // Exercise Phase 3 on the same synthetic rows, then roll back the fixture.
  await db.exec("BEGIN");
  const waiterMigration = readFileSync(
    "Tablo.Api/Migrations/20261214040000_AddWaiterAssignments.cs",
    "utf8",
  );
  await db.exec(
    waiterMigration.match(/migrationBuilder\.Sql\("""([\s\S]*?)"""\);/)[1],
  );
  assert.equal(
    (
      await db.query(
        'SELECT * FROM "RestaurantSettings" WHERE "WaiterAssignmentsEnabled" IS NOT NULL',
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query(
        'SELECT * FROM "Orders" WHERE "TrackWaiter" IS NOT NULL OR "AssignedWaiterId" IS NOT NULL OR "AssignedWaiterName" IS NOT NULL OR "AssignedAtUtc" IS NOT NULL',
      )
    ).rows.length,
    0,
  );
  const oldOrders = await db.query(
    'SELECT "Id", "TableBillId", "Status", "Tax", "TotalAmount" FROM "Orders" ORDER BY "Id"',
  );
  assert.deepEqual(
    oldOrders.rows.map((r) => ({
      ...r,
      Tax: Number(r.Tax),
      TotalAmount: Number(r.TotalAmount),
    })),
    before.Orders.map((r) => r.record).sort((a, b) => a.Id.localeCompare(b.Id)),
  );
  await db.exec(`
    UPDATE "RestaurantSettings" SET "WaiterAssignmentsEnabled"=true WHERE "RestaurantId"=md5('1')::uuid;
    INSERT INTO "Orders" ("Id","TableBillId","Status","TrackWaiter")
      SELECT md5('new-' || b."RestaurantId")::uuid,b."Id",'Placed',s."WaiterAssignmentsEnabled"
      FROM "TableBills" b JOIN "RestaurantSettings" s ON b."RestaurantId"=s."RestaurantId"
      WHERE b."BillNumber"='BILL-4';
    UPDATE "RestaurantSettings" SET "WaiterAssignmentsEnabled"=false WHERE "RestaurantId"=md5('1')::uuid;
  `);
  // Simulated conditional acceptance after configuration changes.
  const accept = `UPDATE "Orders" o SET "Status"='Accepted',"AssignedWaiterId"=md5($1)::uuid,
    "AssignedWaiterName"=$1,"AssignedAtUtc"=now() FROM "TableBills" b
    WHERE o."TableBillId"=b."Id" AND b."RestaurantId"=md5($2)::uuid AND o."TrackWaiter" IS TRUE
    AND o."Status"='Placed' AND o."AssignedWaiterId" IS NULL RETURNING o."AssignedWaiterName"`;
  assert.equal((await db.query(accept, ["Other", "2"])).rows.length, 0);
  assert.deepEqual((await db.query(accept, ["Maya", "1"])).rows, [
    { AssignedWaiterName: "Maya" },
  ]);
  assert.equal((await db.query(accept, ["Second", "1"])).rows.length, 0);
  assert.equal(
    (await db.query('SELECT * FROM "Orders" WHERE "TrackWaiter" IS TRUE')).rows
      .length,
    1,
  );
  await db.exec("SAVEPOINT cancellation_fixture");
  const cancellationMigration = readFileSync(
    "Tablo.Api/Migrations/20261214060000_AddCancellationReview.cs",
    "utf8",
  );
  const beforeReview = await snapshot();
  await db.exec(
    cancellationMigration.match(
      /migrationBuilder\.Sql\("""([\s\S]*?)"""\);/,
    )[1],
  );
  assert.equal(
    (
      await db.query(
        'SELECT * FROM "Orders" WHERE "CancellationReview" IS NOT NULL OR "CancellationRequestId" IS NOT NULL OR "CustomerCancellation" IS NOT NULL OR "CancellationReason" IS NOT NULL',
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await db.query(
        'SELECT * FROM "RestaurantSettings" WHERE "CancellationReviewEnabled" IS NOT NULL',
      )
    ).rows.length,
    0,
  );
  await db.exec(`
    CREATE TEMP TABLE reservations (order_id uuid PRIMARY KEY,state text);
    INSERT INTO "Orders" ("Id","TableBillId","Status","TotalAmount","Tax","CancellationReview")
      SELECT md5('customer-test')::uuid, "Id",'Accepted',105,5,true FROM "TableBills"
      WHERE "RestaurantId"=md5('1')::uuid AND "BillNumber"='BILL-4';
    INSERT INTO reservations VALUES (md5('customer-test')::uuid,'Active');
  `);
  const reviewState = async () =>
    (
      await db.query(`SELECT o."Status",r.state,
    CASE WHEN o."Status" IN ('Cancelled','Rejected') THEN 0 ELSE o."TotalAmount"::int END AS charge
    FROM "Orders" o JOIN reservations r ON r.order_id=o."Id"`)
    ).rows[0];
  const pending = `UPDATE "Orders" o SET "CancellationRequestId"=md5('request')::uuid,"CancellationReason"='Duplicate',"CustomerCancellation"=true
    FROM "TableBills" b WHERE o."TableBillId"=b."Id" AND b."RestaurantId"=md5($1)::uuid AND b."SettledAtUtc" IS NULL AND b."PaymentRevision" IS NULL
    AND o."CancellationReview" IS TRUE AND o."Status" IN ('Placed','Accepted') AND o."CancellationRequestId" IS NULL RETURNING o."Id"`;
  assert.equal((await db.query(pending, ["2"])).rows.length, 0);
  assert.equal((await db.query(pending, ["1"])).rows.length, 1);
  assert.equal((await db.query(pending, ["1"])).rows.length, 0);
  assert.deepEqual(await reviewState(), {
    Status: "Accepted",
    state: "Active",
    charge: 105,
  });
  const approve = `WITH approved AS (UPDATE "Orders" SET "Status"='Cancelled',"CancellationRequestId"=NULL
    WHERE "Id"=md5('customer-test')::uuid AND "CancellationRequestId"=md5($1)::uuid RETURNING "Id")
    UPDATE reservations SET state='Released' WHERE order_id IN (SELECT "Id" FROM approved) AND state='Active' RETURNING order_id`;
  assert.equal((await db.query(approve, ["stale"])).rows.length, 0);
  assert.equal((await db.query(approve, ["request"])).rows.length, 1);
  assert.equal((await db.query(approve, ["request"])).rows.length, 0);
  assert.deepEqual(await reviewState(), {
    Status: "Cancelled",
    state: "Released",
    charge: 0,
  });
  await db.exec("ROLLBACK TO SAVEPOINT cancellation_fixture");
  assert.deepEqual(await snapshot(), beforeReview);
  console.log(
    "PASS: cancellation migration, legacy exemption, tenant and stale-decision checks, simulated charges and reservation release",
  );
  // Cooking notes use the existing order item schema. Simulate two submissions with variants.
  await db.exec("SAVEPOINT cooking_notes");
  const beforeCookingNotes = await snapshot();
  await db.exec(`
    CREATE TABLE "OrderItems" (
      "Id" uuid PRIMARY KEY, "OrderId" uuid REFERENCES "Orders", "MenuItemId" uuid,
      "Quantity" int, "UnitPrice" numeric(18,2), "SpecialInstructions" varchar(500)
    );
    INSERT INTO "OrderItems" SELECT gen_random_uuid(),"Id",md5('curry')::uuid,1,100,NULL FROM "Orders";
    INSERT INTO "Orders" ("Id","Status","TotalAmount","Tax") VALUES
      (md5('qr-note')::uuid,'Placed',210,10), (md5('staff-note')::uuid,'Accepted',210,10);
    INSERT INTO "OrderItems" SELECT gen_random_uuid(),o."Id",md5('curry')::uuid,1,100,n.note
      FROM "Orders" o CROSS JOIN (VALUES ('Mild'),('Spicy, no onion')) n(note)
      WHERE o."Id" IN (md5('qr-note')::uuid,md5('staff-note')::uuid);
  `);
  const variants =
    await db.query(`SELECT array_agg("SpecialInstructions" ORDER BY "SpecialInstructions") AS notes,
    sum("UnitPrice"*"Quantity")::int AS subtotal FROM "OrderItems" WHERE "SpecialInstructions" IS NOT NULL
    GROUP BY "OrderId"`);
  assert.equal(variants.rows.length, 2);
  for (const row of variants.rows)
    assert.deepEqual(row, {
      notes: ["Mild", "Spicy, no onion"],
      subtotal: 200,
    });
  await db.exec("ROLLBACK TO SAVEPOINT cooking_notes");
  assert.deepEqual(await snapshot(), beforeCookingNotes);
  console.log(
    "PASS: separate cooking notes per portion, unchanged simulated subtotals and rollback",
  );
  const ratingMigration = readFileSync(
    "Tablo.Api/Migrations/20261214050000_AddWaiterRatings.cs",
    "utf8",
  );
  const snapshotBeforeRating = await snapshot();
  await db.exec(
    ratingMigration.match(/migrationBuilder\.Sql\("""([\s\S]*?)"""\);/)[1],
  );
  assert.deepEqual(await snapshot(), snapshotBeforeRating);
  const insertRating = `INSERT INTO "WaiterRatings" VALUES
    (md5($1)::uuid,md5($2)::uuid,md5($3)::uuid,$3,$4,$5,$6)`;
  const add = (id, tenant, name, stars, time = "2026-11-30T18:30:00Z") =>
    db.query(insertRating, [id, tenant, name, stars, "Friendly service", time]);
  await add("a", "1", "Maya", 5);
  async function rejectRating(action, code) {
    await db.exec("SAVEPOINT rating_test");
    await assert.rejects(action, { code });
    await db.exec("ROLLBACK TO SAVEPOINT rating_test");
  }
  await rejectRating(() => add("a", "1", "Maya", 1), "23505");
  await rejectRating(() => add("bad", "1", "Maya", 6), "23514");
  await rejectRating(() => add("bad", "1", "Maya", 0), "23514");
  await add("b", "1", "Maya", 4);
  await add("c", "1", "Maya", 3);
  await add("d", "1", "Alex", 4);
  await add("e", "1", "Alex", 4);
  await add("f", "1", "Alex", 4);
  await add("g", "1", "Sam", 5);
  await add("h", "2", "Maya", 1);
  await add("i", "1", "Maya", 1, "2026-12-31T18:30:00Z");
  await add("j", "1", "Maya", 1, "2026-11-30T18:29:59Z");
  const report =
    await db.query(`SELECT "WaiterName" AS name,count(*)::int AS n,avg("Stars")::float AS score
    FROM "WaiterRatings" WHERE "RestaurantId"=md5('1')::uuid
    AND "RatedAtUtc" >= '2026-12-01 00:00:00+05:30' AND "RatedAtUtc" < '2027-01-01 00:00:00+05:30'
    GROUP BY "WaiterName" HAVING count(*)>=3 ORDER BY name`);
  assert.deepEqual(report.rows, [
    { name: "Alex", n: 3, score: 4 },
    { name: "Maya", n: 3, score: 4 },
  ]);
  assert.deepEqual(await snapshot(), snapshotBeforeRating);
  console.log(
    "PASS: ratings migration, one per order, star constraints, IST month boundaries, tenant separation and tied scores",
  );
  await db.exec("ROLLBACK");
  assert.deepEqual(await snapshot(), before);
  console.log(
    "PASS: waiter migration, legacy order values, opt-in, tenant isolation, single acceptance and rollback",
  );
  // Simulate EF's conditional update using the pending flag as concurrency token.
  const complete =
    'UPDATE "Restaurants" SET "OnboardingPending"=false, "Name"=$2 WHERE "Id"=md5($1)::uuid AND "OnboardingPending" IS TRUE RETURNING "Id"';
  await db.exec("BEGIN");
  await db.exec(
    `INSERT INTO "Restaurants" ("Id","Name","OnboardingPending") VALUES (md5('new')::uuid,'New tenant',true), (md5('other')::uuid,'Other tenant',true)`,
  );
  assert.equal(
    (await db.query(complete, ["1", "Legacy overwrite"])).rows.length,
    0,
  );
  assert.equal((await db.query(complete, ["new", "Completed"])).rows.length, 1);
  await db.query(
    'INSERT INTO "RestaurantSettings" ("RestaurantId","IsAcceptingOrders","BillingProfileJson") VALUES (md5($1)::uuid,false,$2)',
    ["new", JSON.stringify({ Mode: "Inclusive", Rate: 5, BillPrefix: "NEW" })],
  );
  assert.equal((await db.query(complete, ["new", "Replay"])).rows.length, 0);
  assert.deepEqual(
    (
      await db.query(
        'SELECT "Name" FROM "Restaurants" WHERE "OnboardingPending" IS TRUE',
      )
    ).rows,
    [{ Name: "Other tenant" }],
  );
  assert.equal(
    (
      await db.query(
        'SELECT count(*)::int n FROM "RestaurantSettings" WHERE "IsAcceptingOrders"=false AND "BillingProfileJson" IS NOT NULL',
      )
    ).rows[0].n,
    1,
  );
  await db.exec("ROLLBACK");
  console.log(
    "PASS: onboarding migration, legacy exemption, pending tenants, single completion and rollback",
  );
  assert.deepEqual(await snapshot(), before);
  assert.equal(
    (
      await db.query(
        'SELECT count(*)::int n FROM "TableBills" WHERE "BillingProfileSnapshot" IS NULL',
      )
    ).rows[0].n,
    12,
  );
  assert.equal(
    (
      await db.query(
        'SELECT count(*)::int n FROM "RestaurantSettings" WHERE "BillingProfileJson" IS NULL',
      )
    ).rows[0].n,
    2,
  );
  const update = `UPDATE "RestaurantSettings" SET "BillingProfileJson"=$1 WHERE "RestaurantId"=md5('1')::uuid`;
  const first = JSON.stringify({
    Mode: "Inclusive",
    Rate: 12,
    BillPrefix: "HC",
  });
  await db.query(update, [first]);
  assert.deepEqual(await snapshot(), before);
  await db.exec(`INSERT INTO "TableBills" ("Id","RestaurantId","BillNumber","BillingProfileSnapshot")
      SELECT gen_random_uuid(),"RestaurantId",'HC-0005',"BillingProfileJson" FROM "RestaurantSettings" WHERE "RestaurantId"=md5('1')::uuid`);
  await db.query(update, [
    JSON.stringify({ Mode: "None", Rate: 0, BillPrefix: "NEW" }),
  ]);
  assert.deepEqual(
    (
      await db.query(
        'SELECT "BillingProfileSnapshot" FROM "TableBills" WHERE "BillingProfileSnapshot" IS NOT NULL',
      )
    ).rows,
    [{ BillingProfileSnapshot: first }],
  );
  assert.equal(
    (
      await db.query(
        'SELECT count(*)::int n FROM "RestaurantSettings" WHERE "BillingProfileJson" IS NOT NULL',
      )
    ).rows[0].n,
    1,
  );
  console.log(
    "PASS: exact Up SQL, unchanged legacy records, tenant isolation and frozen profile",
    Object.fromEntries(tables.map((t) => [t, before[t].length])),
  );
} finally {
  await db.close();
}
