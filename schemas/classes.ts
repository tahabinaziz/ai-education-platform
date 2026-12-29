import { z } from "zod";
import { id, text } from "./common.js";

export const createClassSchema = z.object({
  // The school comes from the academic year, so it isn't sent.
  academic_year_id: id("Academic year"),
  grade_id: id("Grade"),
  name: text("Name", 50),
});

// No academic_year_id: a class stays in its academic year.
export const updateClassSchema = createClassSchema.omit({ academic_year_id: true });

// Leave teacher_id out, or send null, when there is no teacher yet.
export const addClassSubjectSchema = z.object({
  syllabus_id: id("Syllabus"),
  teacher_id: id("Teacher").nullable().default(null),
});

// null removes the teacher from the subject.
export const updateClassSubjectSchema = z.object({ teacher_id: id("Teacher").nullable() });

export const addClassTeacherSchema = z.object({ user_id: id("User") });
