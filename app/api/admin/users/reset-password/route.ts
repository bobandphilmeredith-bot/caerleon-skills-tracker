import { NextResponse } from "next/server";
import { bearerToken, canManageUsers, getActorProfile, getStaffProfileById, getSupabaseAdmin } from "../_helpers";

export async function POST(request: Request) {
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Password service is unavailable." }, { status: 503 });
  const actor = await getActorProfile(admin, bearerToken(request));
  if ("error" in actor) return NextResponse.json({ error: actor.error }, { status: 401 });
  if (!canManageUsers(actor.profile)) return NextResponse.json({ error: "Only administrators can reset staff passwords." }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string" || typeof body?.password !== "string" || body.password.length < 8 || body.password.length > 128) {
    return NextResponse.json({ error: "Enter a temporary password of 8–128 characters." }, { status: 400 });
  }
  const target = await getStaffProfileById(admin, body.id);
  if (!target || (actor.profile.role !== "platform_admin" && (target.school_id !== actor.profile.school_id || target.role === "platform_admin"))) {
    return NextResponse.json({ error: "You cannot reset this account's password." }, { status: 403 });
  }
  if (target.id === actor.profile.id) return NextResponse.json({ error: "Use the sign-in password reset option for your own account." }, { status: 400 });
  const { error } = await admin.auth.admin.updateUserById(target.id, {
    password: body.password,
    app_metadata: { must_change_password: true }
  });
  if (error) return NextResponse.json({ error: "Could not set the temporary password. Use a stronger password and try again." }, { status: 400 });
  return NextResponse.json({ success: true });
}
