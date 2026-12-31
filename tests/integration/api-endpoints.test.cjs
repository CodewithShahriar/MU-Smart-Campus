const request = require("supertest");
const { createRouteServer } = require("../jest/http-route-harness.cjs");

jest.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: jest.fn() }));
jest.mock("@/lib/supabase/admin.server", () => ({ getSupabaseAdminClient: jest.fn() }));
jest.mock("@/lib/supabase/course-offers.server", () => ({
  replaceCourseOfferRows: jest.fn(async (rows) => ({ data: rows.length, error: null })),
}));

const serverModule = require("@/lib/supabase/server");
const adminModule = require("@/lib/supabase/admin.server");
const { Route: campusRoute } = require("../../src/routes/api/campus-data.ts");
const { Route: adminRoute } = require("../../src/routes/api/admin.ts");
const { Route: classroomRoute } = require("../../src/routes/api/classroom-codes.ts");
const { Route: loginRoute } = require("../../src/routes/api/auth/login.ts");
const { Route: logoutRoute } = require("../../src/routes/api/auth/logout.ts");
const { Route: meRoute } = require("../../src/routes/api/auth/me.ts");
const { Route: routineRoute } = require("../../src/routes/api/public/routine.ts");
const { Route: roomsRoute } = require("../../src/routes/api/public/rooms.ts");

delete process.env.VITE_SUPABASE_URL;
delete process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let currentUser;
let currentRole;
let rpcResponse;
const rowsByTable = {
  routine_entries: [{ id: 1, day: "Sunday", department: "CSE", batch: "58A", section: "A", time_slot: "09:00-10:30", course: "CSE 101", room: "A-101", faculty: "Dr. Rahman", published: true }],
  campus_rooms: [{ room_number: "A-101", room_type: "Classroom", capacity: "40", primary_department: "CSE" }],
  room_bookings: [{ id: 8, day: "Monday", time_slot: "09:00-10:30", room_number: "B-202", course: "CSE 201", faculty: "Dr. Karim", created_at: "2027-01-01T09:00:00.000Z" }],
  course_offers: [{ id: 4, code: "CSE 101", title: "Introduction", department: "CSE", credits: "3", semester: "Autumn 2026", instructor: "Dr. Rahman", batch: "58", section: "A", note: "" }],
  room_blocks: [],
  classroom_codes: [{ id: "class-1", course_code: "CSE 101", course_name: "Introduction", batch: "58 A", faculty_name: "Dr. Rahman", email: "faculty@example.edu", classroom_code: "join1234", contact: "01000000000", category: "CSE" }],
  academic_audit_log: [{ id: 1, actor_type: "teacher", actor_id: "faculty@example.edu", action: "booking.created", entity_type: "room_booking", entity_id: "8", before_data: null, after_data: { id: 8 }, created_at: "2027-01-01T09:00:00.000Z" }],
  admin_import_history: [{ id: 3, dataset: "routine", scope: "CSE", created_at: "2027-01-01T09:00:00.000Z", undone_at: null }],
};

const roleQuery = {
  select: () => roleQuery,
  eq: () => roleQuery,
  maybeSingle: async () => ({ data: currentRole ? { role: currentRole } : null, error: null }),
};

function queryFor(table) {
  let operation = "select";
  let payload;
  const builder = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    eq: () => builder,
    in: () => builder,
    insert: (value) => { operation = "insert"; payload = value; return builder; },
    update: (value) => { operation = "update"; payload = value; return builder; },
    delete: () => { operation = "delete"; return builder; },
    single: async () => ({ data: { id: "created-1", ...(Array.isArray(payload) ? payload[0] : payload) }, error: null }),
    maybeSingle: async () => ({ data: (rowsByTable[table] || [])[0] || null, error: null }),
    then: (resolve, reject) => Promise.resolve({
      data: operation === "select" ? (rowsByTable[table] || []) : null,
      error: null,
    }).then(resolve, reject),
  };
  return builder;
}

const db = {
  from: (table) => table === "app_user_roles" ? roleQuery : queryFor(table),
  rpc: jest.fn(async () => rpcResponse),
};

const serverClient = {
  auth: {
    getUser: jest.fn(async () => ({ data: { user: currentUser } })),
    signInWithPassword: jest.fn(async () => ({ data: { user: currentUser }, error: currentUser ? null : { message: "invalid credentials" } })),
    signOut: jest.fn(async () => ({ error: null })),
  },
  from: db.from,
};

const routeServer = createRouteServer({
  "/api/campus-data": campusRoute,
  "/api/admin": adminRoute,
  "/api/classroom-codes": classroomRoute,
  "/api/auth/login": loginRoute,
  "/api/auth/logout": logoutRoute,
  "/api/auth/me": meRoute,
  "/api/public/routine": routineRoute,
  "/api/public/rooms": roomsRoute,
});
const api = request(routeServer);

