// Hands a text file to the person: a save dialog or download, and the share sheet on Android.
import { Capacitor, registerPlugin } from '@capacitor/core'

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/TextShare.java */
interface TextShare {
  share(options: { name: string; text: string }): Promise<void>
  save(options: { name: string; text: string; type: string }): Promise<{ saved: boolean }>
}
export const onAndroid = Capacitor.getPlatform() === 'android'
const android = onAndroid ? registerPlugin<TextShare>('TextShare') : undefined

export async function exportText(name: string, text: string) {
  if (android) return android.share({ name, text })
  download(name, text)
}

/** To a place the person chooses, never through the share sheet. False when they cancel on Android. */
export async function saveText(name: string, text: string, type = 'text/markdown'): Promise<boolean> {
  if (android) return (await android.save({ name, text, type })).saved
  // Linux and Windows ask where to save a download.
  download(name, text, type)
  return true
}

function download(name: string, text: string, type = 'text/markdown') {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type }))
  link.download = name
  link.click()
  // The download has to read it first.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
