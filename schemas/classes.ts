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

export const addClassTeacherSchema = z.object({ user_id: id("User") });