beforeEach(() => {
  currentUser = null;
  currentRole = null;
  rpcResponse = { data: { id: 23, day: "Monday", time_slot: "09:00-10:30", room_number: "A-202", course: "CSE 301", faculty: "Dr. Sultana", created_at: "2027-01-01T10:00:00.000Z" }, error: null };
  serverModule.getSupabaseServerClient.mockReturnValue(serverClient);
  adminModule.getSupabaseAdminClient.mockReturnValue(db);
});

describe("campus data endpoints", () => {
  test("GET /api/campus-data returns shared schedule data", async () => {
    const response = await api.get("/api/campus-data").expect(200);
    expect(response.body.data.routine).toHaveLength(1);
    expect(response.body.data.rooms[0].number).toBe("A-101");
  });

  test("POST /api/campus-data rejects a write without a session", async () => {
    await api.post("/api/campus-data").send({ action: "booking.create" }).expect(401);
  });

  test("POST /api/campus-data rejects database schedule conflicts with 409", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    rpcResponse = { data: null, error: { code: "23P01", message: "Schedule conflict" } };
    const response = await api.post("/api/campus-data").send({
      action: "booking.create",
      booking: { day: "Monday", time: "09:00-10:30", room: "A-202", course: "CSE 301", faculty: "Dr. Sultana" },
    }).expect(409);
    expect(response.body.error).toMatch(/Schedule conflict/);
  });

  test("POST /api/campus-data creates a booking and returns 201", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    const response = await api.post("/api/campus-data").send({
      action: "booking.create",
      booking: { day: "Monday", time: "09:00-10:30", room: "A-202", course: "CSE 301", faculty: "Dr. Sultana" },
    }).expect(201);
    expect(response.body.data.id).toBe("23");
    expect(db.rpc).toHaveBeenCalledWith("create_room_booking_audited", expect.objectContaining({ p_actor_type: "teacher" }));
  });

  test("POST /api/campus-data updates a routine entry", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    rpcResponse = { data: { id: 1, course: "CSE 101 Updated" }, error: null };
    const response = await api.post("/api/campus-data").send({
      action: "routine.update", id: "r-1", patch: { course: "CSE 101 Updated" },
    }).expect(200);
    expect(response.body.data.updated).toBe(true);
    expect(db.rpc).toHaveBeenCalledWith("update_routine_entry_audited", expect.objectContaining({ p_entry_id: 1 }));
  });

  test("POST /api/campus-data reports routine conflicts with 409", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    rpcResponse = { data: null, error: { code: "23P01", message: "Schedule conflict" } };
    await api.post("/api/campus-data").send({
      action: "routine.update", id: "r-1", patch: { room: "A-101" },
    }).expect(409);
  });

  test("POST /api/campus-data deletes a booking through the audited RPC", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    rpcResponse = { data: true, error: null };
    const response = await api.post("/api/campus-data").send({ action: "booking.delete", id: "8" }).expect(200);
    expect(response.body.data.deleted).toBe(true);
    expect(db.rpc).toHaveBeenCalledWith("delete_room_booking_audited", expect.objectContaining({ p_booking_id: 8 }));
  });

  test("POST /api/campus-data saves course offers for a faculty user", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    const response = await api.post("/api/campus-data").send({
      action: "offers.save", offers: [{ code: "CSE 101", title: "Introduction" }],
    }).expect(200);
    expect(response.body.data.saved).toBe(1);
  });
});

