import express, { type Response } from "express";
import type { z } from "zod";
import { getManagedSchoolIds, managesSchool } from "../models/access.js";
import { isInSchool } from "../models/enrollments.js";
import {
  acceptInvitation,
  createInvitation,
  deleteInvitation,
  getInvitation,
  getInvitations,
  InvitationError,
} from "../models/invitations.js";
import { getSchoolById } from "../models/schools.js";
import { hasParent, hasParentEmail } from "../models/students.js";
import {
  acceptInvitationSchema,
  createInvitationSchema,
  createSchoolInvitationSchema,
} from "../schemas/invitations.js";
import type { CustomRequest } from "../types/interface.js";
import { createClaimCode, hashClaimCode } from "../utility/claimCode.js";
import { sendError } from "../utility/sendError.js";

const router = express.Router();

// routes/api.ts checks the login before every route in this file,
// so req.user and req.platform_role are always set here.

// Platform admins and the school's own admins. Each has the status pending, accepted or expired.
router.get("/schools/:id/invitations", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    const invitations = await getInvitations(school.id);
    return res.json({ invitations });
  } catch (error) {
    return sendError(res, error);
  }
});

// Platform admins invite anyone. School admins invite teachers and parents to their own school.
// The code is shown only now: the database keeps just its hash.
// Both routes below use this, after they checked that the user manages the school.
async function invite(
  req: CustomRequest,
  res: Response,
  schoolId: string,
  input: z.infer<typeof createInvitationSchema>,
) {
  if (input.role === "school_admin" && req.platform_role !== "platform_admin") {
    return res.status(403).json({ error: "Only a platform admin can invite a school admin" });
  }

  const school = await getSchoolById(schoolId);
  if (!school) {
    return res.status(404).json({ error: "School not found" });
  }
  if (input.role === "parent") {
    if (input.student_id && !(await isInSchool(school.id, input.student_id))) {
      return res.status(404).json({ error: "Student not found in this school" });
    }
    if (input.student_id && (await hasParent(input.student_id))) {
      return res.status(400).json({ error: "This student already has a parent. Remove the child from that parent first" });
    }
    if (!input.student_id && (await hasParentEmail(school.id, input.email))) {
      return res.status(400).json({ error: "This parent is already in your school. Assign the child to them instead" });
    }
  }

  // TODO: email this code when the app has an email service.
  const code = createClaimCode();
  const invitation = await createInvitation(school.id, input, hashClaimCode(code));
  return res.status(201).json({ code, invitation });
}

// The school is in the body. School admins with one school don't need to send school_id.
router.post("/invitations", async (req: CustomRequest, res: Response) => {
  try {
    const isPlatformAdmin = req.platform_role === "platform_admin";
    const ownSchools = await getManagedSchoolIds(req.user!);
    if (!isPlatformAdmin && ownSchools.length === 0) {
      return res.status(403).json({ error: "No permission" });
    }
    const input = createSchoolInvitationSchema.parse(req.body);
    if (!input.school_id && isPlatformAdmin) {
      return res.status(400).json({ error: "Send the school_id of the school" });
    }
    if (!input.school_id && ownSchools.length > 1) {
      return res.status(400).json({ error: "You have more than one school, so send school_id" });
    }
    const schoolId = input.school_id ?? ownSchools[0];
    if (!(await managesSchool(req.user!, schoolId))) {
      return res.status(403).json({ error: "No permission" });
    }
    return await invite(req, res, String(schoolId), input);
  } catch (error) {
    return sendError(res, error);
  }
});

// The older way, with the school in the URL. It stays until no frontend uses it.
router.post("/schools/:id/invitations", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const input = createInvitationSchema.parse(req.body);
    return await invite(req, res, String(req.params.id), input);
  } catch (error) {
    return sendError(res, error);
  }
});

// Cancels an invitation. Only platform admins cancel one for a school admin.
router.delete("/schools/:id/invitations/:invitation_id", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const school = await getSchoolById(String(req.params.id));
    const invitation = school && (await getInvitation(school.id, String(req.params.invitation_id)));
    if (!invitation) {
      return res.status(404).json({ error: "Invitation not found" });
    }
    if (invitation.role === "school_admin" && req.platform_role !== "platform_admin") {
      return res.status(403).json({ error: "No permission" });
    }
    await deleteInvitation(invitation.id);
    return res.json({ message: "Invitation cancelled" });
  } catch (error) {
    return sendError(res, error);
  }
});

// Any logged-in user, for an invitation sent to their own email.
router.post("/invitations/accept", async (req: CustomRequest, res: Response) => {
  try {
    const { code } = acceptInvitationSchema.parse(req.body);

    const accepted = await acceptInvitation(req.user!, hashClaimCode(code));
    return res.status(201).json(accepted);
  } catch (error) {
    if (error instanceof InvitationError) {
      return res.status(400).json({ error: error.message });
    }
    return sendError(res, error);
  }
});

export default router;
