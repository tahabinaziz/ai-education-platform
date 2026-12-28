import { z } from "zod";
import { id, text } from "./common.js";

const fields = {
  name: text("Name", 50),
  starts_on: z.iso.date("Start date must be a date such as 2027-08-01"),
  ends_on: z.iso.date("End date must be a date such as 2028-07-31"),
};

const endsAfterStart = (year: { starts_on: string; ends_on: string }) => year.ends_on > year.starts_on;
const endsAfterStartError = { error: "End date must be after the start date", path: ["ends_on"] };

export const createAcademicYearSchema = z
  .object({ school_id: id("School"), ...fields })
  .refine(endsAfterStart, endsAfterStartError);

// No school_id: a year can't move to another school, because its classes belong to the first one.
export const updateAcademicYearSchema = z.object(fields).refine(endsAfterStart, endsAfterStartError);
