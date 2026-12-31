import { browserApi, errorText, type Schemas } from './api';

const MAX_SIDE = 1200; // px: sharp enough for every card, and a phone photo shrinks from ~5 MB to ~200 KB

/** Shrinks a photo in the browser. Re-encoding also drops the place and time phones store inside it. */
export async function shrinkImage(file: File): Promise<Blob> {
  // Throws for what the browser cannot read (HEIC from some iPhones, files that are not pictures).
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // Safari has no WebP encoder and answers with PNG: both are accepted by the API.
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/webp', 0.85));
  if (!blob) throw new Error('cannot encode the picture');
  return blob;
}

/** Uploads a picture and returns its public URL; throws an Error with a message for the user. */
export const uploadImage = (blob: Blob): Promise<string> =>
  uploadFile(blob, false, 'Tải ảnh lên thất bại, cô bấm Lưu lại lần nữa nhé.');

/** Uploads any allowed file and returns its public URL. */
export const uploadFile = async (blob: Blob, secret: boolean, failed?: string): Promise<string> =>
  (await putUpload(blob, secret, failed)).public_url;

/** The same, with the key too. `secret` files (of exams for sale) only open through links the API signs. */
export async function putUpload(
  blob: Blob,
  secret: boolean,
  failed = 'Tải file thất bại, cô thử lại nhé.',
): Promise<Schemas['PresignResponse']> {
  const { data, error } = await browserApi.POST('/v1/uploads/presign', {
    body: {
      content_type: blob.type as Schemas['PresignRequest']['content_type'],
      private: secret,
    },
  });
  if (!data) throw new Error(errorText(error));
  const put = await fetch(data.upload_url, {
    method: 'PUT',
    headers: { 'Content-Type': blob.type },
    body: blob,
  }).catch(() => null);
  if (!put?.ok) throw new Error(failed);
  return data;
}
