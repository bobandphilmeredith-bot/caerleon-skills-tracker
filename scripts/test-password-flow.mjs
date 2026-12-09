import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const calls = [];
let actor = { id: "admin", role: "school_admin", school_id: "school-a" };
let target = { id: "teacher", role: "teacher", school_id: "school-a" };
let user = { id: "teacher", email: "teacher@example.test", app_metadata: { must_change_password: true } };
let updateError = null;
let credentialError = null;
const admin = { auth: { admin: { updateUserById: async (...args) => { calls.push(args); return { error: updateError }; } } } };
const auth = { auth: {
  getUser: async (token) => ({ data: { user: token ? user : null }, error: null }),
  signInWithPassword: async () => ({ data: { user }, error: credentialError }),
  signOut: async () => ({ error: null })
} };
globalThis.passwordTestHelpers = {
  bearerToken: (r) => r.headers.get("authorization")?.replace("Bearer ", "") ?? "",
  canManageUsers: (a) => ["platform_admin", "school_admin"].includes(a.role),
  getActorProfile: async () => ({ profile: actor }),
  getStaffProfileById: async () => target,
  getSupabaseAdmin: () => admin,
  getSupabaseAuthClient: () => auth
};
registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith("/_helpers")) return { url: "data:text/javascript," + encodeURIComponent("export const { bearerToken, canManageUsers, getActorProfile, getStaffProfileById, getSupabaseAdmin, getSupabaseAuthClient } = globalThis.passwordTestHelpers;"), shortCircuit: true };
  return next(specifier === "next/server" ? "next/server.js" : specifier, context);
} });
const reset = (await import("../app/api/admin/users/reset-password/route.ts")).POST;
const change = (await import("../app/api/auth/change-password/route.ts")).POST;
const request = (body, token = "session") => new Request("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" }, body: JSON.stringify(body) });
const temporary = { id: "teacher", password: "Temporary123!" };
assert.equal((await reset(request(temporary))).status, 200);
assert.deepEqual(calls.pop(), ["teacher", { password: temporary.password, app_metadata: { must_change_password: true } }]);
target = { ...target, school_id: "school-b" };
assert.equal((await reset(request(temporary))).status, 403);
target = { ...target, school_id: "school-a", role: "platform_admin" };
assert.equal((await reset(request(temporary))).status, 403);
actor = { ...actor, role: "teacher" };
assert.equal((await reset(request(temporary))).status, 403);
actor = { ...actor, role: "platform_admin" };
target = { ...target, id: "admin" };
assert.equal((await reset(request(temporary))).status, 400);
assert.equal((await reset(request({ ...temporary, password: "short" }))).status, 400);
assert.equal(calls.length, 0, "Denied resets must never mutate an account");
const passwords = { currentPassword: "Temporary123!", newPassword: "Personal456!" };
assert.equal((await change(request(passwords, ""))).status, 401);
assert.equal((await change(request({ ...passwords, newPassword: passwords.currentPassword }))).status, 400);
credentialError = { message: "Invalid password" };
assert.equal((await change(request(passwords))).status, 400);
assert.equal(calls.length, 0, "Invalid credentials must not clear the requirement");
credentialError = null;
assert.equal((await change(request(passwords))).status, 200);
assert.deepEqual(calls.pop(), ["teacher", { password: passwords.newPassword, app_metadata: { must_change_password: false } }]);
updateError = { message: "Weak password" };
assert.equal((await change(request(passwords))).status, 400);
assert.equal(calls.length, 1, "Password and requirement must be updated in one operation");
calls.length = 0;
user = { ...user, app_metadata: { must_change_password: false } };
assert.equal((await change(request(passwords))).status, 400);
assert.equal(calls.length, 0);
console.log("Password flow checks passed: permissions, school isolation, validation, credential verification and atomic flag updates.");
const { middleware } = await import("../middleware.ts");
const { NextRequest } = await import("next/server.js");
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://auth.example.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";
const realFetch = globalThis.fetch;
let required = true;
globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes("grant_type") ? { access_token: "refreshed" } : { app_metadata: { must_change_password: required } }), { status: 200 });
const browserRequest = (path, cookie = "caerleon-supabase-access-token=session") => new NextRequest(`http://localhost${path}`, { headers: { cookie } });
assert.equal((await middleware(browserRequest("/subjects"))).headers.get("location"), "http://localhost/change-password");
assert.equal((await middleware(browserRequest("/api/admin/users/update"))).status, 403);
assert.equal((await middleware(browserRequest("/subjects", "caerleon-supabase-refresh-token=refresh"))).headers.get("location"), "http://localhost/change-password");
assert.equal((await middleware(browserRequest("/change-password"))).status, 200);
assert.equal((await middleware(browserRequest("/api/auth/change-password"))).status, 200);
required = false;
assert.equal((await middleware(browserRequest("/subjects"))).status, 200);
globalThis.fetch = realFetch;
console.log("Middleware checks passed: required changes block pages and APIs, including refreshed sessions; password form remains accessible.");
