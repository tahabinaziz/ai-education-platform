import express, { type Response } from "express";
import { managesSchool } from "../models/access.js";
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
import { acceptInvitationSchema, createInvitationSchema } from "../schemas/invitations.js";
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
router.post("/schools/:id/invitations", async (req: CustomRequest, res: Response) => {
  try {
    if (!(await managesSchool(req.user!, req.params.id))) {
      return res.status(403).json({ error: "No permission" });
    }
    const input = createInvitationSchema.parse(req.body);
    if (input.role === "school_admin" && req.platform_role !== "platform_admin") {
      return res.status(403).json({ error: "Only a platform admin can invite a school admin" });
    }

    const school = await getSchoolById(String(req.params.id));
    if (!school) {
      return res.status(404).json({ error: "School not found" });
    }
    if (input.role === "parent" && !(await isInSchool(school.id, input.student_id))) {
      return res.status(404).json({ error: "Student not found in this school" });
    }

    // TODO: email this code when the app has an email service.
    const code = createClaimCode();
    const invitation = await createInvitation(school.id, input, hashClaimCode(code));
    return res.status(201).json({ code, invitation });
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
