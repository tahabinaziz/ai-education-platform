import { z } from "zod";
import { text } from "./common.js";

export const createSubjectSchema = z.object({
  code: text("Code", 30).toUpperCase(),
  name: text("Name", 100),
});
