import {
	SubtaskStatus,
	TaskStatus,
	TeamMemberStatus,
} from "../../../generated/prisma/enums.js";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import type {
	ICreateSubtaskPayload,
	ICreateTaskPayload,
	IReassignSubtaskPayload,
	IRejectTaskPayload,
	IReviewSubtaskPayload,
	ISubmitSubtaskPayload,
} from "./task.interface.js";
import { uploadImage } from "../../lib/cloudinary.js";

const createTask = async (ownerId: string, payload: ICreateTaskPayload) => {
	const dueAt = new Date(payload.dueAt);
	const startAt = payload.startAt ? new Date(payload.startAt) : undefined;

	const team = await prisma.team.findFirst({
		where: {
			id: payload.teamId,
			status: "ACTIVE",
			deletedAt: null,
			organization: {
				ownerId,
				status: "ACTIVE",
				deletedAt: null,
			},
		},
		select: { id: true, organizationId: true },
	});

	if (!team) {
		throw new AppError(
			404,
			"Active team was not found in the owner's organization",
		);
	}

	return prisma.task.create({
		data: {
			organizationId: team.organizationId,
			teamId: team.id,
			creatorId: ownerId,
			title: payload.title,
			description: payload.description,
			...(payload.priority ? { priority: payload.priority } : {}),
			...(startAt ? { startAt } : {}),
			dueAt,
			status: TaskStatus.ASSIGNED,
		},
	});
};

const acceptTask = async (taskId: string, leaderId: string) => {
	const task = await prisma.task.findFirst({
		where: {
			id: taskId,
			status: TaskStatus.ASSIGNED,
			deletedAt: null,
			team: {
				status: "ACTIVE",
				deletedAt: null,
				leaderId,
				organization: { status: "ACTIVE", deletedAt: null },
			},
		},
		select: { id: true },
	});

	if (!task) {
		throw new AppError(
			404,
			"Assigned task was not found for this team's leader",
		);
	}

	return prisma.task.update({
		where: { id: task.id },
		data: {
			status: TaskStatus.ACCEPTED,
			rejectionReason: null,
		},
	});
};

const rejectTask = async (
	taskId: string,
	leaderId: string,
	payload: IRejectTaskPayload,
) => {
	const task = await prisma.task.findFirst({
		where: {
			id: taskId,
			status: TaskStatus.ASSIGNED,
			deletedAt: null,
			team: {
				status: "ACTIVE",
				deletedAt: null,
				leaderId,
				organization: { status: "ACTIVE", deletedAt: null },
			},
		},
		select: { id: true },
	});

	if (!task) {
		throw new AppError(
			404,
			"Assigned task was not found for this team's leader",
		);
	}

	return prisma.task.update({
		where: { id: task.id },
		data: {
			status: TaskStatus.REJECTED,
			rejectionReason: payload.reason,
		},
	});
};

const completeTask = async (taskId: string, leaderId: string) => {
	return prisma.$transaction(async (transaction) => {
		const task = await transaction.task.findFirst({
			where: {
				id: taskId,
				status: {
					in: [TaskStatus.ACCEPTED, TaskStatus.IN_PROGRESS],
				},
				deletedAt: null,
				team: {
					status: "ACTIVE",
					deletedAt: null,
					leaderId,
					organization: { status: "ACTIVE", deletedAt: null },
				},
			},
			select: { id: true },
		});

		if (!task) {
			throw new AppError(
				404,
				"Active task was not found for this team's leader",
			);
		}

		const requiredSubtaskCount = await transaction.subtask.count({
			where: {
				taskId: task.id,
				deletedAt: null,
				status: { not: SubtaskStatus.CANCELLED },
			},
		});

		if (requiredSubtaskCount === 0) {
			throw new AppError(
				409,
				"A task must have at least one required subtask before completion",
			);
		}

		const incompleteSubtaskCount = await transaction.subtask.count({
			where: {
				taskId: task.id,
				deletedAt: null,
				status: { notIn: [SubtaskStatus.APPROVED, SubtaskStatus.CANCELLED] },
			},
		});

		if (incompleteSubtaskCount > 0) {
			throw new AppError(
				409,
				"All required subtasks must be approved before completing the task",
			);
		}

		return transaction.task.update({
			where: { id: task.id },
			data: {
				status: TaskStatus.COMPLETED,
				completedAt: new Date(),
			},
		});
	});
};

