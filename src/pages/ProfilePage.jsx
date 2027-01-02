import EmojiPicker from '../components/EmojiPicker'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { authAPI } from '../services/api'
import AvatarContent from '../components/AvatarContent'
import AccountNavigation from '../components/AccountNavigation'
import './ProfilePage.css'

const ABOUT_LIMIT = 50
const MAX_PICTURE = 5 * 1024 * 1024

function ProfileIcon({ name, size = 20 }) {
  const paths = {
    back: <><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></>,
    pencil: <><path d="m16 3 5 5L9 20l-6 1 1-6Z"/><path d="m13 6 5 5"/></>,
    camera: <><path d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"/><circle cx="12" cy="14" r="4"/></>,
    eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
    upload: <><path d="M12 16V3m-5 5 5-5 5 5"/><path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></>,
    trash: <><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></>,
    at: <><circle cx="12" cy="12" r="4"/><path d="M16 12v2a3 3 0 0 0 6 0v-2a10 10 0 1 0-4 8"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 6 8 7 8-7"/></>,
    user: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function getProfileError(error) {
  const data = error.data
  for (const field of ['about', 'username', 'display_name', 'profile_picture', 'non_field_errors', 'detail']) {
    const value = data?.[field]
    if (Array.isArray(value)) return value.join(' ')
    if (typeof value === 'string') return value
  }
  return error.message || 'Unable to update profile.'
}

function getPictureUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const base = new URL(import.meta.env.VITE_API_BASE_URL || window.location.origin, window.location.origin)
    const url = new URL(value, base.origin)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch { return '' }
}

function ProfilePage({ currentUser, isAdmin, onProfileUpdated, onBack, onNavigate }) {
  const saved = history.state?.profileDraft
  const resume = saved?.id === currentUser.id && ['about','username','display_name'].includes(saved.field)
  const [editor, setEditor] = useState(resume ? saved.field : '')
  const [erase, setErase] = useState(false)
  const [draft, setDraft] = useState(resume ? saved.text : '')
  useLayoutEffect(() => {
    const profileDraft = editor && editor !== 'email' ? {id:currentUser.id, field:editor, text:draft} : null
    try { history.replaceState({...history.state, profileDraft}, '') }
    catch { /* Some browsers limit rapid history writes. Keep editing available. */ }
  }, [currentUser.id, editor, draft])
  const [photoMenu, setPhotoMenu] = useState(false)
  const [modal, setModal] = useState('')
  const [fileDraft, setFileDraft] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [invalidPreview, setInvalidPreview] = useState(false)

  const busyRef = useRef(false)
  const photoAreaRef = useRef(null)
  const photoButtonRef = useRef(null)
  const photoMenuRef = useRef(null)
  const fileInputRef = useRef(null)
  const dialogRef = useRef(null)
  const editRef = useRef(null)
  useEffect(() => {
    const input = editRef.current
    if (!editor || !input) return
    const viewport = window.visualViewport
    let pane = input.parentElement
    while (pane && !/auto|scroll/.test(getComputedStyle(pane).overflowY)) pane = pane.parentElement
    pane ||= document.scrollingElement
    const original = pane.scrollTop
    const prior = pane.style.paddingBottom
    const height = window.innerHeight
    const motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    let frame
    let raised = false
    function restore() {
      pane.style.paddingBottom = prior
      pane.scrollTo({top:original, behavior:motion})
    }
    function align() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const visible = viewport?.height ?? window.innerHeight
        const top = viewport?.offsetTop ?? 0
        const inset = Math.max(0, height - visible)
        if (raised && inset < 60) {
          raised = false
          restore()
          return
        }
        const row = input.closest('.woi-profile-field')
        if (!row) return
        raised = inset >= 60
        if (raised) pane.style.paddingBottom = (inset + 32) + 'px'
        const bounds = pane.getBoundingClientRect()
        const low = Math.max(top, bounds.top) + 10
        const high = Math.min(top + visible - (raised ? 50 : 0), bounds.bottom) - 10
        const box = row.getBoundingClientRect()
        const field = input.getBoundingClientRect()
        const panel = row.querySelector('.woi-emoji-panel')
        const end = panel?.getBoundingClientRect().bottom ?? box.bottom
        // Move only as far as the visible controls require.
        const offset = raised && !panel && editor === 'about' && box.height > high - low
          ? field.bottom - high + 72
          : Math.min(box.top - low, raised ? end - high : Math.max(0, end - high))
        if (Math.abs(offset) > 1) pane.scrollBy({top:offset, behavior:raised ? 'instant' : motion})
      })
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(input.closest('.woi-profile-field'))
    input.addEventListener('focus', align)
    viewport?.addEventListener('resize', align)
    viewport?.addEventListener('scroll', align)
    window.addEventListener('resize', align)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      input.removeEventListener('focus', align)
      viewport?.removeEventListener('resize', align)
      viewport?.removeEventListener('scroll', align)
      window.removeEventListener('resize', align)
      restore()
    }
  }, [editor])
  const pencilRefs = useRef({})
  const restorePencilRef = useRef('')

  const isBusy = Boolean(busy)
  const pictureUrl = getPictureUrl(currentUser.profile_picture)
  const displayName = currentUser.display_name || currentUser.username
  const aboutSupported = Object.hasOwn(currentUser, 'about')

  const rows = [
    { key: 'about', icon: 'info', label: 'About', value: currentUser.about || '', placeholder: 'Share a thought' },
    { key: 'display_name', icon: 'user', label: 'Name', value: currentUser.display_name || '', placeholder: 'Add your display name' },
    { key: 'username', icon: 'at', label: 'Username', value: currentUser.username || '', placeholder: 'Choose your username' },
    { key: 'email', icon: 'mail', label: 'Registered email', value: currentUser.email || '', placeholder: 'No email registered' },
  ]

  useEffect(() => {
    if (!photoMenu) return
    const first = photoMenuRef.current?.querySelector('button:not(:disabled)')
    first?.focus({ preventScroll: true })
    function outside(event) {
      if (!photoAreaRef.current?.contains(event.target)) setPhotoMenu(false)
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setPhotoMenu(false)
        photoButtonRef.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [photoMenu])

  useEffect(() => {
    if (editor) editRef.current?.focus({ preventScroll: true })
    if (!editor && restorePencilRef.current) {
      pencilRefs.current[restorePencilRef.current]?.focus({ preventScroll: true })
      restorePencilRef.current = ''
    }
  }, [editor])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (modal && !dialog.open) dialog.showModal()
    if (!modal && dialog.open) dialog.close()
  }, [modal])

  useEffect(() => {
    const preview = fileDraft?.url
    return () => { if (preview) URL.revokeObjectURL(preview) }
  }, [fileDraft])

  function clearFeedback() {
    setError('')
    setSuccess('')
  }

  function startEdit(row) {
    if (busyRef.current) return
    setPhotoMenu(false)
    clearFeedback()
    setErase(false)
    setDraft(row.value)
    setEditor(row.key)
  }

  function cancelEdit() {
    if (busyRef.current) return
    restorePencilRef.current = editor
    setEditor('')
    setDraft('')
    clearFeedback()
  }

  async function saveEdit(event, deleting = false) {
    event.preventDefault()
    if (busyRef.current || !editor || editor === 'email') return
    if (editor === 'about' && !aboutSupported) {
      setError('About is not enabled on the server yet. Apply the backend changes first.')
      return
    }
    const field = editor
    const value = deleting ? '' : draft.trim()
    const previous = String(currentUser[field] ?? '')
    clearFeedback()
    if (field === 'display_name' && value.length > 100) {
      setError('Name must not exceed 100 characters.')
      return
    }
    if (field === 'about' && Array.from(value).length > ABOUT_LIMIT) {
      setError('About must not exceed 50 characters.')
      return
    }
    if (field === 'username' && !/^[a-zA-Z0-9_]{3,20}$/.test(value)) {
      setError('Username must contain 3 to 20 letters, numbers or underscores.')
      return
    }
    if (value === previous) {
      cancelEdit()
      return
    }
    busyRef.current = true
    setBusy('save')
    try {
      const updated = await authAPI.updateProfile({ [field]: value })
      if (!updated || !Object.hasOwn(updated, field) || String(updated[field] ?? '') === previous) {
        throw new Error('The server did not save this change.')
      }
      if (!onProfileUpdated(updated, [field])) throw new Error('Unable to synchronize your session.')
      restorePencilRef.current = field
      setEditor('')
      setDraft('')
      setSuccess('Profile updated successfully.')
    } catch (err) {
      setError(getProfileError(err))
    } finally {
      busyRef.current = false
      setBusy('')
    }
  }

  function openPhotoDialog(mode) {
    if (busyRef.current) return
    setPhotoMenu(false)
    setPhotoError('')
    clearFeedback()
    setModal(mode)
  }

  function closePhotoDialog() {
    if (busyRef.current) return
    setModal('')
    setFileDraft(null)
    setPhotoError('')
    setInvalidPreview(false)
    photoButtonRef.current?.focus({ preventScroll: true })
  }

  function selectFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busyRef.current) return
    setPhotoMenu(false)
    clearFeedback()
    if (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG and WebP images are supported.')
      return
    }
    if (file.size > MAX_PICTURE || file.size === 0) {
      setError('Choose a non-empty image no larger than 5 MB.')
      return
    }
    setFileDraft({ file, url: URL.createObjectURL(file) })
    setPhotoError('')
    setInvalidPreview(false)
    setModal('upload')
  }

  function choosePhoto() {
    if (busyRef.current) return
    setPhotoMenu(false)
    // Keep the picker on the actual user-click event, including on Safari.
    fileInputRef.current?.click()
  }

  async function updatePicture(kind) {
    if (busyRef.current || (kind === 'upload' && (!fileDraft?.file || invalidPreview)) || (kind === 'remove' && !pictureUrl)) return
    busyRef.current = true
    setBusy(kind)
    setPhotoError('')
    clearFeedback()
    try {
      const updated = kind === 'upload' ? await authAPI.uploadProfilePicture(fileDraft.file) : await authAPI.removeProfilePicture()
      if (!updated || !Object.hasOwn(updated, 'profile_picture') ||
          (kind === 'upload' && !updated.profile_picture) ||
          (kind === 'remove' && updated.profile_picture)) {
        throw new Error('The server did not confirm the picture change.')
      }
      if (!onProfileUpdated(updated, ['profile_picture'])) throw new Error('Unable to synchronize your session.')
      setFileDraft(null)
      setModal('')
      setSuccess(kind === 'upload' ? 'Profile picture updated.' : 'Profile picture removed.')
    } catch (err) {
      setPhotoError(getProfileError(err))
    } finally {
      busyRef.current = false
      setBusy('')
    }
  }

  return (
    <section className="woi-profile-page woi-profile-v3">
      <AccountNavigation currentUser={currentUser} activePage="Your Profile"
        onNavigate={page => { if (!isBusy) onNavigate(page) }} />

      <div className="woi-profile-v3-content">
      <header className="woi-profile-heading">
        <button className="woi-profile-back" type="button" onClick={onBack} disabled={isBusy}>
          <span aria-hidden="true" className="outsideArrow">←</span>Back
        </button>
        <h1>Your Profile</h1>
      </header>

      <div className="woi-profile-v3-grid">
      <article className="woi-profile-glass-card woi-profile-v3-identity">
        <div className="woi-profile-identity">
            {currentUser.about && <div className="aboutThought">{currentUser.about}</div>}
          <div className="woi-profile-photo-area" ref={photoAreaRef}>
            <button className="woi-profile-photo" type="button" ref={photoButtonRef}
              aria-label="Profile picture options" aria-expanded={photoMenu}
              aria-controls="woi-profile-photo-menu" disabled={isBusy}
              onClick={() => { clearFeedback(); setPhotoMenu(old => !old) }}>
              <AvatarContent user={{displayName, avatarUrl: pictureUrl}} fallback={<span className="woi-profile-initial">{displayName.trim().charAt(0).toUpperCase() || '?'}</span>}/>
              <span className="woi-profile-camera-overlay"><ProfileIcon name="camera" size={32}/></span>
            </button>

            {photoMenu && (
              <div className="woi-profile-photo-menu" id="woi-profile-photo-menu" ref={photoMenuRef}
                aria-label="Profile picture actions">
                <button type="button" disabled={!pictureUrl} onClick={() => openPhotoDialog('view')}>
                  <ProfileIcon name="eye"/> <span>View photo</span>
                </button>
                <button type="button" onClick={choosePhoto}>
                  <ProfileIcon name="upload"/> <span>Upload picture</span>
                </button>
                <div className="woi-profile-menu-separator"/>
                <button type="button" className="woi-profile-danger" disabled={!pictureUrl}
                  onClick={() => openPhotoDialog('remove')}>
                  <ProfileIcon name="trash"/> <span>Remove photo</span>
                </button>
              </div>
            )}
            <input className="woi-profile-file-input" ref={fileInputRef} type="file"
              accept="image/jpeg,image/png,image/webp" onChange={selectFile} tabIndex={-1}
              aria-label="Choose a profile picture" hidden />
          </div>
          <div className="woi-profile-identity-text">
            <h2>{displayName}</h2>
            <span>@{currentUser.username}</span>
          </div>
        </div>

        <div className="woi-profile-account-details">
          <div>
            <span className="woi-profile-detail-icon"><ProfileIcon name="user"/></span>
            <div><span>Account role</span><strong>{isAdmin ? 'Administrator' : 'Member'}</strong></div>
          </div>
          <div>
            <span className="woi-profile-detail-icon woi-profile-detail-active"><ProfileIcon name="check"/></span>
            <div><strong className="woi-profile-active">Active session</strong></div>
          </div>
        </div>
      </article>

      <article className="woi-profile-glass-card woi-profile-v3-fields">
        <div className="woi-profile-fields">
          {rows.map(row => (
            <section className={'woi-profile-field' + (editor === row.key ? ' is-editing' : '')} key={row.key}>
              <span className="woi-profile-row-icon" aria-hidden="true"><ProfileIcon name={row.icon} size={27}/></span>
              <div className="woi-profile-row-main">
                <div className="woi-profile-field-heading">
                  <label htmlFor={editor === row.key && row.key !== 'email' ? 'woi-profile-edit-' + row.key : undefined}>{row.label}</label>
                </div>

              {editor !== row.key ? (
                <p className={'woi-profile-value' + (!row.value ? ' is-placeholder' : '')}>
                  {row.key === 'username' && row.value ? '@' + row.value : row.value || row.placeholder}
                </p>
              ) : row.key === 'email' ? (
                <div ref={editRef} tabIndex={-1} className="woi-profile-editor" aria-busy={isBusy} inert={isBusy}>
                  <p className="woi-profile-value">{row.value || row.placeholder}</p>
                  <p className="woi-profile-note">Your registered email is read-only.</p>
                  <div className="woi-profile-edit-actions">
                    <button data-dismiss="" type="button" className="woi-profile-button cancelProfile" onClick={cancelEdit}>Close</button>
                  </div>
                </div>
              ) : (
                <form className="woi-profile-editor" aria-busy={isBusy} inert={isBusy} onSubmit={saveEdit} onKeyDown={e => {
                  if (e.key === 'Escape') { e.preventDefault(); cancelEdit() }
                }}>
                  {row.key === 'about' ? (
                    <div className="thoughtEditor" onMouseDown={e => {
                      if (e.target.closest('button') && document.activeElement === editRef.current) e.preventDefault()
                    }}>
                      <label htmlFor="woi-profile-edit-about">What's happening?</label>
                      <div className="thoughtInput">
                        <EmojiPicker disabled={isBusy} onPick={icon => {
                          const input = editRef.current
                          const start = input.selectionStart ?? draft.length
                          const next = draft.slice(0,start) + icon + draft.slice(input.selectionEnd ?? start)
                          if (busyRef.current || Array.from(next).length > ABOUT_LIMIT) return false
                          setErase(false)
                          setDraft(next)
                          clearFeedback()
                          input.focus({preventScroll:true})
                          requestAnimationFrame(() => input.setSelectionRange(start + icon.length,start + icon.length))
                          return true
                        }}/>
                        <input id="woi-profile-edit-about" ref={editRef} value={draft} disabled={isBusy}
                          autoComplete="off" placeholder="About yourself" onChange={e => {
                            setErase(false)
                            const next = Array.from(e.target.value)
                            if (next.length <= ABOUT_LIMIT || next.length < Array.from(draft).length) setDraft(e.target.value)
                            clearFeedback()
                          }}/>
                        <button data-dismiss="" type="button" disabled={isBusy} aria-label="Clear draft" onClick={() => {setErase(false); setDraft(''); editRef.current.focus()}}>×</button>
                      </div>
                      <div className="thoughtChoices">{['🟢 Free to chat','⏰ Slow to respond','👋 Hanging with friends','✈️ Travelling','🔥 Excited!'].map(text =>
                        <button type="button" key={text} disabled={isBusy} onClick={() => {setErase(false); setDraft(text)}}>{text}</button>)}</div>
                      {!!row.value && !erase && <button type="button" disabled={isBusy} className="eraseThought" aria-label="Delete About" onClick={() => setErase(true)}>
                        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>
                      </button>}
                      {erase && <div role="alert" className="thoughtChoices"><span className="eraseQuestion">Delete saved About?</span>
                        <button className="neutralCancel" type="button" disabled={isBusy} onClick={() => setErase(false)}>Cancel</button>
                        <button type="button" className="confirmErase" disabled={isBusy} onClick={e => saveEdit(e,true)}>Delete</button>
                      </div>}
                    </div>
                  ) : (
                    <input id={'woi-profile-edit-' + row.key} ref={editRef} type="text"
                      value={draft} maxLength={row.key === 'username' ? Math.max(20, row.value.length) : 100}
                      disabled={isBusy} autoComplete="off"
                      autoCapitalize={row.key === 'username' ? 'none' : undefined}
                      spellCheck={row.key !== 'username'} placeholder={row.placeholder}
                      onChange={e => { setDraft(e.target.value); clearFeedback() }}/>
                  )}
                  {row.key === 'about' && <small className="woi-profile-counter">{Array.from(draft).length}/{ABOUT_LIMIT}</small>}
                  {row.key === 'username' && <small className="woi-profile-note">3–20 letters, numbers or underscores.</small>}
                  {row.key === 'about' && !aboutSupported && <small className="woi-profile-note">Apply the About backend changes and refresh before saving.</small>}
                  <div className="woi-profile-edit-actions">
                    <button data-dismiss="" type="button" className="woi-profile-button cancelProfile" disabled={isBusy} onClick={cancelEdit}>Cancel</button>
                    <button type="submit" className="woi-profile-button woi-profile-primary"
                      disabled={isBusy || (row.key !== 'about' && draft.trim() === row.value) || (row.key === 'about' && !aboutSupported)}>
                      {busy === 'save' ? 'Saving…' : 'Save'}
                    </button>
                  </div>
                  {error && <p className="woi-profile-feedback is-error" role="alert">{error}</p>}
                </form>
              )}
              </div>
              {editor !== row.key && (
                <button className="woi-profile-pencil" type="button" aria-label={'Edit ' + row.label}
                  title={'Edit ' + row.label} disabled={isBusy || Boolean(editor)}
                  ref={node => { pencilRefs.current[row.key] = node }} onClick={() => startEdit(row)}>
                  <ProfileIcon name="pencil" size={19}/>
                </button>
              )}
            </section>
          ))}
        </div>

        <div className="woi-profile-feedback-area" aria-live="polite">
          {error && (!editor || editor === 'email') && <p className="woi-profile-feedback is-error" role="alert">{error}</p>}
          {success && <p className="woi-profile-feedback" role="status">{success}</p>}
        </div>

      </article>
      </div>
      </div>

      <dialog ref={dialogRef} className={'woi-profile-dialog woi-profile-dialog-' + modal}
        aria-labelledby="woi-profile-dialog-title" onCancel={e => { e.preventDefault(); closePhotoDialog() }}
        onClick={e => { if (e.target === e.currentTarget) closePhotoDialog() }}
        onClose={() => photoButtonRef.current?.focus({ preventScroll: true })}>
        {modal && <div className="woi-profile-dialog-inner">
          <header>
            <h2 id="woi-profile-dialog-title">{modal === 'view' ? 'Profile picture' : modal === 'upload' ? 'Upload picture' : 'Remove photo?'}</h2>
            <button type="button" onClick={closePhotoDialog} disabled={isBusy}
              className="woi-profile-pencil" aria-label="Close dialog"><ProfileIcon name="close"/></button>
          </header>
          {modal === 'view' && pictureUrl && <img className="woi-profile-full-picture" src={pictureUrl} alt={displayName + ' profile picture'}/>}
          {modal === 'upload' && fileDraft && <>
            <img className="woi-profile-upload-preview" src={fileDraft.url} alt="Selected profile picture preview"
              onError={() => { setInvalidPreview(true); setPhotoError('Unable to preview this image. Please select a valid image.') }}/>
            <p className="woi-profile-file-name">{fileDraft.file.name}</p>
            <p className="woi-profile-note">JPEG, PNG or WebP. Maximum size: 5 MB.</p>
          </>}
          {modal === 'remove' && <p>Are you sure you want to remove your current profile picture?</p>}
          {photoError && <p role="alert" className="woi-profile-feedback is-error">{photoError}</p>}
          {modal !== 'view' && <div className="woi-profile-edit-actions">
            <button data-dismiss="" type="button" className="woi-profile-button cancelProfile" disabled={isBusy} onClick={closePhotoDialog}>Cancel</button>
            <button type="button" className={'woi-profile-button ' + (modal === 'remove' ? 'woi-profile-danger-button' : 'woi-profile-primary')}
              disabled={isBusy || (modal === 'upload' && (!fileDraft || invalidPreview))}
              onClick={() => updatePicture(modal)}>
              {busy === 'upload' ? 'Uploading…' : busy === 'remove' ? 'Removing…' : modal === 'remove' ? 'Remove photo' : 'Upload picture'}
            </button>
          </div>}
        </div>}
      </dialog>
    </section>
  )
}

export default ProfilePage
