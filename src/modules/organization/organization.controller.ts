import type { Request, Response } from "express";
import httpStatus from "http-status";
import { AppError } from "../../utils/AppError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { organizationService } from "./organization.service.js";

const listPublicOrganizationsController = catchAsync(
	async (req: Request, res: Response) => {
		const organizations = await organizationService.listPublicOrganizations(
			typeof req.query.search === "string" ? req.query.search : undefined,
		);
		sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Public organizations fetched successfully", data: { organizations } });
	},
);

const createOrganizationController = catchAsync(async (req: Request, res: Response) => {
	const organization = await organizationService.createOrganization(req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Organization created successfully", data: { organization } });
});

const hireOrganizationMemberController = catchAsync(async (req: Request, res: Response) => {
	const invitation = await organizationService.hireOrganizationMember(
		req.params.organizationId as string,
		req.user?.id as string,
		req.body,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Organization invitation created successfully", data: { invitation } });
});

const acceptOrganizationInvitationController = catchAsync(
	async (req: Request, res: Response) => {
		const result = await organizationService.acceptOrganizationInvitation(
			req.params.token as string,
			req.user?.id as string,
		);
		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Organization invitation accepted successfully",
			data: result,
		});
	},
);

const updateOrganizationController = catchAsync(async (req: Request, res: Response) => {
	const organization = await organizationService.updateOrganization(
		req.params.organizationId as string,
		req.user?.id as string,
		req.body,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Organization updated successfully", data: { organization } });
});

const uploadOrganizationLogoController = catchAsync(
	async (req: Request, res: Response) => {
		if (!req.file) {
			throw new AppError(400, "An image file is required");
		}
		const organization = await organizationService.uploadOrganizationLogo(
			req.params.organizationId as string,
			req.user?.id as string,
			req.file,
		);
		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Organization logo uploaded successfully",
			data: { organization },
		});
	},
);

const deactivateOrganizationController = catchAsync(async (req: Request, res: Response) => {
	const organization = await organizationService.deactivateOrganization(
		req.params.organizationId as string,
		req.user?.id as string,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Organization deactivated successfully", data: { organization } });
});

const createTeamController = catchAsync(async (req: Request, res: Response) => {
	const organizationId =
		(req.params.organizationId as string | undefined) ??
		(req.body.organizationId as string | undefined);
	if (!organizationId) throw new AppError(400, "organizationId is required");
	const team = await organizationService.createTeam(organizationId, req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Team created successfully", data: { team } });
});

const deleteTeamController = catchAsync(async (req: Request, res: Response) => {
	const teamId = (req.params.teamId as string | undefined) ?? (req.params.id as string | undefined);
	const team = await organizationService.deleteTeam(teamId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Team deleted successfully", data: { team } });
});

const addTeamMemberController = catchAsync(async (req: Request, res: Response) => {
	const teamId = (req.params.teamId as string | undefined) ?? (req.params.id as string | undefined);
	const membership = await organizationService.addTeamMember(teamId as string, req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Team member added successfully", data: { membership } });
});

const removeTeamMemberController = catchAsync(async (req: Request, res: Response) => {
	const teamId = (req.params.teamId as string | undefined) ?? (req.params.id as string | undefined);
	const membership = await organizationService.removeTeamMember(teamId as string, req.params.userId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Team member removed successfully", data: { membership } });
});

const assignTeamLeaderController = catchAsync(async (req: Request, res: Response) => {
	const team = await organizationService.assignTeamLeader(req.params.teamId as string, req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Team leader assigned successfully", data: { team } });
});

const getOrganizationController = catchAsync(async (req: Request, res: Response) => {
	const organization = await organizationService.getOrganization(req.params.organizationId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Organization retrieved successfully", data: { organization } });
});

const listOrganizationMembersController = catchAsync(async (req: Request, res: Response) => {
	const result = await organizationService.listOrganizationMembers(
		req.params.organizationId as string,
		req.user?.id as string,
		Number(req.query.page ?? 1),
		Number(req.query.limit ?? 20),
		typeof req.query.search === "string" ? req.query.search : undefined,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Organization members retrieved successfully", data: { members: result.members }, meta: { page: result.page, limit: result.limit, total: result.total } });
});

const changeMemberRoleController = catchAsync(async (req: Request, res: Response) => {
	const member = await organizationService.changeOrganizationMemberRole(
		req.params.organizationId as string,
		req.user?.id as string,
		req.params.memberId as string,
		req.body.role,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Organization member role updated successfully", data: { member } });
});

const removeMemberController = catchAsync(async (req: Request, res: Response) => {
	const member = await organizationService.removeOrganizationMember(
		req.params.organizationId as string,
		req.user?.id as string,
		req.params.memberId as string,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Organization member removed successfully", data: { member } });
});

const listTeamsController = catchAsync(async (req: Request, res: Response) => {
	const result = await organizationService.listTeams(
		String(req.query.organizationId ?? ""),
		req.user?.id as string,
		Number(req.query.page ?? 1),
		Number(req.query.limit ?? 20),
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Teams retrieved successfully", data: { teams: result.teams }, meta: { page: result.page, limit: result.limit, total: result.total } });
});

const getTeamController = catchAsync(async (req: Request, res: Response) => {
	const team = await organizationService.getTeam(req.params.id as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Team retrieved successfully", data: { team } });
});

const updateTeamController = catchAsync(async (req: Request, res: Response) => {
	const team = await organizationService.updateTeam(req.params.id as string, req.user?.id as string, req.body);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Team updated successfully", data: { team } });
});

const dashboardStatsController = catchAsync(async (req: Request, res: Response) => {
	const stats = await organizationService.getDashboardStats(
		req.params.organizationId as string,
		req.user?.id as string,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Dashboard stats retrieved successfully", data: { stats } });
});

const auditLogsController = catchAsync(async (req: Request, res: Response) => {
	const result = await organizationService.getAuditLogs(
		req.params.organizationId as string,
		req.user?.id as string,
		Number(req.query.page ?? 1),
		Number(req.query.limit ?? 20),
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Audit logs retrieved successfully", data: { logs: result.logs }, meta: { page: result.page, limit: result.limit, total: result.total } });
});

export const organizationController = {
	listPublicOrganizationsController,
	createOrganizationController,
	hireOrganizationMemberController,
	acceptOrganizationInvitationController,
	updateOrganizationController,
	uploadOrganizationLogoController,
	deactivateOrganizationController,
	createTeamController,
	deleteTeamController,
	addTeamMemberController,
	removeTeamMemberController,
	assignTeamLeaderController,
	getOrganizationController,
	listOrganizationMembersController,
	changeMemberRoleController,
	removeMemberController,
	listTeamsController,
	getTeamController,
	updateTeamController,
	dashboardStatsController,
	auditLogsController,
};
