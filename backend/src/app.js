import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import morgan from 'morgan'
import env, { paths } from './config/env.js'
import apiRoutes from './routes/index.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  // Online hosts put a proxy in front of the app; trusting it gives the real visitor IP to the sign-in limit.
  if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY)

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // Product photos are shown from Cloudinary and from links pasted into New Catalogue (always https),
          // and photo previews use blob: links. Everything else stays limited to this site.
          'img-src': ["'self'", 'data:', 'blob:', 'https:'],
        },
      },
    }),
  )
  // In development the React app runs on another port (3006). Vite proxies /api, so CORS is only
  // needed if you open the API from a different origin; it is limited to CLIENT_ORIGIN.
  app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }))
  app.use(express.json({ limit: '1mb' }))
  app.use(cookieParser())
  if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'))

  app.use('/api', apiRoutes)
  app.use('/api', notFound)

  // `npm start` builds the React app and serves it from here, so everything runs on one port.
  if (fs.existsSync(path.join(paths.frontendDist, 'index.html'))) {
    app.use(express.static(paths.frontendDist))
    app.get('/{*splat}', (_req, res) => res.sendFile(path.join(paths.frontendDist, 'index.html')))
  }

  app.use(errorHandler)
  return app
}