describe("admin endpoints", () => {
  test("GET /api/admin requires an authenticated admin", async () => {
    await api.get("/api/admin").expect(401);
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    await api.get("/api/admin").expect(403);
  });

  test("GET /api/admin returns audit rows for an admin", async () => {
    currentUser = { id: "admin-id", email: "admin@example.edu" };
    currentRole = "admin";
    const response = await api.get("/api/admin").expect(200);
    expect(response.body.data[0].action).toBe("booking.created");
  });

  test("POST /api/admin lists import restore history", async () => {
    currentUser = { id: "admin-id", email: "admin@example.edu" };
    currentRole = "admin";
    const response = await api.post("/api/admin").send({ action: "history.list" }).expect(200);
    expect(response.body.data[0].dataset).toBe("routine");
  });

  test("POST /api/admin restores a routine snapshot through the audited RPC", async () => {
    currentUser = { id: "admin-id", email: "admin@example.edu" };
    currentRole = "admin";
    rowsByTable.admin_import_history = [{
      id: 3, dataset: "routine", scope: "CSE", snapshot: [],
      created_at: "2027-01-01T09:00:00.000Z", undone_at: null,
    }];
    rpcResponse = { data: 0, error: null };
    const response = await api.post("/api/admin").send({ action: "history.undo", id: "3" }).expect(200);
    expect(response.body.data).toMatchObject({ restored: true, dataset: "routine", scope: "CSE" });
    expect(db.rpc).toHaveBeenCalledWith("admin_replace_routine_department_audited", expect.objectContaining({
      p_department: "CSE", p_entries: [], p_actor_id: "admin@example.edu", p_actor_type: "admin",
    }));
  });

  test("POST /api/admin imports a department routine", async () => {
    currentUser = { id: "admin-id", email: "admin@example.edu" };
    currentRole = "admin";
    rpcResponse = { data: 1, error: null };
    const response = await api.post("/api/admin").send({
      action: "routine.import", department: "CSE",
      entries: [{ day: "Sunday", batch: "58A", time: "09:00-10:30", course: "CSE 101" }],
    }).expect(200);
    expect(response.body.data.imported).toBe(1);
  });

  test("POST /api/admin imports course offers", async () => {
    currentUser = { id: "admin-id", email: "admin@example.edu" };
    currentRole = "admin";
    const response = await api.post("/api/admin").send({
      action: "offers.import", offers: [{ code: "CSE 101", title: "Introduction" }],
    }).expect(200);
    expect(response.body.data.imported).toBe(1);
  });

  test("POST /api/admin creates and deletes room blocks", async () => {
    currentUser = { id: "admin-id", email: "admin@example.edu" };
    currentRole = "admin";
    const created = await api.post("/api/admin").send({
      action: "room-block.create", roomNumber: "A-101", day: "Monday", timeSlot: "09:00-10:30", reason: "Maintenance",
    }).expect(201);
    expect(created.body.data.roomNumber).toBe("A-101");
    const removed = await api.post("/api/admin").send({ action: "room-block.delete", id: "5" }).expect(200);
    expect(removed.body.data.deleted).toBe(true);
  });
});

describe("classroom-code endpoints", () => {
  test("GET /api/classroom-codes returns rows", async () => {
    const response = await api.get("/api/classroom-codes").expect(200);
    expect(response.body.data[0].code).toBe("join1234");
  });

  test("POST /api/classroom-codes requires faculty/admin auth", async () => {
    await api.post("/api/classroom-codes").send({}).expect(401);
  });

  test("POST /api/classroom-codes creates a validated row", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    const response = await api.post("/api/classroom-codes").send({
      entry: { courseCode: "CSE 101", courseName: "Intro", batch: "58 A", code: "join1234", category: "CSE" },
    }).expect(201);
    expect(response.body.data.id).toMatch(/^[0-9a-f-]{36}$/i);
  });

  test("DELETE /api/classroom-codes removes a row for faculty", async () => {
    currentUser = { id: "teacher-id", email: "teacher@example.edu" };
    currentRole = "teacher";
    await api.delete("/api/classroom-codes").send({ id: "class-1" }).expect(200);
  });

  test("DELETE /api/classroom-codes requires faculty/admin auth", async () => {
    await api.delete("/api/classroom-codes").send({ id: "class-1" }).expect(401);
  });
});

describe("authentication endpoints", () => {
  test("POST /api/auth/login rejects invalid credentials", async () => {
    await api.post("/api/auth/login").send({ email: "faculty@example.edu", password: "bad-password" }).expect(401);
  });

  test("POST /api/auth/login accepts a teacher account", async () => {
    currentUser = { id: "teacher-id", email: "faculty@example.edu" };
    currentRole = "teacher";
    const response = await api.post("/api/auth/login").send({ email: "faculty@example.edu", password: "correct-password" }).expect(200);
    expect(response.body.data.role).toBe("teacher");
  });

  test("POST /api/auth/logout clears the auth session", async () => {
    await api.post("/api/auth/logout").expect(200);
    expect(serverClient.auth.signOut).toHaveBeenCalled();
  });

  test("GET /api/auth/me returns 401 without a session", async () => {
    await api.get("/api/auth/me").expect(401);
  });

  test("GET /api/auth/me returns the current role", async () => {
    currentUser = { id: "teacher-id", email: "faculty@example.edu" };
    currentRole = "teacher";
    const response = await api.get("/api/auth/me").expect(200);
    expect(response.body.data.role).toBe("teacher");
  });
});

describe("public data endpoints", () => {
  test("GET /api/public/routine returns bundled schedule rows", async () => {
    const response = await api.get("/api/public/routine?department=CSE").expect(200);
    expect(response.body.meta.source).toBe("bundled-csv");
    expect(response.body.data[0].department).toBe("CSE");
  });

  test("GET /api/public/rooms returns bundled room rows", async () => {
    const response = await api.get("/api/public/rooms").expect(200);
    expect(response.body.meta.source).toBe("bundled-csv");
    expect(response.body.data[0].number).toBe("A-101");
  });
});
