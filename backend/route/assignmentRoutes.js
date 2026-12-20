const express = require('express');
const { identify, requireRole } = require('../controller/support/identity');
const { requireProjectAccess } = require('../controller/accessComponent');
const { handlers: h, attachBooking } = require('../controller/assignmentComponent');

const router = express.Router();
router.use(identify);

const fromQuery = requireProjectAccess((req) => req.query.projectId);
const fromBody = requireProjectAccess((req) => req.body && req.body.projectId);
const fromBooking = requireProjectAccess((req) => req.booking.projectId);
const lead = requireRole('PROJECT_LEAD');

router.get('/specialists', h.listSpecialists);
router.get('/bookings', fromQuery, h.listBookings);
router.get('/check', fromQuery, h.checkAssignment);
router.post('/bookings', lead, fromBody, h.create);
router.post('/bookings/:bookingId/modify', lead, attachBooking, fromBooking, h.modify);
router.post('/bookings/:bookingId/client-acceptance', lead, attachBooking, fromBooking, h.clientAcceptance);
router.post('/bookings/:bookingId/suspend', lead, attachBooking, fromBooking, h.suspend);
router.post('/bookings/:bookingId/reinstate', lead, attachBooking, fromBooking, h.reinstate);
router.post('/bookings/:bookingId/cancel', lead, attachBooking, fromBooking, h.cancel);

module.exports = router;
