import express from 'express';
import { getLandingCurriculum, getLandingPageTestimonials, getLandingStats } from '../controllers/landingPage.controller';
import { getPublicHeadlines } from '../controllers/headlines.controller';
import { getEnrolledCount } from '../controllers/courses.user.controller';
const router = express.Router();



router.get('/get-landing-page-testimonials', getLandingPageTestimonials);

router.get('/curriculum', getLandingCurriculum);
router.get('/get-headlines', getPublicHeadlines)

router.get('/enrolled-count/:id', getEnrolledCount)
router.get('/stats', getLandingStats);


export default router;