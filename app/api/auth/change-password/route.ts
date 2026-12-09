import { NextResponse } from "next/server";
import { bearerToken, getSupabaseAdmin, getSupabaseAuthClient } from "../../admin/users/_helpers";

export async function POST(request: Request) {
  const auth = getSupabaseAuthClient();
  const admin = getSupabaseAdmin();
  if (!auth || !admin) return NextResponse.json({ error: "Password service is unavailable." }, { status: 503 });
  const { data, error } = await auth.auth.getUser(bearerToken(request));
  if (error || !data.user?.email) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  if (data.user.app_metadata?.must_change_password !== true) return NextResponse.json({ error: "No temporary password change is pending." }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (typeof body?.currentPassword !== "string" || typeof body?.newPassword !== "string" || body.newPassword.length < 8 || body.newPassword.length > 128) {
    return NextResponse.json({ error: "Enter your temporary password and a new password of 8–128 characters." }, { status: 400 });
  }
  if (body.currentPassword === body.newPassword) return NextResponse.json({ error: "Choose a password different from your temporary password." }, { status: 400 });
  // Verify the temporary credential with an isolated client; never change the caller's session.
  const verified = await auth.auth.signInWithPassword({ email: data.user.email, password: body.currentPassword });
  if (verified.error || verified.data.user?.id !== data.user.id) return NextResponse.json({ error: "The temporary password is incorrect." }, { status: 400 });
  await auth.auth.signOut({ scope: "local" });
  // Set the password and clear the server-owned flag together, only on success.
  const changed = await admin.auth.admin.updateUserById(data.user.id, {
    password: body.newPassword,
    app_metadata: { must_change_password: false }
  });
  if (changed.error) return NextResponse.json({ error: "Could not update the password. Use a stronger password and try again." }, { status: 400 });
  return NextResponse.json({ success: true });
}
