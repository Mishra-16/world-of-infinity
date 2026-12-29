import {
  Fragment,
  useEffect,
  useState
} from "react"


const format = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
})


export default function ChatDays({
  messages,
  children
}) {

  const [today, setToday] = useState(
    () => new Date()
  )


  // Automatically update dates at midnight

  useEffect(() => {
    let timer

    function refresh() {
      clearTimeout(timer)

      const now = new Date()

      setToday(now)

      const next = new Date(now)

      next.setHours(24, 0, 0, 0)

      timer = setTimeout(
        refresh,
        next - now + 100
      )
    }

    refresh()

    document.addEventListener(
      "visibilitychange",
      refresh
    )

    return () => {
      clearTimeout(timer)

      document.removeEventListener(
        "visibilitychange",
        refresh
      )
    }

  }, [])


  // Calculate yesterday

  const yesterday = new Date(today)

  yesterday.setDate(today.getDate() - 1)


  // Group messages by calendar date

  return messages.map((item, index) => {

    const date = new Date(item.createdAt)

    const day = date.toDateString()

    const previous = new Date(
      messages[index - 1]?.createdAt
    )

    const show =
      item.createdAt &&
      !isNaN(date.getTime()) &&
      day !== previous.toDateString()


    return (
      <Fragment key={item.id}>

        {show && (
          <div className="woiDay">

            <time dateTime={date.toISOString()}>

              {day === today.toDateString()
                ? "Today"
                : day === yesterday.toDateString()
                  ? "Yesterday"
                  : format.format(date)
              }

            </time>

          </div>
        )}

        {children(item, index)}

      </Fragment>
    )
  })
}
