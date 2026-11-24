/** Crop locally so original files are never uploaded or stored. */
export async function prepareAvatar(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("Choose a PNG, JPEG or WebP image.");
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Choose an image smaller than 5 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not process this image.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, 192, 192);
    const crop = Math.min(bitmap.width, bitmap.height);
    context.drawImage(
      bitmap,
      (bitmap.width - crop) / 2,
      (bitmap.height - crop) / 2,
      crop,
      crop,
      0,
      0,
      192,
      192,
    );
    const avatar = canvas.toDataURL("image/jpeg", 0.85);
    if (avatar.length > 48000)
      throw new Error("Choose a simpler image so the avatar can be saved.");
    return avatar;
  } finally {
    bitmap.close();
  }
}
