import Badge from '../components/ui/Badge.jsx'

const KNOWN = ['connected', 'error', 'not_connected']

export default function ConnectionStatus({ status }) {
  return <Badge status={KNOWN.includes(status) ? status : 'not_connected'} />
}
