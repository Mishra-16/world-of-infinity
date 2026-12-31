import AvatarContent from './AvatarContent'

export default function TypingLine({active, members = [], label}) {
  return <div className="typingSlot" data-open={active} aria-hidden={!active}>
    <div className="typingLine" role="status"
    aria-label={label || (members.length ? 'Typing: ' + members.map(m => m.displayName || m.username).join(', ') : undefined)}>
    {members.map(member => <span className="typingPortrait" key={member.id}
      title={member.displayName || member.username}>
      <AvatarContent user={member}/>
    </span>)}
    <span className="woiTypingBubble" aria-hidden="true"><i/><i/><i/></span>
    </div>
  </div>
}