const createSubtask = async (
	taskId: string,
	leaderId: string,
	payload: ICreateSubtaskPayload,
) => {
	return prisma.$transaction(async (transaction) => {
		const task = await transaction.task.findFirst({
			where: {
				id: taskId,
				status: {
					in: [TaskStatus.ACCEPTED, TaskStatus.IN_PROGRESS],
				},
				deletedAt: null,
				team: {
					status: "ACTIVE",
					deletedAt: null,
					leaderId,
					organization: { status: "ACTIVE", deletedAt: null },
				},
			},
			select: { id: true, teamId: true, dueAt: true, status: true },
		});

		if (!task) {
			throw new AppError(
				404,
				"Accepted task was not found for this team's leader",
			);
		}

		const assignedMember = await transaction.teamMember.findFirst({
			where: {
				teamId: task.teamId,
				userId: payload.assignedUserId,
				status: TeamMemberStatus.ACTIVE,
				deletedAt: null,
			},
			select: { userId: true },
		});

		if (!assignedMember || payload.assignedUserId === leaderId) {
			throw new AppError(
				409,
				"Subtasks must be assigned to an active team member other than the leader",
			);
		}

		const dueAt = new Date(payload.dueAt);
		if (dueAt > task.dueAt) {
			throw new AppError(
				400,
				"Subtask due date cannot exceed the task due date",
			);
		}

		const subtask = await transaction.subtask.create({
			data: {
				taskId,
				assignedUserId: payload.assignedUserId,
				title: payload.title,
				description: payload.description,
				dueAt,
				status: SubtaskStatus.ASSIGNED,
			},
		});

		if (task.status === TaskStatus.ACCEPTED) {
			await transaction.task.update({
				where: { id: task.id },
				data: { status: TaskStatus.IN_PROGRESS },
			});
		}

		return subtask;
	});
};

const submitSubtask = async (
	subtaskId: string,
	memberId: string,
	payload: ISubmitSubtaskPayload,
) => {
	return prisma.$transaction(async (transaction) => {
		const subtask = await transaction.subtask.findFirst({
			where: {
				id: subtaskId,
				assignedUserId: memberId,
				status: {
					in: [
						SubtaskStatus.ASSIGNED,
						SubtaskStatus.IN_PROGRESS,
						SubtaskStatus.REVISION_REQUIRED,
					],
				},
				deletedAt: null,
				task: {
					status: {
						in: [TaskStatus.ACCEPTED, TaskStatus.IN_PROGRESS],
					},
					deletedAt: null,
					team: {
						status: "ACTIVE",
						deletedAt: null,
						members: {
							some: {
								userId: memberId,
								status: TeamMemberStatus.ACTIVE,
								deletedAt: null,
							},
						},
						organization: { status: "ACTIVE", deletedAt: null },
					},
				},
			},
			select: { id: true },
		});

		if (!subtask) {
			throw new AppError(
				404,
				"Assigned subtask was not found for this organization member",
			);
		}

		const submission = await transaction.subtaskSubmission.create({
			data: {
				subtaskId,
				submittedById: memberId,
				description: payload.description,
			},
		});

		await transaction.subtask.update({
			where: { id: subtask.id },
			data: {
				status: SubtaskStatus.SUBMITTED,
				submittedAt: new Date(),
				reviewedAt: null,
			},
		});

		return submission;
	});
};

const reviewSubtask = async (
	subtaskId: string,
	leaderId: string,
	approved: boolean,
	payload: IReviewSubtaskPayload,
) => {
	return prisma.$transaction(async (transaction) => {
		const subtask = await transaction.subtask.findFirst({
			where: {
				id: subtaskId,
				status: SubtaskStatus.SUBMITTED,
				deletedAt: null,
				task: {
					deletedAt: null,
					team: {
						status: "ACTIVE",
						deletedAt: null,
						leaderId,
						organization: { status: "ACTIVE", deletedAt: null },
					},
				},
			},
			select: { id: true, assignedUserId: true },
		});

		if (!subtask) {
			throw new AppError(
				404,
				"Submitted subtask was not found for this team's leader",
			);
		}

		if (subtask.assignedUserId === leaderId) {
			throw new AppError(403, "A leader cannot review their own subtask");
		}

		const submission = await transaction.subtaskSubmission.findFirst({
			where: {
				subtaskId,
				reviewedAt: null,
			},
			orderBy: { submittedAt: "desc" },
		});

		if (!submission) {
			throw new AppError(409, "No pending submission is available for review");
		}

		const reviewedAt = new Date();
		await transaction.subtaskSubmission.update({
			where: { id: submission.id },
			data: {
				feedback: payload.feedback ?? null,
				reviewedById: leaderId,
				reviewedAt,
			},
		});

		return transaction.subtask.update({
			where: { id: subtask.id },
			data: {
				status: approved
					? SubtaskStatus.APPROVED
					: SubtaskStatus.REVISION_REQUIRED,
				reviewedAt,
			},
		});
	});
};

