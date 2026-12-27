import { Router } from "express";
import { Role } from "../../../generated/prisma/enums.js";
import { auth } from "../../middlewares/auth.js";
import { imageUpload } from "../../middlewares/upload.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { authController } from "./auth.controller.js";
import { updateProfileValidationSchema } from "./auth.validation.js";

export const userRouter = Router();

const authenticatedRoles = [
	Role.SUPER_ADMIN,
	Role.ORG_OWNER,
	Role.ORG_MEMBER,
	Role.TEAM_LEADER,
	Role.TEAM_MEMBER,
	Role.USER,
];

userRouter.get("/me", auth(...authenticatedRoles), authController.meController);
userRouter.patch(
	"/me",
	auth(...authenticatedRoles),
	imageUpload.single("avatar"),
	validateRequest(updateProfileValidationSchema),
	authController.updateProfileController,
);
userRouter.get(
	"/me/organizations",
	auth(...authenticatedRoles),
	authController.myOrganizationsController,
);
