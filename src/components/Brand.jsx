import Icon from './Icon'

function Brand() {
  return (
    <div className="brand">
      <div className="brand-icon">
        <Icon name="infinity" size={27} />
      </div>

      <div className="brand-name">
        <span>WORLD OF</span>
        <strong>INFINITY</strong>
      </div>
    </div>
  )
}

export default Brand
