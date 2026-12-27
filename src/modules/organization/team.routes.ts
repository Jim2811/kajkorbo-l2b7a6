import { Router } from "express";
import { Role } from "../../../generated/prisma/enums.js";
import { auth } from "../../middlewares/auth.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { organizationController } from "./organization.controller.js";
import { createTeamValidationSchema, addTeamMemberValidationSchema } from "./organization.validation.js";

export const teamRouter = Router();
const memberRoles = [Role.ADMIN, Role.MANAGER, Role.MEMBER, Role.ORG_OWNER, Role.ORG_MEMBER, Role.TEAM_LEADER, Role.TEAM_MEMBER];
const managerRoles = [Role.ADMIN, Role.MANAGER, Role.ORG_OWNER, Role.TEAM_LEADER];

teamRouter.post(
	"/",
	auth(...managerRoles),
	validateRequest(createTeamValidationSchema),
	organizationController.createTeamController,
);
teamRouter.get("/", auth(...memberRoles), organizationController.listTeamsController);
teamRouter.get("/:id", auth(...memberRoles), organizationController.getTeamController);
teamRouter.patch("/:id", auth(...managerRoles), organizationController.updateTeamController);
teamRouter.delete("/:id", auth(...managerRoles), organizationController.deleteTeamController);
teamRouter.post(
	"/:id/members",
	auth(...managerRoles),
	validateRequest(addTeamMemberValidationSchema),
	organizationController.addTeamMemberController,
);
teamRouter.delete(
	"/:id/members/:userId",
	auth(...managerRoles),
	organizationController.removeTeamMemberController,
);
