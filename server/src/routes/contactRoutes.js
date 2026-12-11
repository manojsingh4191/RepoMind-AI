import express from 'express';
import { handleContact } from '../controllers/contactController.js';

const router = express.Router();

/**
 * Contact form endpoint
 * POST /api/contact
 * Body: { name, email, company?, subject, message, honeypot? }
 */
router.post('/contact', handleContact);

export default router;