import { z } from "zod";

export const createProjectValidationSchema = z.object({
	organizationId: z.string().trim().min(1),
	teamId: z.string().trim().min(1),
	name: z.string().trim().min(1),
	description: z.string().trim().optional(),
	status: z
		.enum(["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"])
		.optional(),
});

export const updateProjectValidationSchema = z.object({
	name: z.string().trim().min(1).optional(),
	description: z.string().trim().optional(),
	status: z
		.enum(["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"])
		.optional(),
});

export const createSprintValidationSchema = z.object({
	name: z.string().trim().min(1),
	goal: z.string().trim().optional(),
	startDate: z.string().datetime(),
	endDate: z.string().datetime(),
});
