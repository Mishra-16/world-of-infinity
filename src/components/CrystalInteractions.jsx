import { useEffect } from 'react'

function CrystalInteractions() {

  useEffect(() => {

    const selector = [
      '.woi-chat-search',
      '.woi-friends-search',
      '.find-people-search',
      '.woi-g-glass',
      '.woi-conversation',
      '.woi-person-result',
      '.woi-friends-card',
      '.woi-friends-pending-card',
      '.woi-group-row',
      '.woi-group-member',
      '.woi-group-glass-button',
      '.woi-friends-button',
      '.woi-account-option:not(.woi-account-logout)',
      '.user-card',
    ].join(',')

    const timers = new Map()

    function flash(element) {

      if (
        window.matchMedia(
          '(prefers-reduced-motion: reduce)'
        ).matches
      ) return

      clearTimeout(timers.get(element))

      element.classList.remove('woi-crystal-flash')

      // Restart the animation on every new press.
      void element.offsetWidth

      element.classList.add('woi-crystal-flash')

      const timer = setTimeout(() => {
        element.classList.remove('woi-crystal-flash')
        timers.delete(element)
      }, 400)

      timers.set(element, timer)
    }

    function handlePointerDown(event) {

      if (event.button !== 0) return

      if (!(event.target instanceof Element)) return

      if (event.target.closest(':disabled')) return

      const element = event.target.closest(selector)

      if (!element?.closest('.woi-dashboard')) return

      flash(element)
    }

    function handleKeyDown(event) {

      if (
        event.repeat ||
        !['Enter', ' '].includes(event.key)
      ) return

      if (!(event.target instanceof Element)) return

      if (!event.target.matches('button, a[href]')) {
        return
      }

      const element = event.target.closest(selector)

      if (!element?.closest('.woi-dashboard')) return

      flash(element)
    }

    document.addEventListener(
      'pointerdown',
      handlePointerDown
    )

    document.addEventListener(
      'keydown',
      handleKeyDown
    )

    return () => {

      document.removeEventListener(
        'pointerdown',
        handlePointerDown
      )

      document.removeEventListener(
        'keydown',
        handleKeyDown
      )

      for (const [element, timer] of timers) {
        clearTimeout(timer)
        element.classList.remove('woi-crystal-flash')
      }

    }

  }, [])

  return null
}

export default CrystalInteractions