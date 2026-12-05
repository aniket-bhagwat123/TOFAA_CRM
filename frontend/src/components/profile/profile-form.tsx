"use client";
import { useState } from "react";
import { toast } from "sonner";
import { setProfile } from "@/features/auth/auth.slice";
import { removePhoto, uploadPhoto } from "@/features/media/upload";
import { ACCEPT_ATTR, prepareImage } from "@/lib/image";
import { errorMessage } from "@/services/api-client";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { ROLE_LABEL } from "@/types/api";
import { Card } from "../ui/card";
import { PhotoUpload } from "../ui/upload-dropzone";
import { InputField } from "../ui/input-field";

/** Your details, and your own profile photo (saved the moment you choose it). */
export function ProfileForm() {
  const user = useAppSelector((s) => s.auth.session?.profile);
  const dispatch = useAppDispatch();
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const name = user.fullName ?? user.email ?? "Me";

  async function choose(file?: File) {
    if (!file || !user) return;
    setBusy(true);
    try {
      const url = await uploadPhoto("/users/me/avatar", await prepareImage(file));
      dispatch(setProfile({ ...user, avatarUrl: url }));
      toast.success("Photo updated");
    } catch (e) {
      toast.error(e instanceof Error && !("response" in e) ? e.message : errorMessage(e, "Could not upload the photo."));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!user) return;
    setBusy(true);
    try {
      await removePhoto("/users/me/avatar");
      dispatch(setProfile({ ...user, avatarUrl: null }));
      toast.success("Photo removed");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="h-full space-y-5">
      <PhotoUpload src={user.avatarUrl} name={name} accept={ACCEPT_ATTR} busy={busy} title="Upload photo" hint="PNG, JPEG or WebP, up to 15 MB"
        onFile={(file) => void choose(file)} onRemove={user.avatarUrl ? () => void remove() : undefined} />
      <InputField label="Name" value={user.fullName ?? ""} readOnly />
      <InputField label="Email" value={user.email ?? ""} readOnly />
      <InputField label="Mobile" value={user.phone ?? ""} readOnly />
      <InputField label="Role" value={ROLE_LABEL[user.role]} readOnly />
    </Card>
  );
}
