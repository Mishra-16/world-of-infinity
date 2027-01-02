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
  selection, messages,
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

  const rows = []
  messages.forEach((item,index) => {
    const last = rows.at(-1)
    const photo = item.album && item.attachment?.kind === 'image' && !item.deletedAt && !item.hidden
    if (!selection?.active && photo && last?.album === item.album && last.item.senderId === item.senderId &&
        new Date(last.item.createdAt).toDateString() === new Date(item.createdAt).toDateString()) {
      last.photos.push(item)
    } else rows.push({item, index, album:photo ? item.album : null, photos:[item]})
  })
  return rows.map(({item, index, photos}) => {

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

        {photos.length > 1 ? <PhotoSet selection={selection} photos={photos} index={index} render={children}/> : children(item, index)}

      </Fragment>
    )
  })
}

function PhotoSet({selection, photos, index, render}) {
  const [expanded, setExpanded] = useState(false)
  return <div className={expanded ? 'photoStack' : 'photoTiles'} data-count={photos.length}>
    {photos.map((item,offset) => <div key={item.id} className="photoTile">
      {render(item,index+offset)}
      {!expanded && offset === 3 && photos.length > 4 &&
        <button className="morePhotos" type="button" onClick={()=>setExpanded(true)}>+{photos.length-4}</button>}
    </div>)}
    <div className="albumControls">
    <button type="button" className="albumToggle" onClick={()=>selection.start(photos.map(item=>item.id))}>Forward All</button>
    <button type="button" className="albumToggle" onClick={()=>setExpanded(!expanded)}>
      {expanded ? 'Show grid' : 'View all ' + photos.length + ' photos'}
    </button>
    </div>
  </div>
}
