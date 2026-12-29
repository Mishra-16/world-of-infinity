import Icon from '../components/Icon'

function AdminApprovalsPage({
  onBack,
  pendingRequests = [],
  onApprove,
  onReject,
}) {
  return (
    <section className="find-people-page">

      <div className="find-people-heading">
        <button type="button" className="glassBack" onClick={onBack}>← Back</button>
        <span className="section-label">
          ADMIN CONTROL CENTER
        </span>

        <h1>
          Admin approvals

        </h1>

        <p>
          Review and manage friend requests before
          allowing users to connect.
        </p>
      </div>

      <div className="find-people-results-header">
        <h2>Pending approvals</h2>

        <span>
          {pendingRequests.length}{' '}
          {pendingRequests.length === 1
            ? 'request'
            : 'requests'}
        </span>
      </div>

      {pendingRequests.length > 0 ? (
        <div className="admin-requests-grid">

          {pendingRequests.map((request) => (
            <article
              className="admin-request-card"
              key={request.id}
            >
              <div className="admin-request-details">

                <div>
                  <span>Requested by</span>
                  <h3>@{request.sender}</h3>
                </div>

                <Icon name="arrow" size={22} />

                <div>
                  <span>Requested to</span>
                  <h3>@{request.receiver}</h3>
                </div>

              </div>

              <div className="admin-request-status">
                <Icon name="bell" size={16} />
                Awaiting admin approval
              </div>

              <div className="admin-request-actions">

                <button
                  type="button"
                  className="admin-approve-button"
                  onClick={() => onApprove(request.id)}
                >
                  Approve
                </button>

                <button
                  type="button"
                  className="admin-reject-button"
                  onClick={() => onReject(request.id)}
                >
                  Reject
                </button>

              </div>
            </article>
          ))}

        </div>
      ) : (
        <div className="find-people-empty">

          <Icon name="shield" size={32} />

          <h3>No pending approvals</h3>

          <p>
            New friend requests will appear here
            for administrator review.
          </p>

        </div>
      )}

    </section>
  )
}

export default AdminApprovalsPage