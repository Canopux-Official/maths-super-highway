import Course from "../models/courses";
import Enrollment from "../models/enrollment";
import { Request, Response } from 'express';

// Landing testimonials now live in testimonial.controller.ts (admin-approved + 4.5 average rule)
import { computeNodeStats } from './testimonial.controller';
import User from "../models/user";
export { getLandingPageTestimonials } from './testimonial.controller';

// Shared by curriculum and stats.
// A topic is visible if it and all its parents are active.
const loadLandingData = async () => {
  const [nodes, enrollments, stats] = await Promise.all([
    Course.find()
      .select('title description parentId ancestors order isActive')
      .sort({ depth: 1, order: 1, _id: 1 })
      .lean(),
    Enrollment.find().select('student course').lean(),
    computeNodeStats(),
  ]);

  const inactive = new Set(nodes.filter((n) => !n.isActive).map((n) => n._id.toString()));
  const visible = nodes.filter((n) => n.isActive && !n.ancestors.some((a) => inactive.has(a.toString())));
  const byId = new Map(visible.map((n) => [n._id.toString(), n]));

  // distinct students per topic, counting every parent above it too
  const studentsOf = new Map<string, Set<string>>();
  const allStudents = new Set<string>();
  const addStudent = (id: string, student: string) => {
    let set = studentsOf.get(id);
    if (!set) studentsOf.set(id, (set = new Set()));
    set.add(student);
  };
  enrollments.forEach((e) => {
    const node = byId.get(e.course.toString());
    if (!node) return; // hidden or deleted topic
    const student = e.student.toString();
    allStudents.add(student);
    addStudent(node._id.toString(), student);
    node.ancestors.forEach((a) => addStudent(a.toString(), student));
  });

  let ratingSum = 0;
  let ratingCount = 0;

  const data = visible.map((n) => {
    const id = n._id.toString();
    const r = stats.all.get(id);

    // add only top-level topics, so no review is counted twice
    if (!n.parentId && r) {
      ratingSum += r.sum;
      ratingCount += r.count;
    }

    return {
      _id: n._id,
      title: n.title,
      description: n.description,
      parentId: n.parentId,
      order: n.order,
      students: studentsOf.get(id)?.size ?? 0,
      reviews: r?.count ?? 0,
      rating: r && r.count ? Math.round((r.sum / r.count) * 10) / 10 : 0,
    };
  });

  return { data, totalStudents: allStudents.size, ratingSum, ratingCount };
};

// GET /landing-page/curriculum  (public)
export const getLandingCurriculum = async (_req: Request, res: Response) => {
  try {
    const { data } = await loadLandingData();
    res.set('Cache-Control', 'public, max-age=300'); // up to 5 minutes behind the admin screen
    return res.status(200).json({ success: true, data });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// GET /landing-page/stats  (public)
export const getLandingStats = async (_req: Request, res: Response) => {
  try {
    const [{ data, ratingSum, ratingCount }, totalStudents] = await Promise.all([
      loadLandingData(),
      User.countDocuments({ role: "student" }), // every registered student
    ]);

    const average = ratingCount ? ratingSum / ratingCount : 0;
    const courses = data.filter((c) => !c.parentId); // top-level = course

    const topRatedCourses = courses
      .filter((c) => c.reviews > 0)
      .sort((a, b) => b.rating - a.rating || b.reviews - a.reviews)
      .slice(0, 5);

    const topEnrolledCourses = courses
      .filter((c) => c.students > 0)
      .sort((a, b) => b.students - a.students || b.rating - a.rating)
      .slice(0, 5);

    res.set('Cache-Control', 'public, max-age=300');
    return res.status(200).json({
      success: true,
      data: {
        totalStudents,
        totalReviews: ratingCount,
        averageRating: Math.round(average * 10) / 10,
        successRate: Math.round((average / 5) * 100),
        topRatedCourses,
        topEnrolledCourses,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, message: error.message });
  }
};