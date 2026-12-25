import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import FullPageLoader from './components/ui/FullPageLoader.jsx'
import AdminLayout from './layouts/AdminLayout.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import SellerAccounts from './pages/SellerAccounts.jsx'
import Products from './pages/Products.jsx'
import BulkUpload from './pages/BulkUpload.jsx'
import DuplicateDetection from './pages/DuplicateDetection.jsx'
import ExistingListings from './pages/ExistingListings.jsx'
import UploadHistory from './pages/UploadHistory.jsx'
import FailedQc from './pages/FailedQc.jsx'
import Settings from './pages/Settings.jsx'
import SareeCategories from './pages/SareeCategories.jsx'
import Templates from './pages/Templates.jsx'
import NewCatalogue from './pages/NewCatalogue.jsx'
import MeeshoReturns from './pages/MeeshoReturns.jsx'
import AiListingGenerator from './aiListing/AiListingGenerator.jsx'
import NotFound from './pages/NotFound.jsx'

function RequireAuth({ children }) {
  const { user, state } = useAuth()
  if (state === 'loading') return <FullPageLoader />
  return user ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireAuth>
            <AdminLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/accounts" element={<SellerAccounts />} />
        <Route path="/products" element={<Products />} />
        {/* The old single-saree form and its list were removed. Old links go to New Catalogue. */}
        <Route path="/catalogues/*" element={<Navigate to="/new-catalogue" replace />} />
        <Route path="/categories" element={<SareeCategories />} />
        <Route path="/templates" element={<Templates />} />
        <Route path="/new-catalogue" element={<NewCatalogue />} />
        <Route path="/ai-listing" element={<AiListingGenerator />} />
        <Route path="/bulk-upload" element={<BulkUpload />} />
        <Route path="/duplicates" element={<DuplicateDetection />} />
        <Route path="/listings" element={<ExistingListings />} />
        <Route path="/meesho-returns" element={<MeeshoReturns />} />
        <Route path="/history" element={<UploadHistory />} />
        <Route path="/failed-qc" element={<FailedQc />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
