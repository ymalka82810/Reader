// Getting a finished image out of the app. In the Android app the WebView can neither download a blob nor share
// files, so the picture goes through the native DeviceBooks plugin (the app's cache first, then the gallery or the
// share sheet); in a browser the dialog uses navigator.share or a plain download instead.

import { deviceBooksSupported } from './deviceBooks'
import { CHUNK, toBase64 } from './share'

interface CapacitorBridge {
  nativePromise: <T>(plugin: string, method: string, options?: object) => Promise<T>
}
const call = <T>(method: string, options?: object) =>
  (globalThis as unknown as { Capacitor: CapacitorBridge }).Capacitor.nativePromise<T>('DeviceBooks', method, options)

/** true in the Android app, where images are saved to the gallery by the native plugin */
export const nativeImageOut = deviceBooksSupported

/** writes the image into the app's cache, piece by piece, and returns where */
async function stageImage(blob: Blob, name: string): Promise<string> {
  let saved = await call<{ path: string }>('shareStage', { name, reset: true, data: await toBase64(blob.slice(0, CHUNK)) })
  for (let at = CHUNK; at < blob.size; at += CHUNK)
    saved = await call<{ path: string }>('shareStage', { path: saved.path, data: await toBase64(blob.slice(at, at + CHUNK)) })
  return saved.path
}

/** saves the PNG to the phone's gallery (Pictures/Reader) */
export async function saveToGallery(blob: Blob, name: string): Promise<void> {
  await call('saveImage', { path: await stageImage(blob, name) })
}

/** opens the phone's share sheet with the image */
export async function shareNativeImage(blob: Blob, name: string, title: string): Promise<void> {
  await call('share', { paths: [await stageImage(blob, name)], title })
}
