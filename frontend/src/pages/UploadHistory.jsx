import { History as HistoryIcon, UploadCloud } from 'lucide-react'
import { Link } from 'react-router-dom'
import PageHeader from '../components/ui/PageHeader.jsx'
import EmptyState from '../components/ui/EmptyState.jsx'

// Upload records (date, account, status, listing ID, errors, retry) are created by the upload step,
// which is built in Phase 5. Until then there is nothing to show.
export default function UploadHistory() {
  return (
    <>
      <PageHeader title="Upload History" subtitle="Every upload to every seller account, with its status, listing ID and errors" />
      <div className="card">
        <EmptyState
          icon={HistoryIcon}
          title="No uploads yet"
          message="Uploads are built in Phase 5. Each upload will appear here with its account, status, listing ID and any error, and failed ones can be retried."
          action={<Link to="/bulk-upload" className="btn-secondary"><UploadCloud className="h-4 w-4" /> Bulk upload</Link>}
        />
      </div>
    </>
  )
}