const reassignSubtask = async (
	subtaskId: string,
	leaderId: string,
	payload: IReassignSubtaskPayload,
) => {
	return prisma.$transaction(async (transaction) => {
		const subtask = await transaction.subtask.findFirst({
			where: {
				id: subtaskId,
				status: {
					notIn: [SubtaskStatus.APPROVED, SubtaskStatus.CANCELLED],
				},
				deletedAt: null,
				task: {
					deletedAt: null,
					team: {
						status: "ACTIVE",
						deletedAt: null,
						leaderId,
						organization: { status: "ACTIVE", deletedAt: null },
					},
				},
			},
			select: { id: true, taskId: true },
		});

		if (!subtask) {
			throw new AppError(
				404,
				"Reassignable subtask was not found for this team's leader",
			);
		}

		const teamMember = await transaction.teamMember.findFirst({
			where: {
				team: { tasks: { some: { id: subtask.taskId } } },
				userId: payload.assignedUserId,
				status: TeamMemberStatus.ACTIVE,
				deletedAt: null,
			},
			select: { id: true },
		});

		if (!teamMember || payload.assignedUserId === leaderId) {
			throw new AppError(
				409,
				"Subtasks must be assigned to an active team member other than the leader",
			);
		}

		return transaction.subtask.update({
			where: { id: subtask.id },
			data: {
				assignedUserId: payload.assignedUserId,
				status: SubtaskStatus.ASSIGNED,
				submittedAt: null,
				reviewedAt: null,
			},
		});
	});
};

const listTasks = async (
	userId: string,
	options: {
		organizationId?: string;
		projectId?: string;
		sprintId?: string;
		status?: TaskStatus;
		priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
		assigneeId?: string;
		sortBy?: "createdAt" | "dueAt" | "priority";
		page: number;
		limit: number;
	},
) => {
	const memberships = await prisma.organizationMember.findMany({
		where: { userId, status: "ACTIVE", deletedAt: null },
		select: { organizationId: true },
	});
	const organizationIds = memberships.map(
		(membership: { organizationId: string }) => membership.organizationId,
	);
	if (organizationIds.length === 0) {
		return { tasks: [], total: 0, page: options.page, limit: options.limit };
	}
	const where = {
		deletedAt: null,
		organizationId: options.organizationId
			? options.organizationId
			: { in: organizationIds },
		...(options.projectId ? { projectId: options.projectId } : {}),
		...(options.sprintId ? { sprintId: options.sprintId } : {}),
		...(options.status ? { status: options.status } : {}),
		...(options.priority ? { priority: options.priority } : {}),
		...(options.assigneeId ? { assigneeId: options.assigneeId } : {}),
	};
	const [tasks, total] = await prisma.$transaction([
		prisma.task.findMany({
			where,
			skip: (options.page - 1) * options.limit,
			take: options.limit,
			orderBy: options.sortBy ? { [options.sortBy]: "desc" } : { createdAt: "desc" },
		}),
		prisma.task.count({ where }),
	]);
	return { tasks, total, page: options.page, limit: options.limit };
};

const getTask = async (taskId: string, userId: string) => {
	const task = await prisma.task.findFirst({
		where: { id: taskId, deletedAt: null },
		include: {
			comments: { include: { user: { omit: { password: true } } }, orderBy: { createdAt: "asc" } },
			attachments: { orderBy: { createdAt: "desc" } },
			activityLogs: { orderBy: { createdAt: "desc" } },
			subtasks: true,
		},
	});
	if (!task) {
		throw new AppError(404, "Task not found");
	}
	const membership = await prisma.organizationMember.findFirst({
		where: {
			organizationId: task.organizationId,
			userId,
			status: "ACTIVE",
			deletedAt: null,
		},
	});
	if (!membership) {
		throw new AppError(403, "Task belongs to an organization you cannot access");
	}
	return task;
};

