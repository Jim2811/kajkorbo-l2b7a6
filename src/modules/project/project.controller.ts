import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { projectService } from "./project.service.js";

const createProjectController = catchAsync(async (req: Request, res: Response) => {
	const project = await projectService.createProject(req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Project created successfully", data: { project } });
});

const listProjectsController = catchAsync(async (req: Request, res: Response) => {
	const organizationId = String(req.query.organizationId ?? "");
	if (!organizationId) throw new Error("organizationId query is required");
	const result = await projectService.listProjects(
		req.user?.id as string,
		organizationId,
		Number(req.query.page ?? 1),
		Number(req.query.limit ?? 20),
		typeof req.query.status === "string" ? req.query.status as never : undefined,
		typeof req.query.teamId === "string" ? req.query.teamId : undefined,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Projects retrieved successfully", data: { projects: result.projects }, meta: { page: result.page, limit: result.limit, total: result.total } });
});

const getProjectController = catchAsync(async (req: Request, res: Response) => {
	const project = await projectService.getProject(req.params.id as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Project retrieved successfully", data: { project } });
});

const updateProjectController = catchAsync(async (req: Request, res: Response) => {
	const project = await projectService.updateProject(req.params.id as string, req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Project updated successfully", data: { project } });
});

const deleteProjectController = catchAsync(async (req: Request, res: Response) => {
	const project = await projectService.deleteProject(req.params.id as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Project deleted successfully", data: { project } });
});

const searchProjectsController = catchAsync(async (req: Request, res: Response) => {
	const projects = await projectService.searchProjects(
		String(req.query.organizationId ?? ""),
		req.user?.id as string,
		String(req.query.q ?? ""),
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Projects searched successfully", data: { projects } });
});

const createSprintController = catchAsync(async (req: Request, res: Response) => {
	const sprint = await projectService.createSprint(req.params.projectId as string, req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Sprint created successfully", data: { sprint } });
});

const listSprintsController = catchAsync(async (req: Request, res: Response) => {
	const sprints = await projectService.listSprints(req.params.projectId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Sprints retrieved successfully", data: { sprints } });
});

const updateSprintStatusController = catchAsync(async (req: Request, res: Response) => {
	const sprint = await projectService.updateSprintStatus(req.params.id as string, req.user?.id as string, req.body.status);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Sprint status updated successfully", data: { sprint } });
});

export const projectController = {
	createProjectController,
	listProjectsController,
	getProjectController,
	updateProjectController,
	deleteProjectController,
	searchProjectsController,
	createSprintController,
	listSprintsController,
	updateSprintStatusController,
};
