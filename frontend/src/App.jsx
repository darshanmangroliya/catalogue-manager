import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import FullPageLoader from './components/ui/FullPageLoader.jsx'
import AdminLayout from './layouts/AdminLayout.jsx'
import Login from './pages/Login.jsx'
import Dashboard from './pages/Dashboard.jsx'
import SellerAccounts from './pages/SellerAccounts.jsx'
import Products from './pages/Products.jsx'
import CreateCatalogue from './pages/CreateCatalogue.jsx'
import Catalogues from './pages/Catalogues.jsx'
import BulkUpload from './pages/BulkUpload.jsx'
import DuplicateDetection from './pages/DuplicateDetection.jsx'
import ExistingListings from './pages/ExistingListings.jsx'
import UploadHistory from './pages/UploadHistory.jsx'
import Settings from './pages/Settings.jsx'
import SareeCategories from './pages/SareeCategories.jsx'
import Templates from './pages/Templates.jsx'
import NewCatalogue from './pages/NewCatalogue.jsx'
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
        <Route path="/catalogues/new" element={<CreateCatalogue />} />
        <Route path="/catalogues/:id/edit" element={<CreateCatalogue />} />
        <Route path="/catalogues" element={<Catalogues />} />
        <Route path="/categories" element={<SareeCategories />} />
        <Route path="/templates" element={<Templates />} />
        <Route path="/new-catalogue" element={<NewCatalogue />} />
        <Route path="/bulk-upload" element={<BulkUpload />} />
        <Route path="/duplicates" element={<DuplicateDetection />} />
        <Route path="/listings" element={<ExistingListings />} />
        <Route path="/history" element={<UploadHistory />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
