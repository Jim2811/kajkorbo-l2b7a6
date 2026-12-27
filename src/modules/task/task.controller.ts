import type { Request, Response } from "express";
import httpStatus from "http-status";
import { catchAsync } from "../../utils/catchAsync.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { taskService } from "./task.service.js";
import { AppError } from "../../utils/AppError.js";

const createTaskController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.createTask(req.user?.id as string, req.body);

	sendResponse(res, {
		success: true,
		statusCode: httpStatus.CREATED,
		message: "Task created successfully",
		data: { task },
	});
});

const acceptTaskController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.acceptTask(
		req.params.taskId as string,
		req.user?.id as string,
	);

	sendResponse(res, {
		success: true,
		statusCode: httpStatus.OK,
		message: "Task accepted successfully",
		data: { task },
	});
});

const rejectTaskController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.rejectTask(
		req.params.taskId as string,
		req.user?.id as string,
		req.body,
	);

	sendResponse(res, {
		success: true,
		statusCode: httpStatus.OK,
		message: "Task rejected successfully",
		data: { task },
	});
});

const completeTaskController = catchAsync(
	async (req: Request, res: Response) => {
		const task = await taskService.completeTask(
			req.params.taskId as string,
			req.user?.id as string,
		);

		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Task completed successfully",
			data: { task },
		});
	},
);

const createSubtaskController = catchAsync(
	async (req: Request, res: Response) => {
		const subtask = await taskService.createSubtask(
			req.params.taskId as string,
			req.user?.id as string,
			req.body,
		);

		sendResponse(res, {
			success: true,
			statusCode: httpStatus.CREATED,
			message: "Subtask assigned successfully",
			data: { subtask },
		});
	},
);

const submitSubtaskController = catchAsync(
	async (req: Request, res: Response) => {
		const submission = await taskService.submitSubtask(
			req.params.subtaskId as string,
			req.user?.id as string,
			req.body,
		);

		sendResponse(res, {
			success: true,
			statusCode: httpStatus.CREATED,
			message: "Subtask submitted successfully",
			data: { submission },
		});
	},
);

const approveSubtaskController = catchAsync(
	async (req: Request, res: Response) => {
		const subtask = await taskService.reviewSubtask(
			req.params.subtaskId as string,
			req.user?.id as string,
			true,
			req.body,
		);

		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Subtask approved successfully",
			data: { subtask },
		});
	},
);

const requestSubtaskRevisionController = catchAsync(
	async (req: Request, res: Response) => {
		const subtask = await taskService.reviewSubtask(
			req.params.subtaskId as string,
			req.user?.id as string,
			false,
			req.body,
		);

		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Subtask revision requested successfully",
			data: { subtask },
		});
	},
);

const reassignSubtaskController = catchAsync(
	async (req: Request, res: Response) => {
		const subtask = await taskService.reassignSubtask(
			req.params.subtaskId as string,
			req.user?.id as string,
			req.body,
		);

		sendResponse(res, {
			success: true,
			statusCode: httpStatus.OK,
			message: "Subtask reassigned successfully",
			data: { subtask },
		});
	},
);

const listTasksController = catchAsync(async (req: Request, res: Response) => {
	const options = {
		page: Number(req.query.page ?? 1),
		limit: Number(req.query.limit ?? 20),
		...(typeof req.query.organizationId === "string" ? { organizationId: req.query.organizationId } : {}),
		...(typeof req.query.projectId === "string" ? { projectId: req.query.projectId } : {}),
		...(typeof req.query.sprintId === "string" ? { sprintId: req.query.sprintId } : {}),
		...(typeof req.query.status === "string" ? { status: req.query.status as never } : {}),
		...(typeof req.query.priority === "string" ? { priority: req.query.priority as never } : {}),
		...(typeof req.query.assigneeId === "string" ? { assigneeId: req.query.assigneeId } : {}),
		...(typeof req.query.sortBy === "string" ? { sortBy: req.query.sortBy as "createdAt" | "dueAt" | "priority" } : {}),
	};
	const result = await taskService.listTasks(req.user?.id as string, options);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Tasks retrieved successfully", data: { tasks: result.tasks }, meta: { page: result.page, limit: result.limit, total: result.total } });
});

const getTaskController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.getTask(req.params.taskId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Task retrieved successfully", data: { task } });
});

const updateTaskStatusController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.updateTaskStatus(req.params.taskId as string, req.user?.id as string, req.body.status);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Task status updated successfully", data: { task } });
});

const assignTaskController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.assignTask(req.params.taskId as string, req.user?.id as string, req.body.assigneeId);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Task assigned successfully", data: { task } });
});

const myTasksController = catchAsync(async (req: Request, res: Response) => {
	const result = await taskService.getMyTasks(
		req.user?.id as string,
		Number(req.query.page ?? 1),
		Number(req.query.limit ?? 20),
	);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Assigned tasks retrieved successfully", data: { tasks: result.tasks }, meta: { page: result.page, limit: result.limit, total: result.total } });
});

const createTaskCommentController = catchAsync(async (req: Request, res: Response) => {
	const comment = await taskService.createTaskComment(
		req.params.taskId as string,
		req.user?.id as string,
		req.body.content,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Comment created successfully", data: { comment } });
});

const listTaskCommentsController = catchAsync(async (req: Request, res: Response) => {
	const comments = await taskService.listTaskComments(req.params.taskId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Comments retrieved successfully", data: { comments } });
});

const createTaskAttachmentController = catchAsync(async (req: Request, res: Response) => {
	if (!req.file) throw new AppError(400, "An attachment file is required");
	const attachment = await taskService.createTaskAttachment(
		req.params.taskId as string,
		req.user?.id as string,
		req.file,
	);
	sendResponse(res, { success: true, statusCode: httpStatus.CREATED, message: "Attachment uploaded successfully", data: { attachment } });
});

const deleteTaskController = catchAsync(async (req: Request, res: Response) => {
	const task = await taskService.deleteTask(req.params.taskId as string, req.user?.id as string);
	sendResponse(res, { success: true, statusCode: httpStatus.OK, message: "Task deleted successfully", data: { task } });
});

export const taskController = {
	createTaskController,
	acceptTaskController,
	rejectTaskController,
	completeTaskController,
	createSubtaskController,
	submitSubtaskController,
	approveSubtaskController,
	requestSubtaskRevisionController,
	reassignSubtaskController,
	listTasksController,
	getTaskController,
	updateTaskStatusController,
	assignTaskController,
	myTasksController,
	createTaskCommentController,
	listTaskCommentsController,
	createTaskAttachmentController,
	deleteTaskController,
};