const updateTaskStatus = async (
	taskId: string,
	userId: string,
	status: TaskStatus,
) => {
	const task = await prisma.task.findFirst({
		where: { id: taskId, deletedAt: null },
		include: { team: true },
	});
	if (!task) {
		throw new AppError(404, "Task not found");
	}
	const allowed =
		task.assigneeId === userId ||
		task.team.leaderId === userId ||
		task.creatorId === userId;
	if (!allowed) {
		throw new AppError(403, "Only the assignee, team leader, or creator can update task status");
	}
	const allowedTransitions: Partial<Record<TaskStatus, TaskStatus[]>> = {
		[TaskStatus.TODO]: [TaskStatus.IN_PROGRESS],
		[TaskStatus.IN_PROGRESS]: [TaskStatus.IN_REVIEW],
		[TaskStatus.IN_REVIEW]: [TaskStatus.DONE, TaskStatus.IN_PROGRESS],
	};
	if (
		task.status in allowedTransitions &&
		!(allowedTransitions[task.status as TaskStatus] ?? []).includes(status)
	) {
		throw new AppError(409, "Invalid task status transition");
	}
	return prisma.$transaction(async (transaction) => {
		const updated = await transaction.task.update({
			where: { id: taskId },
			data: {
				status,
				...(status === TaskStatus.DONE ? { completedAt: new Date() } : {}),
			},
		});
		await transaction.taskActivityLog.create({
			data: {
				taskId,
				userId,
				action: "STATUS_CHANGED",
				oldValue: task.status,
				newValue: status,
			},
		});
		return updated;
	});
};

const assignTask = async (taskId: string, userId: string, assigneeId: string) => {
	const task = await prisma.task.findFirst({
		where: { id: taskId, deletedAt: null },
		include: { team: true },
	});
	if (!task || task.team.leaderId !== userId) {
		throw new AppError(403, "Only the team leader can assign this task");
	}
	const member = await prisma.teamMember.findFirst({
		where: { teamId: task.teamId, userId: assigneeId, status: "ACTIVE", deletedAt: null },
	});
	if (!member) {
		throw new AppError(409, "Assignee must be an active team member");
	}
	return prisma.$transaction(async (transaction) => {
		const updated = await transaction.task.update({
			where: { id: taskId },
			data: { assigneeId },
		});
		await transaction.taskActivityLog.create({
			data: { taskId, userId, action: "ASSIGNED", oldValue: task.assigneeId, newValue: assigneeId },
		});
		return updated;
	});
};

const getMyTasks = async (userId: string, page = 1, limit = 20) => {
	const where = { assigneeId: userId, deletedAt: null };
	const [tasks, total] = await prisma.$transaction([
		prisma.task.findMany({
			where,
			skip: (page - 1) * limit,
			take: limit,
			orderBy: { dueAt: "asc" },
		}),
		prisma.task.count({ where }),
	]);
	return { tasks, total, page, limit };
};

const createTaskComment = async (taskId: string, userId: string, content: string) => {
	await getTask(taskId, userId);
	return prisma.taskComment.create({ data: { taskId, userId, content } });
};

const listTaskComments = async (taskId: string, userId: string) => {
	await getTask(taskId, userId);
	return prisma.taskComment.findMany({
		where: { taskId },
		include: { user: { omit: { password: true } } },
		orderBy: { createdAt: "asc" },
	});
};

const createTaskAttachment = async (
	taskId: string,
	userId: string,
	file: Express.Multer.File,
) => {
	await getTask(taskId, userId);
	const uploaded = await uploadImage(file.buffer, "kajkorbo/task-attachments");
	return prisma.taskAttachment.create({
		data: {
			taskId,
			uploadedById: userId,
			fileUrl: uploaded.secure_url,
			fileName: file.originalname,
		},
	});
};

const deleteTask = async (taskId: string, userId: string) => {
	const task = await prisma.task.findFirst({
		where: { id: taskId, deletedAt: null },
		include: { team: true },
	});
	if (!task || (task.creatorId !== userId && task.team.leaderId !== userId)) {
		throw new AppError(403, "Only the creator or team leader can delete this task");
	}
	return prisma.task.update({
		where: { id: taskId },
		data: { deletedAt: new Date() },
	});
};

export const taskService = {
	createTask,
	acceptTask,
	rejectTask,
	completeTask,
	createSubtask,
	submitSubtask,
	reviewSubtask,
	reassignSubtask,
	listTasks,
	getTask,
	updateTaskStatus,
	assignTask,
	getMyTasks,
	createTaskComment,
	listTaskComments,
	createTaskAttachment,
	deleteTask,
};
