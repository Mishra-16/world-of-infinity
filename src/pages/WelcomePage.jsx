import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon'

import diamond from '../assets/infinity-diamond.png'
import logo from '../assets/infinity-logo.png'

import './WelcomePage.css'

function WelcomePage({ username, onEnter }) {
  const [stage, setStage] = useState(0)
  const [pressed, setPressed] = useState(false)

  const enterTimer = useRef(null)

  useEffect(() => {
    window.scrollTo(0, 0)

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches

    const openingTimer = setTimeout(() => {
      setStage(1)
    }, reducedMotion ? 0 : 100)

    const infinityTimer = setTimeout(() => {
      setStage(3)
    }, reducedMotion ? 0 : 1300)

    return () => {
      clearTimeout(openingTimer)
      clearTimeout(infinityTimer)
      clearTimeout(enterTimer.current)
    }
  }, [])

  function handleEnter() {
    if (pressed) return

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches

    if (reducedMotion) {
      onEnter()
      return
    }

    setPressed(true)

    enterTimer.current = setTimeout(() => {
      onEnter()
    }, 320)
  }

  return (
    <main
      className={`woi-welcome woi-welcome-stage-${stage}`}
    >

      <header className="woi-welcome-brand">

        <img
          src={logo}
          alt=""
          className="woi-welcome-logo"
        />

        <span className="woi-welcome-divider" />

        <span>World Of Infinity</span>

      </header>

      <section className="woi-welcome-content">

<div className="woi-welcome-artwork" aria-hidden="true">

  <div className="woi-welcome-ambient" />

  <div className="woi-welcome-crystal">
    <img src={diamond} alt="" />
  </div>

  {/* Rear half of the orbit */}
  <div className="woi-welcome-orbit woi-welcome-orbit--rear">
    <span className="woi-orbit-light" />
    <span className="woi-orbit-light woi-orbit-light-secondary" />
  </div>

  {/* Crystal in the middle */}
  <div className="woi-welcome-crystal woi-welcome-crystal--foreground">
    <img src={diamond} alt="" />
  </div>

  {/* Front half of the orbit */}
  <div className="woi-welcome-orbit woi-welcome-orbit--front">
    <span className="woi-orbit-light" />
    <span className="woi-orbit-light woi-orbit-light-secondary" />
  </div>

</div>

        <div className="woi-welcome-copy">

          <p className="woi-welcome-greeting">
            Hello,{' '}
            <span className="woi-welcome-username">
              {username}
            </span>
          </p>

          <h1 className="woi-welcome-heading">
            Welcome
          </h1>

          <p className="woi-welcome-subtitle">
            to the world of <span>Infinity</span>
          </p>

          <div className="woi-welcome-action">

            {stage >= 3 && (
              <button
                type="button"
                className={
                  `woi-welcome-button ${
                    pressed ? 'woi-welcome-pressed' : ''
                  }`
                }
                disabled={pressed}
                onClick={handleEnter}
              >
                <span>Enter your space</span>

                <Icon name="arrow" size={22} />
              </button>
            )}

          </div>

        </div>

      </section>

      <footer className="woi-welcome-credit">
        <span>
          Developed by <strong>Gaurav Mishra</strong>
        </span>
      </footer>

    </main>
  )
}

export default WelcomePage