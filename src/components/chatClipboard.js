import { messageAttachmentAPI } from '../services/api'

async function png(kind, id) {
  const blob = await messageAttachmentAPI.get(kind, id)
  if (blob.type === 'image/png') return blob
  if (!['image/jpeg','image/webp'].includes(blob.type)) throw Error('Unsupported image')
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    return await new Promise((resolve, reject) =>
      canvas.toBlob(result => result ? resolve(result) : reject(Error('PNG conversion failed')), 'image/png'))
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0
  }
}

export function copyChatPhoto(kind, id) {
  if (!window.isSecureContext || !navigator.clipboard?.write || !window.ClipboardItem)
    throw Error('Clipboard unavailable')
  const data = png(kind, id)
  data.catch(() => {})
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': data })])
}

export function pasteChatPhoto(event) {
  const picture = Array.from(event.clipboardData?.files || []).find(f =>
    ['image/png','image/jpeg','image/webp'].includes(f.type))
  if (!picture) return
  const form = event.currentTarget.form
  if (!form || form.hidden) return
  const picker = Array.from(form.querySelectorAll('input[type=file]')).find(input =>
    !input.hasAttribute('capture') && !input.disabled &&
    /image|\.png|\.jpg/i.test(input.accept))
  event.preventDefault()
  if (!picker || !window.DataTransfer) {
    window.alert('Use + → Photos and videos to select this image.')
    return
  }
  if (!picture.size || picture.size > 10 * 1024 * 1024) {
    window.alert('Choose a non-empty image up to 10 MB.')
    return
  }
  try {
    const transfer = new DataTransfer()
    transfer.items.add(picture)
    picker.files = transfer.files
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  } catch {
    window.alert('Paste unavailable. Use + → Photos and videos.')
  }
}
