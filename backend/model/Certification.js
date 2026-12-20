const mongoose = require('mongoose');

const certificationSchema = new mongoose.Schema(
  {
    certificationId: { type: String, required: true, unique: true, trim: true },
    specialistId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    issuer: { type: String, default: '' },
    validFrom: { type: Date, required: true },
    validUntil: { type: Date, required: true },
    verified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

certificationSchema.pre('validate', function checkWindow(next) {
  if (this.validFrom && this.validUntil && this.validUntil <= this.validFrom) {
    this.invalidate('validUntil', 'validUntil must be after validFrom');
  }
  next();
});

module.exports = mongoose.model('Certification', certificationSchema);
