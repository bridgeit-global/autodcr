import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { canManageProject } from "@/app/utils/projectAccess";
import { getSupabasePublicUrl } from "@/app/utils/supabaseEnv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const EXTENSION_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Upload the Personal Identification Information photo for the user linked
 * through projects.user_id, and store it as authorized_signatory_photo_url.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ projectId: string }> }
) {
  try {
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Supabase environment variables are missing." },
        { status: 500 }
      );
    }

    const { projectId } = await params;
    if (!projectId?.trim()) {
      return NextResponse.json({ error: "projectId is required." }, { status: 400 });
    }

    const token = request.headers.get("Authorization")?.replace("Bearer ", "").trim();
    if (!token) {
      return NextResponse.json({ error: "Authorization required." }, { status: 401 });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();
    if (authError || !user?.id) {
      return NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    }

    const admin = createClient(getSupabasePublicUrl(), serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: project, error: projectError } = await admin
      .from("projects")
      .select("id, user_id, architect_user_id")
      .eq("id", projectId.trim())
      .maybeSingle();
    if (projectError || !project) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }
    if (!canManageProject(project, user.id)) {
      return NextResponse.json(
        { error: "You do not have permission to add this photo." },
        { status: 403 }
      );
    }

    const ownerUserId = String(project.user_id ?? "").trim();
    if (!ownerUserId) {
      return NextResponse.json(
        { error: "This project has no linked owner." },
        { status: 400 }
      );
    }

    const form = await request.formData();
    const file = form.get("photo");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Choose a photo to upload." }, { status: 400 });
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return NextResponse.json(
        { error: "Photo must be 10MB or smaller." },
        { status: 400 }
      );
    }
    const extension = EXTENSION_BY_TYPE[file.type.toLowerCase()];
    if (!extension) {
      return NextResponse.json(
        { error: "Upload a JPG, PNG, or WebP image." },
        { status: 400 }
      );
    }

    const { data: ownerData, error: ownerError } =
      await admin.auth.admin.getUserById(ownerUserId);
    if (ownerError || !ownerData.user) {
      return NextResponse.json({ error: "Linked owner was not found." }, { status: 404 });
    }
    const existingPhoto = String(
      ownerData.user.user_metadata?.authorized_signatory_photo_url ?? ""
    ).trim();
    if (/^https?:\/\//i.test(existingPhoto)) {
      return NextResponse.json(
        { error: "This owner already has a photo." },
        { status: 409 }
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    // Same bucket and file name used when owner registration stores the signatory photo.
    const storagePath = `${ownerUserId}/signatory_photo.${extension}`;
    const { error: uploadError } = await admin.storage
      .from("consultant-documents")
      .upload(storagePath, bytes, {
        contentType: file.type,
        upsert: true,
        cacheControl: "3600",
      });
    if (uploadError) {
      return NextResponse.json(
        { error: uploadError.message || "Failed to upload photo." },
        { status: 500 }
      );
    }

    const { data: urlData } = admin.storage
      .from("consultant-documents")
      .getPublicUrl(storagePath);
    const photoUrl = urlData.publicUrl;

    const { error: updateError } = await admin.auth.admin.updateUserById(ownerUserId, {
      user_metadata: {
        ...(ownerData.user.user_metadata || {}),
        authorized_signatory_photo_url: photoUrl,
      },
    });
    if (updateError) {
      return NextResponse.json(
        { error: updateError.message || "Failed to save photo." },
        { status: 500 }
      );
    }

    return NextResponse.json({ url: photoUrl });
  } catch (error) {
    console.error("[personal-identification-photo]", error);
    return NextResponse.json({ error: "Failed to upload photo." }, { status: 500 });
  }
}
