// Hands a text file to the person: a save dialog or download, and the share sheet on Android.
import { Capacitor, registerPlugin } from '@capacitor/core'

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/TextShare.java */
const share = Capacitor.getPlatform() === 'android' ? registerPlugin<{ share(options: { name: string; text: string }): Promise<void> }>('TextShare') : undefined

export async function exportText(name: string, text: string) {
  if (share) return share.share({ name, text })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
  link.download = name
  link.click()
  // The download has to read it first.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}
