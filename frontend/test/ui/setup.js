// Runs before every screen test. Every call to the backend is replaced by a mock function, so the tests never need
// the backend or MongoDB. A test says what each call returns, e.g. builderApi.uploads.mockResolvedValue({...}).
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { productsApi } from '../../src/api/products.js'
import { cataloguesApi } from '../../src/api/catalogues.js'
import { listingsApi } from '../../src/api/listings.js'
import { bestSellerTitlesApi, builderApi, flipkartFeesApi, meeshoWordsApi, photoHostingApi, templatesApi } from '../../src/api/templates.js'
import { sareeCategoriesApi } from '../../src/api/sareeCategories.js'
import { draftsApi } from '../../src/api/drafts.js'
import { wordRulesApi } from '../../src/api/wordRules.js'

vi.mock('../../src/api/auth.js')
vi.mock('../../src/api/accounts.js')
vi.mock('../../src/api/products.js')
vi.mock('../../src/api/catalogues.js')
vi.mock('../../src/api/listings.js')
vi.mock('../../src/api/duplicates.js')
vi.mock('../../src/api/templates.js')
vi.mock('../../src/api/sareeCategories.js')
vi.mock('../../src/api/reports.js')
vi.mock('../../src/api/drafts.js')
vi.mock('../../src/api/qcFix.js')
vi.mock('../../src/api/wordRules.js')
vi.mock('../../src/aiListing/api.js')

// Things a real browser has and jsdom does not.
window.scrollTo = () => {}
HTMLAnchorElement.prototype.click = function click() {} // New Catalogue starts a file download this way

export const noUploads = () => ({
  batches: [], total: 0, page: 1, limit: 25, sareesWaiting: 0, activity: [],
  counts: { 'Not uploaded': 0, 'Waiting for QC': 0, 'Needs fixing': 0, 'Partly live': 0, Live: 0 },
})

// An empty database: what every call answers unless a test says otherwise.
beforeEach(() => {
  localStorage.clear()
  productsApi.list.mockResolvedValue({ products: [], total: 0, page: 1, limit: 25, fabrics: [] })
  cataloguesApi.list.mockResolvedValue({ catalogues: [], total: 0, page: 1, limit: 25, counts: { All: 0, Draft: 0, Ready: 0 } })
  listingsApi.summary.mockResolvedValue([])
  listingsApi.list.mockResolvedValue({ listings: [], total: 0, page: 1, limit: 20 })
  builderApi.uploads.mockResolvedValue(noUploads())
  builderApi.batches.mockResolvedValue([])
  builderApi.skuCheck.mockResolvedValue([])
  builderApi.batchFileUrl.mockImplementation((id) => `/api/catalogue-builder/batches/${id}/file`)
  builderApi.zipUrl.mockImplementation((ids) => `/api/catalogue-builder/batches/zip?ids=${ids.join(',')}`)
  templatesApi.list.mockResolvedValue([])
  templatesApi.accountFiles.mockResolvedValue([])
  sareeCategoriesApi.list.mockResolvedValue([])
  photoHostingApi.get.mockResolvedValue({ configured: true })
  flipkartFeesApi.get.mockResolvedValue(null)
  draftsApi.list.mockResolvedValue([])
  wordRulesApi.list.mockResolvedValue([])
  builderApi.checkWords.mockResolvedValue([])
  meeshoWordsApi.get.mockResolvedValue([])
  bestSellerTitlesApi.get.mockResolvedValue([])
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})
