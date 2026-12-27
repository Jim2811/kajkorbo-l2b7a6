import { Router } from "express";
import { Role } from "../../../generated/prisma/enums.js";
import { auth } from "../../middlewares/auth.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { projectController } from "./project.controller.js";
import {
	createProjectValidationSchema,
	createSprintValidationSchema,
	updateProjectValidationSchema,
} from "./project.validation.js";

export const projectRouter = Router();
const memberRoles = [
	Role.ADMIN,
	Role.MANAGER,
	Role.MEMBER,
	Role.ORG_OWNER,
	Role.ORG_MEMBER,
	Role.TEAM_LEADER,
	Role.TEAM_MEMBER,
];
const managerRoles = [Role.ADMIN, Role.MANAGER, Role.ORG_OWNER, Role.TEAM_LEADER];

projectRouter.post(
	"/",
	auth(...managerRoles),
	validateRequest(createProjectValidationSchema),
	projectController.createProjectController,
);
projectRouter.get("/search", auth(...memberRoles), projectController.searchProjectsController);
projectRouter.get("/", auth(...memberRoles), projectController.listProjectsController);
projectRouter.get("/:id", auth(...memberRoles), projectController.getProjectController);
projectRouter.patch(
	"/:id",
	auth(...managerRoles),
	validateRequest(updateProjectValidationSchema),
	projectController.updateProjectController,
);
projectRouter.delete("/:id", auth(...managerRoles), projectController.deleteProjectController);

projectRouter.post(
	"/:projectId/sprints",
	auth(...managerRoles),
	validateRequest(createSprintValidationSchema),
	projectController.createSprintController,
);
projectRouter.get("/:projectId/sprints", auth(...memberRoles), projectController.listSprintsController);
projectRouter.patch(
	"/sprints/:id/status",
	auth(...managerRoles),
	projectController.updateSprintStatusController,
);
