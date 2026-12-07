
import { useEffect, useState } from 'react'
import Brand from '../components/Brand'
import Icon from '../components/Icon'

function WelcomePage({ username, onEnter }) {
  const [stage, setStage] = useState(0)


useEffect(() => {
  window.scrollTo(0, 0)

  // Both opening lines appear together
  const openingTimer = setTimeout(() => {
    setStage(1)
  }, 100)

  // INFINITY appears smoothly after a short delay
  const infinityTimer = setTimeout(() => {
    setStage(3)
  }, 1300)

  return () => {
    clearTimeout(openingTimer)
    clearTimeout(infinityTimer)
  }
}, [])



  return (
    <main className={`welcome-page welcome-stage-${stage}`}>

      <div className="welcome-background">
        <div className="welcome-glow" />
        <div className="welcome-grid" />
      </div>

      <section className="welcome-content">

        <div className="welcome-brand">
          <Brand />
        </div>

        <div className="welcome-main">

          <span className="welcome-overline">
            <Icon name="sparkle" size={16} />
            YOUR JOURNEY BEGINS HERE
          </span>

          <h1 className="welcome-title">

            <span
              className={`welcome-line welcome-line-one ${
                stage >= 1 ? 'is-visible' : ''
              }`}
            >
              WELCOME TO
            </span>

            <span
              className={`welcome-line welcome-line-two ${
                stage >= 1 ? 'is-visible' : ''
              }`}
            >
              THE WORLD OF
            </span>

            <span
              className={`welcome-line welcome-line-three ${
                stage >= 3 ? 'is-visible' : ''
              }`}
            >
              INFINITY.
            </span>

          </h1>

          {stage >= 3 && (
            <div className="welcome-final-content">

              <p>
                Welcome aboard,{' '}
                <strong className="welcome-username">
                  {username}
                </strong>.
                <br />
                A universe of connections awaits you.
              </p>

              <button
                className="primary-button welcome-button"
                onClick={onEnter}
              >
                Enter your space
                <Icon name="arrow" size={18} />
              </button>

            </div>
          )}

        </div>

      </section>
    </main>
  )
}

export default WelcomePage
