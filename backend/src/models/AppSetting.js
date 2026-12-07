import mongoose from 'mongoose'

// App-wide settings saved in the database, one document per setting (e.g. _id "cloudinary").
// Secrets inside `secretEncrypted` are AES-256-GCM encrypted and never sent to the browser.
const appSettingSchema = new mongoose.Schema(
  {
    _id: { type: String },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    secretEncrypted: { type: String, default: null, select: false },
  },
  { timestamps: true, minimize: false },
)

export default mongoose.model('AppSetting', appSettingSchema)
