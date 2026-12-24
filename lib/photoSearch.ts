// Search by photo, on GCT's own search page.
//
// A shopper's photo is answered by Revantex (the service behind the Avidor
// bubble), which matches it against GCT's catalog there and streams back the
// same [[product:NAME|PRICE|IMAGE|URL]] cards /api/chat does. The page calls it
// directly, so the shopper never leaves glasscitytimepieces.com. next.config.ts
// already allows https://revantex.com in connect-src for the bubble.
//
// Photo search is switched on per store on the Revantex side
// (REVANTEX_PHOTO_SEARCH_STORES). If GCT were taken off that list, photos would
// be refused and the page would show its "something went wrong" message.

export const REVANTEX_CONCIERGE_URL = "https://revantex.com/api/concierge";
// Public: the same id the embed snippet in app/layout.tsx carries.
export const REVANTEX_TENANT_ID = "b9fe5fc9-925f-4eab-8b11-d95112e1f012";

// A photo message's text starts with this marker. Revantex keeps it in the
// transcript in place of the photo, which it does not store.
export const PHOTO_MARKER = "[Photo]";
// Sent with a photo when the shopper types nothing.
export const PHOTO_DEFAULT_QUESTION = "Do you have this, or something that looks similar?";

const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.82;

export type AttachedPhoto = {
  data: string; // base64 JPEG, sent once with the search it belongs to
  url: string; // local object URL for the thumbnail; never leaves the browser
};

// What we upload is a re-encoded copy: longest edge capped, always a JPEG (the
// only format Revantex accepts), and without the original's location or camera
// metadata. Throws if the browser can't read the file as an image.
export async function toUploadPhoto(file: Blob): Promise<AttachedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = "#ffffff"; // a transparent PNG would otherwise turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  if (!blob) throw new Error("could not encode photo");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { data: btoa(binary), url: URL.createObjectURL(blob) };
}
