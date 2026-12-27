import { MemberStatus, ProjectStatus, SprintStatus } from "../../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";

const ensureMember = async (organizationId: string, userId: string) => {
	const member = await prisma.organizationMember.findFirst({
		where: {
			organizationId,
			userId,
			status: MemberStatus.ACTIVE,
			deletedAt: null,
		},
	});
	if (!member) {
		throw new AppError(403, "You are not an active member of this organization");
	}
	return member;
};

const createProject = async (userId: string, payload: {
	organizationId: string;
	teamId: string;
	name: string;
	description?: string;
	status?: ProjectStatus;
}) => {
	await ensureMember(payload.organizationId, userId);
	const team = await prisma.team.findFirst({
		where: {
			id: payload.teamId,
			organizationId: payload.organizationId,
			status: "ACTIVE",
			deletedAt: null,
		},
	});
	if (!team) {
		throw new AppError(404, "Team not found");
	}
	return prisma.project.create({
		data: {
			organizationId: payload.organizationId,
			teamId: payload.teamId,
			name: payload.name,
			...(payload.description !== undefined ? { description: payload.description } : {}),
			status: payload.status ?? ProjectStatus.PLANNED,
		},
	});
};

const listProjects = async (
	userId: string,
	organizationId: string,
	page = 1,
	limit = 20,
	status?: ProjectStatus,
	teamId?: string,
) => {
	await ensureMember(organizationId, userId);
	const where = {
		organizationId,
		deletedAt: null,
		...(status ? { status } : {}),
		...(teamId ? { teamId } : {}),
	};
	const [projects, total] = await prisma.$transaction([
		prisma.project.findMany({
			where,
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { createdAt: "desc" },
		}),
		prisma.project.count({ where }),
	]);
	return { projects, total, page, limit };
};

const getProject = async (projectId: string, userId: string) => {
	const project = await prisma.project.findFirst({
		where: { id: projectId, deletedAt: null },
		include: { team: true, sprints: { where: { deletedAt: null } } },
	});
	if (!project) {
		throw new AppError(404, "Project not found");
	}
	await ensureMember(project.organizationId, userId);
	return project;
};

const updateProject = async (
	projectId: string,
	userId: string,
	payload: { name?: string; description?: string; status?: ProjectStatus },
) => {
	const project = await getProject(projectId, userId);
	if (
		project.status === ProjectStatus.COMPLETED &&
		payload.status !== ProjectStatus.ARCHIVED &&
		payload.status !== undefined
	) {
		throw new AppError(409, "A completed project can only be archived");
	}
	return prisma.project.update({
		where: { id: projectId },
		data: payload,
	});
};

const deleteProject = async (projectId: string, userId: string) => {
	await getProject(projectId, userId);
	return prisma.project.update({
		where: { id: projectId },
		data: { deletedAt: new Date() },
	});
};

const searchProjects = async (organizationId: string, userId: string, q: string) => {
	await ensureMember(organizationId, userId);
	return prisma.project.findMany({
		where: {
			organizationId,
			deletedAt: null,
			OR: [
				{ name: { contains: q, mode: "insensitive" } },
				{ description: { contains: q, mode: "insensitive" } },
			],
		},
		orderBy: { name: "asc" },
	});
};

const createSprint = async (
	projectId: string,
	userId: string,
	payload: { name: string; goal?: string; startDate: string; endDate: string },
) => {
	const project = await getProject(projectId, userId);
	const startDate = new Date(payload.startDate);
	const endDate = new Date(payload.endDate);
	if (endDate <= startDate) {
		throw new AppError(400, "Sprint end date must be after start date");
	}
	return prisma.sprint.create({
		data: {
			projectId: project.id,
			name: payload.name,
			...(payload.goal !== undefined ? { goal: payload.goal } : {}),
			startDate,
			endDate,
			status: SprintStatus.PLANNED,
		},
	});
};

const listSprints = async (projectId: string, userId: string) => {
	await getProject(projectId, userId);
	return prisma.sprint.findMany({
		where: { projectId, deletedAt: null },
		orderBy: { startDate: "desc" },
	});
};

const updateSprintStatus = async (
	sprintId: string,
	userId: string,
	status: SprintStatus,
) => {
	const sprint = await prisma.sprint.findFirst({
		where: { id: sprintId, deletedAt: null },
		include: { project: true },
	});
	if (!sprint) {
		throw new AppError(404, "Sprint not found");
	}
	await ensureMember(sprint.project.organizationId, userId);
	if (status === SprintStatus.ACTIVE) {
		const activeSprintCount = await prisma.sprint.count({
			where: {
				projectId: sprint.projectId,
				status: SprintStatus.ACTIVE,
				deletedAt: null,
				id: { not: sprintId },
			},
		});
		if (activeSprintCount > 0) {
			throw new AppError(409, "Only one sprint can be active per project");
		}
	}
	return prisma.sprint.update({
		where: { id: sprintId },
		data: { status },
	});
};

export const projectService = {
	createProject,
	listProjects,
	getProject,
	updateProject,
	deleteProject,
	searchProjects,
	createSprint,
	listSprints,
	updateSprintStatus,
};
