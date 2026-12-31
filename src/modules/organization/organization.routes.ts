import { Router } from "express";
import { Role } from "../../../generated/prisma/enums.js";
import { auth } from "../../middlewares/auth.js";
import { imageUpload } from "../../middlewares/upload.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { createOrganizationValidationSchema } from "../auth/auth.validation.js";
import { organizationController } from "./organization.controller.js";
import {
	addTeamMemberValidationSchema,
	assignTeamLeaderValidationSchema,
	createTeamValidationSchema,
	hireOrganizationMemberValidationSchema,
	updateOrganizationValidationSchema,
} from "./organization.validation.js";

export const organizationRouter = Router();

organizationRouter.post(
	"/invitations/:token/accept",
	auth(Role.USER),
	organizationController.acceptOrganizationInvitationController,
);

organizationRouter.get(
	"/:organizationId/admin/dashboard-stats",
	auth(Role.ORG_OWNER, Role.ADMIN),
	organizationController.dashboardStatsController,
);
organizationRouter.get(
	"/:organizationId/admin/audit-logs",
	auth(Role.ORG_OWNER, Role.ADMIN),
	organizationController.auditLogsController,
);

organizationRouter.get(
	"/public",
	organizationController.listPublicOrganizationsController,
);

organizationRouter.post(
	"/",
	auth(Role.USER),
	validateRequest(createOrganizationValidationSchema),
	organizationController.createOrganizationController,
);

organizationRouter.post(
	"/:organizationId/members",
	auth(Role.ORG_OWNER, Role.ADMIN),
	validateRequest(hireOrganizationMemberValidationSchema),
	organizationController.hireOrganizationMemberController,
);
organizationRouter.post(
	"/:organizationId/invite",
	auth(Role.ORG_OWNER, Role.ADMIN),
	validateRequest(hireOrganizationMemberValidationSchema),
	organizationController.hireOrganizationMemberController,
);
organizationRouter.get(
	"/:organizationId",
	auth(
		Role.ORG_OWNER,
		Role.ORG_MEMBER,
		Role.TEAM_LEADER,
		Role.TEAM_MEMBER,
		Role.ADMIN,
		Role.MANAGER,
		Role.MEMBER,
	),
	organizationController.getOrganizationController,
);
organizationRouter.get(
	"/:organizationId/members",
	auth(
		Role.ORG_OWNER,
		Role.ADMIN,
		Role.MANAGER,
		Role.ORG_MEMBER,
		Role.TEAM_LEADER,
	),
	organizationController.listOrganizationMembersController,
);
organizationRouter.patch(
	"/:organizationId/members/:memberId/role",
	auth(Role.ORG_OWNER, Role.ADMIN),
	organizationController.changeMemberRoleController,
);
organizationRouter.delete(
	"/:organizationId/members/:memberId",
	auth(Role.ORG_OWNER, Role.ADMIN),
	organizationController.removeMemberController,
);

organizationRouter.patch(
	"/:organizationId",
	auth(Role.ORG_OWNER),
	validateRequest(updateOrganizationValidationSchema),
	organizationController.updateOrganizationController,
);
organizationRouter.post(
	"/:organizationId/logo",
	auth(Role.ORG_OWNER),
	imageUpload.single("logo"),
	organizationController.uploadOrganizationLogoController,
);

organizationRouter.patch(
	"/:organizationId/deactivate",
	auth(Role.ORG_OWNER),
	organizationController.deactivateOrganizationController,
);

organizationRouter.delete(
	"/:organizationId",
	auth(Role.ORG_OWNER),
	organizationController.deactivateOrganizationController,
);

organizationRouter.post(
	"/:organizationId/teams",
	auth(Role.ORG_OWNER),
	validateRequest(createTeamValidationSchema),
	organizationController.createTeamController,
);

organizationRouter.delete(
	"/teams/:teamId",
	auth(Role.ORG_OWNER),
	organizationController.deleteTeamController,
);

organizationRouter.post(
	"/teams/:teamId/members",
	auth(Role.ORG_OWNER),
	validateRequest(addTeamMemberValidationSchema),
	organizationController.addTeamMemberController,
);

organizationRouter.delete(
	"/teams/:teamId/members/:userId",
	auth(Role.ORG_OWNER),
	organizationController.removeTeamMemberController,
);

organizationRouter.patch(
	"/teams/:teamId/leader",
	auth(Role.ORG_OWNER),
	validateRequest(assignTeamLeaderValidationSchema),
	organizationController.assignTeamLeaderController,
);
