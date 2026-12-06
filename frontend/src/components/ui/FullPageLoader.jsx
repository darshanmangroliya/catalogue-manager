import Spinner from './Spinner.jsx'

export default function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner className="h-8 w-8 text-indigo-600" />
    </div>
  )
}
