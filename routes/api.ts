import express from "express";
import authorization from "../middleware/authorization.js";
import academicYearRoutes from "./academicYears.js";
import classRoutes from "./classes.js";
import curriculaRoutes from "./curricula.js";
import invitationRoutes from "./invitations.js";
import schoolRoutes from "./schools.js";
import studentRoutes from "./students.js";
import subjectRoutes from "./subjects.js";
import syllabusRoutes from "./syllabuses.js";
import userRoutes from "./users.js";

const router = express.Router();

// Every route below needs a login.
router.use(authorization);

router.use("/", userRoutes);
router.use("/", invitationRoutes);
router.use("/academic-years", academicYearRoutes);
router.use("/classes", classRoutes);
router.use("/curricula", curriculaRoutes);
router.use("/schools", schoolRoutes);
router.use("/students", studentRoutes);
router.use("/subjects", subjectRoutes);
router.use("/syllabuses", syllabusRoutes);

export default router;
