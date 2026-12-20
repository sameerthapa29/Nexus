const mongoose = require('mongoose');

// SUSPENDED is an extension of the type model: an assignment paused pending a certification check.
const BOOKING_STATUSES = ['CONFIRMED', 'PENDING_REAPPROVAL', 'REJECTED', 'CANCELLED', 'SUSPENDED'];
// Statuses that hold the specialist's time (used for overlap checks, BR05).
const SLOT_HOLDING = ['CONFIRMED', 'PENDING_REAPPROVAL', 'SUSPENDED'];

const specialistBookingSchema = new mongoose.Schema(
  {
    bookingId: { type: String, required: true, unique: true },
    projectId: { type: String, required: true, index: true },
    specialistId: { type: String, required: true, index: true },
    requestedBy: { type: String, required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date, required: true },
    minExperienceYears: { type: Number, min: 0, default: 0 },
    requiredCertification: { type: String, default: null },
    clientAcceptedPersonId: { type: String, default: null },
    clientAcceptedAt: { type: Date, default: null },
    status: { type: String, enum: BOOKING_STATUSES, required: true, index: true },
    replacesBookingId: { type: String, default: null },
    requestedAt: { type: Date, default: Date.now },
    confirmedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: '' },
    suspendedAt: { type: Date, default: null },
    suspensionReason: { type: String, default: '' },
    // Travel, site access etc. issued on the strength of this booking (must be revisited on replacement).
    dependentArrangements: { type: [String], default: [] },
    notes: { type: String, default: '' },
  },
  { timestamps: true, optimisticConcurrency: true }
);

specialistBookingSchema.index({ specialistId: 1, startTime: 1, endTime: 1 });

specialistBookingSchema.pre('validate', function checkWindow(next) {
  if (this.startTime && this.endTime && this.endTime <= this.startTime) {
    this.invalidate('endTime', 'endTime must be after startTime');
  }
  next();
});

const SpecialistBooking = mongoose.model('SpecialistBooking', specialistBookingSchema);
SpecialistBooking.STATUSES = BOOKING_STATUSES;
SpecialistBooking.SLOT_HOLDING = SLOT_HOLDING;
module.exports = SpecialistBooking;
